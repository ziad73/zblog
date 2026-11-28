import { Scalar } from '@scalar/express-api-reference'
import { Router } from 'express'
import { openApiDocument } from './openapi.ts'

const docsRouter = Router()

docsRouter.get('/openapi.json', (_req, res) => {
  res.status(200).json(openApiDocument)
})

// Scalar loads its bundle from jsDelivr and injects inline script/style. Relax
// CSP for the docs page only; every other route keeps Helmet's defaults.
docsRouter.get(
  '/docs',
  (_req, res, next) => {
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "base-uri 'self'",
        "font-src 'self' https: data:",
        "form-action 'self'",
        "frame-ancestors 'self'",
        "img-src 'self' data: https:",
        "object-src 'none'",
        "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
        "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
        "connect-src 'self' https://cdn.jsdelivr.net",
        "worker-src 'self' blob:",
      ].join('; '),
    )
    next()
  },
  Scalar({ url: '/openapi.json', pageTitle: 'zBlog API' }),
)

export { docsRouter }
