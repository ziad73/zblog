import { z } from 'zod'
import type { Role } from '../../generated/prisma/enums.ts'

const uuidSchema = z.string().uuid()
const timestampSchema = z.string().datetime()

export const userDtoSchema = z
  .object({
    id: uuidSchema,
    username: z.string(),
    email: z.string(),
    role: z.enum(['USER', 'AUTHOR', 'ADMIN']),
    createdAt: timestampSchema,
  })
  .meta({ id: 'User' })

export type UserDto = z.infer<typeof userDtoSchema>

export type UserDtoSource = {
  id: string
  username: string
  email: string
  role: Role
  createdAt: Date
}

export const toUserDto = (user: UserDtoSource): UserDto => ({
  id: user.id,
  username: user.username,
  email: user.email,
  role: user.role,
  createdAt: user.createdAt.toISOString(),
})

export const authorSummarySchema = z
  .object({
    id: uuidSchema,
    username: z.string(),
  })
  .meta({ id: 'AuthorSummary' })

export type AuthorSummaryDto = z.infer<typeof authorSummarySchema>

export const postSummarySchema = z
  .object({
    id: uuidSchema,
    title: z.string(),
    excerpt: z.string(),
    author: authorSummarySchema,
    likeCount: z.number().int(),
    commentCount: z.number().int(),
    likedByMe: z.boolean(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .meta({ id: 'PostSummary' })

export type PostSummaryDto = z.infer<typeof postSummarySchema>

export const postSchema = postSummarySchema
  .extend({
    content: z.string(),
  })
  .meta({ id: 'Post' })

export type PostDto = z.infer<typeof postSchema>

export type PostDtoSource = {
  id: string
  title: string
  content: string
  createdAt: Date
  updatedAt: Date
  author: { id: string; username: string }
  _count: { likes: number; comments: number }
  likedByMe: boolean
}

const excerptOf = (content: string): string => content.slice(0, 200).trimEnd()

export const toPostSummary = (post: PostDtoSource): PostSummaryDto => ({
  id: post.id,
  title: post.title,
  excerpt: excerptOf(post.content),
  author: { id: post.author.id, username: post.author.username },
  likeCount: post._count.likes,
  commentCount: post._count.comments,
  likedByMe: post.likedByMe,
  createdAt: post.createdAt.toISOString(),
  updatedAt: post.updatedAt.toISOString(),
})

export const toPost = (post: PostDtoSource): PostDto => ({
  ...toPostSummary(post),
  content: post.content,
})
