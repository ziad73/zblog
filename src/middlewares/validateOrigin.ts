import type { RequestHandler } from 'express'
import { env } from '../config/env.ts'
import { ForbiddenError } from '../lib/errors.ts'

/**
 * CSRF defense for cookie-authenticated endpoints (refresh/logout): when a
 * browser sends an Origin header it must be allowlisted. Non-browser clients
 * such as curl send no Origin and are unaffected.
 */
export const validateOrigin: RequestHandler = (req, _res, next): void => {
  const origin = req.get('origin')

  if (origin && !env.corsOrigins.includes(origin)) {
    next(new ForbiddenError('Origin is not allowed'))
    return
  }

  next()
}
