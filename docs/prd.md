# Product Requirements Document (PRD): zBlog API

| Field        | Value                                                              |
| ------------ | ------------------------------------------------------------------ |
| Document     | PRD — zBlog API v1.0                                               |
| Status       | Draft                                                              |
| Owner        | Ziad El-Sayed                                                      |
| Last updated | 2026-11-28                                                         |
| Target stack | Node.js 24 LTS · Express 5 · TypeScript · Prisma 7 · PostgreSQL 16 |

---

## Contents

1. [Overview](#1-overview)
2. [Goals and non-goals](#2-goals-and-non-goals)
3. [Users and roles](#3-users-and-roles)
4. [Architecture](#4-architecture)
5. [API conventions](#5-api-conventions)
6. [Functional requirements](#6-functional-requirements)
7. [Data model](#7-data-model)
8. [Authentication and security](#8-authentication-and-security)
9. [Validation rules](#9-validation-rules)
10. [Error handling](#10-error-handling)
11. [Configuration](#11-configuration)
12. [Operations](#12-operations)
13. [Milestones](#13-milestones)
14. [Dependencies](#14-dependencies)

> Requirements use the priority keywords **MUST** (required for v1.0), **SHOULD** (required unless explicitly deferred), and **MAY** (stretch or future work).

---

## 1. Overview

zBlog is a RESTful backend for a blogging platform. Users register, authenticate, publish posts, comment on posts and on other comments (arbitrary nesting), and like posts or comments. Content is soft-deleted rather than destroyed. Access is role-based.

| Concern          | Choice                                                  |
| ---------------- | ------------------------------------------------------- |
| Web framework    | Express 5 (native async error propagation)              |
| Data access      | Prisma 7 + `@prisma/adapter-pg`                         |
| Roles            | `Role` enum: `USER`, `AUTHOR`, `ADMIN`                  |
| Password hashing | Argon2id (OWASP recommendation)                         |
| Tokens           | `jose` JWT access token + opaque rotating refresh token |
| Validation       | Zod 4 — one schema for runtime and OpenAPI              |
| API docs         | OpenAPI 3.1 from Zod schemas; Scalar UI at `/docs`      |
| Logging          | `pino` + `pino-http`                                    |
| Tests            | Vitest + Supertest                                      |

### 1.1 Explicit product decisions

| Decision           | Choice                                                                     |
| ------------------ | -------------------------------------------------------------------------- |
| Public reading     | Yes — anonymous readers are a first-class audience                         |
| Registration role  | Always `USER` — `role` in the request body is ignored                      |
| Author promotion   | Seed script / direct DB in v1.0                                            |
| Comment nesting    | Arbitrary depth; flat API response with `parentId`; client builds the tree |
| Deleted comments   | Returned as `[deleted]` placeholders to preserve thread structure          |
| Like counts        | Computed with `COUNT` in v1.0                                              |
| Email verification | Deferred — column reserved, no mail pipeline in v1.0                       |
| API versioning     | Path prefix `/api/v1`                                                      |

---

## 2. Goals and non-goals

### 2.1 Goals

- Secure, role-based blogging API over REST.
- Nested comments on posts and on other comments.
- Likes on posts and comments with duplicate prevention.
- Soft deletion for auditability and recovery.
- Accurate OpenAPI document generated from the same schemas used at runtime.
- Production Express practices: layered code, validation, centralized errors, structured logging, tests, Docker, graceful shutdown.

### 2.2 Non-goals (v1.0)

- Rich-text or media upload.
- Real-time notifications or WebSockets.
- Email delivery, password reset, or email verification.
- OAuth / social login.
- Admin moderation UI or user-management endpoints.
- Full-text search (title `contains` filter is enough).
- Horizontal scaling or Redis-backed rate limiting.
- Hard-delete workflows.

---

## 3. Users and roles

### 3.1 Role enum

| Enum value | Persona | Description                                 |
| ---------- | ------- | ------------------------------------------- |
| `USER`     | Member  | Registered user. Can comment and like.      |
| `AUTHOR`   | Author  | Can also create and manage their own posts. |
| `ADMIN`    | Admin   | Can manage any post or comment.             |

Anonymous visitors can read posts and comments without registering.

### 3.2 Permission matrix

| Action                      | Anonymous | USER | AUTHOR | ADMIN |
| --------------------------- | --------- | ---- | ------ | ----- |
| Read posts and comments     | ✅        | ✅   | ✅     | ✅    |
| Register / log in           | ✅        | —    | —      | —     |
| Comment                     | ❌        | ✅   | ✅     | ✅    |
| Like / unlike               | ❌        | ✅   | ✅     | ✅    |
| Create post                 | ❌        | ❌   | ✅     | ✅    |
| Update / delete own post    | ❌        | ❌   | ✅     | ✅    |
| Update / delete any post    | ❌        | ❌   | ❌     | ✅    |
| Update / delete own comment | ❌        | ✅   | ✅     | ✅    |
| Update / delete any comment | ❌        | ❌   | ❌     | ✅    |

---

## 4. Architecture

### 4.1 Layer responsibilities

The codebase has four layers. Keep them strictly separated.

| Layer                   | Owns                                                                  | Must not                            |
| ----------------------- | --------------------------------------------------------------------- | ----------------------------------- |
| **Route**               | HTTP method, path, middleware order                                   | Contain business logic or DB calls  |
| **Controller**          | Read `req`, call one service, map result to a DTO, set status/headers | Query Prisma or build complex rules |
| **Service**             | Business rules, ownership checks, transactions                        | Touch `req`/`res` or Express types  |
| **Prisma / repository** | Data access and query composition                                     | Decide HTTP status codes            |

A Prisma model is **never** returned from a controller. Every response goes through an explicit DTO mapper — this is what prevents `passwordHash` from leaking.

Authorization is always enforced in the **service layer**, not only in the route guard. A route guard answers "is this user allowed to use this endpoint?"; the service answers "is this user allowed to touch **this row**?"

### 4.2 Project layout

```
zblog/
├── prisma/
│   ├── schema.prisma
│   ├── seed.ts
│   └── migrations/
├── src/
│   ├── config/
│   │   ├── env.ts               # Zod-validated process.env — fails fast at startup
│   │   └── prisma.ts            # Single PrismaClient instance
│   ├── modules/
│   │   ├── auth/
│   │   │   ├── auth.routes.ts
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.service.ts
│   │   │   ├── auth.schemas.ts
│   │   │   └── auth.tokens.ts
│   │   ├── posts/
│   │   │   ├── posts.routes.ts
│   │   │   ├── posts.controller.ts
│   │   │   ├── posts.service.ts
│   │   │   ├── posts.repository.ts
│   │   │   └── posts.schemas.ts
│   │   ├── comments/
│   │   │   ├── comments.routes.ts
│   │   │   ├── comments.controller.ts
│   │   │   ├── comments.service.ts
│   │   │   ├── comments.repository.ts
│   │   │   └── comments.schemas.ts
│   │   └── likes/
│   │       ├── likes.routes.ts
│   │       ├── likes.controller.ts
│   │       ├── likes.service.ts
│   │       └── likes.schemas.ts
│   ├── middlewares/
│   │   ├── authenticate.ts
│   │   ├── optionalAuthenticate.ts
│   │   ├── authorize.ts
│   │   ├── validate.ts
│   │   ├── requestId.ts
│   │   ├── rateLimit.ts
│   │   ├── notFound.ts
│   │   └── errorHandler.ts
│   ├── lib/
│   │   ├── errors.ts
│   │   ├── logger.ts
│   │   ├── pagination.ts
│   │   ├── password.ts
│   │   └── dto.ts
│   ├── routes.ts
│   ├── app.ts                   # Builds the Express app; never calls listen()
│   └── server.ts                # Calls listen() + graceful shutdown
├── tests/
├── .env.example
├── compose.yml
├── compose.dev.yml
├── compose.prod.yml
├── Dockerfile
├── package.json
└── tsconfig.json
```

`app.ts` must never call `app.listen()`. Integration tests import `app` and pass it directly to Supertest.

### 4.3 Express 5 async behavior

Express 5 forwards rejected promises from `async` handlers to the error middleware automatically. Do **not** wrap controllers in `try/catch` or use `express-async-handler`. Throw typed `AppError` instances from services and let the error middleware format them.

### 4.4 Global middleware order

1. `requestId`
2. `pino-http`
3. `helmet`
4. `cors`
5. `express.json({ limit: '100kb' })`
6. `cookie-parser`
7. Global rate limit
8. `/api/v1` routes
9. `notFound` (throws `NotFoundError`)
10. `errorHandler` (four-argument signature — always last)

---

## 5. API conventions

### 5.1 Base rules

- Base path: `/api/v1`.
- Content type: `application/json; charset=utf-8`.
- IDs: UUID v4 strings.
- Timestamps: ISO 8601 UTC, e.g. `2026-11-26T10:15:30.123Z`.
- JSON field names: `camelCase`. Database column names: `snake_case` via Prisma `@map` / `@@map`.
- Access token: `Authorization: Bearer <jwt>`.
- Refresh token: `HttpOnly` cookie — never in a JSON response body.
- Unknown request-body fields are stripped by Zod (not rejected).

### 5.2 Response envelopes

Single resource:

```json
{ "data": { "id": "...", "title": "Hello, Express" } }
```

Collection:

```json
{
  "data": [],
  "meta": { "limit": 20, "nextCursor": null, "hasMore": false }
}
```

`204 No Content` responses have no body.

### 5.3 Error envelope

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "field": "email", "message": "Invalid email address" }],
    "requestId": "01J8Z9K3V6Q2M4T7R1X8B5N0C2"
  }
}
```

- `message` is safe to show to a human.
- `details` is only present for validation or known conflicts.
- `requestId` always matches the `X-Request-Id` response header and the server log entry.
- Stack traces and raw Prisma errors never reach the client in production.

### 5.4 Status codes

| Code                         | When                                                        |
| ---------------------------- | ----------------------------------------------------------- |
| `200 OK`                     | Successful read, update, or idempotent like/unlike          |
| `201 Created`                | Resource created; includes `Location` header                |
| `204 No Content`             | Successful delete or logout                                 |
| `400 Bad Request`            | Malformed JSON or unsupported content type                  |
| `401 Unauthorized`           | Missing, invalid, or expired access token; bad credentials  |
| `403 Forbidden`              | Authenticated but not allowed to touch this resource        |
| `404 Not Found`              | Resource does not exist or is soft-deleted                  |
| `409 Conflict`               | Unique-field conflict (e.g. email or username taken)        |
| `413 Payload Too Large`      | Request body exceeds 100 kB                                 |
| `415 Unsupported Media Type` | Mutating request without `Content-Type: application/json`   |
| `422 Unprocessable Entity`   | Semantically invalid input, including path/query validation |
| `429 Too Many Requests`      | Rate limit exceeded; includes `Retry-After`                 |
| `500 Internal Server Error`  | Unexpected failure                                          |
| `503 Service Unavailable`    | Readiness check failed                                      |

### 5.5 Error codes

| HTTP | `code`                   | Meaning                                          |
| ---- | ------------------------ | ------------------------------------------------ |
| 400  | `BAD_REQUEST`            | Malformed JSON / missing body                    |
| 401  | `UNAUTHORIZED`           | Missing or invalid access token                  |
| 401  | `INVALID_CREDENTIALS`    | Wrong email or password (deliberately generic)   |
| 401  | `INVALID_REFRESH_TOKEN`  | Refresh token missing, expired, or revoked       |
| 403  | `FORBIDDEN`              | Authenticated but not the owner and not an admin |
| 404  | `NOT_FOUND`              | Resource missing or soft-deleted                 |
| 409  | `EMAIL_TAKEN`            | Email already registered                         |
| 409  | `USERNAME_TAKEN`         | Username already registered                      |
| 409  | `CONFLICT`               | Generic unique or foreign-key conflict           |
| 413  | `PAYLOAD_TOO_LARGE`      | Request body exceeds the configured limit        |
| 415  | `UNSUPPORTED_MEDIA_TYPE` | Request body is not JSON                         |
| 422  | `VALIDATION_ERROR`       | Field-level validation failed                    |
| 422  | `INVALID_PARENT_COMMENT` | Parent comment does not belong to this post      |
| 422  | `PARENT_COMMENT_DELETED` | Cannot reply to a soft-deleted comment           |
| 429  | `RATE_LIMITED`           | Too many requests                                |
| 500  | `INTERNAL`               | Unexpected error                                 |
| 503  | `DEPENDENCY_UNAVAILABLE` | Database not ready                               |

### 5.6 Pagination

All collections use cursor pagination, never offset.

- `limit`: integer, default `20`, min `1`, max `100`.
- `cursor`: opaque base64url of `createdAt|id`.
- Sort: `createdAt DESC, id DESC` (newest first).
- `meta.nextCursor` is `null` when there are no more rows.
- `meta.hasMore` is derived from fetching `limit + 1` rows.

### 5.7 Idempotency

- `PUT /posts/:id/like` — liking twice returns success and the current count.
- `DELETE /posts/:id/like` — unliking a non-existent like returns success.
- `DELETE` on posts/comments — deleting an already-deleted resource returns `204`.
- `POST` endpoints are **not** idempotent.

---

## 6. Functional requirements

### 6.1 Authentication

| Method | Endpoint                | Auth           |
| ------ | ----------------------- | -------------- |
| POST   | `/api/v1/auth/register` | Public         |
| POST   | `/api/v1/auth/login`    | Public         |
| POST   | `/api/v1/auth/refresh`  | Refresh cookie |
| POST   | `/api/v1/auth/logout`   | Refresh cookie |
| GET    | `/api/v1/auth/me`       | Access token   |

#### POST `/api/v1/auth/register`

Request: `{ username, email, password }`

Response `201`:

```json
{
  "data": {
    "user": { "id", "username", "email", "role", "createdAt" },
    "accessToken": "eyJ...",
    "tokenType": "Bearer",
    "expiresIn": 900
  }
}
```

Headers: `Location: /api/v1/auth/me`, `Set-Cookie: zblog_rt=...; HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth; Max-Age=604800`

Rules:

- `MUST` normalize `email` to lowercase and trim whitespace.
- `MUST` hash the password with Argon2id. Never store or log plaintext.
- `MUST` assign role `USER`. A `role` field in the request body is ignored.
- `MUST` return `409 EMAIL_TAKEN` or `409 USERNAME_TAKEN` on conflict.
- `MUST` create a refresh-token family and set the cookie.
- `MUST` return `422 VALIDATION_ERROR` with field details for invalid input.
- `SHOULD` rate limit per IP.

#### POST `/api/v1/auth/login`

Request: `{ email, password }`

Response `200`: same `data` shape as registration.

Rules:

- `MUST` return `401 INVALID_CREDENTIALS` with the **same** message for an unknown email and a wrong password.
- `MUST` perform a dummy Argon2 verification when the user is not found, to reduce timing differences.
- `MUST` issue a new access token and a new refresh token.
- `SHOULD` rate limit per IP and per email.

#### POST `/api/v1/auth/refresh`

No body — refresh token is read from the `zblog_rt` cookie.

Response `200`: `{ data: { accessToken, tokenType, expiresIn } }`

Rules:

- `MUST` hash the presented token with SHA-256 and look up `refresh_tokens.token_hash`.
- `MUST` reject missing, unknown, expired, or revoked tokens with `401 INVALID_REFRESH_TOKEN`.
- `MUST` rotate: revoke the old row, create a new row in the same `family_id`, set a new cookie.
- `MUST` treat reuse of an already-revoked token as a compromise: revoke the **entire family** and return `401`.
- `MUST` run rotation inside a database transaction.
- `MUST` validate the `Origin` header against the CORS allowlist (CSRF defense).

#### POST `/api/v1/auth/logout`

Rules:

- `MUST` revoke the refresh token from the cookie if present.
- `MUST` clear the cookie (`Max-Age=0`).
- `MUST` return `204` even if the token was already revoked.

#### GET `/api/v1/auth/me`

Response `200`: `{ data: { id, username, email, role, createdAt } }`

---

### 6.2 Blog posts

| Method | Endpoint            | Auth            |
| ------ | ------------------- | --------------- |
| GET    | `/api/v1/posts`     | Public          |
| GET    | `/api/v1/posts/:id` | Public          |
| POST   | `/api/v1/posts`     | AUTHOR or ADMIN |
| PATCH  | `/api/v1/posts/:id` | Owner or ADMIN  |
| DELETE | `/api/v1/posts/:id` | Owner or ADMIN  |

#### GET `/api/v1/posts`

Query params: `cursor`, `limit` (default 20), `authorId` (UUID filter), `q` (case-insensitive title search, max 100 chars).

Response `200`:

```json
{
  "data": [{
    "id", "title", "excerpt",
    "author": { "id", "username" },
    "likeCount", "commentCount",
    "createdAt", "updatedAt"
  }],
  "meta": { "limit", "nextCursor", "hasMore" }
}
```

Rules:

- `MUST` exclude soft-deleted posts (`deletedAt != null`).
- `MUST` return a summary (`excerpt` = first 200 chars of `content`), not the full body.
- `MUST` compute `likeCount` and `commentCount` with Prisma `_count`; count only comments where `deletedAt: null`.
- `SHOULD` include `likedByMe` when a valid access token is present (optional auth).

#### GET `/api/v1/posts/:id`

Response `200`: same as list item + full `content` + `likedByMe`.

Rules:

- `MUST` return `404 NOT_FOUND` for a missing or soft-deleted post.

#### POST `/api/v1/posts`

Request: `{ title, content }`

Response `201`: full post DTO + `Location` header.

Rules:

- `MUST` require role `AUTHOR` or `ADMIN`.
- `MUST` take `authorId` from the access token, never from the body.

#### PATCH `/api/v1/posts/:id`

Request: at least one of `{ title, content }`.

Rules:

- `MUST` allow only the author or an `ADMIN`.
- `MUST` return `403 FORBIDDEN` when the post exists but the caller is not the owner.
- `MUST` return `404 NOT_FOUND` when the post is missing or soft-deleted.

#### DELETE `/api/v1/posts/:id`

Rules:

- `MUST` allow only the author or an `ADMIN`.
- `MUST` set `deletedAt = now()`. Never hard-delete in v1.0.
- `MUST` return `404` if the post never existed.
- `MUST` return `204` if the post was already soft-deleted.

---

### 6.3 Comments

| Method | Endpoint                         | Auth           |
| ------ | -------------------------------- | -------------- |
| GET    | `/api/v1/posts/:postId/comments` | Public         |
| GET    | `/api/v1/comments/:id`           | Public         |
| POST   | `/api/v1/posts/:postId/comments` | Authenticated  |
| PATCH  | `/api/v1/comments/:id`           | Owner or ADMIN |
| DELETE | `/api/v1/comments/:id`           | Owner or ADMIN |

#### Comment DTO

```json
{
  "id", "postId", "parentId",
  "content": "Nice post!",
  "author": { "id", "username" },
  "likeCount", "likedByMe",
  "isDeleted": false,
  "createdAt", "updatedAt"
}
```

Deleted comment placeholder: `content: null`, `author: null`, `likeCount: 0`, `isDeleted: true`.

#### GET `/api/v1/posts/:postId/comments`

Rules:

- `MUST` return a **flat** list ordered by `createdAt ASC, id ASC`. The client builds the tree from `parentId`.
- `MUST` include soft-deleted comments as placeholders (so replies keep their context).
- `MUST` return `404 NOT_FOUND` if the post is missing or soft-deleted.
- `MUST` paginate with the same cursor contract.

#### GET `/api/v1/comments/:id`

- `MUST` return `404 NOT_FOUND` for a missing or soft-deleted comment.

#### POST `/api/v1/posts/:postId/comments`

Request: `{ content, parentId? }`

Rules:

- `MUST` require an authenticated user (any role).
- `MUST` take `authorId` from the access token.
- `MUST` return `404 NOT_FOUND` if the post is missing or deleted.
- `MUST` validate that `parentId`, when present, exists and belongs to the same post; otherwise `422 INVALID_PARENT_COMMENT`.
- `MUST` reject replies to a soft-deleted parent with `422 PARENT_COMMENT_DELETED`.
- `MUST` return `201` with the comment DTO and a `Location` header.

#### PATCH `/api/v1/comments/:id`

- `MUST` allow only the author or an `ADMIN`.
- `MUST` accept `content` only.
- `MUST` return `404` for a missing or deleted comment.

#### DELETE `/api/v1/comments/:id`

- `MUST` allow only the author or an `ADMIN`.
- `MUST` set `deletedAt = now()`. Never delete replies.
- `MUST` return `204` if the comment was already soft-deleted.
- `MUST` keep replies visible with the deleted parent as a placeholder.

---

### 6.4 Likes

| Method | Endpoint                    | Auth          |
| ------ | --------------------------- | ------------- |
| PUT    | `/api/v1/posts/:id/like`    | Authenticated |
| DELETE | `/api/v1/posts/:id/like`    | Authenticated |
| PUT    | `/api/v1/comments/:id/like` | Authenticated |
| DELETE | `/api/v1/comments/:id/like` | Authenticated |

Response `200` for all four: `{ "data": { "liked": true, "likeCount": 4 } }`

Rules:

- `MUST` return `404 NOT_FOUND` if the target is missing or soft-deleted.
- `MUST` enforce one like per user per target with a database unique constraint.
- `MUST` treat a duplicate `PUT` as success (not `409`).
- `MUST` treat a `DELETE` with no existing like as success.
- `MUST` return the updated `likeCount` so the client does not need a second request.
- `SHOULD` handle a concurrent duplicate insert by catching Prisma `P2002` and returning the current count.

---

### 6.5 Health

| Method | Endpoint   | Description                      |
| ------ | ---------- | -------------------------------- |
| GET    | `/healthz` | Liveness: process is running     |
| GET    | `/readyz`  | Readiness: database is reachable |

`/healthz` → `200 { "status": "ok" }`. Never touches the database.

`/readyz` → `200 { "status": "ready", "checks": { "database": "up" } }` or `503 { "status": "not_ready", "checks": { "database": "down" } }`.

---

## 7. Data model

### 7.1 Entity-relationship diagram

```mermaid
erDiagram
    USERS ||--o{ POSTS : writes
    USERS ||--o{ COMMENTS : writes
    USERS ||--o{ POST_LIKES : gives
    USERS ||--o{ COMMENT_LIKES : gives
    USERS ||--o{ REFRESH_TOKENS : owns
    POSTS ||--o{ COMMENTS : contains
    POSTS ||--o{ POST_LIKES : receives
    COMMENTS ||--o{ COMMENTS : replies_to
    COMMENTS ||--o{ COMMENT_LIKES : receives

    USERS {
        uuid id PK
        citext username UK
        citext email UK
        varchar password_hash
        enum role
        timestamptz created_at
        timestamptz updated_at
    }

    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        varchar token_hash UK
        uuid family_id
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }

    POSTS {
        uuid id PK
        varchar title
        text content
        uuid author_id FK
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    COMMENTS {
        uuid id PK
        text content
        uuid post_id FK
        uuid parent_id FK
        uuid author_id FK
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }

    POST_LIKES {
        uuid id PK
        uuid user_id FK
        uuid post_id FK
        timestamptz created_at
    }

    COMMENT_LIKES {
        uuid id PK
        uuid user_id FK
        uuid comment_id FK
        timestamptz created_at
    }
```

### 7.2 Prisma schema

```prisma
// prisma/schema.prisma
generator client {
  provider = "prisma-client"
  output   = "../generated/prisma"
}

datasource db {
  provider = "postgresql"
}

enum Role {
  USER
  AUTHOR
  ADMIN
}

model User {
  id              String    @id @default(uuid()) @db.Uuid
  username        String    @unique @db.Citext
  email           String    @unique @db.Citext
  passwordHash    String    @map("password_hash") @db.VarChar(255)
  role            Role      @default(USER)
  emailVerifiedAt DateTime? @map("email_verified_at") @db.Timestamptz(6)
  createdAt       DateTime  @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt       DateTime  @updatedAt @map("updated_at") @db.Timestamptz(6)

  posts         Post[]
  comments      Comment[]
  postLikes     PostLike[]
  commentLikes  CommentLike[]
  refreshTokens RefreshToken[]

  @@map("users")
}

model RefreshToken {
  id        String    @id @default(uuid()) @db.Uuid
  userId    String    @map("user_id") @db.Uuid
  tokenHash String    @unique @map("token_hash") @db.VarChar(64)
  familyId  String    @map("family_id") @db.Uuid
  expiresAt DateTime  @map("expires_at") @db.Timestamptz(6)
  revokedAt DateTime? @map("revoked_at") @db.Timestamptz(6)
  createdAt DateTime  @default(now()) @map("created_at") @db.Timestamptz(6)

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([familyId])
  @@map("refresh_tokens")
}

model Post {
  id        String    @id @default(uuid()) @db.Uuid
  title     String    @db.VarChar(200)
  content   String    @db.Text
  authorId  String    @map("author_id") @db.Uuid
  deletedAt DateTime? @map("deleted_at") @db.Timestamptz(6)
  createdAt DateTime  @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt DateTime  @updatedAt @map("updated_at") @db.Timestamptz(6)

  author   User       @relation(fields: [authorId], references: [id], onDelete: Restrict)
  comments Comment[]
  likes    PostLike[]

  @@index([authorId])
  @@map("posts")
}

model Comment {
  id        String    @id @default(uuid()) @db.Uuid
  content   String    @db.Text
  postId    String    @map("post_id") @db.Uuid
  parentId  String?   @map("parent_id") @db.Uuid
  authorId  String    @map("author_id") @db.Uuid
  deletedAt DateTime? @map("deleted_at") @db.Timestamptz(6)
  createdAt DateTime  @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt DateTime  @updatedAt @map("updated_at") @db.Timestamptz(6)

  post    Post      @relation(fields: [postId], references: [id], onDelete: Cascade)
  parent  Comment?  @relation("CommentReplies", fields: [parentId], references: [id])
  replies Comment[] @relation("CommentReplies")
  author  User      @relation(fields: [authorId], references: [id], onDelete: Restrict)
  likes   CommentLike[]

  @@index([postId])
  @@index([parentId])
  @@map("comments")
}

model PostLike {
  id        String   @id @default(uuid()) @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  postId    String   @map("post_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(6)

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  post Post @relation(fields: [postId], references: [id], onDelete: Cascade)

  @@unique([userId, postId])
  @@map("post_likes")
}

model CommentLike {
  id        String   @id @default(uuid()) @db.Uuid
  userId    String   @map("user_id") @db.Uuid
  commentId String   @map("comment_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(6)

  user    User    @relation(fields: [userId], references: [id], onDelete: Cascade)
  comment Comment @relation(fields: [commentId], references: [id], onDelete: Cascade)

  @@unique([userId, commentId])
  @@map("comment_likes")
}
```

### 7.3 Constraints and indexes

Two things require hand-written SQL in a custom migration:

1. The `citext` extension must exist before the first migration creates `citext` columns.
2. Partial indexes keep soft-deleted rows out of the hot read path.

```bash
# Create the first migration without applying, prepend the extension, then apply:
npx prisma migrate dev --create-only --name init
# Add at the top of the generated SQL:  CREATE EXTENSION IF NOT EXISTS citext;
npx prisma migrate dev

# Add partial indexes in a second migration:
npx prisma migrate dev --create-only --name add_partial_indexes
```

```sql
CREATE INDEX IF NOT EXISTS idx_posts_visible
  ON posts (created_at DESC, id DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_comments_visible_post
  ON comments (post_id, created_at ASC, id ASC)
  WHERE deleted_at IS NULL;
```

**Why citext?** Makes `username` and `email` unique case-insensitively without `LOWER()` functional indexes.

**Why two like tables instead of one polymorphic table?** Type-safe foreign keys and simpler unique constraints in Prisma. No `CHECK` constraint workaround needed.

**Why `onDelete: Restrict` on author FKs?** Prevents accidental orphaning of content. Account deletion is out of scope; a future `deletedAt` on `User` should replace hard deletion.

### 7.4 Soft-delete rules

| Operation               | Effect                                                               |
| ----------------------- | -------------------------------------------------------------------- |
| Delete post             | `posts.deleted_at = now()`; comments remain                          |
| Delete comment          | `comments.deleted_at = now()`; replies remain                        |
| Read posts              | Always filter `deletedAt: null`                                      |
| Read comments           | Include deleted rows as placeholders (but only under a visible post) |
| `GET /comments/:id`     | Return `404` if the comment is deleted                               |
| Like a deleted target   | Return `404`                                                         |
| Update a deleted target | Return `404`                                                         |

### 7.5 DTO rules

| DTO                | Expose                                                                                             | Never expose            |
| ------------------ | -------------------------------------------------------------------------------------------------- | ----------------------- |
| `UserDto`          | `id`, `username`, `email`, `role`, `createdAt`                                                     | `passwordHash`          |
| `AuthorSummaryDto` | `id`, `username`                                                                                   | `email`, `role`         |
| `PostSummaryDto`   | `id`, `title`, `excerpt`, `author`, `likeCount`, `commentCount`, `createdAt`, `updatedAt`          | `content`, `deletedAt`  |
| `PostDto`          | Same as summary + `content`, `likedByMe`                                                           | `deletedAt`             |
| `CommentDto`       | `id`, `postId`, `parentId`, `content`, `author`, `likeCount`, `likedByMe`, `isDeleted`, timestamps | `authorId`, `deletedAt` |

`excerpt` = first 200 characters of `content`, trailing whitespace trimmed. Computed in the DTO mapper, not stored.

---

## 8. Authentication and security

### 8.1 Password handling

- Minimum 8 characters, maximum 128.
- Hash with **Argon2id**: `memoryCost: 19456`, `timeCost: 2`, `parallelism: 1` (OWASP baseline).
- On login with an unknown email, verify against a precomputed dummy hash to equalize timing.
- Never log passwords, hashes, or request bodies on auth routes.

### 8.2 Token model

| Token   | Format                     | Lifetime   | Storage                          | Transport               |
| ------- | -------------------------- | ---------- | -------------------------------- | ----------------------- |
| Access  | JWT (HS256)                | 15 minutes | Client memory                    | `Authorization: Bearer` |
| Refresh | 32 random bytes, base64url | 7 days     | SHA-256 hash in `refresh_tokens` | `HttpOnly` cookie       |

Access-token claims: `sub` (user id), `role`, `iss`, `aud`, `iat`, `exp`, `jti`. No email, username, or other PII.

### 8.3 Refresh-token rotation and reuse detection

Each login creates a new `family_id`. On every refresh:

1. Hash the cookie value and look up the row.
2. Missing → `401`. Expired → `401`.
3. `revokedAt != null` → reuse detected: **revoke the entire family**, return `401`.
4. In a transaction: revoke the old row, create a new row in the same family, set a new cookie, return a new access token.

### 8.4 Cookies and CSRF

```http
Set-Cookie: zblog_rt=<token>; HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth; Max-Age=604800
```

- `Path=/api/v1/auth` limits the cookie to refresh/logout routes.
- `POST /auth/refresh` and `/auth/logout` validate the `Origin` header when present.
- `Access-Control-Allow-Credentials: true` only for allowlisted origins; wildcard CORS is forbidden with credentials.

### 8.5 Transport and headers

- `helmet()` with defaults; enable HSTS in production.
- `cors({ origin: allowlist, credentials: true })`.
- `express.json({ limit: '100kb' })`.
- `app.disable('x-powered-by')`.
- `app.set('trust proxy', 1)` when running behind a reverse proxy.

### 8.6 Rate limiting

| Scope                 | Limit            | Key        |
| --------------------- | ---------------- | ---------- |
| Global                | 100 req / minute | IP         |
| `POST /auth/register` | 10 / minute      | IP         |
| `POST /auth/login`    | 10 / minute      | IP         |
| `POST /auth/login`    | 5 / minute       | email + IP |
| `POST /auth/refresh`  | 30 / minute      | IP         |

Use `express-rate-limit`. Return `429 RATE_LIMITED` with `Retry-After`.

### 8.7 Logging redaction

Pino must redact: `req.headers.authorization`, `req.headers.cookie`, `res.headers["set-cookie"]`, `password`, `passwordHash`, `token` (and nested equivalents).

---

## 9. Validation rules

| Field                        | Rules                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------ | ----- |
| `username`                   | 3–32 chars, `^[a-zA-Z0-9_]+$`, unique case-insensitively                       |
| `email`                      | Valid email, max 254 chars, normalized to lowercase, unique case-insensitively |
| `password`                   | 8–128 chars                                                                    |
| `post.title`                 | 3–200 chars after trim                                                         |
| `post.content`               | 1–50,000 chars after trim                                                      |
| `comment.content`            | 1–2,000 chars after trim                                                       |
| `id` / `postId` / `parentId` | UUID                                                                           |
| `cursor`                     | URL-safe base64, decodable to `createdAt                                       | uuid` |
| `limit`                      | Integer 1–100, default 20                                                      |
| `q`                          | 1–100 chars                                                                    |

Implement using Zod schemas in `*.schemas.ts` files and a `validate(schemas)` middleware factory that parses `body`, `params`, and `query`. Validation errors return `422 VALIDATION_ERROR` with a `details` array of `{ field, message }` objects.

> **Note on Express 5:** `req.query` is a read-only getter. Store validated query values in `res.locals.validatedQuery` rather than trying to overwrite `req.query`.

---

## 10. Error handling

### 10.1 Error classes

Create a base `AppError` class with `statusCode`, `code`, and optional `details`. Extend it into named subclasses: `NotFoundError` (404), `ForbiddenError` (403), `ConflictError` (409). Services throw these; the error middleware formats them into the error envelope.

### 10.2 Prisma error mapping

| Prisma code | Meaning                     | HTTP                                                      |
| ----------- | --------------------------- | --------------------------------------------------------- |
| `P2002`     | Unique constraint violation | `409` with `EMAIL_TAKEN`, `USERNAME_TAKEN`, or `CONFLICT` |
| `P2003`     | Foreign-key violation       | `409 CONFLICT`                                            |
| `P2025`     | Record not found            | `404 NOT_FOUND`                                           |
| `P1001`     | Database unreachable        | `503 DEPENDENCY_UNAVAILABLE`                              |

Map these in the error middleware. Never leak the raw Prisma message.

The Express JSON parser also throws two non-`AppError` shapes that need explicit mapping:

- `SyntaxError` with `type: 'entity.parse.failed'` → `400 BAD_REQUEST`
- `PayloadTooLargeError` with `type: 'entity.too.large'` → `413 PAYLOAD_TOO_LARGE`

---

## 11. Configuration

### 11.1 Environment variables

| Variable                   | Default                 | Notes                                  |
| -------------------------- | ----------------------- | -------------------------------------- |
| `NODE_ENV`                 | `development`           | `development`, `test`, or `production` |
| `PORT`                     | `3000`                  |                                        |
| `DATABASE_URL`             | —                       | Required                               |
| `JWT_SECRET`               | —                       | Required; min 32 chars in production   |
| `JWT_ISSUER`               | `zblog-api`             |                                        |
| `JWT_AUDIENCE`             | `zblog-client`          |                                        |
| `ACCESS_TOKEN_TTL_SECONDS` | `900`                   |                                        |
| `REFRESH_TOKEN_TTL_DAYS`   | `7`                     |                                        |
| `CORS_ORIGINS`             | `http://localhost:5173` | Comma-separated list                   |
| `LOG_LEVEL`                | `info`                  | pino level                             |
| `COOKIE_SECURE`            | `false`                 | Set `true` in production               |

Validate all variables with Zod at startup. If any are missing or invalid, log the errors and call `process.exit(1)`. Never let a bad config surface on the first request.

---

## 12. Operations

### 12.1 Graceful shutdown

On `SIGTERM` or `SIGINT`:

1. Stop accepting new connections (`server.close`).
2. Wait for in-flight requests to finish.
3. Disconnect Prisma (`prisma.$disconnect()`).
4. Exit `0`; force exit after 10 seconds.

### 12.2 Docker

Multi-stage `Dockerfile`: `deps` → `build` (runs `prisma generate` + `tsc --noEmit`) → `production` (slim runtime, non-root `node` user).

`docker-entrypoint.sh` runs `prisma migrate deploy` then starts the server. This is acceptable for a single-instance deployment; in multi-instance production, run migrations as a separate one-shot job.

`compose.yml`: `db` service (PostgreSQL 16) + `api` service. Use `depends_on: condition: service_healthy`.

- `compose.dev.yml`: bind-mount `src/`, use `node --watch src/server.ts`.
- `compose.prod.yml`: `restart: unless-stopped`, production env defaults.

### 12.3 Migrations and seeding

```bash
# First migration (prepend CREATE EXTENSION IF NOT EXISTS citext; to the SQL)
npx prisma migrate dev --create-only --name init && npx prisma migrate dev

# Partial indexes
npx prisma migrate dev --create-only --name add_partial_indexes && npx prisma migrate dev

# In containers / CI
npx prisma migrate deploy

# Seed
npx prisma db seed
```

The seed script creates three users (`admin`, `author`, `member`) with appropriate roles, three posts, a root comment with two nested replies, and several likes. Seed passwords are for local development only.

---

## 13. Milestones

| #      | Milestone                                                                                                                  | Exit criteria                                                                                 |
| ------ | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **M0** | Skeleton: repo layout, `env.ts`, Prisma schema, Docker Compose, logger, request ID, error/404 middleware, health endpoints | `docker compose up` starts; `/healthz` and `/readyz` return `200`; `npm run typecheck` passes |
| **M1** | Auth: register, login, refresh, logout, me; Argon2id; rotating refresh tokens; rate limits                                 | Reuse detection revokes the family; response never contains `passwordHash`                    |
| **M2** | Posts: list, detail, create, patch, soft delete; cursor pagination; ownership checks; OpenAPI + Scalar                     | All post endpoints documented at `/docs`; soft delete hides the post                          |
| **M3** | Comments: list, detail, create/reply, patch, soft delete; parent validation; deleted placeholders                          | Nested thread survives parent deletion                                                        |
| **M4** | Likes: like/unlike posts and comments; counts; idempotency; unique constraints                                             | Duplicate and concurrent like return success, not `409`                                       |
| **M5** | Hardening: helmet, CORS, rate limits, seed script, production Docker target, tests, README                                 | `npm run typecheck && npm run lint && npm test` green; seed produces a usable demo dataset    |

**Sequencing rule:** do not start M3 before M2 is working, and do not start M4 before M3. Authorization and soft-delete semantics are foundational.

---

## 14. Dependencies

| Package                                | Purpose                      |
| -------------------------------------- | ---------------------------- |
| `express`                              | HTTP framework               |
| `zod`                                  | Validation                   |
| `@prisma/client`, `@prisma/adapter-pg` | Database client              |
| `jose`                                 | JWT signing and verification |
| `argon2`                               | Password hashing             |
| `pino`, `pino-http`                    | Structured logging           |
| `helmet`                               | Security headers             |
| `cors`                                 | Cross-origin policy          |
| `express-rate-limit`                   | Rate limiting                |
| `cookie-parser`                        | Refresh-token cookie parsing |
| `dotenv`                               | Local env loading            |
| `zod-openapi`                          | OpenAPI 3.1 generation       |
| `@scalar/express-api-reference`        | Interactive API docs UI      |

Dev dependencies: `prisma`, `typescript`, `@types/express`, `@types/node`, `@types/cors`, `@types/cookie-parser`, `vitest`, `supertest`, `@types/supertest`, `eslint`, `prettier`.

### TypeScript config (key options)

```json
{
  "compilerOptions": {
    "target": "esnext",
    "module": "nodenext",
    "rewriteRelativeImportExtensions": true,
    "erasableSyntaxOnly": true,
    "noEmit": true,
    "strict": true
  }
}
```

`erasableSyntaxOnly: true` means no TypeScript `enum`, `namespace`, or constructor parameter properties — use `const` objects with union types instead. This keeps the source runnable by Node 24's native type stripper with no build step.
