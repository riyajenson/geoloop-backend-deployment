import { request } from "./client";

export async function getFriends() {
  const result = await request("GET", "/friends");
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function getPendingRequests() {
  const result = await request("GET", "/friends/pending");
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function searchFriends(query) {
  const trimmed = (query || "").trim();
  if (!trimmed) return [];
  const result = await request(
    "GET",
    `/friends/search?username=${encodeURIComponent(trimmed)}`,
  );
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function sendFriendRequest(receiverId) {
  const result = await request("POST", "/friends/request", {
    receiver_id: receiverId,
  });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function acceptFriendRequest(requestId) {
  const result = await request("POST", "/friends/accept", {
    request_id: requestId,
  });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function rejectFriendRequest(requestId) {
  const result = await request("POST", "/friends/reject", {
    request_id: requestId,
  });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function getFriendProfile(friendId) {
  const result = await request("GET", `/friends/${friendId}`);
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function unfriendFriend(friendId) {
  const result = await request("DELETE", `/friends/${friendId}`);
  if (!result.success) throw new Error(result.error);
  return result.data;
}
