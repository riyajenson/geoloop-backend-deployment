import express from 'express'
import * as territoryController from '../controllers/territoryController.js'
import { requireAuth } from '../middleware/authMiddleware.js'

const router = express.Router()

router.use(requireAuth)

router.get('/', territoryController.listMyTerritories)
router.get('/stats', territoryController.myStats)
router.get('/:id/history', territoryController.territoryHistory)

export default router
