import { randomUUID } from 'node:crypto'
import { prisma } from '../../config/prisma.ts'
import { UnauthorizedError } from '../../lib/errors.ts'
import { toUserDto, type UserDto } from '../../lib/dto.ts'
import { dummyPasswordHash, hashPassword, verifyPassword } from '../../lib/password.ts'
import type { LoginInput, RegisterInput } from './auth.schemas.ts'
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_MS,
  createRefreshToken,
  hashRefreshToken,
  signAccessToken,
} from './auth.tokens.ts'

type TokenPayload = {
  accessToken: string
  tokenType: 'Bearer'
  expiresIn: number
}

export type SessionResult = TokenPayload & {
  user: UserDto
  refreshToken: string
}

export type RefreshResult = TokenPayload & {
  refreshToken: string
}

const issueRefreshToken = async (userId: string, familyId: string): Promise<string> => {
  const refreshToken = createRefreshToken()

  await prisma.refreshToken.create({
    data: {
      userId,
      familyId,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
    },
  })

  return refreshToken
}

const revokeFamily = (familyId: string): Promise<unknown> =>
  prisma.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  })

const issueSession = async (
  user: UserDto,
  familyId: string = randomUUID(),
): Promise<SessionResult> => {
  const [refreshToken, accessToken] = await Promise.all([
    issueRefreshToken(user.id, familyId),
    signAccessToken({ id: user.id, role: user.role }),
  ])

  return {
    user,
    accessToken,
    tokenType: 'Bearer',
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    refreshToken,
  }
}

export const register = async (input: RegisterInput): Promise<SessionResult> => {
  const passwordHash = await hashPassword(input.password)

  // `role` is deliberately not accepted from the client: everyone registers
  // as USER. Duplicate username/email surface as 409 via the Prisma P2002
  // mapping in the error handler.
  const user = await prisma.user.create({
    data: {
      username: input.username,
      email: input.email,
      passwordHash,
      role: 'USER',
    },
  })

  return issueSession(toUserDto(user))
}

export const login = async (input: LoginInput): Promise<SessionResult> => {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    omit: { passwordHash: false },
  })

  if (!user) {
    // Burn the same Argon2 cost so response timing does not reveal whether
    // the account exists.
    await verifyPassword(dummyPasswordHash, input.password)
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS')
  }

  const valid = await verifyPassword(user.passwordHash, input.password)

  if (!valid) {
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS')
  }

  return issueSession(toUserDto(user))
}

export const refresh = async (rawToken: string | undefined): Promise<RefreshResult> => {
  if (!rawToken) {
    throw new UnauthorizedError('Refresh token is required', 'INVALID_REFRESH_TOKEN')
  }

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(rawToken) },
  })

  if (!stored) {
    throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN')
  }

  const now = new Date()

  if (stored.expiresAt <= now) {
    throw new UnauthorizedError('Refresh token expired', 'INVALID_REFRESH_TOKEN')
  }

  if (stored.revokedAt) {
    // PRD §8.3: any reuse of an already-rotated token revokes the whole family.
    await revokeFamily(stored.familyId)
    throw new UnauthorizedError('Refresh token has already been used', 'INVALID_REFRESH_TOKEN')
  }

  const newRaw = createRefreshToken()
  const newExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS)

  // Compare-and-swap: only one concurrent request can rotate this token.
  const rotated = await prisma.$transaction(async (tx) => {
    const updated = await tx.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: now },
    })

    if (updated.count === 0) return false

    await tx.refreshToken.create({
      data: {
        tokenHash: hashRefreshToken(newRaw),
        familyId: stored.familyId,
        userId: stored.userId,
        expiresAt: newExpiresAt,
      },
    })

    return true
  })

  if (!rotated) {
    // The token was rotated between our read and the CAS. Strict mode treats
    // that as reuse: the family is revoked (a concurrent duplicate refresh
    // therefore logs the client out, as specified by the PRD).
    await revokeFamily(stored.familyId)
    throw new UnauthorizedError('Refresh token has already been used', 'INVALID_REFRESH_TOKEN')
  }

  const user = await prisma.user.findUnique({ where: { id: stored.userId } })

  if (!user) {
    await revokeFamily(stored.familyId)
    throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN')
  }

  const accessToken = await signAccessToken({ id: user.id, role: user.role })

  return {
    accessToken,
    tokenType: 'Bearer',
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    refreshToken: newRaw,
  }
}

export const logout = async (rawToken: string | undefined): Promise<void> => {
  if (!rawToken) return

  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashRefreshToken(rawToken), revokedAt: null },
    data: { revokedAt: new Date() },
  })
}

export const getMe = async (userId: string): Promise<UserDto> => {
  const user = await prisma.user.findUnique({ where: { id: userId } })

  if (!user) {
    throw new UnauthorizedError('Authentication required')
  }

  return toUserDto(user)
}
