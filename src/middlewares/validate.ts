import type { RequestHandler } from 'express'
import type { ZodType } from 'zod'
import { ValidationError, type ErrorDetail } from '../lib/errors.ts'

type RequestPart = 'body' | 'query' | 'params'

type RequestSchemas = Partial<Record<RequestPart, ZodType>>

/**
 * Validates body/params/query with Zod. On failure throws a ValidationError
 * (422 VALIDATION_ERROR) with one detail per issue. Validated values are
 * stored on `res.locals` so controllers never touch raw input.
 */
export const validate = (schemas: RequestSchemas): RequestHandler => {
  return (req, res, next): void => {
    const validated: Partial<Record<RequestPart, unknown>> = {}
    const details: ErrorDetail[] = []

    for (const part of ['body', 'params', 'query'] as const) {
      const schema = schemas[part]
      if (!schema) continue

      const result = schema.safeParse(req[part])

      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            field: issue.path.join('.') || part,
            message: issue.message,
          })
        }
        continue
      }

      validated[part] = result.data
    }

    if (details.length > 0) {
      next(new ValidationError(details))
      return
    }

    // body/params are writable; req.query is getter-only in Express 5.
    if (validated.body !== undefined) req.body = validated.body
    if (validated.params !== undefined) {
      req.params = validated.params as typeof req.params
    }

    res.locals.validated = validated
    res.locals.validatedQuery = validated.query

    next()
  }
}
