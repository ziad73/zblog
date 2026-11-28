import { Router } from 'express'
import { prisma } from './config/prisma.ts'
import { logger } from './lib/logger.ts'
import { authRouter } from './modules/auth/auth.routes.ts'

/** Mounted at /api/v1. Modules are added here as milestones land. */
export const apiV1 = Router()

export const routes = Router()

routes.get('/healthz', (_req, res) => {
  res.status(200).json({ status: 'ok' })
})

routes.get('/readyz', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.status(200).json({ status: 'ready', checks: { database: 'up' } })
  } catch (error) {
    logger.warn({ err: error }, 'readiness check failed')
    res.status(503).json({ status: 'not_ready', checks: { database: 'down' } })
  }
})

// auth routes don't depends on API versioning
apiV1.use('/auth', authRouter)

routes.use('/api/v1', apiV1)
