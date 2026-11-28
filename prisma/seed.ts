import 'dotenv/config'
import type { Role } from '../generated/prisma/enums.ts'
import { prisma } from '../src/config/prisma.ts'
import { hashPassword } from '../src/lib/password.ts'

type SeedUser = {
  username: string
  email: string
  role: Role
}

type SeedPost = {
  authorEmail: string
  title: string
  content: string
}

type SeedComment = {
  key: string
  postTitle: string
  authorEmail: string
  parentKey?: string
  content: string
}

const users: SeedUser[] = [
  { username: 'admin', email: 'admin@zblog.local', role: 'ADMIN' },
  { username: 'author', email: 'author@zblog.local', role: 'AUTHOR' },
  { username: 'member', email: 'member@zblog.local', role: 'USER' },
]

const password = process.env['SEED_PASSWORD'] ?? 'zblog-dev-password'

const posts: SeedPost[] = [
  {
    authorEmail: 'author@zblog.local',
    title: 'Welcome to zBlog',
    content: `zBlog is a small, opinionated publishing platform built to demonstrate a production-shaped REST API. It pairs Express 5 with Prisma 7 and PostgreSQL 16, and keeps every response honest by generating OpenAPI documentation from the same Zod schemas used at runtime.

Use the seeded author account to create posts, the member account to comment and like, and the admin account to moderate. The API is intentionally boring: predictable envelopes, explicit error codes, and cursor pagination that does not fall apart when rows change.`,
  },
  {
    authorEmail: 'author@zblog.local',
    title: 'Designing cursor pagination that survives writes',
    content: `Offset pagination is easy to write and miserable to operate. Insert a row while a reader is paging and the next page repeats an item; delete one and an item disappears entirely. zBlog uses a keyset cursor instead.

Each page is ordered by \`createdAt DESC, id DESC\`, and the cursor encodes the last row's timestamp and identifier. The next query asks for rows strictly older than that pair, so concurrent inserts never shift the window. The cursor is opaque base64url, validated on the way in, and rejected with a 422 when it cannot be decoded.`,
  },
  {
    authorEmail: 'admin@zblog.local',
    title: 'Community guidelines',
    content: `Be useful, be specific, and assume good faith. Posts should teach something, document a decision, or ask a question that can be answered. Comments should respond to the post rather than to the person.

Moderation is intentionally light in this demo. Authors and administrators can soft-delete posts; the content remains in the database so that audit trails survive, but it is never returned by the public API. Repeated abuse would be handled by role changes, which is why every access token carries the role claim.`,
  },
]

const comments: SeedComment[] = [
  {
    key: 'welcome-root',
    postTitle: 'Welcome to zBlog',
    authorEmail: 'member@zblog.local',
    content:
      'This is a clean starting point. The cursor pagination and explicit error codes make the API easy to reason about.',
  },
  {
    key: 'welcome-author-reply',
    postTitle: 'Welcome to zBlog',
    authorEmail: 'author@zblog.local',
    parentKey: 'welcome-root',
    content: 'Thanks! The goal was to keep the happy path boring and make the edge cases explicit.',
  },
  {
    key: 'welcome-admin-reply',
    postTitle: 'Welcome to zBlog',
    authorEmail: 'admin@zblog.local',
    parentKey: 'welcome-author-reply',
    content: 'Pinned. Please keep feedback specific and actionable.',
  },
]

const postLikes = [
  { userEmail: 'member@zblog.local', postTitle: 'Welcome to zBlog' },
  {
    userEmail: 'author@zblog.local',
    postTitle: 'Designing cursor pagination that survives writes',
  },
  { userEmail: 'admin@zblog.local', postTitle: 'Community guidelines' },
]

const commentLikes = [
  { userEmail: 'author@zblog.local', commentKey: 'welcome-root' },
  { userEmail: 'member@zblog.local', commentKey: 'welcome-author-reply' },
  { userEmail: 'admin@zblog.local', commentKey: 'welcome-root' },
]

try {
  const passwordHash = await hashPassword(password)
  const userIds = new Map<string, string>()
  const postIds = new Map<string, string>()
  const commentIds = new Map<string, string>()

  for (const user of users) {
    const record = await prisma.user.upsert({
      where: { email: user.email },
      update: {
        username: user.username,
        role: user.role,
        passwordHash,
      },
      create: {
        username: user.username,
        email: user.email,
        role: user.role,
        passwordHash,
      },
      select: { id: true },
    })

    userIds.set(user.email, record.id)
    console.log(`seeded ${user.email} (${user.role})`)
  }

  for (const post of posts) {
    const authorId = userIds.get(post.authorEmail)

    if (!authorId) {
      throw new Error(`Missing seeded author: ${post.authorEmail}`)
    }

    const existing = await prisma.post.findFirst({
      where: { title: post.title, authorId },
      select: { id: true },
    })

    if (existing) {
      postIds.set(post.title, existing.id)
      console.log(`post already seeded: ${post.title}`)
      continue
    }

    const created = await prisma.post.create({
      data: {
        title: post.title,
        content: post.content,
        authorId,
      },
      select: { id: true },
    })

    postIds.set(post.title, created.id)
    console.log(`seeded post: ${post.title}`)
  }

  for (const comment of comments) {
    const postId = postIds.get(comment.postTitle)
    const authorId = userIds.get(comment.authorEmail)

    if (!postId) {
      throw new Error(`Missing seeded post: ${comment.postTitle}`)
    }

    if (!authorId) {
      throw new Error(`Missing seeded author: ${comment.authorEmail}`)
    }

    const parentId = comment.parentKey ? (commentIds.get(comment.parentKey) ?? null) : null

    if (comment.parentKey && parentId === null) {
      throw new Error(`Missing seeded parent comment: ${comment.parentKey}`)
    }

    const existing = await prisma.comment.findFirst({
      where: {
        postId,
        authorId,
        parentId,
        content: comment.content,
      },
      select: { id: true },
    })

    if (existing) {
      commentIds.set(comment.key, existing.id)
      console.log(`comment already seeded: ${comment.key}`)
      continue
    }

    const created = await prisma.comment.create({
      data: {
        postId,
        authorId,
        parentId,
        content: comment.content,
      },
      select: { id: true },
    })

    commentIds.set(comment.key, created.id)
    console.log(`seeded comment: ${comment.key}`)
  }

  for (const like of postLikes) {
    const userId = userIds.get(like.userEmail)
    const postId = postIds.get(like.postTitle)

    if (!userId) {
      throw new Error(`Missing seeded user: ${like.userEmail}`)
    }

    if (!postId) {
      throw new Error(`Missing seeded post: ${like.postTitle}`)
    }

    await prisma.postLike.upsert({
      where: { userId_postId: { userId, postId } },
      update: {},
      create: { userId, postId },
    })

    console.log(`seeded post like: ${like.userEmail} -> ${like.postTitle}`)
  }

  for (const like of commentLikes) {
    const userId = userIds.get(like.userEmail)
    const commentId = commentIds.get(like.commentKey)

    if (!userId) {
      throw new Error(`Missing seeded user: ${like.userEmail}`)
    }

    if (!commentId) {
      throw new Error(`Missing seeded comment: ${like.commentKey}`)
    }

    await prisma.commentLike.upsert({
      where: { userId_commentId: { userId, commentId } },
      update: {},
      create: { userId, commentId },
    })

    console.log(`seeded comment like: ${like.userEmail} -> ${like.commentKey}`)
  }
} finally {
  await prisma.$disconnect()
}
