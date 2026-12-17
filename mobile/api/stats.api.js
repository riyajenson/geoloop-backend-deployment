import { request } from "./client";

export async function getStats(userId) {
  const result = await request("GET", `/stats/${userId}`);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function updateStats(userId, data) {
  const result = await request("PUT", `/stats/${userId}`, data);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function incrementStats(
  userId,
  { xp = 0, energy = 0, loop_points = 0 },
) {
  const result = await request("PATCH", `/stats/${userId}/increment`, {
    xp,
    energy,
    loop_points,
  });
  if (!result.success) throw new Error(result.error);
  return result.data;
}
