import type { RequestHandler } from 'express'
import { UnsupportedMediaTypeError } from '../lib/errors.ts'

/** PRD §5.4: mutating endpoints that accept a body require JSON. */
export const requireJson: RequestHandler = (req, _res, next): void => {
  if (!req.is('application/json')) {
    next(new UnsupportedMediaTypeError())
    return
  }

  next()
}
