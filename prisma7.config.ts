import 'dotenv/config'
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node prisma/seed.ts',
  },
  datasource: {
    // Prisma 7 does not load .env by itself; `dotenv/config` above handles that.
    // Using process.env directly (instead of env()) keeps `prisma generate`
    // working when no database URL is available, e.g. in the Docker build stage.
    url: process.env['DATABASE_URL'],
  },
})
