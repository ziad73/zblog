import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { app } from '../src/app.ts'
import {
  createActor,
  createCommentFixture,
  createPostFixture,
  likeComment,
  type TestActor,
} from './helpers.ts'

const API = '/api/v1'

const listComments = (postId: string, query = '', actor?: TestActor) => {
  const call = request(app).get(`${API}/posts/${postId}/comments${query}`)
  return actor ? call.set('Authorization', actor.auth) : call
}

const createComment = (postId: string, actor: TestActor, body: Record<string, unknown>) =>
  request(app).post(`${API}/posts/${postId}/comments`).set('Authorization', actor.auth).send(body)

const getComment = (id: string, actor?: TestActor) => {
  const call = request(app).get(`${API}/comments/${id}`)
  return actor ? call.set('Authorization', actor.auth) : call
}

const patchComment = (id: string, actor: TestActor, body: Record<string, unknown>) =>
  request(app).patch(`${API}/comments/${id}`).set('Authorization', actor.auth).send(body)

const removeComment = (id: string, actor?: TestActor) => {
  const call = request(app).delete(`${API}/comments/${id}`)
  return actor ? call.set('Authorization', actor.auth) : call
}

describe('GET /api/v1/posts/:postId/comments', () => {
  it('returns an empty page for a visible post', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })

    const response = await listComments(post.id)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      data: [],
      meta: { limit: 20, nextCursor: null, hasMore: false },
    })
  })

  it('returns 404 for missing and soft-deleted posts', async () => {
    const missing = await listComments(randomUUID())
    expect(missing.status).toBe(404)
    expect(missing.body.error.code).toBe('NOT_FOUND')

    const author = await createActor('AUTHOR')
    const deletedPost = await createPostFixture({
      authorId: author.id,
      deletedAt: new Date(),
    })

    const response = await listComments(deletedPost.id)
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('NOT_FOUND')
  })

  it('returns a flat list ordered by createdAt ASC, id ASC', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const root = await createCommentFixture({
      postId: post.id,
      authorId: member.id,
      content: 'Root',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    })
    const reply = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      parentId: root.id,
      content: 'Reply',
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
    })
    const nested = await createCommentFixture({
      postId: post.id,
      authorId: member.id,
      parentId: reply.id,
      content: 'Nested',
      createdAt: new Date('2026-01-03T00:00:00.000Z'),
    })

    const response = await listComments(post.id)

    expect(response.status).toBe(200)
    expect(response.body.data.map((comment: { id: string }) => comment.id)).toEqual([
      root.id,
      reply.id,
      nested.id,
    ])
    expect(
      response.body.data.map((comment: { parentId: string | null }) => comment.parentId),
    ).toEqual([null, root.id, reply.id])
    expect(response.body.data.every((comment: { isDeleted: boolean }) => !comment.isDeleted)).toBe(
      true,
    )
  })

  it('paginates oldest-first with an opaque cursor and no duplicates', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })
    const first = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      content: 'First',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    })
    const second = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      content: 'Second',
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
    })
    const third = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      content: 'Third',
      createdAt: new Date('2026-01-03T00:00:00.000Z'),
    })

    const pageOne = await listComments(post.id, '?limit=2')

    expect(pageOne.status).toBe(200)
    expect(pageOne.body.data.map((comment: { id: string }) => comment.id)).toEqual([
      first.id,
      second.id,
    ])
    expect(pageOne.body.meta).toMatchObject({ limit: 2, hasMore: true })
    expect(pageOne.body.meta.nextCursor).toBeTypeOf('string')

    const pageTwo = await listComments(
      post.id,
      `?limit=2&cursor=${encodeURIComponent(pageOne.body.meta.nextCursor)}`,
    )

    expect(pageTwo.status).toBe(200)
    expect(pageTwo.body.data.map((comment: { id: string }) => comment.id)).toEqual([third.id])
    expect(pageTwo.body.meta).toEqual({ limit: 2, nextCursor: null, hasMore: false })
  })

  it('breaks createdAt ties by id ascending', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })
    const sameInstant = new Date('2026-01-01T00:00:00.000Z')
    const first = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      content: 'First',
      createdAt: sameInstant,
    })
    const second = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      content: 'Second',
      createdAt: sameInstant,
    })

    const response = await listComments(post.id)

    expect(response.status).toBe(200)
    expect(response.body.data.map((comment: { id: string }) => comment.id)).toEqual(
      [first.id, second.id].sort(),
    )
  })

  it('rejects invalid cursor, limit, and post id', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })

    const invalidCursor = await listComments(post.id, '?cursor=not-a-cursor')
    expect(invalidCursor.status).toBe(422)
    expect(invalidCursor.body.error.details).toContainEqual({
      field: 'cursor',
      message: 'Invalid cursor',
    })

    for (const query of ['limit=0', 'limit=101', 'limit=abc']) {
      const response = await listComments(post.id, `?${query}`)
      expect(response.status).toBe(422)
      expect(response.body.error.code).toBe('VALIDATION_ERROR')
    }

    const invalidPost = await listComments('not-a-uuid')
    expect(invalidPost.status).toBe(422)
    expect(invalidPost.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('returns soft-deleted comments as placeholders and keeps replies visible', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const root = await createCommentFixture({
      postId: post.id,
      authorId: member.id,
      content: 'Deleted root',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      deletedAt: new Date(),
    })
    const reply = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      parentId: root.id,
      content: 'Visible reply',
      createdAt: new Date('2026-01-02T00:00:00.000Z'),
    })

    const response = await listComments(post.id)

    expect(response.status).toBe(200)
    expect(response.body.data).toHaveLength(2)
    expect(response.body.data[0]).toMatchObject({
      id: root.id,
      postId: post.id,
      parentId: null,
      content: null,
      author: null,
      likeCount: 0,
      likedByMe: false,
      isDeleted: true,
    })
    expect(response.body.data[1]).toMatchObject({
      id: reply.id,
      parentId: root.id,
      content: 'Visible reply',
      author: { id: author.id, username: author.username },
      isDeleted: false,
    })
  })

  it('returns 404 for comments under a soft-deleted post', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({
      authorId: author.id,
      deletedAt: new Date(),
    })
    await createCommentFixture({ postId: post.id, authorId: author.id })

    const response = await listComments(post.id)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('NOT_FOUND')
  })

  it('sets likedByMe for a valid viewer and ignores an invalid token', async () => {
    const author = await createActor('AUTHOR')
    const viewer = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })
    await likeComment(viewer.id, comment.id)

    const anonymous = await listComments(post.id)
    expect(anonymous.body.data[0].likedByMe).toBe(false)

    const authenticated = await listComments(post.id, '', viewer)
    expect(authenticated.body.data[0].likedByMe).toBe(true)

    const invalidToken = await request(app)
      .get(`${API}/posts/${post.id}/comments`)
      .set('Authorization', 'Bearer garbage')
    expect(invalidToken.status).toBe(200)
    expect(invalidToken.body.data[0].likedByMe).toBe(false)
  })

  it('returns likeCount and zeroes it for deleted placeholders', async () => {
    const author = await createActor('AUTHOR')
    const firstViewer = await createActor('USER')
    const secondViewer = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })
    await likeComment(firstViewer.id, comment.id)
    await likeComment(secondViewer.id, comment.id)

    const visible = await listComments(post.id)
    expect(visible.body.data[0].likeCount).toBe(2)

    const deleted = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      content: 'Deleted with likes',
      createdAt: new Date('2026-02-01T00:00:00.000Z'),
      deletedAt: new Date(),
    })
    await likeComment(firstViewer.id, deleted.id)

    const response = await listComments(post.id)
    const placeholder = response.body.data.find((item: { id: string }) => item.id === deleted.id)
    expect(placeholder).toMatchObject({
      likeCount: 0,
      likedByMe: false,
      isDeleted: true,
    })
  })
})

