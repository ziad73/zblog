import { argon2id, hash, verify } from 'argon2'

// OWASP-recommended Argon2id baseline (19 MiB, 2 iterations, 1 lane).
const ARGON2_OPTIONS = {
  type: argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const

export const hashPassword = (password: string): Promise<string> => hash(password, ARGON2_OPTIONS)

export const verifyPassword = async (passwordHash: string, password: string): Promise<boolean> => {
  try {
    return await verify(passwordHash, password)
  } catch {
    // Invalid / legacy sentinel hashes (e.g. '!') must never authenticate.
    return false
  }
}

// Verified against when the email is unknown so that login takes the same time
// whether or not the account exists.
export const dummyPasswordHash = await hashPassword('zblog-dummy-password-not-used')
