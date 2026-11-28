import { Router } from 'express'
import { authenticate } from '../../middlewares/authenticate.ts'
import { requireRole } from '../../middlewares/authorize.ts'
import { optionalAuthenticate } from '../../middlewares/optionalAuthenticate.ts'
import { requireJson } from '../../middlewares/requireJson.ts'
import { validate } from '../../middlewares/validate.ts'
import * as postsController from './posts.controller.ts'
import {
  createPostSchema,
  listPostsQuerySchema,
  postIdParamsSchema,
  updatePostSchema,
} from './posts.schemas.ts'

const postsRouter = Router()

postsRouter.get(
  '/',
  optionalAuthenticate,
  validate({ query: listPostsQuerySchema }),
  postsController.list,
)

postsRouter.get(
  '/:id',
  optionalAuthenticate,
  validate({ params: postIdParamsSchema }),
  postsController.detail,
)

postsRouter.post(
  '/',
  authenticate,
  requireRole('AUTHOR', 'ADMIN'),
  requireJson,
  validate({ body: createPostSchema }),
  postsController.create,
)

postsRouter.patch(
  '/:id',
  authenticate,
  requireJson,
  validate({ params: postIdParamsSchema, body: updatePostSchema }),
  postsController.update,
)

postsRouter.delete(
  '/:id',
  authenticate,
  validate({ params: postIdParamsSchema }),
  postsController.remove,
)

export { postsRouter }
