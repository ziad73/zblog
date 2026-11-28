import { z } from 'zod'
import { cursorSchema } from '../../lib/pagination.ts'

const contentSchema = z
  .string()
  .trim()
  .min(1, 'Content is required')
  .max(2_000, 'Content must be at most 2000 characters')

export const postCommentsParamsSchema = z.object({
  postId: z.string().uuid('Post id must be a UUID'),
})

export const commentParamsSchema = z.object({
  id: z.string().uuid('Comment id must be a UUID'),
})

export const listCommentsQuerySchema = z.object({
  cursor: cursorSchema.optional(),
  limit: z.coerce
    .number()
    .int('Limit must be an integer')
    .min(1, 'Limit must be at least 1')
    .max(100, 'Limit must be at most 100')
    .default(20),
})

export type ListCommentsQuery = z.infer<typeof listCommentsQuerySchema>

export type PostCommentsParams = z.infer<typeof postCommentsParamsSchema>

export type CommentParams = z.infer<typeof commentParamsSchema>

export const createCommentSchema = z
  .object({
    content: contentSchema,
    parentId: z.string().uuid('Parent comment id must be a UUID').nullish(),
  })
  .meta({ id: 'CreateCommentInput' })

export type CreateCommentInput = z.infer<typeof createCommentSchema>

export const updateCommentSchema = z
  .object({
    content: contentSchema,
  })
  .meta({ id: 'UpdateCommentInput' })

export type UpdateCommentInput = z.infer<typeof updateCommentSchema>
