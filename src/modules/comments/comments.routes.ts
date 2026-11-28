import { Router } from 'express'
import { authenticate } from '../../middlewares/authenticate.ts'
import { optionalAuthenticate } from '../../middlewares/optionalAuthenticate.ts'
import { requireJson } from '../../middlewares/requireJson.ts'
import { validate } from '../../middlewares/validate.ts'
import * as commentsController from './comments.controller.ts'
import {
  commentParamsSchema,
  createCommentSchema,
  listCommentsQuerySchema,
  postCommentsParamsSchema,
  updateCommentSchema,
} from './comments.schemas.ts'

const postCommentsRouter = Router({ mergeParams: true })

postCommentsRouter.get(
  '/',
  optionalAuthenticate,
  validate({ params: postCommentsParamsSchema, query: listCommentsQuerySchema }),
  commentsController.list,
)

postCommentsRouter.post(
  '/',
  authenticate,
  requireJson,
  validate({ params: postCommentsParamsSchema, body: createCommentSchema }),
  commentsController.create,
)

const commentsRouter = Router()

commentsRouter.get(
  '/:id',
  optionalAuthenticate,
  validate({ params: commentParamsSchema }),
  commentsController.detail,
)

commentsRouter.patch(
  '/:id',
  authenticate,
  requireJson,
  validate({ params: commentParamsSchema, body: updateCommentSchema }),
  commentsController.update,
)

commentsRouter.delete(
  '/:id',
  authenticate,
  validate({ params: commentParamsSchema }),
  commentsController.remove,
)

export { commentsRouter, postCommentsRouter }
