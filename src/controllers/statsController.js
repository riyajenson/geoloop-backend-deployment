import * as statsService from '../services/statsService.js'

const STATS_UPDATE_FIELDS = [
  'energy',
]

export async function getStats(req, res) {
  try {
    const { id } = req.params

    if (!id) {
      return res.status(400).json({
        success: false,
        message: 'User ID is required',
      })
    }

    const stats = await statsService.getStatsByUserId(id)

    return res.status(200).json({
      success: true,
      data: stats,
    })
  } catch (error) {
    return res.status(error.code === 'PGRST116' ? 404 : 500).json({
      success: false,
      message: error.message || 'Failed to fetch stats',
      code: error.code || 'STATS_FETCH_ERROR',
    })
  }
}

export async function updateStats(req, res) {
  try {
    const { id } = req.params
    const body = req.body || {}
    const invalidFields = Object.keys(body).filter((field) => !STATS_UPDATE_FIELDS.includes(field))

    if (!id) {
      return res.status(400).json({
        success: false,
        message: 'User ID is required',
      })
    }

    if (invalidFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Only energy can be updated directly',
        code: 'INVALID_STATS_UPDATE',
      })
    }

    const updates = body

    if (!updates || Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No update data provided',
      })
    }

    const updatedStats = await statsService.updateStatsByUserId(id, updates)

    return res.status(200).json({
      success: true,
      data: updatedStats,
    })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to update stats',
      code: error.code || 'STATS_UPDATE_ERROR',
    })
  }
}

export async function incrementStats(req, res) {
  try {
    const { id } = req.params
    const body = req.body || {}
    const invalidFields = Object.keys(body).filter((field) => field !== 'energy')

    if (!id) {
      return res.status(400).json({
        success: false,
        message: 'User ID is required',
      })
    }

    if (invalidFields.length > 0 || !Number.isInteger(body.energy)) {
      return res.status(400).json({
        success: false,
        message: 'An integer energy increment is required',
        code: 'INVALID_STATS_INCREMENT',
      })
    }

    const updatedStats = await statsService.incrementStats(id, { energy: body.energy })

    return res.status(200).json({
      success: true,
      data: updatedStats,
    })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to increment stats',
      code: error.code || 'STATS_INCREMENT_ERROR',
    })
  }
}
