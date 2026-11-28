import type { ErrorRequestHandler } from 'express'
import { Prisma } from '../../generated/prisma/client.ts'
import { AppError, type ConflictCode, type ErrorDetail } from '../lib/errors.ts'
import { logger } from '../lib/logger.ts'

type BodyParserError = Error & {
  type?: string
  status?: number
}

const prismaConflictTarget = (meta: Record<string, unknown> | undefined): string => {
  const target = meta?.['target']

  if (target !== undefined) {
    return Array.isArray(target) ? target.join(',') : String(target)
  }

  // Prisma 7 driver adapters report the violated constraint here instead.
  const adapterError = meta?.['driverAdapterError'] as
    { cause?: { constraint?: { index?: string } } } | undefined

  return adapterError?.cause?.constraint?.index ?? ''
}

const prismaConflictCode = (target: unknown): ConflictCode => {
  const targetText = Array.isArray(target) ? target.join(',') : String(target ?? '')

  if (targetText.includes('email')) return 'EMAIL_TAKEN'
  if (targetText.includes('username')) return 'USERNAME_TAKEN'

  return 'CONFLICT'
}

/**
 * Always the last middleware. Formats every failure into the PRD error
 * envelope and never leaks stack traces or raw Prisma messages.
 */
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  // If the response already started, let Express close the connection.
  if (res.headersSent) {
    next(error)
    return
  }

  const requestId = String(res.locals.requestId ?? '')

  const send = (status: number, code: string, message: string, details?: ErrorDetail[]) => {
    res.status(status).json({
      error: {
        code,
        message,
        ...(details ? { details } : {}),
        requestId,
      },
    })
  }

  if (error instanceof AppError) {
    send(error.statusCode, error.code, error.message, error.details)
    return
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case 'P2002': {
        const code = prismaConflictCode(
          prismaConflictTarget(error.meta as Record<string, unknown> | undefined),
        )
        const message =
          code === 'EMAIL_TAKEN'
            ? 'Email already registered'
            : code === 'USERNAME_TAKEN'
              ? 'Username already taken'
              : 'A unique field is already taken'

        send(409, code, message)
        return
      }
      case 'P2003':
        send(409, 'CONFLICT', 'The request conflicts with a related record')
        return
      case 'P2025':
        send(404, 'NOT_FOUND', 'Resource not found')
        return
      default:
        break
    }
  }

  if (error instanceof Prisma.PrismaClientInitializationError) {
    logger.error({ err: error, requestId }, 'database initialization error')
    send(503, 'DEPENDENCY_UNAVAILABLE', 'The database is unavailable')
    return
  }

  const parserError = error as BodyParserError

  if (parserError.type === 'entity.parse.failed') {
    send(400, 'BAD_REQUEST', 'Malformed JSON body')
    return
  }

  if (parserError.type === 'entity.too.large') {
    send(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large')
    return
  }

  logger.error({ err: error, requestId }, 'unhandled error')
  send(500, 'INTERNAL', 'Internal server error')
}
