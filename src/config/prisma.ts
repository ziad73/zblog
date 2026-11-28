import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../../generated/prisma/client.ts'
import { env } from './env.ts'

const adapter = new PrismaPg({ connectionString: env.DATABASE_URL })

// Single Prisma client for the whole process.
// `omit` is defense in depth: password hashes are excluded from user queries by
// default and only re-enabled explicitly where authentication needs them.
export const prisma = new PrismaClient({
  adapter,
  omit: { user: { passwordHash: true } }, // exclude password hashes from user queries by default
})
