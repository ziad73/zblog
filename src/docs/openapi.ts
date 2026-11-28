import 'zod-openapi'
import { createDocument } from 'zod-openapi'
import { z } from 'zod'
import {
  commentSchema,
  likeStateSchema,
  postSchema,
  postSummarySchema,
  userDtoSchema,
} from '../lib/dto.ts'
import { loginSchema, registerSchema } from '../modules/auth/auth.schemas.ts'
import {
  commentParamsSchema,
  createCommentSchema,
  listCommentsQuerySchema,
  postCommentsParamsSchema,
  updateCommentSchema,
} from '../modules/comments/comments.schemas.ts'
import {
  commentLikeParamsSchema,
  postLikeParamsSchema,
} from '../modules/likes/likes.schemas.ts'
import {
  createPostSchema,
  listPostsQuerySchema,
  postIdParamsSchema,
  updatePostSchema,
} from '../modules/posts/posts.schemas.ts'

const errorDetailSchema = z
  .object({
    field: z.string(),
    message: z.string(),
  })
  .meta({ id: 'ErrorDetail' })

const errorSchema = z
  .object({
    code: z.string(),
    message: z.string(),
    details: z.array(errorDetailSchema).optional(),
    requestId: z.string(),
  })
  .meta({ id: 'Error' })

const errorResponseSchema = z
  .object({ error: errorSchema })
  .meta({ id: 'ErrorResponse' })

const paginationMetaSchema = z
  .object({
    limit: z.number().int(),
    nextCursor: z.string().nullable(),
    hasMore: z.boolean(),
  })
  .meta({ id: 'PaginationMeta' })

const postCollectionSchema = z
  .object({
    data: z.array(postSummarySchema),
    meta: paginationMetaSchema,
  })
  .meta({ id: 'PostCollection' })

const postResponseSchema = z
  .object({ data: postSchema })
  .meta({ id: 'PostResponse' })

const commentCollectionSchema = z
  .object({
    data: z.array(commentSchema),
    meta: paginationMetaSchema,
  })
  .meta({ id: 'CommentCollection' })

const commentResponseSchema = z
  .object({ data: commentSchema })
  .meta({ id: 'CommentResponse' })

const likeResponseSchema = z
  .object({ data: likeStateSchema })
  .meta({ id: 'LikeResponse' })

const sessionSchema = z
  .object({
    user: userDtoSchema,
    accessToken: z.string(),
    tokenType: z.literal('Bearer'),
    expiresIn: z.number().int(),
  })
  .meta({ id: 'Session' })

const accessTokenSchema = z
  .object({
    accessToken: z.string(),
    tokenType: z.literal('Bearer'),
    expiresIn: z.number().int(),
  })
  .meta({ id: 'AccessToken' })

const sessionResponseSchema = z
  .object({ data: sessionSchema })
  .meta({ id: 'SessionResponse' })

const accessTokenResponseSchema = z
  .object({ data: accessTokenSchema })
  .meta({ id: 'AccessTokenResponse' })

const userResponseSchema = z
  .object({ data: z.object({ user: userDtoSchema }) })
  .meta({ id: 'UserResponse' })

const errorResponse = (description: string) => ({
  description,
  content: {
    'application/json': { schema: errorResponseSchema },
  },
})

const locationHeader = z.object({
  Location: z.string().meta({ description: 'URL of the created resource' }),
})

const security: Record<string, string[]> = {
  bearerAuth: [],
}

const optionalSecurity: Record<string, string[]>[] = [{}, security]

