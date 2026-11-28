import 'dotenv/config'
import { execFileSync } from 'node:child_process'

/** Applies pending migrations to the test database before any suite runs. */
export default function setup(): void {
  const testDatabaseUrl = process.env['TEST_DATABASE_URL']

  if (!testDatabaseUrl) {
    throw new Error('TEST_DATABASE_URL is required to run the test suite')
  }

  execFileSync('./node_modules/.bin/prisma', ['migrate', 'deploy'], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
  })
}
