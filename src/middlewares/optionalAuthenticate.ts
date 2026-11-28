import type { RequestHandler } from 'express'
import { verifyAccessToken } from '../modules/auth/auth.tokens.ts'
import { bearerToken } from './authenticate.ts'

/**
 * Optional auth for public reads. A missing, invalid, or expired token simply
 * leaves `req.user` unset; it never turns a public endpoint into a 401.
 */
export const optionalAuthenticate: RequestHandler = async (req, _res, next) => {
  const token = bearerToken(req.headers.authorization)

  if (token) {
    try {
      req.user = await verifyAccessToken(token)
    } catch {
      // Anonymous visitor.
    }
  }

  next()
}
