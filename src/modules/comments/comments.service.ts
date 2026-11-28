import type { Prisma } from '../../../generated/prisma/client.ts'
import { prisma } from '../../config/prisma.ts'
import {
  ForbiddenError,
  InvalidParentCommentError,
  NotFoundError,
  ParentCommentDeletedError,
  ValidationError,
} from '../../lib/errors.ts'
import { buildPage, decodeCursor, type Cursor } from '../../lib/pagination.ts'
import type { AuthUser } from '../auth/auth.tokens.ts'
import type {
  CreateCommentInput,
  ListCommentsQuery,
  UpdateCommentInput,
} from './comments.schemas.ts'

type Viewer = AuthUser | undefined

type FindCommentsArgs = {
  postId: string
  cursor?: Cursor
  limit: number
}

const commentInclude = {
  author: { select: { id: true, username: true } },
  _count: { select: { likes: true } },
} satisfies Prisma.CommentInclude

const cursorWhere = (cursor: Cursor): Prisma.CommentWhereInput => ({
  OR: [
    { createdAt: { gt: cursor.createdAt } },
    { createdAt: cursor.createdAt, id: { gt: cursor.id } },
  ],
})

const findVisiblePostId = (postId: string) =>
  prisma.post.findFirst({
    where: { id: postId, deletedAt: null },
    select: { id: true },
  })

const findCommentsByPost = (args: FindCommentsArgs) =>
  prisma.comment.findMany({
    where: args.cursor
      ? { AND: [{ postId: args.postId }, cursorWhere(args.cursor)] }
      : { postId: args.postId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: args.limit + 1,
    include: commentInclude,
  })

const findVisibleCommentById = (id: string) =>
  prisma.comment.findFirst({
    where: { id, deletedAt: null, post: { deletedAt: null } },
    include: commentInclude,
  })

const findCommentByIdIncludingDeleted = (id: string) =>
  prisma.comment.findUnique({
    where: { id },
    select: {
      id: true,
      authorId: true,
      deletedAt: true,
      post: { select: { deletedAt: true } },
    },
  })

const findParentComment = (parentId: string) =>
  prisma.comment.findUnique({
    where: { id: parentId },
    select: { id: true, postId: true, deletedAt: true },
  })

const findLikedCommentIds = async (userId: string, commentIds: string[]): Promise<Set<string>> => {
  if (commentIds.length === 0) return new Set()

  const likes = await prisma.commentLike.findMany({
    where: { userId, commentId: { in: commentIds } },
    select: { commentId: true },
  })

  return new Set(likes.map((like) => like.commentId))
}

const isCommentLikedBy = async (userId: string, commentId: string): Promise<boolean> => {
  const like = await prisma.commentLike.findUnique({
    where: { userId_commentId: { userId, commentId } },
    select: { id: true },
  })

  return like !== null
}

const assertCanManage = (authorId: string, user: AuthUser): void => {
  if (authorId !== user.id && user.role !== 'ADMIN') {
    throw new ForbiddenError('You can only manage your own comments')
  }
}

const assertPostVisible = async (postId: string): Promise<void> => {
  const post = await findVisiblePostId(postId)

  if (!post) {
    throw new NotFoundError('Post not found')
  }
}

export const listComments = async (postId: string, query: ListCommentsQuery, viewer: Viewer) => {
  await assertPostVisible(postId)

  let cursor: Cursor | undefined

  if (query.cursor) {
    const decoded = decodeCursor(query.cursor)

    if (!decoded) {
      throw new ValidationError([{ field: 'cursor', message: 'Invalid cursor' }])
    }

    cursor = decoded
  }

  const rows = await findCommentsByPost({
    postId,
    cursor,
    limit: query.limit,
  })

  const page = buildPage(rows, query.limit)
  const visibleIds = page.items
    .filter((comment) => comment.deletedAt === null)
    .map((comment) => comment.id)
  const likedCommentIds = viewer
    ? await findLikedCommentIds(viewer.id, visibleIds)
    : new Set<string>()

  return { ...page, likedCommentIds }
}

export const getComment = async (id: string, viewer: Viewer) => {
  const comment = await findVisibleCommentById(id)

  if (!comment) {
    throw new NotFoundError('Comment not found')
  }

  const likedByMe = viewer ? await isCommentLikedBy(viewer.id, comment.id) : false

  return { comment, likedByMe }
}

export const createComment = async (postId: string, input: CreateCommentInput, user: AuthUser) => {
  await assertPostVisible(postId)

  const parentId = input.parentId ?? undefined

  if (parentId) {
    const parent = await findParentComment(parentId)

    if (!parent || parent.postId !== postId) {
      throw new InvalidParentCommentError()
    }

    if (parent.deletedAt) {
      throw new ParentCommentDeletedError()
    }
  }

  const comment = await prisma.comment.create({
    data: {
      postId,
      authorId: user.id,
      content: input.content,
      parentId: parentId ?? null,
    },
    include: commentInclude,
  })

  return { comment, likedByMe: false }
}

export const updateComment = async (id: string, input: UpdateCommentInput, user: AuthUser) => {
  const existing = await findCommentByIdIncludingDeleted(id)

  if (!existing || existing.deletedAt || existing.post.deletedAt) {
    throw new NotFoundError('Comment not found')
  }

  assertCanManage(existing.authorId, user)

  const comment = await prisma.comment.update({
    where: { id },
    data: { content: input.content },
    include: commentInclude,
  })
  const likedByMe = await isCommentLikedBy(user.id, id)

  return { comment, likedByMe }
}

export const deleteComment = async (id: string, user: AuthUser) => {
  const existing = await findCommentByIdIncludingDeleted(id)

  if (!existing || existing.post.deletedAt) {
    throw new NotFoundError('Comment not found')
  }

  // Ownership is checked before idempotency: a non-owner never gets a 204.
  assertCanManage(existing.authorId, user)

  if (existing.deletedAt) return

  await prisma.comment.update({
    where: { id },
    data: { deletedAt: new Date() },
  })
}
