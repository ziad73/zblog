import { randomUUID } from 'node:crypto'
import { SignJWT } from 'jose'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { app } from '../src/app.ts'
import { env } from '../src/config/env.ts'
import { getCookie, getSetCookie, uniqueUser } from './helpers.ts'

const API = '/api/v1/auth'
const REFRESH_COOKIE = 'zblog_rt'
const secret = new TextEncoder().encode(env.JWT_SECRET)

const registerUser = (input = uniqueUser()) => request(app).post(`${API}/register`).send(input)

const loginUser = (email: string, password: string) =>
  request(app).post(`${API}/login`).send({ email, password })

const accessTokenOf = (response: request.Response): string =>
  response.body.data.accessToken as string

describe('POST /api/v1/auth/register', () => {
  it('creates the user, sets the refresh cookie, and never leaks the hash', async () => {
    const input = uniqueUser()
    const response = await registerUser(input)

    expect(response.status).toBe(201)
    expect(response.headers.location).toBe('/api/v1/auth/me')
    expect(response.body.data.user).toMatchObject({
      username: input.username,
      email: input.email,
      role: 'USER',
    })
    expect(response.body.data.user.id).toBeTypeOf('string')
    expect(response.body.data.accessToken).toBeTypeOf('string')
    expect(response.body.data.tokenType).toBe('Bearer')
    expect(response.body.data.expiresIn).toBe(env.ACCESS_TOKEN_TTL_SECONDS)
    expect(JSON.stringify(response.body)).not.toContain('passwordHash')

    const setCookie = getSetCookie(response, REFRESH_COOKIE)

    expect(setCookie).toBeDefined()
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('Path=/api/v1/auth')
    expect(setCookie).toContain('SameSite=Lax')
    expect(getCookie(response, REFRESH_COOKIE)).toBeDefined()
  })

  it('ignores a client-supplied role and always creates a USER', async () => {
    const response = await request(app)
      .post(`${API}/register`)
      .send({ ...uniqueUser(), role: 'ADMIN' })

    expect(response.status).toBe(201)
    expect(response.body.data.user.role).toBe('USER')
  })

  it('rejects a duplicate email case-insensitively with 409 EMAIL_TAKEN', async () => {
    const input = uniqueUser()
    await registerUser(input).expect(201)

    const duplicate = await registerUser({
      ...uniqueUser(),
      email: input.email.toUpperCase(),
    })

    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('EMAIL_TAKEN')
  })

  it('rejects a duplicate username case-insensitively with 409 USERNAME_TAKEN', async () => {
    const input = uniqueUser()
    await registerUser(input).expect(201)

    const duplicate = await registerUser({
      ...uniqueUser(),
      username: input.username.toUpperCase(),
    })

    expect(duplicate.status).toBe(409)
    expect(duplicate.body.error.code).toBe('USERNAME_TAKEN')
  })

  it('returns 422 with field details for an invalid body', async () => {
    const response = await registerUser({ ...uniqueUser(), password: 'short' })

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'password' })]),
    )
  })

  it('returns 415 when the body is not JSON', async () => {
    const response = await request(app)
      .post(`${API}/register`)
      .set('Content-Type', 'text/plain')
      .send('not json')

    expect(response.status).toBe(415)
    expect(response.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE')
  })
})

describe('POST /api/v1/auth/login', () => {
  it('returns tokens for valid credentials', async () => {
    const input = uniqueUser()
    await registerUser(input).expect(201)

    const response = await loginUser(input.email, input.password)

    expect(response.status).toBe(200)
    expect(response.body.data.user).toMatchObject({
      username: input.username,
      email: input.email,
    })
    expect(response.body.data.accessToken).toBeTypeOf('string')
    expect(response.body.data.tokenType).toBe('Bearer')
    expect(getCookie(response, REFRESH_COOKIE)).toBeDefined()
  })

  it('does not reveal whether the email exists', async () => {
    const input = uniqueUser()
    await registerUser(input).expect(201)

    const wrongPassword = await loginUser(input.email, 'wrong-password')
    const unknownEmail = await loginUser(`missing_${randomUUID()}@example.com`, 'wrong-password')

    expect(wrongPassword.status).toBe(401)
    expect(unknownEmail.status).toBe(401)
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS')
    expect(unknownEmail.body.error.code).toBe('INVALID_CREDENTIALS')
    expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message)
  })
})

