import { supabaseServiceRole as supabase } from '../config/supabase.js'
import { AuthAppError } from '../utils/authErrors.js'

// Read-only territory queries, ported from girinath/feature (src/queries/*).
// They use the service-role client, so every query is scoped in code: to the
// caller's own rows, or to a room the route has already checked membership of.
// Territories are read from room_territories_view, which returns geometry as
// GeoJSON (the raw table column comes back as WKB hex).

const TERRITORY_FIELDS = 'id, owner_id, room_id, area_sqm, capture_count, created_at, geometry'
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function fail(message, code, error) {
  console.error(`[territory] ${code}:`, error?.message || error)
  return new AuthAppError(message, 500, code)
}

export async function getUserTerritories(userId) {
  const { data, error } = await supabase
    .from('room_territories_view')
    .select(TERRITORY_FIELDS)
    .eq('owner_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw fail('Failed to fetch territories', 'TERRITORIES_FETCH_ERROR', error)
  return data || []
}

export async function getUserTerritoryStats(userId) {
  const [territories, captures] = await Promise.all([
    supabase.from('territories').select('area_sqm').eq('owner_id', userId),
    supabase
      .from('territory_ownership_log')
      .select('id', { count: 'exact', head: true })
      .eq('new_owner_id', userId),
  ])

  if (territories.error) throw fail('Failed to fetch territory stats', 'STATS_FETCH_ERROR', territories.error)
  if (captures.error) throw fail('Failed to fetch territory stats', 'STATS_FETCH_ERROR', captures.error)

  const rows = territories.data || []
  const total = rows.reduce((sum, t) => sum + (t.area_sqm || 0), 0)

  return {
    total_area: Math.round(total),
    territory_count: rows.length,
    captureCount: captures.count || 0,
  }
}

// Ownership history of one territory. Visible to members of the territory's
// room (or to its owner, for a territory with no room). Anyone else gets 404,
// so territory ids can't be probed.
export async function getTerritoryHistory(userId, territoryId) {
  if (!UUID_REGEX.test(territoryId)) {
    throw new AuthAppError('Territory not found', 404, 'TERRITORY_NOT_FOUND')
  }

  const { data: territory, error: territoryError } = await supabase
    .from('territories')
    .select('id, owner_id, room_id')
    .eq('id', territoryId)
    .maybeSingle()

  if (territoryError) throw fail('Failed to fetch territory history', 'HISTORY_FETCH_ERROR', territoryError)

  let visible = territory?.owner_id === userId
  if (territory && !visible && territory.room_id) {
    const { data: membership, error: memberError } = await supabase
      .from('room_members')
      .select('id')
      .eq('room_id', territory.room_id)
      .eq('user_id', userId)
      .maybeSingle()

    if (memberError) throw fail('Failed to fetch territory history', 'HISTORY_FETCH_ERROR', memberError)
    visible = Boolean(membership)
  }

  if (!visible) {
    throw new AuthAppError('Territory not found', 404, 'TERRITORY_NOT_FOUND')
  }

  const { data, error } = await supabase
    .from('territory_ownership_log')
    .select('id, prev_owner_id, new_owner_id, session_id, captured_at')
    .eq('territory_id', territoryId)
    .order('captured_at', { ascending: false })

  if (error) throw fail('Failed to fetch territory history', 'HISTORY_FETCH_ERROR', error)
  return data || []
}

// Callers must have checked room membership (requireRoomMember).
export async function getRoomTerritories(roomId) {
  const { data, error } = await supabase
    .from('room_territories_view')
    .select(TERRITORY_FIELDS)
    .eq('room_id', roomId)

  if (error) throw fail('Failed to fetch room territories', 'TERRITORIES_FETCH_ERROR', error)
  return data || []
}

// Per-user territory count and area in a room. Callers must have checked
// room membership (requireRoomMember).
export async function getRoomTerritoryStats(roomId) {
  const { data, error } = await supabase.rpc('get_room_territory_stats', {
    p_room_id: roomId,
  })

  if (error) throw fail('Failed to fetch territory stats', 'STATS_FETCH_ERROR', error)
  return data || []
}

// { [roomId]: number of territories userId owns there }
export async function countUserTerritoriesByRoom(userId, roomIds) {
  if (!roomIds.length) return {}

  const { data, error } = await supabase
    .from('territories')
    .select('room_id')
    .eq('owner_id', userId)
    .in('room_id', roomIds)

  if (error) throw error

  const counts = {}
  for (const { room_id } of data || []) {
    counts[room_id] = (counts[room_id] || 0) + 1
  }
  return counts
}
