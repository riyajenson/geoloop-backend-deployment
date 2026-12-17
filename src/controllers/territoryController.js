import * as territoryService from '../services/territoryService.js'

function handleError(res, error) {
  const statusCode = error.statusCode || 500
  return res.status(statusCode).json({
    success: false,
    message: statusCode >= 500 ? 'Territory request failed' : error.message,
    code: error.code || 'TERRITORY_ERROR',
  })
}

// GET /territories
export async function listMyTerritories(req, res) {
  try {
    const territories = await territoryService.getUserTerritories(req.user.id)
    return res.status(200).json({ success: true, data: territories })
  } catch (error) {
    return handleError(res, error)
  }
}

// GET /territories/stats
export async function myStats(req, res) {
  try {
    const stats = await territoryService.getUserTerritoryStats(req.user.id)
    return res.status(200).json({ success: true, data: stats })
  } catch (error) {
    return handleError(res, error)
  }
}

// GET /territories/:id/history
export async function territoryHistory(req, res) {
  try {
    const history = await territoryService.getTerritoryHistory(req.user.id, req.params.id)
    return res.status(200).json({ success: true, data: history })
  } catch (error) {
    return handleError(res, error)
  }
}
