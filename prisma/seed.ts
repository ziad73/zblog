import 'dotenv/config'
import type { Role } from '../generated/prisma/enums.ts'
import { prisma } from '../src/config/prisma.ts'
import { hashPassword } from '../src/lib/password.ts'

type SeedUser = {
  username: string
  email: string
  role: Role
}

// Content (posts/comments/likes) is added in the milestone that introduces
// those models; M1 only needs the three role-bearing accounts.
const users: SeedUser[] = [
  { username: 'admin', email: 'admin@zblog.local', role: 'ADMIN' },
  { username: 'author', email: 'author@zblog.local', role: 'AUTHOR' },
  { username: 'member', email: 'member@zblog.local', role: 'USER' },
]

const password = process.env['SEED_PASSWORD'] ?? 'zblog-dev-password'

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
} finally {
  await prisma.$disconnect()
}