describe('GET /api/v1/comments/:id', () => {
  it('returns the full comment DTO', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      content: 'Hello',
    })

    const response = await getComment(comment.id)

    expect(response.status).toBe(200)
    expect(response.body.data).toMatchObject({
      id: comment.id,
      postId: post.id,
      parentId: null,
      content: 'Hello',
      author: { id: author.id, username: author.username },
      likeCount: 0,
      likedByMe: false,
      isDeleted: false,
    })
    expect(response.body.data).not.toHaveProperty('deletedAt')
    expect(response.body.data).not.toHaveProperty('authorId')
  })

  it('returns 404 for missing and soft-deleted comments, and 422 for invalid ids', async () => {
    const missing = await getComment(randomUUID())
    expect(missing.status).toBe(404)
    expect(missing.body.error.code).toBe('NOT_FOUND')

    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })
    const deleted = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      deletedAt: new Date(),
    })

    const response = await getComment(deleted.id)
    expect(response.status).toBe(404)

    const invalid = await getComment('not-a-uuid')
    expect(invalid.status).toBe(422)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('returns 404 when the parent post is soft-deleted', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({
      authorId: author.id,
      deletedAt: new Date(),
    })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    const response = await getComment(comment.id)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('NOT_FOUND')
  })

  it('sets likedByMe for the viewer', async () => {
    const author = await createActor('AUTHOR')
    const viewer = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })
    await likeComment(viewer.id, comment.id)

    const anonymous = await getComment(comment.id)
    expect(anonymous.body.data.likedByMe).toBe(false)

    const authenticated = await getComment(comment.id, viewer)
    expect(authenticated.body.data.likedByMe).toBe(true)
  })

  it('returns a reply whose parent is deleted', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const root = await createCommentFixture({
      postId: post.id,
      authorId: member.id,
      content: 'Deleted root',
      deletedAt: new Date(),
    })
    const reply = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      parentId: root.id,
      content: 'Visible reply',
    })

    const response = await getComment(reply.id)

    expect(response.status).toBe(200)
    expect(response.body.data).toMatchObject({
      id: reply.id,
      parentId: root.id,
      content: 'Visible reply',
      isDeleted: false,
    })
  })
})

