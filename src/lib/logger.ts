import pino from 'pino'
import { env } from '../config/env.ts'

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    censor: '[REDACTED]',
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      'password',
      'passwordHash',
      'token',
      '*.password',
      '*.passwordHash',
      '*.token',
      'req.body.password',
      'req.body.passwordHash',
      'req.body.token',
      'body.password',
      'body.passwordHash',
      'body.token',
    ],
  },
})
