import { Router } from 'express'
import { authenticate } from '../../middlewares/authenticate.ts'
import {
  loginEmailRateLimit,
  loginIpRateLimit,
  refreshRateLimit,
  registerRateLimit,
} from '../../middlewares/rateLimit.ts'
import { requireJson } from '../../middlewares/requireJson.ts'
import { validate } from '../../middlewares/validate.ts'
import { validateOrigin } from '../../middlewares/validateOrigin.ts'
import * as authController from './auth.controller.ts'
import { loginSchema, registerSchema } from './auth.schemas.ts'

const authRouter = Router()

authRouter.post(
  '/register',
  registerRateLimit,
  requireJson,
  validate({ body: registerSchema }),
  authController.register,
)

authRouter.post(
  '/login',
  loginIpRateLimit,
  loginEmailRateLimit,
  requireJson,
  validate({ body: loginSchema }),
  authController.login,
)

// Refresh and logout authenticate with the cookie only, so they take no body
// (and therefore do not require Content-Type: application/json).
authRouter.post('/refresh', validateOrigin, refreshRateLimit, authController.refresh)

authRouter.post('/logout', validateOrigin, authController.logout)

authRouter.get('/me', authenticate, authController.me)

export { authRouter }
