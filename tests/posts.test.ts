import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { app } from '../src/app.ts'
import {
  createActor,
  createCommentFixture,
  createPostFixture,
  likePost,
  type TestActor,
} from './helpers.ts'

const API = '/api/v1/posts'

const validBody = () => ({
  title: 'A valid title',
  content: 'A valid content',
})

const createPost = (actor: TestActor, body: Record<string, unknown> = validBody()) =>
  request(app).post(API).set('Authorization', actor.auth).send(body)

const getPost = (id: string, actor?: TestActor) => {
  const call = request(app).get(`${API}/${id}`)
  return actor ? call.set('Authorization', actor.auth) : call
}

describe('POST /api/v1/posts', () => {
  it('creates a post as AUTHOR and returns the full DTO', async () => {
    const author = await createActor('AUTHOR')
    const response = await createPost(author, {
      title: '  Hello world  ',
      content: '  Hello content  ',
    })

    expect(response.status).toBe(201)
    expect(response.headers.location).toBe(`${API}/${response.body.data.id}`)
    expect(response.body.data).toMatchObject({
      title: 'Hello world',
      content: 'Hello content',
      excerpt: 'Hello content',
      author: { id: author.id, username: author.username },
      likeCount: 0,
      commentCount: 0,
      likedByMe: false,
    })
    expect(response.body.data.id).toBeTypeOf('string')
    expect(new Date(response.body.data.createdAt).toISOString()).toBe(response.body.data.createdAt)
    expect(response.body.data).not.toHaveProperty('deletedAt')
    expect(response.body.data).not.toHaveProperty('authorId')
  })

  it('allows an ADMIN to create a post', async () => {
    const admin = await createActor('ADMIN')
    const response = await createPost(admin)

    expect(response.status).toBe(201)
    expect(response.body.data.author.id).toBe(admin.id)
  })

  it('rejects a USER with 403', async () => {
    const user = await createActor('USER')
    const response = await createPost(user)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('FORBIDDEN')
  })

  it('rejects anonymous requests with 401', async () => {
    const response = await request(app).post(API).send(validBody())

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('UNAUTHORIZED')
  })

  it('requires a JSON content type', async () => {
    const author = await createActor('AUTHOR')
    const response = await request(app)
      .post(API)
      .set('Authorization', author.auth)
      .type('text')
      .send('not json')

    expect(response.status).toBe(415)
    expect(response.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE')
  })

  it('validates title and content after trimming', async () => {
    const author = await createActor('AUTHOR')

    const shortTitle = await createPost(author, { title: 'ab', content: 'body' })
    expect(shortTitle.status).toBe(422)
    expect(shortTitle.body.error.details).toContainEqual({
      field: 'title',
      message: 'Title must be at least 3 characters',
    })

    const blankContent = await createPost(author, { title: 'Valid', content: '   ' })
    expect(blankContent.status).toBe(422)
    expect(blankContent.body.error.details).toContainEqual({
      field: 'content',
      message: 'Content is required',
    })
  })

  it('takes authorId from the token, never from the body', async () => {
    const author = await createActor('AUTHOR')
    const other = await createActor('AUTHOR')
    const response = await createPost(author, {
      ...validBody(),
      authorId: other.id,
    })

    expect(response.status).toBe(201)
    expect(response.body.data.author.id).toBe(author.id)
  })
})

describe('GET /api/v1/posts', () => {
  it('returns an empty page when no posts exist', async () => {
    const response = await request(app).get(API)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      data: [],
      meta: { limit: 20, nextCursor: null, hasMore: false },
    })
  })

  it('returns summaries with counts and no full content', async () => {
    const author = await createActor('AUTHOR')
    const firstViewer = await createActor('USER')
    const secondViewer = await createActor('USER')
    const content = 'x'.repeat(250)
    const post = await createPostFixture({
      authorId: author.id,
      title: 'Long post',
      content,
    })

    await likePost(firstViewer.id, post.id)
    await likePost(secondViewer.id, post.id)
    await createCommentFixture({ postId: post.id, authorId: firstViewer.id })
    await createCommentFixture({
      postId: post.id,
      authorId: secondViewer.id,
      deletedAt: new Date(),
    })

    const response = await request(app).get(API)
    const item = response.body.data[0]

    expect(response.status).toBe(200)
    expect(item.excerpt).toBe('x'.repeat(200))
    expect(item.likeCount).toBe(2)
    expect(item.commentCount).toBe(1)
    expect(item.likedByMe).toBe(false)
    expect(item.author).toEqual({ id: author.id, username: author.username })
    expect(item).not.toHaveProperty('content')
    expect(item).not.toHaveProperty('deletedAt')
    expect(item).not.toHaveProperty('authorId')
  })

  it('excludes soft-deleted posts', async () => {
    const author = await createActor('AUTHOR')
    await createPostFixture({ authorId: author.id, deletedAt: new Date() })

    const response = await request(app).get(API)

    expect(response.status).toBe(200)
    expect(response.body.data).toEqual([])
  })

  it('filters by authorId and case-insensitive title search', async () => {
    const author = await createActor('AUTHOR')
    const otherAuthor = await createActor('AUTHOR')
    await createPostFixture({ authorId: author.id, title: 'Express Guide' })
    await createPostFixture({ authorId: otherAuthor.id, title: 'Prisma Notes' })

    const byAuthor = await request(app).get(`${API}?authorId=${author.id}`)
    expect(byAuthor.status).toBe(200)
    expect(byAuthor.body.data.map((post: { title: string }) => post.title)).toEqual([
      'Express Guide',
    ])

    const byQuery = await request(app).get(`${API}?q=express`)
    expect(byQuery.body.data.map((post: { title: string }) => post.title)).toEqual([
      'Express Guide',
    ])

    const upperQuery = await request(app).get(`${API}?q=GUIDE`)
    expect(upperQuery.body.data.map((post: { title: string }) => post.title)).toEqual([
      'Express Guide',
    ])

    const combined = await request(app).get(`${API}?q=prisma&authorId=${author.id}`)
    expect(combined.body.data).toEqual([])
  })

  it('paginates newest-first with an opaque cursor and no duplicates', async () => {
    const author = await createActor('AUTHOR')
    const first = await createPostFixture({
      authorId: author.id,
      title: 'First',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    })
    const second = await createPostFixture({
      authorId: author.id,
      title: 'Second',
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
    })
    const third = await createPostFixture({
      authorId: author.id,
      title: 'Third',
      createdAt: new Date('2026-01-03T00:00:00.000Z'),
    })

    const pageOne = await request(app).get(`${API}?limit=2`)
    expect(pageOne.status).toBe(200)
    expect(pageOne.body.data.map((post: { id: string }) => post.id)).toEqual([third.id, second.id])
    expect(pageOne.body.meta).toMatchObject({ limit: 2, hasMore: true })
    expect(pageOne.body.meta.nextCursor).toBeTypeOf('string')

    const pageTwo = await request(app).get(
      `${API}?limit=2&cursor=${encodeURIComponent(pageOne.body.meta.nextCursor)}`,
    )
    expect(pageTwo.status).toBe(200)
    expect(pageTwo.body.data.map((post: { id: string }) => post.id)).toEqual([first.id])
    expect(pageTwo.body.meta).toEqual({
      limit: 2,
      nextCursor: null,
      hasMore: false,
    })
  })

  it('breaks createdAt ties by id descending', async () => {
    const author = await createActor('AUTHOR')
    const createdAt = new Date('2026-02-01T00:00:00.000Z')
    const first = await createPostFixture({ authorId: author.id, createdAt })
    const second = await createPostFixture({ authorId: author.id, createdAt })

    const response = await request(app).get(`${API}?limit=2`)
    const expected = [first.id, second.id].sort().reverse()

    expect(response.body.data.map((post: { id: string }) => post.id)).toEqual(expected)
  })

  it('rejects an invalid cursor with 422', async () => {
    const response = await request(app).get(`${API}?cursor=not-a-cursor`)

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
    expect(response.body.error.details).toContainEqual({
      field: 'cursor',
      message: 'Invalid cursor',
    })
  })

  it('rejects invalid limit and authorId values with 422', async () => {
    for (const query of ['limit=0', 'limit=101', 'limit=abc', 'authorId=nope']) {
      const response = await request(app).get(`${API}?${query}`)
      expect(response.status).toBe(422)
      expect(response.body.error.code).toBe('VALIDATION_ERROR')
    }
  })

  it('sets likedByMe for a valid viewer and ignores an invalid token', async () => {
    const author = await createActor('AUTHOR')
    const viewer = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    await likePost(viewer.id, post.id)

    const anonymous = await request(app).get(API)
    expect(anonymous.body.data[0].likedByMe).toBe(false)

    const authenticated = await request(app).get(API).set('Authorization', viewer.auth)
    expect(authenticated.body.data[0].likedByMe).toBe(true)

    const invalidToken = await request(app).get(API).set('Authorization', 'Bearer garbage')
    expect(invalidToken.status).toBe(200)
    expect(invalidToken.body.data[0].likedByMe).toBe(false)
  })
})

