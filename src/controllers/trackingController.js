import * as trackingService from '../services/trackingService.js'

export async function saveTrack(req, res, next) {
    try {
        const userId = req.user.id;
        const {
            localSessionId,
            roomId,
            startedAt,
            endedAt,
            durationSeconds,
            points,
            distanceMetres,
            elevationGainMetres,
            avgPaceSecondsPerKm,
            splits
        } = req.body;

        if (!localSessionId || !startedAt || !endedAt || !Array.isArray(points) || points.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Missing or malformed tracking data payloads.',
                code: 'VALIDATION_ERROR',
            });
        }

        // 1. Save the run itself (route history)
        const result = await trackingService.createRouteSession(userId, {
            localSessionId,
            startedAt,
            endedAt,
            durationSeconds,
            points,
            distanceMetres,
            elevationGainMetres,
            avgPaceSecondsPerKm,
            splits
        });

        // 2. Territory in each room (never throws), then profile stats once
        const rooms = await trackingService.scoreRunInRooms(userId, {
            localSessionId,
            roomId,
            startedAt,
            endedAt,
            durationSeconds: durationSeconds ??
                Math.max(0, Math.round((new Date(endedAt) - new Date(startedAt)) / 1000)),
            distanceMetres: distanceMetres ?? 0,
            points,
        });
        const isLoop = rooms.some(r => r.isLoop);
        const loopPoints = result.alreadySaved
            ? 0
            : await trackingService.creditRunStats(userId, { distanceMetres, isLoop });

        const best = rooms
            .filter(r => !r.error && !r.alreadySaved)
            .sort((a, b) => (b.pointsEarned ?? 0) - (a.pointsEarned ?? 0))[0];

        return res.status(201).json({
            success: true,
            message: 'Tracking saved',
            routeId: result.routeId,
            alreadySaved: result.alreadySaved,
            loopPointsAwarded: loopPoints,
            territory: {
                isLoop,
                outcome: best?.outcome ?? null,
                area: best?.loopAreaSqm ?? 0,
                newAreaSqm: best?.newAreaSqm ?? 0,
                pointsEarned: best?.pointsEarned ?? 0,
                rooms,
            },
        });
    } catch (error) {
        next(error);
    }
}

export async function getTrackDetails(req, res) {
    try {
        const { routeId } = req.params
        const userId = req.user.id

        const track = await trackingService.getRouteWithPoints(routeId, userId)
        if (!track) {
            return res.status(404).json({ success: false, message: 'Track session not found' })
        }

        return res.status(200).json({ success: true, data: track })
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message })
    }
}