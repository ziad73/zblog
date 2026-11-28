import { randomUUID } from 'node:crypto'
import type { Role } from '../generated/prisma/enums.ts'
import { prisma } from '../src/config/prisma.ts'
import { dummyPasswordHash } from '../src/lib/password.ts'
import { signAccessToken } from '../src/modules/auth/auth.tokens.ts'

export type TestUserInput = {
  username: string
  email: string
  password: string
}

/** Unique credentials so tests never collide with each other. */
export const uniqueUser = (overrides: Partial<TestUserInput> = {}): TestUserInput => {
  const suffix = randomUUID().slice(0, 8)

  return {
    username: `user_${suffix}`,
    email: `user_${suffix}@example.com`,
    password: 'correct-horse-battery',
    ...overrides,
  }
}

/** Returns `name=value` from a Set-Cookie header, or undefined. */
export const getCookie = (
  response: { headers: Record<string, unknown> },
  name: string,
): string | undefined => {
  const header = response.headers['set-cookie']
  const cookies = Array.isArray(header) ? header : typeof header === 'string' ? [header] : []

  const match = cookies.find((cookie) => cookie.startsWith(`${name}=`))

  return match?.split(';')[0]
}

/** Returns the full Set-Cookie line for a cookie, or undefined. */
export const getSetCookie = (
  response: { headers: Record<string, unknown> },
  name: string,
): string | undefined => {
  const header = response.headers['set-cookie']
  const cookies = Array.isArray(header) ? header : typeof header === 'string' ? [header] : []

  return cookies.find((cookie) => cookie.startsWith(`${name}=`))
}

export type TestActor = {
  id: string
  username: string
  email: string
  role: Role
  token: string
  auth: string
}

/** Creates a user directly and signs a valid access token for it. */
export const createActor = async (role: Role = 'USER'): Promise<TestActor> => {
  const suffix = randomUUID().slice(0, 8)
  const user = await prisma.user.create({
    data: {
      username: `actor_${suffix}`,
      email: `actor_${suffix}@example.com`,
      passwordHash: dummyPasswordHash,
      role,
    },
  })

  const token = await signAccessToken({ id: user.id, role: user.role })

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    token,
    auth: `Bearer ${token}`,
  }
}

export type PostFixtureInput = {
  authorId: string
  title?: string
  content?: string
  createdAt?: Date
  deletedAt?: Date | null
}

export const createPostFixture = (input: PostFixtureInput) =>
  prisma.post.create({
    data: {
      authorId: input.authorId,
      title: input.title ?? `Post ${randomUUID().slice(0, 8)}`,
      content: input.content ?? 'Fixture post content',
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
      ...(input.deletedAt !== undefined ? { deletedAt: input.deletedAt } : {}),
    },
  })

export const likePost = (userId: string, postId: string) =>
  prisma.postLike.create({
    data: { userId, postId },
    select: { id: true },
  })

export const likeComment = (userId: string, commentId: string) =>
  prisma.commentLike.create({
    data: { userId, commentId },
    select: { id: true },
  })

export type CommentFixtureInput = {
  postId: string
  authorId: string
  content?: string
  parentId?: string
  createdAt?: Date
  deletedAt?: Date | null
}

export const createCommentFixture = (input: CommentFixtureInput) =>
  prisma.comment.create({
    data: {
      postId: input.postId,
      authorId: input.authorId,
      content: input.content ?? 'Fixture comment',
      ...(input.parentId ? { parentId: input.parentId } : {}),
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
      ...(input.deletedAt !== undefined ? { deletedAt: input.deletedAt } : {}),
    },
  })