describe('GET /api/v1/posts/:id', () => {
  it('returns the full post', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({
      authorId: author.id,
      title: 'Detail post',
      content: 'Full body',
    })

    const response = await getPost(post.id)

    expect(response.status).toBe(200)
    expect(response.body.data).toMatchObject({
      id: post.id,
      title: 'Detail post',
      content: 'Full body',
      excerpt: 'Full body',
      author: { id: author.id, username: author.username },
      likedByMe: false,
    })
  })

  it('reports likedByMe for the current viewer', async () => {
    const author = await createActor('AUTHOR')
    const viewer = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    await likePost(viewer.id, post.id)

    const response = await getPost(post.id, viewer)
    expect(response.body.data.likedByMe).toBe(true)
  })

  it('returns 404 for missing and soft-deleted posts', async () => {
    const missing = await getPost(randomUUID())
    expect(missing.status).toBe(404)
    expect(missing.body.error.code).toBe('NOT_FOUND')

    const author = await createActor('AUTHOR')
    const deleted = await createPostFixture({
      authorId: author.id,
      deletedAt: new Date(),
    })
    const response = await getPost(deleted.id)
    expect(response.status).toBe(404)
  })

  it('returns 422 for a non-UUID id', async () => {
    const response = await getPost('not-a-uuid')

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })
})

