import { supabaseServiceRole } from '../config/supabase.js'
import { settings } from '../config/settings.js'

export async function createRouteSession(userId, data) {
    // 1. Insert parent session with new metric columns passed from frontend
    const { data: session, error: sessionError } = await supabaseServiceRole
        .from('route_sessions')
        .insert([{
            user_id: userId,
            local_session_id: data.localSessionId,
            started_at: data.startedAt,
            ended_at: data.endedAt,
            // These columns are NOT NULL in route_sessions, so fall back to
            // computed/zero values when the client omits them
            duration_seconds: data.durationSeconds ??
                Math.max(0, Math.round((new Date(data.endedAt) - new Date(data.startedAt)) / 1000)),
            distance_metres: data.distanceMetres ?? 0,
            elevation_gain_metres: data.elevationGainMetres ?? 0,
            avg_pace_seconds_per_km: data.avgPaceSecondsPerKm || null,
            splits: data.splits ? JSON.stringify(data.splits) : '[]'
        }])
        .select()
        .single();

    if (sessionError) {
        // Retry of an already-saved run (unique local_session_id): return it
        if (sessionError.code === '23505') {
            const { data: existing } = await supabaseServiceRole
                .from('route_sessions')
                .select('id')
                .eq('user_id', userId)
                .eq('local_session_id', data.localSessionId)
                .maybeSingle();
            if (existing) return { routeId: existing.id, alreadySaved: true };
        }
        throw sessionError;
    }

    // 2. Format point streams supporting both native telemetry and simplified { lat, lng } signatures
    const bulkPoints = data.points.map((pt, idx) => ({
        session_id: session.id,
        sequence_index: pt.sequenceIndex !== undefined ? pt.sequenceIndex : idx,
        latitude: pt.latitude ?? pt.lat, // Resolves the gap with simplified paths safely
        longitude: pt.longitude ?? pt.lng, // Resolves the gap with simplified paths safely
        accuracy: pt.accuracy ?? null,
        altitude: pt.altitude ?? null,
        speed: pt.speed ?? null,
        heading: pt.heading ?? null,
        recorded_at: pt.recordedAt ?? new Date().toISOString()
    }));

    // 3. Perform a bulk insert of the formatted telemetry points
    const { error: pointsError } = await supabaseServiceRole
        .from('route_points')
        .insert(bulkPoints);

    if (pointsError) throw pointsError;

    return { routeId: session.id, alreadySaved: false };
}

export async function getRouteWithPoints(routeId, userId) {
    const { data: session, error: sErr } = await supabaseServiceRole
        .from('route_sessions')
        .select('*')
        .eq('id', routeId)
        .eq('user_id', userId)
        .single();

    if (sErr || !session) return null;

    const { data: points, error: pErr } = await supabaseServiceRole
        .from('route_points')
        .select('sequence_index, latitude, longitude, accuracy, altitude, speed, recorded_at')
        .eq('session_id', routeId)
        .order('sequence_index', { ascending: true });

    if (pErr) throw pErr;

    return {
        ...session,
        points
    };
}

// ── Territory scoring (record_room_loop, sql/migration_reloop_v1.sql) ────────

async function roomsForRun(userId, roomId) {
    if (roomId) return [roomId]
    if (settings.tracking.roomlessMode === 'none') return []
    const { data, error } = await supabaseServiceRole
        .from('room_members')
        .select('room_id')
        .eq('user_id', userId)
    if (error) throw error
    return (data || []).map(r => r.room_id)
}

/**
 * Score a saved run as territory in each room it counts for.
 * Never throws: a failure in one room is reported and the others still run,
 * so territory problems can never fail /tracking/complete.
 *
 * @returns {Promise<Array<object>>} one result per room
 */
export async function scoreRunInRooms(userId, run) {
    let roomIds
    try {
        roomIds = await roomsForRun(userId, run.roomId)
    } catch (error) {
        console.error('[territory] could not list rooms:', error.message)
        return []
    }

    const t = settings.territory
    const results = []
    for (const roomId of roomIds) {
        try {
            const { data, error } = await supabaseServiceRole.rpc('record_room_loop', {
                p_user_id:           userId,
                p_room_id:           roomId,
                // One tracking_sessions row per room, so the id is room-specific
                p_local_session_id:  `${run.localSessionId}:${roomId}`,
                p_started_at:        run.startedAt,
                p_ended_at:          run.endedAt,
                p_duration_seconds:  run.durationSeconds,
                p_distance_metres:   run.distanceMetres,
                p_points:            run.points.map(p => ({ lat: p.latitude ?? p.lat, lng: p.longitude ?? p.lng })),
                p_buffer_metres:     t.bufferMetres,
                p_loop_close_metres: t.loopCloseMetres,
                p_loop_min_metres:   t.loopMinDistanceMetres,
                p_reloop_ratio:      t.reloopOverlapRatio,
                p_reloop_cap:        t.reloopDailyCap,
                p_min_overlap_sqm:   t.captureMinOverlapSqm,
                p_min_territory_sqm: t.minTerritorySqm,
                p_cap_timezone:      t.reloopCapTimezone,
            })
            if (error) throw error
            results.push({ roomId, ...(typeof data === 'string' ? JSON.parse(data) : data) })
        } catch (error) {
            console.error(`[territory] room ${roomId}:`, error.message)
            results.push({ roomId, error: 'TERRITORY_FAILED' })
        }
    }
    return results
}

/**
 * Credit distance and loop points to the user's profile stats.
 * Never throws.
 */
export async function creditRunStats(userId, { distanceMetres, isLoop }) {
    const loopPoints = Math.round((distanceMetres || 0) * settings.loopPoints.perMetre)
        + (isLoop ? settings.loopPoints.loopBonus : 0)
    try {
        const { error } = await supabaseServiceRole.rpc('add_tracking_stats', {
            p_user_id:     userId,
            p_distance:    distanceMetres || 0,
            p_loop_points: loopPoints,
        })
        if (error) throw error
    } catch (error) {
        console.error('[tracking] stats update failed:', error.message)
    }
    return loopPoints
}
