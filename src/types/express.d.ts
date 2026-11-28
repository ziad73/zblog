import type { Role } from '../../generated/prisma/enums.ts'

export {}

declare module 'express-serve-static-core' {
  interface Request {
    id: string
    user?: { id: string; role: Role }
  }
}
