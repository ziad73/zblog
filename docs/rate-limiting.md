# Rate limiting

The API uses [`express-rate-limit`](https://express-rate-limit.mintlify.app/) v8 with
its default in-memory store. Limits are fixed by the PRD (§8.6) and are **not**
environment-configurable.

## Limits

| Scope                        | Key        | Limit        | Enforced in                       |
| ---------------------------- | ---------- | ------------ | --------------------------------- |
| All routes                   | IP         | 100 / minute | `src/app.ts`                      |
| `POST /api/v1/auth/register` | IP         | 10 / minute  | `src/modules/auth/auth.routes.ts` |
| `POST /api/v1/auth/login`    | IP         | 10 / minute  | `src/modules/auth/auth.routes.ts` |
| `POST /api/v1/auth/login`    | email + IP | 5 / minute   | `src/modules/auth/auth.routes.ts` |
| `POST /api/v1/auth/refresh`  | IP         | 30 / minute  | `src/modules/auth/auth.routes.ts` |

- Login passes through **two** limiters; a request must satisfy both.
- `logout` has no endpoint-specific limiter, only the global one.
- Every window is 60 seconds (fixed window, the `express-rate-limit` default).

## Where it runs

Global order is fixed by PRD §4.4:

```text
requestId
pino-http
helmet
cors
express.json({ limit: '100kb' })
cookie-parser
global rate limit          ← 100/min per IP
/api/v1 routes
notFound
errorHandler
```

Auth route order:

```ts
// register
registerRateLimit → requireJson → validate → controller

// login
loginIpRateLimit → loginEmailRateLimit → requireJson → validate → controller

// refresh
validateOrigin → refreshRateLimit → controller
```

Consequences:

- Body parsing happens before the global limiter (PRD order), so malformed or
  oversized JSON is rejected by `express.json` before it is counted.
- Route limiters run before validation, so invalid attempts still consume quota.
  That is intentional: bad credentials are exactly what should be slowed down.
- `loginEmailRateLimit` can read `req.body.email` because `express.json()` has
  already run globally.

## Keys

### IP

`ipKeyGenerator(req.ip ?? '')`:

- IPv4 → the address itself.
- IPv6 → a CIDR subnet (default `/56`), so one host cannot dodge the limit by
  cycling addresses inside its prefix.
- In production `app.set('trust proxy', 1)` makes `req.ip` the client address
  behind one reverse proxy. Never use `trust proxy: true` with an untrusted
  proxy: every client would share the proxy's key.

### email + IP

```ts
`${email.trim().toLowerCase()}|${ipKeyGenerator(req.ip ?? '')}`
```

- `email` comes from the parsed body. If it is not a string (missing/invalid),
  the key falls back to `|IP`, so the limiter still applies.
- The composite key prevents one IP from locking out every account, and one
  account from being hammered from many IPs without hitting the per-IP limit.

## Response

Every limiter uses the same custom handler:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 60
RateLimit: "default";r=0;t=60
Content-Type: application/json; charset=utf-8
```

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many requests",
    "requestId": "6f1c…"
  }
}
```

- `Retry-After` is `ceil(windowMs / 1000)`, i.e. `60`.
- `standardHeaders: 'draft-8'` emits the `RateLimit` header; `legacyHeaders:
  false` suppresses `X-RateLimit-*`.
- The envelope is produced by the shared error handler, so it carries
  `requestId` like every other error.

## Implementation

`src/middlewares/rateLimit.ts`:

- `createRateLimit(options)` merges PRD defaults with overrides. It is used by
  the app and by tests.
- Defaults: `windowMs: 60_000`, `standardHeaders: 'draft-8'`,
  `legacyHeaders: false`, custom 429 handler, and
  `skip: () => env.NODE_ENV === 'test'`.
- Named instances: `globalRateLimit`, `registerRateLimit`, `loginIpRateLimit`,
  `loginEmailRateLimit`, `refreshRateLimit`.

`src/app.ts` mounts `globalRateLimit`; `src/modules/auth/auth.routes.ts` mounts
the route limiters.

## Tests

- Integration tests (`tests/auth.test.ts`) run with limiters skipped
  (`NODE_ENV=test`) so functional tests stay deterministic.
- `tests/rate-limit.test.ts` builds a tiny Express app with
  `createRateLimit({ limit: 2, skip: () => false })` and asserts: two `204`s,
  then `429`, `error.code === 'RATE_LIMITED'`, `Retry-After: 60`.

## Operational notes

- `MemoryStore` is per process. With multiple API replicas each replica enforces
  its own counters, so the effective limit becomes `limit × replicas` and a
  client can hop between replicas. Redis-backed limiting is an explicit PRD
  non-goal; if that changes, swap in `rate-limit-redis` without touching route
  code.
- Counters reset on restart and are not shared across processes or workers.
- Successful requests count too (no `skipSuccessfulRequests`). A user who logs
  in five times in a minute hits the email+IP limit on the sixth attempt. This
  matches the fixed PRD table.
- Five failed logins from one IP for one email lock that pair for up to 60
  seconds; other emails and IPs are unaffected.
- To change a limit, edit the named instances in
  `src/middlewares/rateLimit.ts`. Values are intentionally not env-driven.

## Manual verification

From a fresh IP with no prior attempts:

```bash
for i in $(seq 1 7); do
  curl -s -o /dev/null -w "%{http_code}\n" \
    -H 'Content-Type: application/json' \
    -d '{"email":"rate-limit-demo@example.com","password":"wrong-password"}' \
    http://localhost:3000/api/v1/auth/login
done
```

Expected: five `401`s, then `429`s from the email+IP limiter. The per-IP limiter
(10/min) is still below its ceiling, so the 5/min email+IP limiter trips first.

## Related

- PRD §4.4 (middleware order), §5.4/§5.5 (error envelope and 429), §8.6 (limits)
- `src/middlewares/rateLimit.ts`
- `tests/rate-limit.test.ts`
