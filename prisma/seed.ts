import 'dotenv/config'
import type { Role } from '../generated/prisma/enums.ts'
import { prisma } from '../src/config/prisma.ts'
import { hashPassword } from '../src/lib/password.ts'

type SeedUser = {
  username: string
  email: string
  role: Role
}

const users: SeedUser[] = [
  { username: 'admin', email: 'admin@zblog.local', role: 'ADMIN' },
  { username: 'author', email: 'author@zblog.local', role: 'AUTHOR' },
  { username: 'member', email: 'member@zblog.local', role: 'USER' },
]

const password = process.env['SEED_PASSWORD'] ?? 'zblog-dev-password'

const posts = [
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

try {
  const passwordHash = await hashPassword(password)

  for (const user of users) {
    await prisma.user.upsert({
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
    })

    console.log(`seeded ${user.email} (${user.role})`)
  }

  for (const post of posts) {
    const author = await prisma.user.findUniqueOrThrow({
      where: { email: post.authorEmail },
      select: { id: true },
    })

    const existing = await prisma.post.findFirst({
      where: { title: post.title, authorId: author.id },
      select: { id: true },
    })

    if (existing) {
      console.log(`post already seeded: ${post.title}`)
      continue
    }

    await prisma.post.create({
      data: {
        title: post.title,
        content: post.content,
        authorId: author.id,
      },
    })

    console.log(`seeded post: ${post.title}`)
  }
} finally {
  await prisma.$disconnect()
}