describe('POST /api/v1/posts/:postId/comments', () => {
  it('creates a root comment as a USER and returns 201 + Location', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })

    const response = await createComment(post.id, member, {
      content: '  Hello  ',
    })

    expect(response.status).toBe(201)
    expect(response.headers.location).toBe(`/api/v1/comments/${response.body.data.id}`)
    expect(response.body.data).toMatchObject({
      postId: post.id,
      parentId: null,
      content: 'Hello',
      author: { id: member.id, username: member.username },
      likeCount: 0,
      likedByMe: false,
      isDeleted: false,
    })
    expect(response.body.data).not.toHaveProperty('deletedAt')
    expect(response.body.data).not.toHaveProperty('authorId')
  })

  it('creates a reply and accepts parentId null as a root', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const root = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    const reply = await createComment(post.id, member, {
      content: 'Reply',
      parentId: root.id,
    })
    expect(reply.status).toBe(201)
    expect(reply.body.data.parentId).toBe(root.id)

    const rootAgain = await createComment(post.id, member, {
      content: 'Another root',
      parentId: null,
    })
    expect(rootAgain.status).toBe(201)
    expect(rootAgain.body.data.parentId).toBeNull()

    const list = await listComments(post.id)
    expect(list.body.data).toHaveLength(3)
  })

  it('takes authorId from the token', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const other = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })

    const response = await createComment(post.id, member, {
      content: 'Hello',
      authorId: other.id,
    })

    expect(response.status).toBe(201)
    expect(response.body.data.author.id).toBe(member.id)
  })

  it('returns 401 anonymously and 415 for non-JSON', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })

    const anonymous = await request(app)
      .post(`${API}/posts/${post.id}/comments`)
      .send({ content: 'Hello' })
    expect(anonymous.status).toBe(401)
    expect(anonymous.body.error.code).toBe('UNAUTHORIZED')

    const nonJson = await request(app)
      .post(`${API}/posts/${post.id}/comments`)
      .set('Authorization', author.auth)
      .type('text')
      .send('Hello')
    expect(nonJson.status).toBe(415)
    expect(nonJson.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE')
  })

  it('returns 404 for missing and soft-deleted posts', async () => {
    const author = await createActor('AUTHOR')

    const missing = await createComment(randomUUID(), author, { content: 'Hello' })
    expect(missing.status).toBe(404)
    expect(missing.body.error.code).toBe('NOT_FOUND')

    const deletedPost = await createPostFixture({
      authorId: author.id,
      deletedAt: new Date(),
    })
    const response = await createComment(deletedPost.id, author, {
      content: 'Hello',
    })
    expect(response.status).toBe(404)
  })

  it('rejects a parent on another post or a missing parent', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })
    const otherPost = await createPostFixture({ authorId: author.id })
    const foreignParent = await createCommentFixture({
      postId: otherPost.id,
      authorId: author.id,
    })

    const foreign = await createComment(post.id, author, {
      content: 'Reply',
      parentId: foreignParent.id,
    })
    expect(foreign.status).toBe(422)
    expect(foreign.body.error.code).toBe('INVALID_PARENT_COMMENT')

    const missing = await createComment(post.id, author, {
      content: 'Reply',
      parentId: randomUUID(),
    })
    expect(missing.status).toBe(422)
    expect(missing.body.error.code).toBe('INVALID_PARENT_COMMENT')
  })

  it('rejects a reply to a soft-deleted parent', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })
    const parent = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      deletedAt: new Date(),
    })

    const response = await createComment(post.id, author, {
      content: 'Reply',
      parentId: parent.id,
    })

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('PARENT_COMMENT_DELETED')
  })

  it('allows replying to a visible descendant of a deleted comment', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })
    const deletedRoot = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      deletedAt: new Date(),
    })
    const visibleReply = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      parentId: deletedRoot.id,
    })

    const response = await createComment(post.id, author, {
      content: 'Nested reply',
      parentId: visibleReply.id,
    })

    expect(response.status).toBe(201)
    expect(response.body.data.parentId).toBe(visibleReply.id)
  })

  it('validates content and parentId', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })

    const empty = await createComment(post.id, author, { content: '   ' })
    expect(empty.status).toBe(422)
    expect(empty.body.error.details).toContainEqual({
      field: 'content',
      message: 'Content is required',
    })

    const tooLong = await createComment(post.id, author, {
      content: 'x'.repeat(2_001),
    })
    expect(tooLong.status).toBe(422)

    const missing = await createComment(post.id, author, { parentId: null })
    expect(missing.status).toBe(422)
    expect(
      missing.body.error.details.some((detail: { field: string }) => detail.field === 'content'),
    ).toBe(true)

    const malformedParent = await createComment(post.id, author, {
      content: 'Hello',
      parentId: 'not-a-uuid',
    })
    expect(malformedParent.status).toBe(422)
    expect(
      malformedParent.body.error.details.some(
        (detail: { field: string }) => detail.field === 'parentId',
      ),
    ).toBe(true)
  })
})

