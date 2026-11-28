import { ipKeyGenerator, rateLimit, type Options } from 'express-rate-limit'
import { env } from '../config/env.ts'
import { TooManyRequestsError } from '../lib/errors.ts'

const ONE_MINUTE = 60_000

const defaults: Partial<Options> = {
  windowMs: ONE_MINUTE,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  // Integration tests stay deterministic; the limiter itself is covered by
  // tests/rate-limit.test.ts using a low-limit instance.
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, res, next, options) => {
    // PRD §8.6: 429 responses must carry Retry-After.
    res.setHeader('Retry-After', Math.ceil(options.windowMs / 1000))
    next(new TooManyRequestsError())
  },
}

/** Factory so tests can instantiate limiters with custom limits. */
export const createRateLimit = (options: Partial<Options> = {}) =>
  rateLimit({ ...defaults, ...options })

export const globalRateLimit = createRateLimit({ limit: 100 })

export const registerRateLimit = createRateLimit({ limit: 10 })

export const loginIpRateLimit = createRateLimit({ limit: 10 })

export const refreshRateLimit = createRateLimit({ limit: 30 })

/** Login is additionally throttled per email + IP (PRD §8.6). */
export const loginEmailRateLimit = createRateLimit({
  limit: 5,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''

    return `${email}|${ipKeyGenerator(req.ip ?? '')}`
  },
})
