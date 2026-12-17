import { request } from "./client";

export async function createRoom(roomName) {
  const result = await request("POST", "/rooms/create", { roomName });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function joinRoom(code) {
  const result = await request("POST", "/rooms/join", { code });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function getMyRooms() {
  const result = await request("GET", "/rooms/my-rooms");
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function getRoomDetails(roomId) {
  const result = await request("GET", `/rooms/${roomId}`);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function getRoomLeaderboard(roomId) {
  const result = await request("GET", `/rooms/${roomId}/leaderboard`);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function updateRoomScore(roomId, scoreIncrement) {
  const result = await request("POST", `/rooms/${roomId}/score`, {
    scoreIncrement,
  });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function leaveRoom(roomId) {
  const result = await request("POST", `/rooms/${roomId}/leave`);
  if (!result.success) throw new Error(result.error);
  return result.data;
}
