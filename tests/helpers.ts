import { randomUUID } from 'node:crypto'

export type TestUserInput = {
  username: string
  email: string
  password: string
}

/** Unique credentials so tests never collide with each other. */
export const uniqueUser = (overrides: Partial<TestUserInput> = {}): TestUserInput => {
  const suffix = randomUUID().slice(0, 8)

  return {
    username: `user_${suffix}`,
    email: `user_${suffix}@example.com`,
    password: 'correct-horse-battery',
    ...overrides,
  }
}

/** Returns `name=value` from a Set-Cookie header, or undefined. */
export const getCookie = (
  response: { headers: Record<string, unknown> },
  name: string,
): string | undefined => {
  const header = response.headers['set-cookie']
  const cookies = Array.isArray(header) ? header : typeof header === 'string' ? [header] : []

  const match = cookies.find((cookie) => cookie.startsWith(`${name}=`))

  return match?.split(';')[0]
}

/** Returns the full Set-Cookie line for a cookie, or undefined. */
export const getSetCookie = (
  response: { headers: Record<string, unknown> },
  name: string,
): string | undefined => {
  const header = response.headers['set-cookie']
  const cookies = Array.isArray(header) ? header : typeof header === 'string' ? [header] : []

  return cookies.find((cookie) => cookie.startsWith(`${name}=`))
}
