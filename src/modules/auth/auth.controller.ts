import type { RequestHandler } from 'express'
import { UnauthorizedError } from '../../lib/errors.ts'
import type { LoginInput, RegisterInput } from './auth.schemas.ts'
import * as authService from './auth.service.ts'
import { REFRESH_COOKIE_NAME, clearRefreshCookie, setRefreshCookie } from './auth.tokens.ts'

const refreshTokenFrom = (cookies: unknown): string | undefined => {
  const value = (cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE_NAME]

  return typeof value === 'string' ? value : undefined
}

export const register: RequestHandler = async (_req, res) => {
  const input = res.locals.validated.body as RegisterInput
  const result = await authService.register(input)

  setRefreshCookie(res, result.refreshToken)
  res
    .location('/api/v1/auth/me')
    .status(201)
    .json({
      data: {
        user: result.user,
        accessToken: result.accessToken,
        tokenType: result.tokenType,
        expiresIn: result.expiresIn,
      },
    })
}

export const login: RequestHandler = async (_req, res) => {
  const input = res.locals.validated.body as LoginInput
  const result = await authService.login(input)

  setRefreshCookie(res, result.refreshToken)
  res.status(200).json({
    data: {
      user: result.user,
      accessToken: result.accessToken,
      tokenType: result.tokenType,
      expiresIn: result.expiresIn,
    },
  })
}

export const refresh: RequestHandler = async (req, res) => {
  try {
    const result = await authService.refresh(refreshTokenFrom(req.cookies))

    setRefreshCookie(res, result.refreshToken)
    res.status(200).json({
      data: {
        accessToken: result.accessToken,
        tokenType: result.tokenType,
        expiresIn: result.expiresIn,
      },
    })
  } catch (error) {
    // A failed refresh always leaves the client without a usable cookie.
    clearRefreshCookie(res)
    throw error
  }
}

export const logout: RequestHandler = async (req, res) => {
  await authService.logout(refreshTokenFrom(req.cookies))
  clearRefreshCookie(res)
  res.status(204).send()
}

export const me: RequestHandler = async (req, res) => {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required')
  }

  const user = await authService.getMe(req.user.id)
  res.status(200).json({ data: { user } })
}
