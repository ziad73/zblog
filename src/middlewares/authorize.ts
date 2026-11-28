import type { RequestHandler } from 'express'
import type { Role } from '../../generated/prisma/enums.ts'
import { ForbiddenError, UnauthorizedError } from '../lib/errors.ts'

/** Must run after `authenticate`. Throws 403 when the role is not allowed. */
export const requireRole = (...roles: Role[]): RequestHandler => {
  return (req, _res, next): void => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required'))
      return
    }

    if (!roles.includes(req.user.role)) {
      next(new ForbiddenError())
      return
    }

    next()
  }
}
