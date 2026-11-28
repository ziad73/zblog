import type { RequestHandler } from 'express'
import { UnauthorizedError } from '../lib/errors.ts'
import { verifyAccessToken } from '../modules/auth/auth.tokens.ts'

export const bearerToken = (header: string | undefined): string | undefined => {
  if (!header) return undefined

  const [scheme, token] = header.split(' ')
  if (scheme?.toLowerCase() !== 'bearer' || !token) return undefined

  return token
}

/** Requires a valid Bearer access token; stores `req.user` for downstream handlers. */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const token = bearerToken(req.headers.authorization)

  if (!token) {
    next(new UnauthorizedError('Authentication required'))
    return
  }

  req.user = await verifyAccessToken(token)
  next()
}
