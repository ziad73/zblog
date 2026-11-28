import { z } from 'zod'

export const postLikeParamsSchema = z.object({
  id: z.string().uuid('Post id must be a UUID'),
})

export const commentLikeParamsSchema = z.object({
  id: z.string().uuid('Comment id must be a UUID'),
})

export type PostLikeParams = z.infer<typeof postLikeParamsSchema>

export type CommentLikeParams = z.infer<typeof commentLikeParamsSchema>
