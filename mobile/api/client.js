import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

function resolveApiBaseUrl() {
  const envUrl =
    process.env.EXPO_PUBLIC_API_BASE_URL ||
    Constants.expoConfig?.extra?.apiBaseUrl ||
    Constants.manifest?.extra?.apiBaseUrl;
  if (envUrl) return envUrl;

  const hostUri =
    Constants.expoConfig?.hostUri ?? Constants.expoGoConfig?.debuggerHost;
  const host = hostUri?.split(":")[0];
  if (host) return `http://${host}:5000`;
  return "http://localhost:5000";
}

export const API_BASE_URL = resolveApiBaseUrl();

export const STORAGE_KEYS = {
  USER: "@geoloop_user",
  SESSION: "@geoloop_session",
};

// ─── Session helpers ──────────────────────────────────────────────────────────

export async function getStoredSession() {
  try {
    const json = await AsyncStorage.getItem(STORAGE_KEYS.SESSION);
    return json ? JSON.parse(json) : null;
  } catch {
    return null;
  }
}

export async function saveSession(session) {
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(session));
  } catch {
    /* ignore write errors */
  }
}

export async function clearSession() {
  try {
    await AsyncStorage.multiRemove([STORAGE_KEYS.USER, STORAGE_KEYS.SESSION]);
  } catch {
    /* ignore */
  }
}

/** Kept for backward compat — callers that need only the token string. */
export async function getSessionToken() {
  const session = await getStoredSession();
  return session?.access_token || null;
}

// ─── Auth-expired callback ────────────────────────────────────────────────────

let _authExpiredHandler = null;

/**
 * Register a callback invoked when all token-refresh attempts fail.
 * AuthContext uses this to clear state and redirect to the login screen.
 */
export function setAuthExpiredHandler(fn) {
  _authExpiredHandler = fn;
}

// ─── Token refresh (single-flight) ───────────────────────────────────────────

let _refreshPromise = null;

/**
 * Refresh the stored access token via POST /auth/refresh.
 * Concurrent callers share a single in-flight request so only one
 * refresh fires even when multiple 401s arrive simultaneously (e.g.
 * friends + pendingRequests in a Promise.all).
 *
 * Returns the new access_token string, or throws on failure.
 */
async function refreshTokenOnce() {
  if (_refreshPromise) return _refreshPromise;

  _refreshPromise = (async () => {
    try {
      const session = await getStoredSession();
      if (!session?.refresh_token) throw new Error("No refresh token stored");

      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
      });

      let json = {};
      try {
        const text = await res.text();
        if (text) json = JSON.parse(text);
      } catch {
        /* fall through with empty json */
      }

      if (!res.ok || json.success === false) {
        throw new Error(json.message || "Token refresh failed");
      }

      // Backend returns { success, user, session } at the top level
      const newSession = json.session ?? json.data?.session;
      if (!newSession?.access_token) {
        throw new Error("No session in refresh response");
      }

      await saveSession(newSession);
      return newSession.access_token;
    } finally {
      _refreshPromise = null;
    }
  })();

  return _refreshPromise;
}

// ─── Internal fetch helpers ───────────────────────────────────────────────────

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

function buildOptions(method, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const opts = { method, headers };
  if (body && method !== "GET") opts.body = JSON.stringify(body);
  return opts;
}

async function readJson(res) {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    console.warn("Non-JSON response:", text);
    return { success: false, message: text || "Invalid server response" };
  }
}

function toResult(json, status) {
  if (status < 200 || status >= 300 || json.success === false) {
    return {
      success: false,
      error: json.message || `Request failed (${status})`,
      code: json.code || "UNKNOWN_ERROR",
    };
  }
  return { success: true, data: json.data ?? json };
}

// ─── Public request function ──────────────────────────────────────────────────

export async function request(method, path, body = null, timeoutMs = 20_000) {
  const url = `${API_BASE_URL}${path}`;
  // Skip refresh logic for auth endpoints to avoid redirect loops
  const isAuthPath = path === "/auth/refresh" || path === "/auth/login";

  try {
    const token = await getSessionToken();
    const res = await fetchWithTimeout(url, buildOptions(method, body, token), timeoutMs);
    const json = await readJson(res);

    // ── 401: attempt token refresh then retry original request once ──────────
    if (
      !isAuthPath &&
      res.status === 401 &&
      (json.code === "AUTH_INVALID" || json.code === "AUTH_REQUIRED")
    ) {
      try {
        const newToken = await refreshTokenOnce();
        const retryRes = await fetchWithTimeout(
          url,
          buildOptions(method, body, newToken),
          timeoutMs,
        );
        const retryJson = await readJson(retryRes);
        return toResult(retryJson, retryRes.status);
      } catch {
        // Refresh failed — clear session and notify the app to redirect to login
        await clearSession();
        _authExpiredHandler?.();
        return {
          success: false,
          error: json.message || "Session expired. Please log in again.",
          code: json.code || "AUTH_INVALID",
        };
      }
    }

    return toResult(json, res.status);
  } catch (err) {
    const timedOut = err.name === "AbortError";
    return {
      success: false,
      error: timedOut
        ? "Network error — server did not respond in time"
        : err.message || "Network error — is the backend running?",
      code: "NETWORK_ERROR",
    };
  }
}
