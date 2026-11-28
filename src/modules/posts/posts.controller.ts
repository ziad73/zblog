import type { RequestHandler } from 'express'
import { toPost, toPostSummary } from '../../lib/dto.ts'
import { UnauthorizedError } from '../../lib/errors.ts'
import * as postsService from './posts.service.ts'
import type {
  CreatePostInput,
  ListPostsQuery,
  PostIdParams,
  UpdatePostInput,
} from './posts.schemas.ts'

export const list: RequestHandler = async (req, res) => {
  const query = res.locals.validatedQuery as ListPostsQuery
  const result = await postsService.listPosts(query, req.user)

  res.status(200).json({
    data: result.items.map((post) =>
      toPostSummary({
        ...post,
        likedByMe: result.likedPostIds.has(post.id),
      }),
    ),
    meta: result.meta,
  })
}

export const detail: RequestHandler = async (req, res) => {
  const { id } = res.locals.validated.params as PostIdParams
  const { post, likedByMe } = await postsService.getPost(id, req.user)

  res.status(200).json({ data: toPost({ ...post, likedByMe }) })
}

export const create: RequestHandler = async (req, res) => {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required')
  }

  const input = res.locals.validated.body as CreatePostInput
  const { post } = await postsService.createPost(input, req.user)

  res
    .location(`/api/v1/posts/${post.id}`)
    .status(201)
    .json({ data: toPost({ ...post, likedByMe: false }) })
}

export const update: RequestHandler = async (req, res) => {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required')
  }

  const { id } = res.locals.validated.params as PostIdParams
  const input = res.locals.validated.body as UpdatePostInput
  const { post, likedByMe } = await postsService.updatePost(id, input, req.user)

  res.status(200).json({ data: toPost({ ...post, likedByMe }) })
}

export const remove: RequestHandler = async (req, res) => {
  if (!req.user) {
    throw new UnauthorizedError('Authentication required')
  }

  const { id } = res.locals.validated.params as PostIdParams
  await postsService.deletePost(id, req.user)

  res.status(204).send()
}
