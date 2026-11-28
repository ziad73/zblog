import cookieParser from 'cookie-parser'
import cors from 'cors'
import express, { type Express, type RequestHandler } from 'express'
import * as helmetModule from 'helmet'
import { pinoHttp } from 'pino-http'
import { env } from './config/env.ts'
import { logger } from './lib/logger.ts'
import { errorHandler } from './middlewares/errorHandler.ts'
import { globalRateLimit } from './middlewares/rateLimit.ts'
import { notFound } from './middlewares/notFound.ts'
import { requestId } from './middlewares/requestId.ts'
import { routes } from './routes.ts'

type HelmetFactory = () => RequestHandler

// Helmet publishes separate CJS and ESM declarations. Vercel resolves the CJS
// shape and does not always expose the default export as callable, so prefer
// the namespace default and fall back to the module itself at runtime.
const helmet =
  (helmetModule as unknown as { default?: HelmetFactory }).default ??
  (helmetModule as unknown as HelmetFactory)

// Builds the Express app: middleware order, routes, 404, error handler. Never calls listen()
// pure pipeline, no socket
export const createApp = (): Express => {
  const app = express()

  app.disable('x-powered-by')
  if (env.NODE_ENV === 'production') app.set('trust proxy', 1)

  // Global middleware order is fixed by PRD §4.4.
  app.use(requestId)
  // JSON logger
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as { id?: string }).id ?? '',
    }),
  )
  // sets and removes HTTP security headers to help protect against common web vulnerabilities like cross-site scripting (XSS), clickjacking
  app.use(helmet())
  app.use(
    cors({
      // No Origin header means curl or server-to-server; allow it.
      origin: (origin, callback) => callback(null, !origin || env.corsOrigins.includes(origin)),
      credentials: true,
    }),
  )
  app.use(express.json({ limit: '100kb' }))
  app.use(cookieParser()) // http-only cookies
  app.use(globalRateLimit)

  app.use(routes)

  app.use(notFound)
  app.use(errorHandler)

  return app
}

export const app = createApp()

// Vercel's Express zero-config looks for a default export in src/app.ts.
export default app