describe('GET /api/v1/auth/me', () => {
  it('returns the current user for a valid Bearer token', async () => {
    const input = uniqueUser()
    const registered = await registerUser(input).expect(201)

    const response = await request(app)
      .get(`${API}/me`)
      .set('Authorization', `Bearer ${accessTokenOf(registered)}`)

    expect(response.status).toBe(200)
    expect(response.body.data.user).toMatchObject({
      username: input.username,
      email: input.email,
      role: 'USER',
    })
    expect(JSON.stringify(response.body)).not.toContain('passwordHash')
  })

  it('returns 401 without a token', async () => {
    const response = await request(app).get(`${API}/me`)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('UNAUTHORIZED')
  })

  it('returns 401 for a token signed with another secret', async () => {
    const forged = await new SignJWT({ role: 'USER' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(randomUUID())
      .setIssuer(env.JWT_ISSUER)
      .setAudience(env.JWT_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + 60)
      .sign(new TextEncoder().encode('another-secret-that-is-long-enough!!'))

    const response = await request(app).get(`${API}/me`).set('Authorization', `Bearer ${forged}`)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('UNAUTHORIZED')
  })

  it('returns 401 for an expired token', async () => {
    const expired = await new SignJWT({ role: 'USER' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(randomUUID())
      .setIssuer(env.JWT_ISSUER)
      .setAudience(env.JWT_AUDIENCE)
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(secret)

    const response = await request(app).get(`${API}/me`).set('Authorization', `Bearer ${expired}`)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('UNAUTHORIZED')
  })
})

describe('POST /api/v1/auth/refresh', () => {
  it('rotates the token and revokes the whole family on reuse', async () => {
    const registered = await registerUser().expect(201)
    const firstCookie = getCookie(registered, REFRESH_COOKIE)

    expect(firstCookie).toBeDefined()

    const refreshed = await request(app)
      .post(`${API}/refresh`)
      .set('Cookie', firstCookie as string)

    expect(refreshed.status).toBe(200)
    expect(refreshed.body.data.accessToken).toBeTypeOf('string')
    expect(refreshed.body.data.tokenType).toBe('Bearer')

    const secondCookie = getCookie(refreshed, REFRESH_COOKIE)

    expect(secondCookie).toBeDefined()
    expect(secondCookie).not.toBe(firstCookie)

    // Replaying the rotated token is treated as compromise.
    const replay = await request(app)
      .post(`${API}/refresh`)
      .set('Cookie', firstCookie as string)

    expect(replay.status).toBe(401)
    expect(replay.body.error.code).toBe('INVALID_REFRESH_TOKEN')

    // Strict revocation: the token issued by the successful rotation is dead too.
    const afterRevocation = await request(app)
      .post(`${API}/refresh`)
      .set('Cookie', secondCookie as string)

    expect(afterRevocation.status).toBe(401)
    expect(afterRevocation.body.error.code).toBe('INVALID_REFRESH_TOKEN')
  })

  it('returns 401 without a refresh cookie', async () => {
    const response = await request(app).post(`${API}/refresh`)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('INVALID_REFRESH_TOKEN')
  })

  it('rejects a cross-origin refresh with 403', async () => {
    const response = await request(app).post(`${API}/refresh`).set('Origin', 'http://evil.example')

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('FORBIDDEN')
  })
})

describe('POST /api/v1/auth/logout', () => {
  it('revokes the refresh token and clears the cookie', async () => {
    const registered = await registerUser().expect(201)
    const cookie = getCookie(registered, REFRESH_COOKIE)

    expect(cookie).toBeDefined()

    const response = await request(app)
      .post(`${API}/logout`)
      .set('Cookie', cookie as string)

    expect(response.status).toBe(204)
    expect(getSetCookie(response, REFRESH_COOKIE)).toContain('Expires=Thu, 01 Jan 1970')

    const refresh = await request(app)
      .post(`${API}/refresh`)
      .set('Cookie', cookie as string)

    expect(refresh.status).toBe(401)
  })
})
