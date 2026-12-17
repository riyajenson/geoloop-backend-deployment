import { request } from "./client";

/**
 * Upload a completed tracking session to the backend.
 *
 * @param {{
 *   localSessionId: string,
 *   startedAt: string,
 *   endedAt: string,
 *   durationSeconds: number,
 *   distanceMetres: number,
 *   points: Array<{lat: number, lng: number}>
 * }} payload
 * @returns {Promise<object>} Inserted session row
 */
export async function completeTracking(payload) {
  const result = await request("POST", "/tracking/complete", payload);
  if (!result.success) {
    const err = new Error(result.error || 'Failed to save tracking session');
    err.code = result.code;
    throw err;
  }
  return result.data;
}
