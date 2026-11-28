import { app } from './app.ts'
import { env } from './config/env.ts'
import { prisma } from './config/prisma.ts'
import { logger } from './lib/logger.ts'

// Owns the process: app.listen(PORT), SIGTERM/SIGINT, server.close(), prisma.$disconnect(), 10s force-exit.
// process lifecycle
const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'zBlog API listening')
})

let shuttingDown = false

const shutdown = (signal: NodeJS.Signals): void => {
  if (shuttingDown) return
  shuttingDown = true

  logger.info({ signal }, 'shutting down')

  // Force exit if in-flight requests or Prisma do not settle in time.
  const forceExit = setTimeout(() => {
    logger.error('graceful shutdown timed out; forcing exit')
    process.exit(1)
  }, 10_000)
  forceExit.unref()

  server.close((error) => {
    if (error) {
      logger.error({ err: error }, 'error while closing the HTTP server')
      process.exit(1)
    }

    void prisma
      .$disconnect()
      .catch((disconnectError: unknown) => {
        logger.error({ err: disconnectError }, 'error while disconnecting Prisma')
      })
      .finally(() => {
        logger.info('shutdown complete')
        process.exit(0)
      })
  })
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
