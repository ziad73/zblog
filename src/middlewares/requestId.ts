import { randomUUID } from 'node:crypto'
import type { RequestHandler } from 'express'

const HEADER = 'x-request-id'
const SAFE_ID = /^[A-Za-z0-9._-]{8,128}$/

/**
 * Assigns every request an id, exposes it as `X-Request-Id`, and keeps the same
 * value in the log entry and in the error envelope.
 */
export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.get(HEADER)
  const id = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID()

  req.id = id
  res.locals.requestId = id
  res.setHeader('X-Request-Id', id)

  next()
}
