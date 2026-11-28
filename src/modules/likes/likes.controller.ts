import type { Request, RequestHandler } from 'express'
import { UnauthorizedError } from '../../lib/errors.ts'
import * as likesService from './likes.service.ts'
import type { CommentLikeParams, PostLikeParams } from './likes.schemas.ts'

const currentUserId = (req: Request): string => {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required')
  }

  return req.user.id
}

export const likePost: RequestHandler = async (req, res) => {
  const userId = currentUserId(req)
  const { id } = res.locals.validated.params as PostLikeParams
  const result = await likesService.likePost(id, userId)

  res.status(200).json({ data: result })
}

export const unlikePost: RequestHandler = async (req, res) => {
  const userId = currentUserId(req)
  const { id } = res.locals.validated.params as PostLikeParams
  const result = await likesService.unlikePost(id, userId)

  res.status(200).json({ data: result })
}

export const likeComment: RequestHandler = async (req, res) => {
  const userId = currentUserId(req)
  const { id } = res.locals.validated.params as CommentLikeParams
  const result = await likesService.likeComment(id, userId)

  res.status(200).json({ data: result })
}

export const unlikeComment: RequestHandler = async (req, res) => {
  const userId = currentUserId(req)
  const { id } = res.locals.validated.params as CommentLikeParams
  const result = await likesService.unlikeComment(id, userId)

  res.status(200).json({ data: result })
}
