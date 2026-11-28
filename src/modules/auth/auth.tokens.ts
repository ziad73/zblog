import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { CookieOptions, Response } from 'express'
import { SignJWT, jwtVerify } from 'jose'
import type { Role } from '../../../generated/prisma/enums.ts'
import { env } from '../../config/env.ts'
import { UnauthorizedError } from '../../lib/errors.ts'

const ALGORITHM = 'HS256'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ROLES: readonly Role[] = ['USER', 'AUTHOR', 'ADMIN']

const secret = new TextEncoder().encode(env.JWT_SECRET)

export const REFRESH_COOKIE_NAME = 'zblog_rt'
export const ACCESS_TOKEN_TTL_SECONDS = env.ACCESS_TOKEN_TTL_SECONDS
export const REFRESH_TOKEN_TTL_MS = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000

export type AuthUser = { id: string; role: Role }

const isRole = (value: unknown): value is Role =>
  typeof value === 'string' && ROLES.includes(value as Role)

/** Access tokens are short-lived JWTs sent as `Authorization: Bearer`. */
export const signAccessToken = (user: AuthUser): Promise<string> =>
  new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(user.id)
    .setIssuer(env.JWT_ISSUER)
    .setAudience(env.JWT_AUDIENCE)
    .setIssuedAt()
    .setJti(randomUUID())
    .setExpirationTime(Math.floor(Date.now() / 1000) + ACCESS_TOKEN_TTL_SECONDS)
    .sign(secret)

export const verifyAccessToken = async (token: string): Promise<AuthUser> => {
  let payload: Record<string, unknown>

  try {
    ;({ payload } = await jwtVerify(token, secret, {
      algorithms: [ALGORITHM],
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    }))
  } catch {
    throw new UnauthorizedError('Invalid or expired access token')
  }

  const { sub, role } = payload

  if (typeof sub !== 'string' || !UUID_PATTERN.test(sub) || !isRole(role)) {
    throw new UnauthorizedError('Invalid or expired access token')
  }

  return { id: sub, role }
}

/** Refresh tokens are opaque random bytes; only their SHA-256 hash is stored. */
export const createRefreshToken = (): string => randomBytes(32).toString('base64url')

export const hashRefreshToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex')

const baseCookieOptions: CookieOptions = {
  httpOnly: true,
  // PRD §8.2: always Secure in production; COOKIE_SECURE only relaxes dev.
  secure: env.NODE_ENV === 'production' || env.COOKIE_SECURE,
  sameSite: 'lax',
  path: '/api/v1/auth',
}

export const refreshCookieOptions: CookieOptions = {
  ...baseCookieOptions,
  maxAge: REFRESH_TOKEN_TTL_MS,
}

export const setRefreshCookie = (res: Response, token: string): void => {
  res.cookie(REFRESH_COOKIE_NAME, token, refreshCookieOptions)
}

export const clearRefreshCookie = (res: Response): void => {
  res.clearCookie(REFRESH_COOKIE_NAME, baseCookieOptions)
}
