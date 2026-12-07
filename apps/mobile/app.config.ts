import type { ExpoConfig } from "expo/config";

// Continuous Native Generation: ios/ and android/ are generated from this file and never committed.
// Nothing secret belongs here or in any EXPO_PUBLIC_ variable: it all ships inside the app.
const config: ExpoConfig = {
  name: "LOOP",
  slug: "loop",
  version: "1.0.0",
  // TODO(spec): Q7 deep-link scheme.
  scheme: "loop",
  orientation: "portrait",
  userInterfaceStyle: "dark",
  ios: {
    // TODO(spec): D2 bundle identifier, once the organisation's Apple Developer account exists.
    bundleIdentifier: "com.example.loop.placeholder",
    supportsTablet: false,
  },
  android: {
    // TODO(spec): D2 Android package name.
    package: "com.example.loop.placeholder",
  },
  plugins: ["expo-router", "expo-secure-store"],
};

export default config;
