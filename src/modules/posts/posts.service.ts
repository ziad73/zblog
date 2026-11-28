import type { Prisma } from '../../../generated/prisma/client.ts'
import { prisma } from '../../config/prisma.ts'
import { ForbiddenError, NotFoundError, ValidationError } from '../../lib/errors.ts'
import { buildPage, decodeCursor, type Cursor } from '../../lib/pagination.ts'
import type { AuthUser } from '../auth/auth.tokens.ts'
import type { CreatePostInput, ListPostsQuery, UpdatePostInput } from './posts.schemas.ts'

type Viewer = AuthUser | undefined

type FindVisiblePostsArgs = {
  where: Prisma.PostWhereInput
  cursor?: Cursor
  limit: number
}

const postInclude = {
  author: { select: { id: true, username: true } },
  _count: {
    select: {
      likes: true,
      comments: { where: { deletedAt: null } },
    },
  },
} satisfies Prisma.PostInclude

const cursorWhere = (cursor: Cursor): Prisma.PostWhereInput => ({
  OR: [
    { createdAt: { lt: cursor.createdAt } },
    { createdAt: cursor.createdAt, id: { lt: cursor.id } },
  ],
})

const findVisiblePosts = (args: FindVisiblePostsArgs) =>
  prisma.post.findMany({
    where: args.cursor ? { AND: [args.where, cursorWhere(args.cursor)] } : args.where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: args.limit + 1,
    include: postInclude,
  })

const findVisiblePostById = (id: string) =>
  prisma.post.findFirst({
    where: { id, deletedAt: null },
    include: postInclude,
  })

const findPostByIdIncludingDeleted = (id: string) =>
  prisma.post.findUnique({
    where: { id },
    select: { id: true, authorId: true, deletedAt: true },
  })

const findLikedPostIds = async (userId: string, postIds: string[]): Promise<Set<string>> => {
  if (postIds.length === 0) return new Set()

  const likes = await prisma.postLike.findMany({
    where: { userId, postId: { in: postIds } },
    select: { postId: true },
  })

  return new Set(likes.map((like) => like.postId))
}

const isPostLikedBy = async (userId: string, postId: string): Promise<boolean> => {
  const like = await prisma.postLike.findUnique({
    where: { userId_postId: { userId, postId } },
    select: { id: true },
  })

  return like !== null
}

const assertCanManage = (authorId: string, user: AuthUser): void => {
  if (authorId !== user.id && user.role !== 'ADMIN') {
    throw new ForbiddenError('You can only manage your own posts')
  }
}

export const listPosts = async (query: ListPostsQuery, viewer: Viewer) => {
  let cursor: Cursor | undefined

  if (query.cursor) {
    const decoded = decodeCursor(query.cursor)

    if (!decoded) {
      throw new ValidationError([{ field: 'cursor', message: 'Invalid cursor' }])
    }

    cursor = decoded
  }

  const where: Prisma.PostWhereInput = { deletedAt: null }

  if (query.authorId) where.authorId = query.authorId
  if (query.q) where.title = { contains: query.q, mode: 'insensitive' }

  const rows = await findVisiblePosts({
    where,
    cursor,
    limit: query.limit,
  })

  const page = buildPage(rows, query.limit)
  const likedPostIds = viewer
    ? await findLikedPostIds(
        viewer.id,
        page.items.map((post) => post.id),
      )
    : new Set<string>()

  return { ...page, likedPostIds }
}

export const getPost = async (id: string, viewer: Viewer) => {
  const post = await findVisiblePostById(id)

  if (!post) {
    throw new NotFoundError('Post not found')
  }

  const likedByMe = viewer ? await isPostLikedBy(viewer.id, post.id) : false

  return { post, likedByMe }
}

export const createPost = async (input: CreatePostInput, user: AuthUser) => {
  const post = await prisma.post.create({
    data: {
      title: input.title,
      content: input.content,
      authorId: user.id,
    },
    include: postInclude,
  })

  return { post, likedByMe: false }
}

export const updatePost = async (id: string, input: UpdatePostInput, user: AuthUser) => {
  const existing = await findPostByIdIncludingDeleted(id)

  if (!existing || existing.deletedAt) {
    throw new NotFoundError('Post not found')
  }

  assertCanManage(existing.authorId, user)

  const data: { title?: string; content?: string } = {}
  if (input.title !== undefined) data.title = input.title
  if (input.content !== undefined) data.content = input.content

  const post = await prisma.post.update({
    where: { id },
    data,
    include: postInclude,
  })
  const likedByMe = await isPostLikedBy(user.id, id)

  return { post, likedByMe }
}

export const deletePost = async (id: string, user: AuthUser) => {
  const existing = await findPostByIdIncludingDeleted(id)

  if (!existing) {
    throw new NotFoundError('Post not found')
  }

  // Ownership is checked before idempotency: a non-owner never gets a 204.
  assertCanManage(existing.authorId, user)

  if (existing.deletedAt) return

  await prisma.post.update({
    where: { id },
    data: { deletedAt: new Date() },
  })
}
