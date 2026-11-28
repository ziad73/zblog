# zBlog API

A production-shaped REST API for a small blogging platform. Users register, publish posts, comment on posts and on other comments (arbitrary nesting), and like posts or comments. Content is soft-deleted rather than destroyed, and access is role-based.

The implementation follows [`docs/prd.md`](docs/prd.md).

## Stack

- Node.js 24 (native TypeScript type stripping)
- Express 5
- Prisma 7 + PostgreSQL 16
- Zod 4 for request validation and OpenAPI generation
- OpenAPI 3.1 + Scalar docs
- JWT access tokens (`jose`) and Argon2id password hashing
- pino structured logging
- Vitest + Supertest integration tests

## Features

- Registration, login, refresh-token rotation, logout, and current-user profile
- Strict refresh-token reuse detection: reusing any rotated token revokes the whole family
- Roles: `USER`, `AUTHOR`, `ADMIN`
- Posts with cursor pagination, search, ownership checks, and soft delete
- Flat comment lists with `parentId` for client-side tree building, nested replies, and deleted-comment placeholders
- Idempotent likes and unlikes for posts and comments
- OpenAPI 3.1 document at `/openapi.json` and Scalar UI at `/docs`
- Request IDs, consistent error envelopes, rate limiting, helmet, and CORS allowlisting
- Seed data for a usable local demo

## Requirements

- Node.js **24 or newer**
- Docker and Docker Compose (recommended for PostgreSQL)
- PostgreSQL 16 if running without Docker

## Quick start with Docker

```bash
cp .env.example .env
# Edit .env and set JWT_SECRET to at least 32 random characters.
docker compose up --build
```

The API is available at `http://localhost:3000`.

The container entrypoint applies pending migrations before starting the server. Seed the demo data once the API is healthy:

```bash
docker compose exec api npm run db:seed
```

Useful URLs:

| URL                                  | Description                   |
| ------------------------------------ | ----------------------------- |
| `http://localhost:3000/healthz`      | Liveness                      |
| `http://localhost:3000/readyz`       | Readiness (checks PostgreSQL) |
| `http://localhost:3000/docs`         | Scalar API reference          |
| `http://localhost:3000/openapi.json` | OpenAPI 3.1 document          |

If port `5432` is already in use, set `POSTGRES_PORT` in `.env` and update `DATABASE_URL` and `TEST_DATABASE_URL` to match.

## Local development

```bash
cp .env.example .env
npm ci
docker compose up -d db
npm run db:deploy
npm run db:seed
npm run dev
```

`npm run dev` runs `node --watch src/server.ts`. The database container also creates the `zblog_test` database for the test suite.

To run the API container with source watching and development defaults:

```bash
docker compose -f compose.yml -f compose.dev.yml up --build
```

Rebuild after changing `prisma/schema.prisma` so the generated Prisma client in the image is refreshed.

## Environment variables

| Variable                   | Default                 | Notes                                  |
| -------------------------- | ----------------------- | -------------------------------------- |
| `NODE_ENV`                 | `development`           | `development`, `test`, or `production` |
| `PORT`                     | `3000`                  |                                        |
| `DATABASE_URL`             | —                       | Required                               |
| `TEST_DATABASE_URL`        | —                       | Required by the test suite             |
| `JWT_SECRET`               | —                       | Required; at least 32 characters       |
| `JWT_ISSUER`               | `zblog-api`             |                                        |
| `JWT_AUDIENCE`             | `zblog-client`          |                                        |
| `ACCESS_TOKEN_TTL_SECONDS` | `900`                   | 15 minutes                             |
| `REFRESH_TOKEN_TTL_DAYS`   | `7`                     |                                        |
| `CORS_ORIGINS`             | `http://localhost:5173` | Comma-separated allowlist              |
| `LOG_LEVEL`                | `info`                  | pino level                             |
| `COOKIE_SECURE`            | `false`                 | Set `true` when serving over HTTPS     |
| `SEED_PASSWORD`            | `zblog-dev-password`    | Password for seeded demo users         |

Configuration is validated with Zod at startup. Invalid configuration exits before the server starts.

## API overview

Base path: `/api/v1`

