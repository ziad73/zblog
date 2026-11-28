import { z } from 'zod'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Cursor = {
  createdAt: Date
  id: string
}

export type Page<T> = {
  items: T[]
  meta: {
    limit: number
    nextCursor: string | null
    hasMore: boolean
  }
}

/** Opaque base64url cursor: `<createdAt ISO>|<uuid>`. */
export const encodeCursor = (cursor: Cursor): string =>
  Buffer.from(`${cursor.createdAt.toISOString()}|${cursor.id}`, 'utf8').toString('base64url')

export const decodeCursor = (value: string): Cursor | null => {
  let decoded: string

  try {
    decoded = Buffer.from(value, 'base64url').toString('utf8')
  } catch {
    return null
  }

  // Reject non-canonical encodings (Buffer's decoder is lenient).
  if (Buffer.from(decoded, 'utf8').toString('base64url') !== value) {
    return null
  }

  const separator = decoded.indexOf('|')

  if (separator <= 0) return null

  const createdAtRaw = decoded.slice(0, separator)
  const id = decoded.slice(separator + 1)
  const createdAt = new Date(createdAtRaw)

  if (
    !UUID_PATTERN.test(id) ||
    Number.isNaN(createdAt.getTime()) ||
    createdAt.toISOString() !== createdAtRaw
  ) {
    return null
  }

  return { createdAt, id }
}

export const cursorSchema = z
  .string()
  .refine((value) => decodeCursor(value) !== null, 'Invalid cursor')

/**
 * Rows must be fetched with `limit + 1`; the extra row signals `hasMore`
 * without a second count query.
 */
export const buildPage = <T extends Cursor>(rows: T[], limit: number): Page<T> => {
  const hasMore = rows.length > limit
  const items = hasMore ? rows.slice(0, limit) : rows
  const last = items.at(-1)

  return {
    items,
    meta: {
      limit,
      nextCursor: hasMore && last ? encodeCursor(last) : null,
      hasMore,
    },
  }
}
