import { beforeEach, describe, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({
  status: "granted",
  listeners: [] as ((t: { data: string }) => void)[],
  getDevicePushTokenAsync: vi.fn(),
  registerDevice: vi.fn(async () => ({})),
}));

vi.mock("react-native", () => ({ AppState: { addEventListener: vi.fn() }, Platform: { OS: "ios", Version: "26.0" } }));
vi.mock("expo-application", () => ({ nativeApplicationVersion: "1.0.0" }));
vi.mock("expo-secure-store", () => ({}));
vi.mock("@loop/api-client", () => ({ registerDevice: phone.registerDevice }));
vi.mock("expo-notifications", () => ({
  getPermissionsAsync: vi.fn(async () => ({ status: phone.status })),
  getDevicePushTokenAsync: phone.getDevicePushTokenAsync,
  addPushTokenListener: (listener: (t: { data: string }) => void) => {
    phone.listeners.push(listener);
    return { remove: vi.fn() };
  },
}));

import { registerThisDevice, watchPushToken } from "../push";

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("push token registration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    phone.status = "granted";
    phone.listeners.length = 0;
    // As iOS does: every request for the token also fires the token listener.
    let requests = 0;
    phone.getDevicePushTokenAsync.mockImplementation(async () => {
      if (++requests > 5) throw new Error("asked for the token in a loop");
      setTimeout(() => phone.listeners.forEach((l) => l({ data: "token-1" })), 0);
      return { data: "token-1" };
    });
  });

  it("asks iOS for the token once, although asking fires the listener", async () => {
    watchPushToken();
    await registerThisDevice();
    await settle();
    expect(phone.getDevicePushTokenAsync).toHaveBeenCalledTimes(1);
    expect(phone.registerDevice).toHaveBeenCalledTimes(2);
    expect(phone.registerDevice).toHaveBeenLastCalledWith(expect.objectContaining({ pushToken: "token-1" }));
  });

  it("sends no token once alerts are refused", async () => {
    phone.status = "denied";
    watchPushToken();
    phone.listeners.forEach((l) => l({ data: "token-1" }));
    await settle();
    expect(phone.registerDevice).toHaveBeenCalledWith(expect.objectContaining({ pushToken: null }));
    expect(phone.getDevicePushTokenAsync).not.toHaveBeenCalled();
  });
});
