import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, type RefreshOutcome } from "../session";
import { createTokenStore, type SecureStorage } from "../token-store";

const disk = new Map<string, string>();
const storage: SecureStorage = {
  getItemAsync: async (k) => disk.get(k) ?? null,
  setItemAsync: async (k, v) => void disk.set(k, v),
  deleteItemAsync: async (k) => void disk.delete(k),
};

const ok = (n: number): RefreshOutcome => ({ kind: "ok", tokens: { accessToken: `a${n}`, refreshToken: `r${n}` } });

function setup() {
  const store = createTokenStore(storage, () => "uuid-1");
  const requestRefresh = vi.fn<(t: string) => Promise<RefreshOutcome>>(async () => ok(2));
  const requestLogout = vi.fn(async () => undefined);
  const onSignedOut = vi.fn();
  const session = createSession({ store, requestRefresh, requestLogout, onSignedOut });
  return { store, session, requestRefresh, requestLogout, onSignedOut };
}

/** Holds the next refresh open until released. */
function gate(requestRefresh: ReturnType<typeof setup>["requestRefresh"]) {
  let release: (o: RefreshOutcome) => void = () => undefined;
  requestRefresh.mockImplementation(() => new Promise((resolve) => (release = resolve)));
  return (o: RefreshOutcome) => release(o);
}

beforeEach(() => disk.clear());

describe("refresh", () => {
  it("is single-flight under concurrent 401s", async () => {
    const { session, requestRefresh } = setup();
    await session.signIn({ accessToken: "a1", refreshToken: "r1" });
    const release = gate(requestRefresh);
    const calls = [session.refresh(), session.refresh(), session.refresh()];
    await vi.waitFor(() => expect(requestRefresh).toHaveBeenCalled());
    release(ok(2));
    expect(await Promise.all(calls)).toEqual([true, true, true]);
    expect(requestRefresh).toHaveBeenCalledTimes(1);
    expect(session.getAccessToken()).toBe("a2");
    expect(disk.get("loop.refreshToken")).toBe("r2");
  });

  it("presents the newest token next time", async () => {
    const { session, requestRefresh } = setup();
    await session.signIn({ accessToken: "a1", refreshToken: "r1" });
    await session.refresh();
    await session.refresh();
    expect(requestRefresh.mock.calls.map((c) => c[0])).toEqual(["r1", "r2"]);
  });

  it("signs out when the server rejects the token (revoked or reused)", async () => {
    const { session, requestRefresh, onSignedOut } = setup();
    await session.signIn({ accessToken: "a1", refreshToken: "r1" });
    requestRefresh.mockResolvedValue({ kind: "rejected" });
    expect(await session.refresh()).toBe(false);
    expect(session.getStatus()).toBe("signedOut");
    expect(session.getAccessToken()).toBeNull();
    expect(disk.has("loop.refreshToken")).toBe(false);
    expect(onSignedOut).toHaveBeenCalled();
  });

  it("stays signed in when the server cannot be reached", async () => {
    const { session, requestRefresh } = setup();
    await session.signIn({ accessToken: "a1", refreshToken: "r1" });
    requestRefresh.mockResolvedValue({ kind: "unavailable" });
    expect(await session.refresh()).toBe(false);
    expect(session.getStatus()).toBe("signedIn");
    expect(disk.get("loop.refreshToken")).toBe("r1");
  });

  it("a slow refresh cannot overwrite a newer sign-in", async () => {
    const { session, requestRefresh } = setup();
    await session.signIn({ accessToken: "a1", refreshToken: "r1" });
    const release = gate(requestRefresh);
    const pending = session.refresh();
    await vi.waitFor(() => expect(requestRefresh).toHaveBeenCalled());
    await session.signIn({ accessToken: "b1", refreshToken: "s1" });
    release(ok(2));
    expect(await pending).toBe(false);
    expect(session.getAccessToken()).toBe("b1");
    expect(disk.get("loop.refreshToken")).toBe("s1");
  });
});

describe("restore", () => {
  it("is signed out with nothing stored", async () => {
    const { session, requestRefresh } = setup();
    await session.restore();
    expect(session.getStatus()).toBe("signedOut");
    expect(requestRefresh).not.toHaveBeenCalled();
  });
  it("signs back in after a relaunch", async () => {
    disk.set("loop.refreshToken", "r1");
    const { session } = setup();
    await session.restore();
    expect(session.getStatus()).toBe("signedIn");
    expect(session.getAccessToken()).toBe("a2");
  });
  it("is unreachable, keeping the token, when offline", async () => {
    disk.set("loop.refreshToken", "r1");
    const { session, requestRefresh } = setup();
    requestRefresh.mockResolvedValue({ kind: "unavailable" });
    await session.restore();
    expect(session.getStatus()).toBe("unreachable");
    expect(disk.get("loop.refreshToken")).toBe("r1");
  });
  it("is signed out when the stored token is refused", async () => {
    disk.set("loop.refreshToken", "r1");
    const { session, requestRefresh } = setup();
    requestRefresh.mockResolvedValue({ kind: "rejected" });
    await session.restore();
    expect(session.getStatus()).toBe("signedOut");
  });
});

describe("signOut", () => {
  it("revokes on the server and clears storage, keeping the install id", async () => {
    const { session, store, requestLogout, onSignedOut } = setup();
    await store.getInstallId();
    await session.signIn({ accessToken: "a1", refreshToken: "r1" });
    await session.signOut();
    expect(requestLogout).toHaveBeenCalledTimes(1);
    expect(disk.has("loop.refreshToken")).toBe(false);
    expect(disk.get("loop.installId")).toBe("uuid-1");
    expect(session.getAccessToken()).toBeNull();
    expect(session.getStatus()).toBe("signedOut");
    expect(onSignedOut).toHaveBeenCalled();
  });
  it("still clears storage when the server call fails", async () => {
    const { session, requestLogout } = setup();
    await session.signIn({ accessToken: "a1", refreshToken: "r1" });
    requestLogout.mockRejectedValue(new Error("offline"));
    await session.signOut();
    expect(disk.has("loop.refreshToken")).toBe(false);
    expect(session.getStatus()).toBe("signedOut");
  });
});

describe("install id", () => {
  it("is created once, even when asked for concurrently", async () => {
    const make = vi.fn(() => "uuid-x");
    const store = createTokenStore(storage, make);
    expect(await Promise.all([store.getInstallId(), store.getInstallId()])).toEqual(["uuid-x", "uuid-x"]);
    expect(make).toHaveBeenCalledTimes(1);
  });
});
