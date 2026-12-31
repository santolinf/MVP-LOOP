import { useCallback, useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import * as Application from "expo-application";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { registerDevice } from "@loop/api-client";

/** What the phone allows. "undetermined" means iOS has not been asked yet, and can still be. */
export type PushPermission = "granted" | "denied" | "undetermined";

export async function pushPermission(): Promise<PushPermission> {
  if (Platform.OS !== "ios") return "denied"; // The server sends to Apple only.
  const { status } = await Notifications.getPermissionsAsync();
  return status === "granted" ? "granted" : status === "undetermined" ? "undetermined" : "denied";
}

/**
 * Tells LOOP about this phone, with its push token only while alerts are allowed. Best effort: never blocks sign-in.
 * Pass `known` when iOS has just handed over the token, so it is not asked for again.
 */
export async function registerThisDevice(known?: string): Promise<void> {
  try {
    const token = (await pushPermission()) === "granted" ? (known ?? String((await Notifications.getDevicePushTokenAsync()).data)) : null;
    await registerDevice({
      platform: Platform.OS === "android" ? "ANDROID" : "IOS",
      appVersion: Application.nativeApplicationVersion ?? "0.0.0",
      osVersion: String(Platform.Version),
      pushToken: token,
    });
  } catch {
    // Registered again the next time the app is opened.
  }
}

/**
 * Keeps LOOP up to date if Apple changes the token. iOS also fires this as the answer to every token request, so the
 * listener must use the token it is given: asking again fires it again, endlessly.
 */
export function watchPushToken() {
  return Notifications.addPushTokenListener((t) => void registerThisDevice(String(t.data)));
}

export async function askForPush(): Promise<PushPermission> {
  await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  await registerThisDevice();
  return pushPermission();
}

/** The current permission, re-read when the app comes back, as it can be changed in iPhone settings. */
export function usePushPermission() {
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const refresh = useCallback(() => void pushPermission().then(setPermission, () => setPermission(null)), []);
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener("change", (state) => state === "active" && refresh());
    return () => sub.remove();
  }, [refresh]);
  return { permission, refresh };
}

const PROMPTED = "push-prompted";
export const wasPrompted = async () => (await SecureStore.getItemAsync(PROMPTED)) !== null;
export const rememberPrompted = () => SecureStore.setItemAsync(PROMPTED, "1");
