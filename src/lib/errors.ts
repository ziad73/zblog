export type ErrorDetail = {
  field: string
  message: string
}

/**
 * Base class for every error that is safe to expose through the API.
 * Services throw these; the error middleware turns them into the error envelope.
 */
export class AppError extends Error {
  readonly statusCode: number
  readonly code: string
  readonly details?: ErrorDetail[]

  constructor(statusCode: number, code: string, message: string, details?: ErrorDetail[]) {
    super(message)
    this.name = 'AppError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', details?: ErrorDetail[]) {
    super(400, 'BAD_REQUEST', message, details)
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', code = 'UNAUTHORIZED') {
    super(401, code, message)
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You are not allowed to perform this action') {
    super(403, 'FORBIDDEN', message)
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(404, 'NOT_FOUND', message)
  }
}

export type ConflictCode = 'CONFLICT' | 'EMAIL_TAKEN' | 'USERNAME_TAKEN'

export class ConflictError extends AppError {
  constructor(
    code: ConflictCode = 'CONFLICT',
    message = 'Resource conflict',
    details?: ErrorDetail[],
  ) {
    super(409, code, message, details)
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message = 'Request body is too large') {
    super(413, 'PAYLOAD_TOO_LARGE', message)
  }
}

export class UnsupportedMediaTypeError extends AppError {
  constructor(message = 'Content-Type must be application/json') {
    super(415, 'UNSUPPORTED_MEDIA_TYPE', message)
  }
}

export class ValidationError extends AppError {
  constructor(details: ErrorDetail[], message = 'Request validation failed') {
    super(422, 'VALIDATION_ERROR', message, details)
  }
}

export class InvalidParentCommentError extends AppError {
  constructor(message = 'Parent comment does not belong to this post') {
    super(422, 'INVALID_PARENT_COMMENT', message)
  }
}

export class ParentCommentDeletedError extends AppError {
  constructor(message = 'Cannot reply to a deleted comment') {
    super(422, 'PARENT_COMMENT_DELETED', message)
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests') {
    super(429, 'RATE_LIMITED', message)
  }
}
