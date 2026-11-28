import { rateLimit } from 'express-rate-limit'
import { TooManyRequestsError } from '../lib/errors.ts'

export const globalRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 100,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res, next, options) => {
    // PRD §8.6: 429 responses must carry Retry-After.
    res.setHeader('Retry-After', Math.ceil(options.windowMs / 1000))
    next(new TooManyRequestsError())
  },
})
