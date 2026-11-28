import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { errorHandler } from '../src/middlewares/errorHandler.ts'
import { createRateLimit } from '../src/middlewares/rateLimit.ts'
import { requestId } from '../src/middlewares/requestId.ts'

const buildApp = () => {
  const app = express()

  app.use(requestId)
  app.post('/limited', createRateLimit({ limit: 2, skip: () => false }), (_req, res) => {
    res.status(204).send()
  })
  app.use(errorHandler)

  return app
}

describe('rate limiting', () => {
  it('returns 429 RATE_LIMITED with Retry-After once the limit is exceeded', async () => {
    const app = buildApp()

    await request(app).post('/limited').expect(204)
    await request(app).post('/limited').expect(204)

    const response = await request(app).post('/limited')

    expect(response.status).toBe(429)
    expect(response.body.error.code).toBe('RATE_LIMITED')
    expect(response.headers['retry-after']).toBe('60')
  })
})
