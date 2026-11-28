import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { app } from '../src/app.ts'

const postPaths = ['/api/v1/posts', '/api/v1/posts/{id}']

const commentPaths = ['/api/v1/posts/{postId}/comments', '/api/v1/comments/{id}']

const likePaths = ['/api/v1/posts/{id}/like', '/api/v1/comments/{id}/like']

const authPaths = [
  '/api/v1/auth/register',
  '/api/v1/auth/login',
  '/api/v1/auth/refresh',
  '/api/v1/auth/logout',
  '/api/v1/auth/me',
]

describe('OpenAPI document', () => {
  it('serves a valid OpenAPI 3.1 document covering posts, comments, and auth', async () => {
    const response = await request(app).get('/openapi.json')

    expect(response.status).toBe(200)
    expect(response.body.openapi).toBe('3.1.0')
    expect(response.body.info.title).toBe('zBlog API')

    for (const path of [...postPaths, ...commentPaths, ...likePaths, ...authPaths]) {
      expect(response.body.paths).toHaveProperty(path)
    }

    const postOperations = response.body.paths['/api/v1/posts']
    expect(Object.keys(postOperations).sort()).toEqual(['get', 'post'])

    const detailOperations = response.body.paths['/api/v1/posts/{id}']
    expect(Object.keys(detailOperations).sort()).toEqual(['delete', 'get', 'patch'])

    const postCommentsOperations = response.body.paths['/api/v1/posts/{postId}/comments']
    expect(Object.keys(postCommentsOperations).sort()).toEqual(['get', 'post'])

    const commentOperations = response.body.paths['/api/v1/comments/{id}']
    expect(Object.keys(commentOperations).sort()).toEqual(['delete', 'get', 'patch'])

    const postLikeOperations = response.body.paths['/api/v1/posts/{id}/like']
    expect(Object.keys(postLikeOperations).sort()).toEqual(['delete', 'put'])

    const commentLikeOperations = response.body.paths['/api/v1/comments/{id}/like']
    expect(Object.keys(commentLikeOperations).sort()).toEqual(['delete', 'put'])

    expect(response.body.components.securitySchemes.bearerAuth).toMatchObject({
      type: 'http',
      scheme: 'bearer',
    })
    expect(response.body.components.securitySchemes.refreshCookie).toMatchObject({
      type: 'apiKey',
      in: 'cookie',
      name: 'zblog_rt',
    })
  })

  it('documents post and comment schemas and pagination', async () => {
    const response = await request(app).get('/openapi.json')
    const schemas = response.body.components.schemas

    expect(schemas.PostSummary).toBeDefined()
    expect(schemas.Post).toBeDefined()
    expect(schemas.PaginationMeta).toBeDefined()
    expect(schemas.CreatePostInput).toBeDefined()
    expect(schemas.UpdatePostInput).toBeDefined()
    expect(schemas.Comment).toBeDefined()
    expect(schemas.CommentCollection).toBeDefined()
    expect(schemas.CommentResponse).toBeDefined()
    expect(schemas.CreateCommentInput).toBeDefined()
    expect(schemas.UpdateCommentInput).toBeDefined()
    expect(schemas.LikeState).toBeDefined()
    expect(schemas.LikeResponse).toBeDefined()

    const listResponse = response.body.paths['/api/v1/posts'].get.responses['200']
    expect(listResponse.content['application/json'].schema).toBeDefined()

    const commentListResponse =
      response.body.paths['/api/v1/posts/{postId}/comments'].get.responses['200']
    expect(commentListResponse.content['application/json'].schema).toBeDefined()
  })
})

describe('Scalar docs UI', () => {
  it('serves the docs page and loads the OpenAPI URL', async () => {
    const response = await request(app).get('/docs')

    expect(response.status).toBe(200)
    expect(response.headers['content-type']).toContain('text/html')
    expect(response.text).toContain('/openapi.json')
  })

  it('relaxes CSP only for the docs page', async () => {
    const docs = await request(app).get('/docs')
    expect(docs.headers['content-security-policy']).toContain('https://cdn.jsdelivr.net')

    const health = await request(app).get('/healthz')
    expect(health.headers['content-security-policy']).toContain("default-src 'self'")
    expect(health.headers['content-security-policy']).not.toContain('cdn.jsdelivr.net')
  })
})