export const openApiDocument = createDocument({
  openapi: '3.1.0',
  info: {
    title: 'zBlog API',
    version: '1.0.0',
    description:
      'REST API for zBlog. Authentication uses a short-lived Bearer access token and a rotating HttpOnly refresh cookie.',
  },
  servers: [{ url: '/', description: 'Current server' }],
  tags: [
    { name: 'Auth', description: 'Registration, login, token rotation, and profile' },
    { name: 'Posts', description: 'Blog posts, search, and cursor pagination' },
    {
      name: 'Comments',
      description: 'Threaded comments and soft-deleted placeholders',
    },
    { name: 'Likes', description: 'Idempotent likes and unlikes' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Access token from register, login, or refresh.',
      },
      refreshCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'zblog_rt',
        description: 'HttpOnly rotating refresh cookie (Path=/api/v1/auth).',
      },
    },
  },
  paths: {
    '/api/v1/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a user',
        operationId: 'register',
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: registerSchema },
          },
        },
        responses: {
          '201': {
            description: 'Account created; refresh cookie set',
            headers: locationHeader,
            content: {
              'application/json': { schema: sessionResponseSchema },
            },
          },
          '409': errorResponse('Email or username already taken'),
          '415': errorResponse('Content-Type must be application/json'),
          '422': errorResponse('Request validation failed'),
          '429': errorResponse('Rate limit exceeded'),
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Log in',
        operationId: 'login',
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: loginSchema },
          },
        },
        responses: {
          '200': {
            description: 'Authenticated; refresh cookie set',
            content: {
              'application/json': { schema: sessionResponseSchema },
            },
          },
          '401': errorResponse('Invalid credentials'),
          '415': errorResponse('Content-Type must be application/json'),
          '422': errorResponse('Request validation failed'),
          '429': errorResponse('Rate limit exceeded'),
        },
      },
    },
    '/api/v1/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate the refresh token',
        operationId: 'refresh',
        security: [{ refreshCookie: [] }],
        responses: {
          '200': {
            description: 'New access token; refresh cookie rotated',
            content: {
              'application/json': { schema: accessTokenResponseSchema },
            },
          },
          '401': errorResponse('Refresh token missing, expired, or reused'),
          '403': errorResponse('Origin not allowed'),
          '429': errorResponse('Rate limit exceeded'),
        },
      },
    },
    '/api/v1/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Log out',
        operationId: 'logout',
        security: [{ refreshCookie: [] }],
        responses: {
          '204': { description: 'Refresh token revoked and cookie cleared' },
          '403': errorResponse('Origin not allowed'),
        },
      },
    },
    '/api/v1/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get the current user',
        operationId: 'getMe',
        security: [security],
        responses: {
          '200': {
            description: 'Current user',
            content: {
              'application/json': { schema: userResponseSchema },
            },
          },
          '401': errorResponse('Missing or invalid access token'),
        },
      },
    },
    '/api/v1/posts/{postId}/comments': {
      get: {
        tags: ['Comments'],
        summary: 'List comments on a post',
        operationId: 'listComments',
        security: optionalSecurity,
        requestParams: { path: postCommentsParamsSchema, query: listCommentsQuerySchema },
        responses: {
          '200': {
            description: 'Flat page of comments; deleted comments are placeholders',
            content: {
              'application/json': { schema: commentCollectionSchema },
            },
          },
          '404': errorResponse('Post not found'),
          '422': errorResponse('Invalid post id, cursor, or limit'),
        },
      },
      post: {
        tags: ['Comments'],
        summary: 'Create a comment or reply',
        operationId: 'createComment',
        security: [security],
        requestParams: { path: postCommentsParamsSchema },
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: createCommentSchema },
          },
        },
        responses: {
          '201': {
            description: 'Comment created',
            headers: locationHeader,
            content: {
              'application/json': { schema: commentResponseSchema },
            },
          },
          '401': errorResponse('Missing or invalid access token'),
          '404': errorResponse('Post not found'),
          '415': errorResponse('Content-Type must be application/json'),
          '422': errorResponse(
            'Validation failed, INVALID_PARENT_COMMENT, or PARENT_COMMENT_DELETED',
          ),
        },
      },
    },
    '/api/v1/comments/{id}': {
      get: {
        tags: ['Comments'],
        summary: 'Get a comment',
        operationId: 'getComment',
        security: optionalSecurity,
        requestParams: { path: commentParamsSchema },
        responses: {
          '200': {
            description: 'Comment',
            content: {
              'application/json': { schema: commentResponseSchema },
            },
          },
          '404': errorResponse('Comment or parent post not found'),
          '422': errorResponse('Comment id must be a UUID'),
        },
      },
      patch: {
        tags: ['Comments'],
        summary: 'Update a comment',
        operationId: 'updateComment',
        security: [security],
        requestParams: { path: commentParamsSchema },
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: updateCommentSchema },
          },
        },
        responses: {
          '200': {
            description: 'Updated comment',
            content: {
              'application/json': { schema: commentResponseSchema },
            },
          },
          '401': errorResponse('Missing or invalid access token'),
          '403': errorResponse('Caller is neither the author nor an ADMIN'),
          '404': errorResponse('Comment or parent post not found'),
          '415': errorResponse('Content-Type must be application/json'),
          '422': errorResponse('Request validation failed'),
        },
      },
      delete: {
        tags: ['Comments'],
        summary: 'Soft-delete a comment',
        operationId: 'deleteComment',
        security: [security],
        requestParams: { path: commentParamsSchema },
        responses: {
          '204': { description: 'Comment soft-deleted (or already deleted)' },
          '401': errorResponse('Missing or invalid access token'),
          '403': errorResponse('Caller is neither the author nor an ADMIN'),
          '404': errorResponse('Comment or parent post not found'),
          '422': errorResponse('Comment id must be a UUID'),
        },
      },
    },
    '/api/v1/posts/{id}/like': {
      put: {
        tags: ['Likes'],
        summary: 'Like a post',
        operationId: 'likePost',
        security: [security],
        requestParams: { path: postLikeParamsSchema },
        responses: {
          '200': {
            description: 'Post liked (idempotent)',
            content: {
              'application/json': { schema: likeResponseSchema },
            },
          },
          '401': errorResponse('Missing or invalid access token'),
          '404': errorResponse('Post not found'),
          '422': errorResponse('Post id must be a UUID'),
        },
      },
      delete: {
        tags: ['Likes'],
        summary: 'Unlike a post',
        operationId: 'unlikePost',
        security: [security],
        requestParams: { path: postLikeParamsSchema },
        responses: {
          '200': {
            description: 'Post unliked (idempotent)',
            content: {
              'application/json': { schema: likeResponseSchema },
            },
          },
          '401': errorResponse('Missing or invalid access token'),
          '404': errorResponse('Post not found'),
          '422': errorResponse('Post id must be a UUID'),
        },
      },
    },
    '/api/v1/comments/{id}/like': {
      put: {
        tags: ['Likes'],
        summary: 'Like a comment',
        operationId: 'likeComment',
        security: [security],
        requestParams: { path: commentLikeParamsSchema },
        responses: {
          '200': {
            description: 'Comment liked (idempotent)',
            content: {
              'application/json': { schema: likeResponseSchema },
            },
          },
          '401': errorResponse('Missing or invalid access token'),
          '404': errorResponse('Comment or parent post not found'),
          '422': errorResponse('Comment id must be a UUID'),
        },
      },
      delete: {
        tags: ['Likes'],
        summary: 'Unlike a comment',
        operationId: 'unlikeComment',
        security: [security],
        requestParams: { path: commentLikeParamsSchema },
        responses: {
          '200': {
            description: 'Comment unliked (idempotent)',
            content: {
              'application/json': { schema: likeResponseSchema },
            },
          },
          '401': errorResponse('Missing or invalid access token'),
          '404': errorResponse('Comment or parent post not found'),
          '422': errorResponse('Comment id must be a UUID'),
        },
      },
    },
    '/api/v1/posts': {
      get: {
        tags: ['Posts'],
        summary: 'List visible posts',
        operationId: 'listPosts',
        security: optionalSecurity,
        requestParams: { query: listPostsQuerySchema },
        responses: {
          '200': {
            description: 'Page of post summaries',
            content: {
              'application/json': { schema: postCollectionSchema },
            },
          },
          '422': errorResponse('Invalid cursor, limit, authorId, or query'),
        },
      },
      post: {
        tags: ['Posts'],
        summary: 'Create a post',
        operationId: 'createPost',
        security: [security],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: createPostSchema },
          },
        },
        responses: {
          '201': {
            description: 'Post created',
            headers: locationHeader,
            content: {
              'application/json': { schema: postResponseSchema },
            },
          },
          '401': errorResponse('Missing or invalid access token'),
          '403': errorResponse('AUTHOR or ADMIN role required'),
          '415': errorResponse('Content-Type must be application/json'),
          '422': errorResponse('Request validation failed'),
        },
      },
    },
    '/api/v1/posts/{id}': {
      get: {
        tags: ['Posts'],
        summary: 'Get a post',
        operationId: 'getPost',
        security: optionalSecurity,
        requestParams: { path: postIdParamsSchema },
        responses: {
          '200': {
            description: 'Full post',
            content: {
              'application/json': { schema: postResponseSchema },
            },
          },
          '404': errorResponse('Post not found'),
          '422': errorResponse('Post id must be a UUID'),
        },
      },
      patch: {
        tags: ['Posts'],
        summary: 'Update a post',
        operationId: 'updatePost',
        security: [security],
        requestParams: { path: postIdParamsSchema },
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: updatePostSchema },
          },
        },
        responses: {
          '200': {
            description: 'Updated post',
            content: {
              'application/json': { schema: postResponseSchema },
            },
          },
          '401': errorResponse('Missing or invalid access token'),
          '403': errorResponse('Caller is neither the author nor an ADMIN'),
          '404': errorResponse('Post not found'),
          '415': errorResponse('Content-Type must be application/json'),
          '422': errorResponse('Request validation failed'),
        },
      },
      delete: {
        tags: ['Posts'],
        summary: 'Soft-delete a post',
        operationId: 'deletePost',
        security: [security],
        requestParams: { path: postIdParamsSchema },
        responses: {
          '204': { description: 'Post soft-deleted (or already deleted)' },
          '401': errorResponse('Missing or invalid access token'),
          '403': errorResponse('Caller is neither the author nor an ADMIN'),
          '404': errorResponse('Post not found'),
          '422': errorResponse('Post id must be a UUID'),
        },
      },
    },
  },
})
