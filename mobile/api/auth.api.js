import AsyncStorage from "@react-native-async-storage/async-storage";

import { request, STORAGE_KEYS } from "./client";

function buildSignupUser(user, profile, stats, fallbackUsername) {
  return {
    ...user,
    user_metadata: {
      username:
        profile?.username ||
        fallbackUsername ||
        user?.email?.split("@")[0] ||
        "Explorer",
    },
    profile,
    stats,
  };
}

export async function signup(email, password, username) {
  const result = await request("POST", "/auth/signup-init", {
    email,
    password,
    username,
  });

  if (!result.success) throw new Error(result.error);

  return {
    message: result.data?.message || "OTP sent successfully",
    emailSent: result.data?.email_sent ?? result.data?.emailSent ?? true,
  };
}

export async function completeSignup(email, password, otp, username) {
  const result = await request("POST", "/auth/signup-complete", {
    email,
    password,
    otp,
  });

  if (!result.success) throw new Error(result.error);

  const payload = result.data?.data ?? result.data;
  const { user, profile, stats, session } = payload;
  let nextSession = session;

  if (!user) {
    throw new Error("Signup completed, but no user was returned by the server");
  }

  const enrichedUser = buildSignupUser(user, profile, stats, username);

  if (!nextSession) {
    const loginResult = await request("POST", "/auth/login", { email, password });
    if (loginResult.success) {
      nextSession = loginResult.data?.session;
    }
  }

  await AsyncStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(enrichedUser));
  if (nextSession)
    await AsyncStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(nextSession));

  return { user: enrichedUser, session: nextSession, profile, stats };
}

export async function resendSignupOtp(email, password, username) {
  return signup(email, password, username);
}

export async function login(email, password) {
  const result = await request("POST", "/auth/login", { email, password });

  if (!result.success) throw new Error(result.error);

  const { user, session } = result.data;

  let profile = null;
  if (user?.id) {
    const profileRes = await request("GET", `/profile/${user.id}`);
    if (profileRes.success) profile = profileRes.data;
  }

  const enrichedUser = {
    ...user,
    user_metadata: {
      username: profile?.username || user?.email?.split("@")[0] || "Explorer",
    },
    profile,
  };

  await AsyncStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(enrichedUser));
  if (session)
    await AsyncStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(session));

  return { user: enrichedUser, session };
}

export async function logout() {
  await request("POST", "/auth/logout");
  await AsyncStorage.multiRemove([STORAGE_KEYS.USER, STORAGE_KEYS.SESSION]);
  return true;
}

export async function getSession() {
  try {
    const [userJson, sessionJson] = await AsyncStorage.multiGet([
      STORAGE_KEYS.USER,
      STORAGE_KEYS.SESSION,
    ]);
    const userValue = userJson?.[1];
    const sessionValue = sessionJson?.[1];

    if (!userValue || !sessionValue) return null;

    const user = JSON.parse(userValue);
    const session = JSON.parse(sessionValue);

    if (!session?.access_token) {
      await AsyncStorage.multiRemove([STORAGE_KEYS.USER, STORAGE_KEYS.SESSION]);
      return null;
    }

    return { user, session };
  } catch {
    return null;
  }
}

export async function requestPasswordReset(email) {
  const result = await request("POST", "/auth/password-reset/request", {
    email,
  });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

export async function completePasswordReset(email, otp, newPassword) {
  const result = await request("POST", "/auth/password-reset/complete", {
    email,
    otp,
    new_password: newPassword,
  });
  if (!result.success) throw new Error(result.error);
  return result.data;
}
