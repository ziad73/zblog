import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { app } from '../src/app.ts'
import { createActor, createCommentFixture, createPostFixture, type TestActor } from './helpers.ts'

const API = '/api/v1'

const putPostLike = (postId: string, actor: TestActor) =>
  request(app).put(`${API}/posts/${postId}/like`).set('Authorization', actor.auth)

const deletePostLike = (postId: string, actor: TestActor) =>
  request(app).delete(`${API}/posts/${postId}/like`).set('Authorization', actor.auth)

const putCommentLike = (commentId: string, actor: TestActor) =>
  request(app).put(`${API}/comments/${commentId}/like`).set('Authorization', actor.auth)

const deleteCommentLike = (commentId: string, actor: TestActor) =>
  request(app).delete(`${API}/comments/${commentId}/like`).set('Authorization', actor.auth)

describe('PUT/DELETE /api/v1/posts/:id/like', () => {
  it('likes a post and exposes the count and likedByMe', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })

    const response = await putPostLike(post.id, member)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ data: { liked: true, likeCount: 1 } })

    const authenticated = await request(app)
      .get(`${API}/posts/${post.id}`)
      .set('Authorization', member.auth)
    expect(authenticated.body.data.likeCount).toBe(1)
    expect(authenticated.body.data.likedByMe).toBe(true)

    const anonymous = await request(app).get(`${API}/posts/${post.id}`)
    expect(anonymous.body.data.likeCount).toBe(1)
    expect(anonymous.body.data.likedByMe).toBe(false)
  })

  it('treats a duplicate PUT as success', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })

    const first = await putPostLike(post.id, member)
    const second = await putPostLike(post.id, member)

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(second.body).toEqual({ data: { liked: true, likeCount: 1 } })
  })

  it('handles concurrent duplicate PUTs without a 409', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => putPostLike(post.id, member)),
    )

    for (const response of responses) {
      expect(response.status).toBe(200)
      expect(response.body).toEqual({ data: { liked: true, likeCount: 1 } })
    }
  })

  it('unlikes idempotently and updates the count', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })

    await putPostLike(post.id, member)

    const removed = await deletePostLike(post.id, member)
    expect(removed.status).toBe(200)
    expect(removed.body).toEqual({ data: { liked: false, likeCount: 0 } })

    const again = await deletePostLike(post.id, member)
    expect(again.status).toBe(200)
    expect(again.body).toEqual({ data: { liked: false, likeCount: 0 } })

    const detail = await request(app)
      .get(`${API}/posts/${post.id}`)
      .set('Authorization', member.auth)
    expect(detail.body.data.likeCount).toBe(0)
    expect(detail.body.data.likedByMe).toBe(false)
  })

  it('counts likes across users and only removes the caller like', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const admin = await createActor('ADMIN')
    const post = await createPostFixture({ authorId: author.id })

    expect((await putPostLike(post.id, member)).body.data.likeCount).toBe(1)
    expect((await putPostLike(post.id, author)).body.data.likeCount).toBe(2)
    expect((await putPostLike(post.id, admin)).body.data.likeCount).toBe(3)

    const removed = await deletePostLike(post.id, member)
    expect(removed.body).toEqual({ data: { liked: false, likeCount: 2 } })

    const authorDetail = await request(app)
      .get(`${API}/posts/${post.id}`)
      .set('Authorization', author.auth)
    expect(authorDetail.body.data.likedByMe).toBe(true)

    const memberDetail = await request(app)
      .get(`${API}/posts/${post.id}`)
      .set('Authorization', member.auth)
    expect(memberDetail.body.data.likedByMe).toBe(false)
  })

  it('returns 404 for missing and soft-deleted posts', async () => {
    const author = await createActor('AUTHOR')

    const missingLike = await putPostLike(randomUUID(), author)
    expect(missingLike.status).toBe(404)
    expect(missingLike.body.error.code).toBe('NOT_FOUND')

    const missingUnlike = await deletePostLike(randomUUID(), author)
    expect(missingUnlike.status).toBe(404)

    const deletedPost = await createPostFixture({
      authorId: author.id,
      deletedAt: new Date(),
    })

    const deletedLike = await putPostLike(deletedPost.id, author)
    expect(deletedLike.status).toBe(404)

    const deletedUnlike = await deletePostLike(deletedPost.id, author)
    expect(deletedUnlike.status).toBe(404)
  })

  it('requires authentication and validates the post id', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })

    const anonymousLike = await request(app).put(`${API}/posts/${post.id}/like`)
    expect(anonymousLike.status).toBe(401)

    const anonymousUnlike = await request(app).delete(`${API}/posts/${post.id}/like`)
    expect(anonymousUnlike.status).toBe(401)

    const invalidLike = await putPostLike('not-a-uuid', author)
    expect(invalidLike.status).toBe(422)
    expect(invalidLike.body.error.code).toBe('VALIDATION_ERROR')

    const invalidUnlike = await deletePostLike('not-a-uuid', author)
    expect(invalidUnlike.status).toBe(422)
  })
})

