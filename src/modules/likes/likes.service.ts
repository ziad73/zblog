import { Prisma } from '../../../generated/prisma/client.ts'
import { prisma } from '../../config/prisma.ts'
import type { LikeStateDto } from '../../lib/dto.ts'
import { NotFoundError } from '../../lib/errors.ts'

const isUniqueConstraintError = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'

const assertPostLikeable = async (postId: string): Promise<void> => {
  const post = await prisma.post.findFirst({
    where: { id: postId, deletedAt: null },
    select: { id: true },
  })

  if (!post) {
    throw new NotFoundError('Post not found')
  }
}

const assertCommentLikeable = async (commentId: string): Promise<void> => {
  const comment = await prisma.comment.findFirst({
    where: { id: commentId, deletedAt: null, post: { deletedAt: null } },
    select: { id: true },
  })

  if (!comment) {
    throw new NotFoundError('Comment not found')
  }
}

const countPostLikes = (postId: string): Promise<number> =>
  prisma.postLike.count({ where: { postId } })

const countCommentLikes = (commentId: string): Promise<number> =>
  prisma.commentLike.count({ where: { commentId } })

export const likePost = async (postId: string, userId: string): Promise<LikeStateDto> => {
  await assertPostLikeable(postId)

  try {
    await prisma.postLike.create({ data: { userId, postId } })
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error
  }

  return { liked: true, likeCount: await countPostLikes(postId) }
}

export const unlikePost = async (postId: string, userId: string): Promise<LikeStateDto> => {
  await assertPostLikeable(postId)
  await prisma.postLike.deleteMany({ where: { userId, postId } })

  return { liked: false, likeCount: await countPostLikes(postId) }
}

export const likeComment = async (commentId: string, userId: string): Promise<LikeStateDto> => {
  await assertCommentLikeable(commentId)

  try {
    await prisma.commentLike.create({ data: { userId, commentId } })
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error
  }

  return { liked: true, likeCount: await countCommentLikes(commentId) }
}

export const unlikeComment = async (commentId: string, userId: string): Promise<LikeStateDto> => {
  await assertCommentLikeable(commentId)
  await prisma.commentLike.deleteMany({ where: { userId, commentId } })

  return { liked: false, likeCount: await countCommentLikes(commentId) }
}
