import { afterAll, beforeEach } from 'vitest'
import { prisma } from '../src/config/prisma.ts'

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "users", "refresh_tokens", "posts", "comments", "post_likes", "comment_likes" RESTART IDENTITY CASCADE',
  )
})

afterAll(async () => {
  await prisma.$disconnect()
})