describe('PATCH /api/v1/posts/:id', () => {
  const patch = (id: string, actor: TestActor, body: Record<string, unknown>) =>
    request(app).patch(`${API}/${id}`).set('Authorization', actor.auth).send(body)

  it('lets the author update one field and leaves the other intact', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({
      authorId: author.id,
      title: 'Old title',
      content: 'Old content',
    })

    const response = await patch(post.id, author, { title: '  New title  ' })

    expect(response.status).toBe(200)
    expect(response.body.data.title).toBe('New title')
    expect(response.body.data.content).toBe('Old content')
  })

  it('lets an ADMIN update any post', async () => {
    const author = await createActor('AUTHOR')
    const admin = await createActor('ADMIN')
    const post = await createPostFixture({ authorId: author.id })

    const response = await patch(post.id, admin, { content: 'Moderated' })

    expect(response.status).toBe(200)
    expect(response.body.data.content).toBe('Moderated')
  })

  it('returns 403 when the caller is not the author', async () => {
    const author = await createActor('AUTHOR')
    const other = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })

    const response = await patch(post.id, other, { title: 'Hijacked' })

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('FORBIDDEN')
  })

  it('returns 404 for missing and soft-deleted posts', async () => {
    const author = await createActor('AUTHOR')

    const missing = await patch(randomUUID(), author, { title: 'New' })
    expect(missing.status).toBe(404)

    const deleted = await createPostFixture({
      authorId: author.id,
      deletedAt: new Date(),
    })
    const response = await patch(deleted.id, author, { title: 'New' })
    expect(response.status).toBe(404)
  })

  it('requires at least one of title or content', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })

    const empty = await patch(post.id, author, {})
    expect(empty.status).toBe(422)
    expect(empty.body.error.details).toContainEqual({
      field: 'body',
      message: 'At least one of title or content is required',
    })

    const unknownOnly = await patch(post.id, author, { authorId: randomUUID() })
    expect(unknownOnly.status).toBe(422)
  })

  it('validates the updated title and requires JSON', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })

    const invalid = await patch(post.id, author, { title: 'no' })
    expect(invalid.status).toBe(422)
    expect(invalid.body.error.details).toContainEqual({
      field: 'title',
      message: 'Title must be at least 3 characters',
    })

    const wrongType = await request(app)
      .patch(`${API}/${post.id}`)
      .set('Authorization', author.auth)
      .type('text')
      .send('title')
    expect(wrongType.status).toBe(415)
  })
})

describe('DELETE /api/v1/posts/:id', () => {
  const remove = (id: string, actor?: TestActor) => {
    const call = request(app).delete(`${API}/${id}`)
    return actor ? call.set('Authorization', actor.auth) : call
  }

  it('soft-deletes the post and hides it from reads', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })

    const response = await remove(post.id, author)
    expect(response.status).toBe(204)

    const list = await request(app).get(API)
    expect(list.body.data).toEqual([])

    const detail = await getPost(post.id)
    expect(detail.status).toBe(404)
  })

  it('is idempotent for the author', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })

    expect((await remove(post.id, author)).status).toBe(204)
    expect((await remove(post.id, author)).status).toBe(204)
  })

  it('lets an ADMIN delete any post', async () => {
    const author = await createActor('AUTHOR')
    const admin = await createActor('ADMIN')
    const post = await createPostFixture({ authorId: author.id })

    expect((await remove(post.id, admin)).status).toBe(204)
  })

  it('returns 403 for a non-owner even when already deleted', async () => {
    const author = await createActor('AUTHOR')
    const other = await createActor('AUTHOR')
    const post = await createPostFixture({
      authorId: author.id,
      deletedAt: new Date(),
    })

    const response = await remove(post.id, other)
    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('FORBIDDEN')
  })

  it('returns 404 for a post that never existed and 401 anonymously', async () => {
    const author = await createActor('AUTHOR')

    const missing = await remove(randomUUID(), author)
    expect(missing.status).toBe(404)

    const anonymous = await remove(randomUUID())
    expect(anonymous.status).toBe(401)
  })
})
