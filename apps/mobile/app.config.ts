import type { ExpoConfig } from "expo/config";

// Continuous Native Generation: ios/ and android/ are generated from this file and never committed.
// Nothing secret belongs here or in any EXPO_PUBLIC_ variable: it all ships inside the app.

// A build pointed at a plain-HTTP server (the DEV VM, until staging exists) has to lift App Transport Security.
// An HTTPS build keeps the iOS defaults. NSAllowsLocalNetworking must not be added here: iOS then ignores
// NSAllowsArbitraryLoads.
const plainHttpServer = process.env.EXPO_PUBLIC_API_BASE_URL?.startsWith("http://") ?? false;

const config: ExpoConfig = {
  name: "LOOP",
  slug: "loop",
  version: "1.0.0",
  // TODO(spec): Q7 deep-link scheme.
  scheme: "loop",
  orientation: "portrait",
  userInterfaceStyle: "dark",
  icon: "./assets/icon.png",
  ios: {
    bundleIdentifier: "com.join-loop.loop",
    // Raise for every upload of the same version to App Store Connect.
    buildNumber: "5",
    supportsTablet: false,
    // Only the encryption built into iOS (HTTPS, Keychain), which is exempt from export documentation.
    config: { usesNonExemptEncryption: false },
    ...(plainHttpServer ? { infoPlist: { NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } } } : {}),
  },
  android: {
    // Android package names cannot contain hyphens, so the domain's becomes an underscore.
    package: "com.join_loop.loop",
  },
  plugins: ["expo-router", "expo-secure-store", "expo-notifications"],
};

export default config;
