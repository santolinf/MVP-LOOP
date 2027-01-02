import type { ExpoConfig } from "expo/config";

// Continuous Native Generation: ios/ and android/ are generated from this file and never committed.
// Nothing secret belongs here or in any EXPO_PUBLIC_ variable: it all ships inside the app.

// A build pointed at a plain-HTTP server (the DEV VM, until staging exists) has to lift App Transport Security.
// An HTTPS build keeps the iOS defaults. NSAllowsLocalNetworking must not be added here: iOS then ignores
// NSAllowsArbitraryLoads.
const plainHttpServer = process.env.EXPO_PUBLIC_API_BASE_URL?.startsWith("http://") ?? false;

// Android push needs the Firebase config file, which is never committed (11D D24). Without it the app builds with
// Android push switched off.
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;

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
    buildNumber: "6",
    supportsTablet: false,
    // Only the encryption built into iOS (HTTPS, Keychain), which is exempt from export documentation.
    config: { usesNonExemptEncryption: false },
    ...(plainHttpServer ? { infoPlist: { NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } } } : {}),
  },
  android: {
    // Android package names cannot contain hyphens, so the domain's becomes an underscore.
    package: "com.join_loop.loop",
    // Raise for every upload to Google Play.
    versionCode: 1,
    // TODO(design): placeholder artwork cut from icon.png (11D H7).
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon-foreground.png",
      monochromeImage: "./assets/adaptive-icon-monochrome.png",
      // colours.bg in src/theme.ts, which this file cannot import.
      backgroundColor: "#050607",
    },
    ...(googleServicesFile ? { googleServicesFile } : {}),
    // Added by the template or a library, and unused by LOOP. Debug builds keep SYSTEM_ALERT_WINDOW for React Native's
    // developer overlay.
    blockedPermissions: [
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.USE_BIOMETRIC",
      "android.permission.USE_FINGERPRINT",
    ],
  },
  extra: { androidPush: Boolean(googleServicesFile) },
  plugins: [
    "expo-router",
    "expo-secure-store",
    // TODO(design): placeholder silhouette (11D H7). The colour is colours.lime in src/theme.ts.
    ["expo-notifications", { icon: "./assets/notification-icon.png", color: "#caff13" }],
  ],
};

export default config;
