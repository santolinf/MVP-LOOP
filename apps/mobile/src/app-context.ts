import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import * as Application from "expo-application";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { QueryClient } from "@tanstack/react-query";
import { logout, registerDevice } from "@loop/api-client";
import { configureApi } from "./api/configure";
import { requestRefresh } from "./api/refresh";
import { createSession } from "./auth/session";
import { createTokenStore } from "./auth/token-store";
import { parseConfig } from "./config";

// Expo inlines EXPO_PUBLIC_ variables only when they are referenced by their full name, as here.
export const config = parseConfig({
  EXPO_PUBLIC_API_BASE_URL: process.env.EXPO_PUBLIC_API_BASE_URL,
  EXPO_PUBLIC_WEB_BASE_URL: process.env.EXPO_PUBLIC_WEB_BASE_URL,
});

// Device-only and unreadable while locked: not in backups and not carried to a new device.
const KEYCHAIN: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

const store = createTokenStore(
  {
    getItemAsync: (key) => SecureStore.getItemAsync(key, KEYCHAIN),
    setItemAsync: (key, value) => SecureStore.setItemAsync(key, value, KEYCHAIN),
    deleteItemAsync: (key) => SecureStore.deleteItemAsync(key, KEYCHAIN),
  },
  () => Crypto.randomUUID(),
);

export const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

export const session = createSession({
  store,
  requestRefresh: async (token) => requestRefresh(config.apiBaseUrl, await store.getInstallId(), token),
  requestLogout: async () => void (await logout()),
  onSignedOut: () => queryClient.clear(),
});

configureApi(config.apiBaseUrl, session, store);

export const appVersion = Application.nativeApplicationVersion;

/** Best effort: a failure here must not undo a successful sign-in. No notification permission is asked for in 11A. */
export async function registerThisDevice(): Promise<void> {
  try {
    await registerDevice({
      platform: Platform.OS === "android" ? "ANDROID" : "IOS",
      appVersion: appVersion ?? "0.0.0",
      osVersion: String(Platform.Version),
      pushToken: null,
    });
  } catch {
    // Registered again at the next sign-in.
  }
}

export function useSessionStatus() {
  return useSyncExternalStore(session.subscribe, session.getStatus);
}