describe('PATCH /api/v1/comments/:id', () => {
  it('lets the author update content', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      content: 'Old',
    })

    const response = await patchComment(comment.id, author, {
      content: '  Updated  ',
    })

    expect(response.status).toBe(200)
    expect(response.body.data).toMatchObject({
      id: comment.id,
      content: 'Updated',
      author: { id: author.id, username: author.username },
      isDeleted: false,
    })
  })

  it('lets an ADMIN update any comment', async () => {
    const author = await createActor('AUTHOR')
    const admin = await createActor('ADMIN')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    const response = await patchComment(comment.id, admin, {
      content: 'Moderated',
    })

    expect(response.status).toBe(200)
    expect(response.body.data.content).toBe('Moderated')
  })

  it('returns 403 for a non-owner', async () => {
    const author = await createActor('AUTHOR')
    const other = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    const response = await patchComment(comment.id, other, {
      content: 'Nope',
    })

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('FORBIDDEN')
  })

  it('returns 404 for missing and deleted comments and deleted posts', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })
    const deleted = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      deletedAt: new Date(),
    })

    const missing = await patchComment(randomUUID(), author, { content: 'Nope' })
    expect(missing.status).toBe(404)

    const deletedResponse = await patchComment(deleted.id, author, {
      content: 'Nope',
    })
    expect(deletedResponse.status).toBe(404)

    const deletedPost = await createPostFixture({
      authorId: author.id,
      deletedAt: new Date(),
    })
    const underDeletedPost = await createCommentFixture({
      postId: deletedPost.id,
      authorId: author.id,
    })
    const underDeletedPostResponse = await patchComment(underDeletedPost.id, author, {
      content: 'Nope',
    })
    expect(underDeletedPostResponse.status).toBe(404)
  })

  it('validates content, requires JSON, and requires auth', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    const empty = await patchComment(comment.id, author, { content: '   ' })
    expect(empty.status).toBe(422)

    const missing = await patchComment(comment.id, author, {})
    expect(missing.status).toBe(422)

    const tooLong = await patchComment(comment.id, author, {
      content: 'x'.repeat(2_001),
    })
    expect(tooLong.status).toBe(422)

    const nonJson = await request(app)
      .patch(`${API}/comments/${comment.id}`)
      .set('Authorization', author.auth)
      .type('text')
      .send('Updated')
    expect(nonJson.status).toBe(415)

    const anonymous = await request(app)
      .patch(`${API}/comments/${comment.id}`)
      .send({ content: 'Updated' })
    expect(anonymous.status).toBe(401)
  })

  it('returns 422 for an invalid comment id', async () => {
    const author = await createActor('AUTHOR')

    const response = await patchComment('not-a-uuid', author, {
      content: 'Updated',
    })

    expect(response.status).toBe(422)
    expect(response.body.error.code).toBe('VALIDATION_ERROR')
  })
})