describe('PUT/DELETE /api/v1/comments/:id/like', () => {
  it('likes a comment and exposes the count and likedByMe', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    const response = await putCommentLike(comment.id, member)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ data: { liked: true, likeCount: 1 } })

    const detail = await request(app)
      .get(`${API}/comments/${comment.id}`)
      .set('Authorization', member.auth)
    expect(detail.body.data.likeCount).toBe(1)
    expect(detail.body.data.likedByMe).toBe(true)

    const list = await request(app)
      .get(`${API}/posts/${post.id}/comments`)
      .set('Authorization', member.auth)
    const listed = list.body.data.find((item: { id: string }) => item.id === comment.id)
    expect(listed.likeCount).toBe(1)
    expect(listed.likedByMe).toBe(true)
  })

  it('treats a duplicate PUT as success', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    const first = await putCommentLike(comment.id, member)
    const second = await putCommentLike(comment.id, member)

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(second.body).toEqual({ data: { liked: true, likeCount: 1 } })
  })

  it('handles concurrent duplicate PUTs without a 409', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => putCommentLike(comment.id, member)),
    )

    for (const response of responses) {
      expect(response.status).toBe(200)
      expect(response.body).toEqual({ data: { liked: true, likeCount: 1 } })
    }
  })

  it('unlikes idempotently and updates the count', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    await putCommentLike(comment.id, member)

    const removed = await deleteCommentLike(comment.id, member)
    expect(removed.status).toBe(200)
    expect(removed.body).toEqual({ data: { liked: false, likeCount: 0 } })

    const again = await deleteCommentLike(comment.id, member)
    expect(again.status).toBe(200)
    expect(again.body).toEqual({ data: { liked: false, likeCount: 0 } })

    const detail = await request(app)
      .get(`${API}/comments/${comment.id}`)
      .set('Authorization', member.auth)
    expect(detail.body.data.likeCount).toBe(0)
    expect(detail.body.data.likedByMe).toBe(false)
  })

  it('counts likes across users and only removes the caller like', async () => {
    const author = await createActor('AUTHOR')
    const member = await createActor('USER')
    const admin = await createActor('ADMIN')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    expect((await putCommentLike(comment.id, member)).body.data.likeCount).toBe(1)
    expect((await putCommentLike(comment.id, author)).body.data.likeCount).toBe(2)
    expect((await putCommentLike(comment.id, admin)).body.data.likeCount).toBe(3)

    const removed = await deleteCommentLike(comment.id, member)
    expect(removed.body).toEqual({ data: { liked: false, likeCount: 2 } })

    const authorDetail = await request(app)
      .get(`${API}/comments/${comment.id}`)
      .set('Authorization', author.auth)
    expect(authorDetail.body.data.likedByMe).toBe(true)

    const memberDetail = await request(app)
      .get(`${API}/comments/${comment.id}`)
      .set('Authorization', member.auth)
    expect(memberDetail.body.data.likedByMe).toBe(false)
  })

  it('returns 404 for missing and soft-deleted comments and deleted posts', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })

    const missingLike = await putCommentLike(randomUUID(), author)
    expect(missingLike.status).toBe(404)
    expect(missingLike.body.error.code).toBe('NOT_FOUND')

    const missingUnlike = await deleteCommentLike(randomUUID(), author)
    expect(missingUnlike.status).toBe(404)

    const deletedComment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
      deletedAt: new Date(),
    })

    const deletedLike = await putCommentLike(deletedComment.id, author)
    expect(deletedLike.status).toBe(404)

    const deletedUnlike = await deleteCommentLike(deletedComment.id, author)
    expect(deletedUnlike.status).toBe(404)

    const deletedPost = await createPostFixture({
      authorId: author.id,
      deletedAt: new Date(),
    })
    const commentUnderDeletedPost = await createCommentFixture({
      postId: deletedPost.id,
      authorId: author.id,
    })

    const hiddenLike = await putCommentLike(commentUnderDeletedPost.id, author)
    expect(hiddenLike.status).toBe(404)

    const hiddenUnlike = await deleteCommentLike(commentUnderDeletedPost.id, author)
    expect(hiddenUnlike.status).toBe(404)
  })

  it('requires authentication and validates the comment id', async () => {
    const author = await createActor('AUTHOR')
    const post = await createPostFixture({ authorId: author.id })
    const comment = await createCommentFixture({
      postId: post.id,
      authorId: author.id,
    })

    const anonymousLike = await request(app).put(`${API}/comments/${comment.id}/like`)
    expect(anonymousLike.status).toBe(401)

    const anonymousUnlike = await request(app).delete(`${API}/comments/${comment.id}/like`)
    expect(anonymousUnlike.status).toBe(401)

    const invalidLike = await putCommentLike('not-a-uuid', author)
    expect(invalidLike.status).toBe(422)
    expect(invalidLike.body.error.code).toBe('VALIDATION_ERROR')

    const invalidUnlike = await deleteCommentLike('not-a-uuid', author)
    expect(invalidUnlike.status).toBe(422)
  })
})