| Method | Endpoint                  | Auth           |
| ------ | ------------------------- | -------------- |
| POST   | `/auth/register`          | Public         |
| POST   | `/auth/login`             | Public         |
| POST   | `/auth/refresh`           | Refresh cookie |
| POST   | `/auth/logout`            | Refresh cookie |
| GET    | `/auth/me`                | Bearer         |
| GET    | `/posts`                  | Public         |
| GET    | `/posts/:id`              | Public         |
| POST   | `/posts`                  | AUTHOR/ADMIN   |
| PATCH  | `/posts/:id`              | Owner/ADMIN    |
| DELETE | `/posts/:id`              | Owner/ADMIN    |
| GET    | `/posts/:postId/comments` | Public         |
| POST   | `/posts/:postId/comments` | Authenticated  |
| GET    | `/comments/:id`           | Public         |
| PATCH  | `/comments/:id`           | Owner/ADMIN    |
| DELETE | `/comments/:id`           | Owner/ADMIN    |
| PUT    | `/posts/:id/like`         | Authenticated  |
| DELETE | `/posts/:id/like`         | Authenticated  |
| PUT    | `/comments/:id/like`      | Authenticated  |
| DELETE | `/comments/:id/like`      | Authenticated  |

### Response envelopes

Collections:

```json
{
  "data": [],
  "meta": { "limit": 20, "nextCursor": null, "hasMore": false }
}
```

Single resources and like operations:

```json
{ "data": {} }
```

Errors:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "field": "content", "message": "Content is required" }],
    "requestId": "..."
  }
}
```

### Pagination

Collections use cursor pagination, never offset. Cursors are opaque base64url values encoding `createdAt|id`; pass `?limit=20&cursor=...`. Posts are newest-first; comments are oldest-first so threads read naturally.

### Soft deletes

Deleting a post or comment sets `deletedAt`; rows are never hard-deleted. Deleted posts disappear from the public API. Deleted comments remain in comment lists as placeholders (`content: null`, `author: null`, `likeCount: 0`, `isDeleted: true`) so replies keep their context.

## Seed data

`npm run db:seed` creates three idempotent users, three posts, a nested comment thread, and several post/comment likes.

| User     | Email                | Role   |
| -------- | -------------------- | ------ |
| `admin`  | `admin@zblog.local`  | ADMIN  |
| `author` | `author@zblog.local` | AUTHOR |
| `member` | `member@zblog.local` | USER   |

All seeded users share `SEED_PASSWORD` (`zblog-dev-password` by default). Seed credentials are for local development only.

## Scripts

| Script                 | Description                          |
| ---------------------- | ------------------------------------ |
| `npm run dev`          | Start the API with `node --watch`    |
| `npm start`            | Start the API                        |
| `npm run typecheck`    | Run `tsc --noEmit`                   |
| `npm run lint`         | Run ESLint                           |
| `npm run format`       | Format with Prettier                 |
| `npm run format:check` | Check formatting                     |
| `npm test`             | Run the Vitest integration suite     |
| `npm run db:generate`  | Generate the Prisma client           |
| `npm run db:migrate`   | Create/apply a development migration |
| `npm run db:deploy`    | Apply existing migrations            |
| `npm run db:seed`      | Seed demo data                       |
| `npm run db:studio`    | Open Prisma Studio                   |

## Testing

```bash
npm test
```

The suite runs against the real `zblog_test` PostgreSQL database. Global setup applies migrations; each test truncates the tables. Tests cover auth, posts, comments, likes, docs, and the rate limiter.

Required checks:

```bash
npm run typecheck && npm run lint && npm run format:check && npm test
```

## Docker

- `compose.yml` — PostgreSQL 16 and the production API image.
- `compose.dev.yml` — development overlay: `node --watch`, bind-mounted `src/` and `prisma/`, `COOKIE_SECURE=false`.
- `compose.prod.yml` — production overlay: `restart: unless-stopped` and `COOKIE_SECURE=true`.

The production image is multi-stage (`deps` → `build` → `production`), runs as the non-root `node` user, and applies `prisma migrate deploy` in the entrypoint before starting the server.

## Project structure

```text
src/
  config/          env validation and Prisma client
  docs/            OpenAPI document and Scalar route
  lib/             DTOs, errors, pagination, logger, password hashing
  middlewares/     auth, validation, rate limits, error handling
  modules/
    auth/          register, login, refresh, logout, me
    posts/         post CRUD and pagination
    comments/      comment CRUD and threading
    likes/         idempotent post/comment likes
  app.ts           Express app (no listen)
  server.ts        process lifecycle and graceful shutdown
  routes.ts        API route composition
prisma/
  schema.prisma    data model
  migrations/      SQL migrations
  seed.ts          idempotent demo data
tests/             Vitest + Supertest integration tests
```

Modules follow `route → controller → service → Prisma`. There is intentionally no repository layer: services own database access directly.

## Documentation

- [`docs/prd.md`](docs/prd.md) — product requirements and API contract
- [`docs/rate-limiting.md`](docs/rate-limiting.md) — limiter behavior and operational notes
- `/docs` — interactive Scalar API reference
- `/openapi.json` — generated OpenAPI 3.1 document