describe('DELETE /api/v1/comments/:id', () => {
  it('soft-deletes a comment and keeps replies visible', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const root = await createCommentFixture({
      postId: post.id,
      authorId: member.id,
      content: 'Root',
    })
    const reply = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      parentId: root.id,
      content: 'Reply',
    })

    const response = await removeComment(root.id, member)
    expect(response.status).toBe(204)

    const list = await listComments(post.id)
    expect(list.body.data).toHaveLength(2)
    const placeholder = list.body.data.find((item: { id: string }) => item.id === root.id)
    expect(placeholder).toMatchObject({
      id: root.id,
      parentId: null,
      content: null,
      author: null,
      likeCount: 0,
      likedByMe: false,
      isDeleted: true,
    })

    const replyDetail = await getComment(reply.id)
    expect(replyDetail.status).toBe(200)
    expect(replyDetail.body.data).toMatchObject({
      id: reply.id,
      parentId: root.id,
      content: 'Reply',
      isDeleted: false,
    })

    const rootDetail = await getComment(root.id)
    expect(rootDetail.status).toBe(404)
  })

  it('is idempotent for the author', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    const first = await removeComment(comment.id, author)
    expect(first.status).toBe(204)

    const second = await removeComment(comment.id, author)
    expect(second.status).toBe(204)
  })

  it('lets an ADMIN delete any comment', async () => {
    const author = await createActor('AUTHOR')
    const admin = await createActor('ADMIN')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    const response = await removeComment(comment.id, admin)

    expect(response.status).toBe(204)
    const detail = await getComment(comment.id)
    expect(detail.status).toBe(404)
  })

  it('returns 403 for a non-owner even when already deleted', async () => {
    const author = await createActor('AUTHOR')
    const other = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      deletedAt: new Date(),
    })

    const response = await removeComment(comment.id, other)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('FORBIDDEN')
  })

  it('returns 404 for missing comments, 401 anonymously, and 422 for invalid ids', async () => {
    const author = await createActor('AUTHOR')

    const missing = await removeComment(randomUUID(), author)
    expect(missing.status).toBe(404)

    const anonymous = await removeComment(randomUUID())
    expect(anonymous.status).toBe(401)

    const invalid = await removeComment('not-a-uuid', author)
    expect(invalid.status).toBe(422)
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('returns 404 when the parent post is soft-deleted', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({
      authorId: author.id,
      deletedAt: new Date(),
    })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    const response = await removeComment(comment.id, author)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('NOT_FOUND')
  })

  it('updates the post commentCount without hiding replies', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const root = await createCommentFixture({
      postId: post.id,
      authorId: member.id,
    })
    await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      parentId: root.id,
    })

    const before = await request(app).get(`${API}/posts/${post.id}`)
    expect(before.body.data.commentCount).toBe(2)

    const response = await removeComment(root.id, member)
    expect(response.status).toBe(204)

    const after = await request(app).get(`${API}/posts/${post.id}`)
    expect(after.body.data.commentCount).toBe(1)
  })
})
