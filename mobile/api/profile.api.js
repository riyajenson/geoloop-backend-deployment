import { request } from "./client";

export async function getProfile(userId) {
  const result = await request("GET", `/profile/${userId}`);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function updateProfile(userId, data) {
  const result = await request("PUT", `/profile/${userId}`, data);
  if (!result.success) throw new Error(result.error);
  return result.data;
}
