import type { RequestHandler } from 'express'
import { toCommentDto } from '../../lib/dto.ts'
import { UnauthorizedError } from '../../lib/errors.ts'
import * as commentsService from './comments.service.ts'
import type {
  CommentParams,
  CreateCommentInput,
  ListCommentsQuery,
  PostCommentsParams,
  UpdateCommentInput,
} from './comments.schemas.ts'

export const list: RequestHandler = async (req, res) => {
  const { postId } = res.locals.validated.params as PostCommentsParams
  const query = res.locals.validatedQuery as ListCommentsQuery
  const result = await commentsService.listComments(postId, query, req.user)

  res.status(200).json({
    data: result.items.map((comment) =>
      toCommentDto({
        ...comment,
        likedByMe: result.likedCommentIds.has(comment.id),
      }),
    ),
    meta: result.meta,
  })
}

export const detail: RequestHandler = async (req, res) => {
  const { id } = res.locals.validated.params as CommentParams
  const { comment, likedByMe } = await commentsService.getComment(id, req.user)

  res.status(200).json({ data: toCommentDto({ ...comment, likedByMe }) })
}

export const create: RequestHandler = async (req, res) => {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required')
  }

  const { postId } = res.locals.validated.params as PostCommentsParams
  const input = res.locals.validated.body as CreateCommentInput
  const { comment } = await commentsService.createComment(postId, input, req.user)

  res
    .location(`/api/v1/comments/${comment.id}`)
    .status(201)
    .json({ data: toCommentDto({ ...comment, likedByMe: false }) })
}

export const update: RequestHandler = async (req, res) => {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required')
  }

  const { id } = res.locals.validated.params as CommentParams
  const input = res.locals.validated.body as UpdateCommentInput
  const { comment, likedByMe } = await commentsService.updateComment(id, input, req.user)

  res.status(200).json({ data: toCommentDto({ ...comment, likedByMe }) })
}

export const remove: RequestHandler = async (req, res) => {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required')
  }

  const { id } = res.locals.validated.params as CommentParams
  await commentsService.deleteComment(id, req.user)

  res.status(204).send()
}
