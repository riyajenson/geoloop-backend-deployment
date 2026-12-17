import express from 'express'
import {
  signupInitController,
  signupCompleteController,
  socialCompleteController
} from '../controllers/signupController.js'
import { requireAuth } from '../middleware/authMiddleware.js'

const router = express.Router()

router.post('/signup-init', signupInitController)
router.post('/signup-complete', signupCompleteController)
router.post('/social-complete', requireAuth, socialCompleteController)

export default router
