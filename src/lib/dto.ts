import type { Role } from '../../generated/prisma/enums.ts'

/** Public user shape. The only fields that may ever leave the API. */
export type UserDto = {
  id: string
  username: string
  email: string
  role: Role
  createdAt: Date
}

export type UserDtoSource = UserDto

export const toUserDto = (user: UserDtoSource): UserDto => ({
  id: user.id,
  username: user.username,
  email: user.email,
  role: user.role,
  createdAt: user.createdAt,
})
