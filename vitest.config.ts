import 'dotenv/config'
import { defineConfig } from 'vitest/config'

const testDatabaseUrl = process.env['TEST_DATABASE_URL']

if (!testDatabaseUrl) {
  throw new Error('TEST_DATABASE_URL is required to run the test suite')
}

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      // Never touch the development database: env.ts uses dotenv without
      // override, so this value wins over DATABASE_URL from .env.
      DATABASE_URL: testDatabaseUrl,
    },
    globalSetup: ['./tests/global-setup.ts'],
    setupFiles: ['./tests/setup.ts'],
    fileParallelism: false,
  },
})
