import { Router } from 'express'
import { authenticate } from '../../middlewares/authenticate.ts'
import { validate } from '../../middlewares/validate.ts'
import * as likesController from './likes.controller.ts'
import { commentLikeParamsSchema, postLikeParamsSchema } from './likes.schemas.ts'

const postLikesRouter = Router()

postLikesRouter.put(
  '/:id/like',
  authenticate,
  validate({ params: postLikeParamsSchema }),
  likesController.likePost,
)

postLikesRouter.delete(
  '/:id/like',
  authenticate,
  validate({ params: postLikeParamsSchema }),
  likesController.unlikePost,
)

const commentLikesRouter = Router()

commentLikesRouter.put(
  '/:id/like',
  authenticate,
  validate({ params: commentLikeParamsSchema }),
  likesController.likeComment,
)

commentLikesRouter.delete(
  '/:id/like',
  authenticate,
  validate({ params: commentLikeParamsSchema }),
  likesController.unlikeComment,
)

export { commentLikesRouter, postLikesRouter }
