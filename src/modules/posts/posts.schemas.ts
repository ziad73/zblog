import { z } from 'zod'
import { cursorSchema } from '../../lib/pagination.ts'

const titleSchema = z
  .string()
  .trim()
  .min(3, 'Title must be at least 3 characters')
  .max(200, 'Title must be at most 200 characters')

const contentSchema = z
  .string()
  .trim()
  .min(1, 'Content is required')
  .max(50_000, 'Content must be at most 50000 characters')

export const listPostsQuerySchema = z.object({
  cursor: cursorSchema.optional(),
  limit: z.coerce
    .number()
    .int('Limit must be an integer')
    .min(1, 'Limit must be at least 1')
    .max(100, 'Limit must be at most 100')
    .default(20),
  authorId: z.string().uuid('Author id must be a UUID').optional(),
  q: z
    .string()
    .trim()
    .min(1, 'Search query must be at least 1 character')
    .max(100, 'Search query must be at most 100 characters')
    .optional(),
})

export type ListPostsQuery = z.infer<typeof listPostsQuerySchema>

export const postIdParamsSchema = z.object({
  id: z.string().uuid('Post id must be a UUID'),
})

export type PostIdParams = z.infer<typeof postIdParamsSchema>

export const createPostSchema = z
  .object({
    title: titleSchema,
    content: contentSchema,
  })
  .meta({ id: 'CreatePostInput' })

export type CreatePostInput = z.infer<typeof createPostSchema>

export const updatePostSchema = z
  .object({
    title: titleSchema.optional(),
    content: contentSchema.optional(),
  })
  .refine(
    (value) => value.title !== undefined || value.content !== undefined,
    'At least one of title or content is required',
  )
  .meta({ id: 'UpdatePostInput' })

export type UpdatePostInput = z.infer<typeof updatePostSchema>
