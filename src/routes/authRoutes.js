import { Router } from 'express'
import * as authController from '../controllers/authController.js'

const router = Router()

router.post('/signup', authController.signup)
router.post('/login', authController.login)
router.post('/google', authController.google)
router.post('/logout', authController.logout)
router.post('/refresh', authController.refresh)
router.post('/password-reset/request', authController.passwordResetRequest)
router.post('/password-reset/complete', authController.passwordResetComplete)

export default router
