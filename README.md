<div align="center">

# zBlog API

**A production-oriented REST API for a blogging platform.**

Built with Express 5, Prisma 7, PostgreSQL 16, and TypeScript.

[![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](Dockerfile)
[![Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)

[Overview](#overview) · [Features](#features) · [Architecture](#architecture) · [Quick start](#quick-start) · [API](#api) · [Testing](#testing) · [Deployment](#deployment)

</div>

## Table of contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [API](#api)
- [Authentication](#authentication)
- [Data model](#data-model)
- [Testing](#testing)
- [Deployment](#deployment)
- [Project structure](#project-structure)
- [Documentation](#documentation)
- [Contributing](#contributing)

## Overview

zBlog API is a complete backend for a small blogging platform. It supports user registration and authentication, role-based publishing, threaded comments, and idempotent likes. Content is soft-deleted so conversations and audit trails remain intact.

The API is built against [`docs/prd.md`](docs/prd.md) and ships with an OpenAPI 3.1 document, an interactive Scalar reference, a seeded demo dataset, and an integration test suite that runs against PostgreSQL.

> **Status:** Feature-complete for the documented scope, with 100+ integration tests.

## Features

### Authentication and authorization

- Registration, login, refresh-token rotation, logout, and current-user profile
- Argon2id password hashing
- Short-lived JWT access tokens
- Rotating, HttpOnly refresh cookies
- Strict refresh-token reuse detection: reusing a rotated token revokes the whole family
- Roles: `USER`, `AUTHOR`, and `ADMIN`
- Ownership checks for post and comment mutations

### Content

- Posts with cursor pagination, search, ownership checks, and soft delete
- Flat comment lists with `parentId` for client-side tree building
- Nested replies with parent validation
- Deleted-comment placeholders so replies keep their context
- Idempotent likes and unlikes for posts and comments
- Accurate `likeCount` and `likedByMe` fields

### API and operations

- Zod request validation
- OpenAPI 3.1 document at `/openapi.json`
- Interactive Scalar API reference at `/docs`
- Consistent error envelopes with request IDs
- Rate limiting, Helmet, and CORS allowlisting
- Structured logging with pino
- Multi-stage Docker build, non-root runtime, and graceful shutdown
- Idempotent seed data for local demos

## Architecture

```mermaid
flowchart LR
  Client[Client] --> API[Express 5 API]
  API --> Middleware[Middleware<br/>request ID · auth · validation · rate limits]
  Middleware --> Auth[Auth module]
  Middleware --> Posts[Posts module]
  Middleware --> Comments[Comments module]
  Middleware --> Likes[Likes module]
  Auth --> Prisma[Prisma Client]
  Posts --> Prisma
  Comments --> Prisma
  Likes --> Prisma
  Prisma --> DB[(PostgreSQL 16)]
```

The request path is deliberately simple:

```text
route → middleware → controller → service → Prisma → PostgreSQL
```

There is no repository layer. Services own database access directly, which keeps each feature module small and easy to trace.

| Module        | Responsibility                                                |
| ------------- | ------------------------------------------------------------- |
| `auth`        | Registration, login, refresh rotation, logout, current user   |
| `posts`       | Post CRUD, search, cursor pagination, ownership, soft delete  |
| `comments`    | Comment CRUD, nested replies, parent validation, placeholders |
| `likes`       | Idempotent post/comment likes and current like counts         |
| `docs`        | OpenAPI document generation and Scalar UI                     |
| `config`      | Environment validation and Prisma client initialization       |
| `lib`         | DTOs, errors, pagination, logging, and password hashing       |
| `middlewares` | Authentication, validation, rate limits, request IDs, errors  |

## Tech stack

| Layer            | Technology                                       |
| ---------------- | ------------------------------------------------ |
| Runtime          | Node.js 24 with native TypeScript type stripping |
| HTTP framework   | Express 5                                        |
| Language         | TypeScript 6                                     |
| ORM              | Prisma 7                                         |
| Database         | PostgreSQL 16                                    |
| Validation       | Zod 4                                            |
| API docs         | OpenAPI 3.1 + Scalar                             |
| Authentication   | `jose` JWT + Argon2id                            |
| Logging          | pino + pino-http                                 |
| Testing          | Vitest + Supertest                               |
| Containerization | Docker + Docker Compose                          |

## Quick start

### Prerequisites

- Node.js **24.x**
- Docker and Docker Compose (recommended for PostgreSQL)
- PostgreSQL 16 if running without Docker

### Docker

```bash
git clone <repository-url>
cd zblog
cp .env.example .env
# Set JWT_SECRET to at least 32 random characters.
docker compose up --build
```

The API is available at `http://localhost:3000`. The container entrypoint applies pending migrations before starting the server.

Seed the demo data once the API is healthy:

```bash
docker compose exec api npm run db:seed
```

| URL                                  | Description                   |
| ------------------------------------ | ----------------------------- |
| `http://localhost:3000/healthz`      | Liveness                      |
| `http://localhost:3000/readyz`       | Readiness (checks PostgreSQL) |
| `http://localhost:3000/docs`         | Scalar API reference          |
| `http://localhost:3000/openapi.json` | OpenAPI 3.1 document          |

If port `5432` is already in use, set `POSTGRES_PORT` in `.env` and update `DATABASE_URL` and `TEST_DATABASE_URL` to match.

To run the API container in watch mode with development defaults:

```bash
docker compose -f compose.yml -f compose.dev.yml up --build
```

For a hosted free deployment, see [Vercel + Neon](#vercel--neon).

### Local Node.js

<details>
<summary><strong>Run the API directly with Node.js</strong></summary>

```bash
cp .env.example .env
npm ci
npm run db:generate
docker compose up -d db
npm run db:deploy
npm run db:seed
npm run dev
```

`npm run db:generate` is required on a fresh clone because `generated/prisma` is gitignored. `npm run dev` runs `node --watch src/server.ts`.

The database container also creates the `zblog_test` database used by the test suite. If you use an existing PostgreSQL instance, create that database manually.

</details>

## Configuration

Copy `.env.example` to `.env` and adjust the values for your environment.

| Variable                   | Default                 | Required | Description                            |
| -------------------------- | ----------------------- | -------- | -------------------------------------- |
| `NODE_ENV`                 | `development`           | No       | `development`, `test`, or `production` |
| `PORT`                     | `3000`                  | No       | HTTP port                              |
| `DATABASE_URL`             | —                       | Yes      | PostgreSQL connection string           |
| `TEST_DATABASE_URL`        | —                       | Tests    | Test database connection string        |
| `JWT_SECRET`               | —                       | Yes      | At least 32 characters                 |
| `JWT_ISSUER`               | `zblog-api`             | No       | JWT issuer                             |
| `JWT_AUDIENCE`             | `zblog-client`          | No       | JWT audience                           |
| `ACCESS_TOKEN_TTL_SECONDS` | `900`                   | No       | Access token lifetime (15 minutes)     |
| `REFRESH_TOKEN_TTL_DAYS`   | `7`                     | No       | Refresh token lifetime                 |
| `CORS_ORIGINS`             | `http://localhost:5173` | No       | Comma-separated allowlist              |
| `LOG_LEVEL`                | `info`                  | No       | pino level                             |
| `COOKIE_SECURE`            | `false`                 | No       | Set `true` when serving over HTTPS     |
| `POSTGRES_DB`              | `zblog`                 | Compose  | Database name                          |
| `POSTGRES_USER`            | `zblog`                 | Compose  | Database user                          |
| `POSTGRES_PASSWORD`        | `zblog`                 | Compose  | Database password                      |
| `POSTGRES_PORT`            | `5432`                  | Compose  | Host port mapped to PostgreSQL         |
| `SEED_PASSWORD`            | `zblog-dev-password`    | No       | Password for seeded demo users         |

`DATABASE_URL` and `TEST_DATABASE_URL` must point at the PostgreSQL instance and credentials configured by the `POSTGRES_*` variables when using Docker Compose.

Configuration is validated with Zod at startup. Invalid configuration exits before the server starts.

## API

Interactive documentation: `http://localhost:3000/docs`  
OpenAPI document: `http://localhost:3000/openapi.json`  
Base URL: `http://localhost:3000/api/v1`

### Auth

| Method | Endpoint         | Auth           | Description                            |
| ------ | ---------------- | -------------- | -------------------------------------- |
| POST   | `/auth/register` | Public         | Create an account                      |
| POST   | `/auth/login`    | Public         | Issue an access token + refresh cookie |
| POST   | `/auth/refresh`  | Refresh cookie | Rotate the refresh token               |
| POST   | `/auth/logout`   | Refresh cookie | Revoke the refresh-token family        |
| GET    | `/auth/me`       | Bearer         | Return the current user                |

### Posts

| Method | Endpoint     | Auth         | Description                       |
| ------ | ------------ | ------------ | --------------------------------- |
| GET    | `/posts`     | Public       | List posts with cursor pagination |
| GET    | `/posts/:id` | Public       | Get a post                        |
| POST   | `/posts`     | AUTHOR/ADMIN | Create a post                     |
| PATCH  | `/posts/:id` | Owner/ADMIN  | Update a post                     |
| DELETE | `/posts/:id` | Owner/ADMIN  | Soft-delete a post                |

### Comments

| Method | Endpoint                  | Auth          | Description               |
| ------ | ------------------------- | ------------- | ------------------------- |
| GET    | `/posts/:postId/comments` | Public        | List comments for a post  |
| POST   | `/posts/:postId/comments` | Authenticated | Create a comment or reply |
| GET    | `/comments/:id`           | Public        | Get a comment             |
| PATCH  | `/comments/:id`           | Owner/ADMIN   | Update a comment          |
| DELETE | `/comments/:id`           | Owner/ADMIN   | Soft-delete a comment     |

### Likes

| Method | Endpoint             | Auth          | Description      |
| ------ | -------------------- | ------------- | ---------------- |
| PUT    | `/posts/:id/like`    | Authenticated | Like a post      |
| DELETE | `/posts/:id/like`    | Authenticated | Unlike a post    |
| PUT    | `/comments/:id/like` | Authenticated | Like a comment   |
| DELETE | `/comments/:id/like` | Authenticated | Unlike a comment |

### Response format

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

Common error codes include `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `EMAIL_TAKEN`, `USERNAME_TAKEN`, `RATE_LIMITED`, `DEPENDENCY_UNAVAILABLE`, and `INTERNAL`.

### Pagination

Collections use cursor pagination, never offset. Cursors are opaque base64url values encoding `createdAt|id`; pass `?limit=20&cursor=...`. Posts are newest-first; comments are oldest-first so threads read naturally.

### Soft deletes

Deleting a post or comment sets `deletedAt`; rows are never hard-deleted. Deleted posts disappear from the public API. Deleted comments remain in comment lists as placeholders (`content: null`, `author: null`, `likeCount: 0`, `isDeleted: true`) so replies keep their context.

## Authentication

- Access tokens are Bearer JWTs with a 15-minute default lifetime.
- Refresh tokens are stored in an HttpOnly cookie named `zblog_rt` with `SameSite=Lax` and `Path=/api/v1/auth`.
- Refresh tokens are rotated on every use. Reusing any rotated token revokes the entire family.
- Cookies are marked `Secure` when `COOKIE_SECURE=true`; use HTTPS in production.
- Rate limits are applied per IP, with stricter limits for registration, login, and refresh.

| Role     | Capabilities                                                 |
| -------- | ------------------------------------------------------------ |
| `USER`   | Read content, comment, and like                              |
| `AUTHOR` | Create posts, plus all `USER` capabilities                   |
| `ADMIN`  | Moderate any post or comment, plus all `AUTHOR` capabilities |

## Data model

```mermaid
erDiagram
  User ||--o{ Post : authors
  User ||--o{ Comment : authors
  User ||--o{ RefreshToken : owns
  User ||--o{ PostLike : gives
  User ||--o{ CommentLike : gives
  Post ||--o{ Comment : contains
  Post ||--o{ PostLike : receives
  Comment ||--o{ Comment : replies
  Comment ||--o{ CommentLike : receives
```

- `users` — case-insensitive `username` and `email` via PostgreSQL `citext`.
- `refresh_tokens` — hashed tokens, family IDs, expiry, and revocation timestamps.
- `posts` — authored content with soft-delete timestamps.
- `comments` — self-referencing `parentId` for replies and soft-delete timestamps.
- `post_likes` / `comment_likes` — one like per user per target, enforced by unique constraints.

## Testing

```bash
npm test
```

The suite runs against the real `zblog_test` PostgreSQL database. Global setup applies migrations; each test truncates the tables. The current suite contains **107 tests across 7 files** covering auth, posts, comments, likes, docs, health, and the rate limiter.

Before opening a pull request, run the same checks as CI:

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
```

The GitHub Actions workflow in [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs these checks on Node.js 24 with a PostgreSQL 16 service container.

## Deployment

### Docker

For a production-like run:

```bash
docker compose -f compose.yml -f compose.prod.yml up --build -d
```

The production overlay sets `COOKIE_SECURE=true` and `restart: unless-stopped`. The production image is multi-stage (`deps` → `build` → `production`), runs as the non-root `node` user, and applies `prisma migrate deploy` in the entrypoint before starting the server.

### Vercel + Neon

Vercel Hobby and Neon Free both run without a credit card. The API is deployed as a Vercel Function, and PostgreSQL is hosted by Neon.

1. Create a Neon project and copy both connection strings:
   - **Pooled** — the host contains `-pooler`. Use this for Vercel’s `DATABASE_URL`.
   - **Direct** — the host does not contain `-pooler`. Use this for migrations and seeding.
2. Push this repository to GitHub.
3. In Vercel, import the repository as a new project. Vercel detects the Express app from `src/app.ts`, and [`vercel.json`](vercel.json) runs `npm ci --include=dev` and `prisma generate` during the build.
4. Add these environment variables:

| Key                        | Value                                           |
| -------------------------- | ----------------------------------------------- |
| `NODE_ENV`                 | `production`                                    |
| `DATABASE_URL`             | Neon **pooled** connection string               |
| `JWT_SECRET`               | 32+ random characters                           |
| `JWT_ISSUER`               | `zblog-api`                                     |
| `JWT_AUDIENCE`             | `zblog-client`                                  |
| `ACCESS_TOKEN_TTL_SECONDS` | `900`                                           |
| `REFRESH_TOKEN_TTL_DAYS`   | `7`                                             |
| `CORS_ORIGINS`             | your frontend origin, or the Vercel project URL |
| `LOG_LEVEL`                | `info`                                          |
| `COOKIE_SECURE`            | `true`                                          |

Do not set `PORT`; Vercel provides it.

5. Deploy. Vercel prints a URL such as `https://zblog-api.vercel.app`.
6. Apply migrations and seed from your machine using the **direct** Neon URL:

```bash
DATABASE_URL='postgresql://...' npm run db:deploy
DATABASE_URL='postgresql://...' SEED_PASSWORD='choose-a-demo-password' npm run db:seed
```

7. Verify `https://<project>.vercel.app/healthz`, `/readyz`, and `/docs`.

Neon’s free database scales to zero after a few idle minutes, so the first request after a pause can be slower. Vercel does not run migrations during deploys; run `prisma migrate deploy` from your machine or CI. If Neon’s connection string includes `channel_binding=require` and the client rejects it, remove that parameter and keep `sslmode=require`.

> **Cookie note:** the refresh cookie is `SameSite=Lax`. If the frontend and API are on different sites, the browser will not send the refresh cookie cross-site. Use same-site domains, or adjust the cookie policy deliberately.

### Production checklist

- Set `JWT_SECRET` to a long random value.
- Set a strong `POSTGRES_PASSWORD`.
- Configure `CORS_ORIGINS` for your frontend.
- Terminate TLS in front of the API and keep `COOKIE_SECURE=true`.
- Persist and back up the PostgreSQL volume.
- Monitor `/healthz` and `/readyz`.
- Rate limits use an in-memory store; use a shared store such as Redis if you run multiple API instances.

## Project structure

```text
.
├── .github/workflows/ci.yml
├── prisma/
│   ├── migrations/
│   ├── schema.prisma
│   └── seed.ts
├── src/
│   ├── config/          Environment validation and Prisma client
│   ├── docs/            OpenAPI document and Scalar route
│   ├── lib/             DTOs, errors, pagination, logger, password hashing
│   ├── middlewares/     Auth, validation, rate limits, error handling
│   ├── modules/
│   │   ├── auth/        Register, login, refresh, logout, me
│   │   ├── posts/       Post CRUD and pagination
│   │   ├── comments/    Comment CRUD and threading
│   │   └── likes/       Idempotent post/comment likes
│   ├── app.ts           Express app (default export for Vercel, no listen)
│   ├── routes.ts        API route composition
│   └── server.ts        Process lifecycle and graceful shutdown
├── tests/               Vitest + Supertest integration tests
├── docs/                PRD and operational notes
├── compose.yml
├── compose.dev.yml
├── compose.prod.yml
├── vercel.json
├── Dockerfile
└── README.md
```

Modules follow `route → controller → service → Prisma`. There is intentionally no repository layer: services own database access directly.

## Documentation

- [`docs/prd.md`](docs/prd.md) — product requirements and API contract
- [`docs/rate-limiting.md`](docs/rate-limiting.md) — limiter behavior and operational notes
- `/docs` — interactive Scalar API reference
- `/openapi.json` — generated OpenAPI 3.1 document

## Contributing

1. Fork the repository and create a feature branch.
2. Use [`docs/prd.md`](docs/prd.md) as the source of truth for behavior.
3. Keep changes inside the relevant module and follow `route → controller → service → Prisma`.
4. Add or update integration tests.
5. Run `npm run typecheck`, `npm run lint`, `npm run format:check`, and `npm test`.
6. Open a pull request with a clear description and the motivation for the change.

Public API changes should be reflected in [`src/docs/openapi.ts`](src/docs/openapi.ts) and covered by [`tests/docs.test.ts`](tests/docs.test.ts).
