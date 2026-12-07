// Fail fast at prebuild/start if the backend URL is missing, rather than
// shipping an app that silently points somewhere else.
if (!process.env.EXPO_PUBLIC_API_BASE_URL) {
  throw new Error(
    'EXPO_PUBLIC_API_BASE_URL is not set. Add it to mobile/.env (see mobile/.env.example).'
  );
}

if (!process.env.GOOGLE_MAPS_ANDROID_API_KEY) {
  console.warn(
    'GOOGLE_MAPS_ANDROID_API_KEY is not set: maps will not load in Android builds.'
  );
}

export default ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    config: {
      ...config.android?.config,
      googleMaps: { apiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY },
    },
  },
  extra: {
    ...config.extra,
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL,
  },
});
