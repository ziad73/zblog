import request from 'supertest'
import { afterAll, describe, expect, it } from 'vitest'
import { app } from '../src/app.ts'
import { prisma } from '../src/config/prisma.ts'

afterAll(async () => {
  await prisma.$disconnect()
})

describe('health endpoints', () => {
  it('GET /healthz reports the process is alive', async () => {
    const response = await request(app).get('/healthz')

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'ok' })
  })

  it('GET /readyz reports the database is reachable', async () => {
    const response = await request(app).get('/readyz')

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'ready', checks: { database: 'up' } })
  })
})

describe('error handling', () => {
  it('returns the error envelope with a matching request id for unknown routes', async () => {
    const response = await request(app).get('/does-not-exist')

    expect(response.status).toBe(404)
    expect(response.headers['x-request-id']).toBeDefined()
    expect(response.body.error).toMatchObject({
      code: 'NOT_FOUND',
      message: 'Route GET /does-not-exist not found',
      requestId: response.headers['x-request-id'],
    })
  })

  it('returns 400 for malformed JSON', async () => {
    const response = await request(app)
      .post('/api/v1/anything')
      .set('Content-Type', 'application/json')
      .send('{"broken":')

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('BAD_REQUEST')
  })
})
