import { request } from "./client";

export async function addVisitedCity(userId, city, country) {
  const result = await request("POST", "/passport/add", { city, country });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function getVisitedCities(userId) {
  const result = await request("GET", `/passport/${userId}`);
  if (!result.success) throw new Error(result.error);
  return result.data;
}
