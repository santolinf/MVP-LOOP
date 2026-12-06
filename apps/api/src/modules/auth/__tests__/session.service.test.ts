import { beforeEach, describe, expect, it, vi } from "vitest";

interface Row {
  id: string;
  contractorId: string;
  clientType: "WEB" | "MOBILE_APP";
  refreshTokenHash: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  lastUsedAt: Date | null;
}

const h = vi.hoisted(() => ({
  rows: [] as Row[],
  seq: 0,
  retired: [] as { hash: string; sessionId: string; retiredAt: Date }[],
  devices: [] as { sessionId: string; contractorId: string }[],
  audits: [] as Record<string, unknown>[],
  warns: [] as unknown[][],
}));

vi.mock("../../../common/logger.js", () => ({
  logger: { warn: (...a: unknown[]) => void h.warns.push(a), info: () => undefined, error: () => undefined },
}));

vi.mock("@loop/db", () => {
  const db = {
    session: {
      create: async ({ data }: { data: Partial<Row> }) => {
        const row = { id: `s${++h.seq}`, revokedAt: null, createdAt: new Date(), lastUsedAt: null, ...data } as Row;
        h.rows.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: { id?: string; refreshTokenHash?: string } }) =>
        h.rows.find((r) => (where.id ? r.id === where.id : r.refreshTokenHash === where.refreshTokenHash)) ?? null,
      updateMany: async ({ where, data }: { where: Partial<Row>; data: Partial<Row> }) => {
        const hits = h.rows.filter(
          (r) =>
            (where.id === undefined || r.id === where.id) &&
            (where.contractorId === undefined || r.contractorId === where.contractorId) &&
            (where.refreshTokenHash === undefined || r.refreshTokenHash === where.refreshTokenHash) &&
            (where.revokedAt === undefined || r.revokedAt === where.revokedAt),
        );
        hits.forEach((r) => Object.assign(r, data));
        return { count: hits.length };
      },
      findMany: async ({ where }: { where: { contractorId: string; expiresAt: { gt: Date } } }) =>
        h.rows.filter((r) => r.contractorId === where.contractorId && !r.revokedAt && r.expiresAt > where.expiresAt.gt),
    },
    retiredRefreshToken: {
      create: async ({ data }: { data: { hash: string; sessionId: string; retiredAt: Date } }) => void h.retired.push(data),
      findUnique: async ({ where }: { where: { hash: string } }) => h.retired.find((r) => r.hash === where.hash) ?? null,
    },
    device: {
      deleteMany: async ({ where }: { where: { sessionId?: string; contractorId?: string } }) => {
        const before = h.devices.length;
        h.devices = h.devices.filter((d) => !((where.sessionId === undefined || d.sessionId === where.sessionId) && (where.contractorId === undefined || d.contractorId === where.contractorId)));
        return { count: before - h.devices.length };
      },
    },
    auditEvent: { create: async ({ data }: { data: Record<string, unknown> }) => void h.audits.push(data) },
    $transaction: async <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> => fn(db),
  };
  return { prisma: db };
});

import { ACCESS_TOKEN_SECONDS, RETURN_TOKEN_SECONDS, WEB_IDLE_HOURS, WEB_SESSION_DAYS, SessionService } from "../session.service.js";

const settings = { sessionSecret: "s".repeat(32), jwtSecret: "j".repeat(32), production: false };
const svc = new SessionService(settings);
const now = new Date("2026-10-17T12:00:00Z");
const later = (s: number) => new Date(now.getTime() + s * 1000);

beforeEach(() => {
  h.rows.length = 0;
  h.seq = 0;
  h.retired.length = 0;
  h.devices = [];
  h.audits.length = 0;
  h.warns.length = 0;
});

describe("create", () => {
  it("gives web sessions a CSRF token and no bearer credentials", async () => {
    const res = await svc.create({ contractorId: "c1", clientType: "WEB", now });
    expect(res.csrfToken).toBe(svc.csrfToken(res.sessionId));
    expect(res.accessToken).toBeUndefined();
    expect(res.refreshToken).toBeUndefined();
    expect(h.rows[0]?.refreshTokenHash).toBeNull();
  });

  it("gives app sessions an access token and a hashed refresh token", async () => {
    const res = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    expect(res.expiresInSeconds).toBe(ACCESS_TOKEN_SECONDS);
    expect(res.csrfToken).toBeUndefined();
    expect(res.refreshToken).toBeTruthy();
    expect(h.rows[0]?.refreshTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(h.rows[0]?.refreshTokenHash).not.toBe(res.refreshToken);
    expect(svc.verifyAccessToken(res.accessToken ?? "", now)).toEqual({ sub: "c1", sid: res.sessionId });
  });
});

describe("access tokens", () => {
  const token = svc.signAccessToken("c1", "s1", now);
  it("expires after 15 minutes", () => {
    expect(svc.verifyAccessToken(token, later(ACCESS_TOKEN_SECONDS - 1))).not.toBeNull();
    expect(svc.verifyAccessToken(token, later(ACCESS_TOKEN_SECONDS))).toBeNull();
  });
  it("rejects a tampered payload", () => {
    const [head, , sig] = token.split(".") as [string, string, string];
    const body = Buffer.from(JSON.stringify({ sub: "c2", sid: "s1", exp: 9_999_999_999 })).toString("base64url");
    expect(svc.verifyAccessToken(`${head}.${body}.${sig}`, now)).toBeNull();
  });
  it("rejects a token signed with another secret", () => {
    const other = new SessionService({ ...settings, jwtSecret: "x".repeat(32) });
    expect(svc.verifyAccessToken(other.signAccessToken("c1", "s1", now), now)).toBeNull();
  });
  it.each(["", "a.b", "a.b.c.d", "garbage"])("rejects malformed %j", (t) => {
    expect(svc.verifyAccessToken(t, now)).toBeNull();
  });
});

describe("cookie and CSRF", () => {
  it("round-trips the session id and rejects tampering", () => {
    const v = svc.cookieValue("s1");
    expect(svc.sessionIdFromCookie(v)).toBe("s1");
    expect(svc.sessionIdFromCookie(v.replace("s1", "s2"))).toBeNull();
    expect(svc.sessionIdFromCookie("nodot")).toBeNull();
  });
  it("verifies the CSRF token for its own session only", () => {
    const t = svc.csrfToken("s1");
    expect(svc.verifyCsrf("s1", t)).toBe(true);
    expect(svc.verifyCsrf("s2", t)).toBe(false);
    expect(svc.verifyCsrf("s1", undefined)).toBe(false);
    expect(svc.verifyCsrf("s1", "")).toBe(false);
  });
});

describe("revokeAll", () => {
  it("revokes every live session for the contractor only and returns the count", async () => {
    const a = await svc.create({ contractorId: "c1", clientType: "WEB", now });
    const b = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    const old = await svc.create({ contractorId: "c1", clientType: "WEB", now });
    const other = await svc.create({ contractorId: "c2", clientType: "WEB", now });
    await svc.revoke(old.sessionId, "c1", now);
    expect(await svc.revokeAll("c1", later(10))).toBe(2);
    expect(await svc.resolve(a.sessionId, later(10))).toBeNull();
    expect(await svc.resolve(b.sessionId, later(10))).toBeNull();
    expect(await svc.resolve(other.sessionId, later(10))).not.toBeNull();
    expect(h.rows.find((r) => r.id === b.sessionId)?.refreshTokenHash).toBeNull();
    expect(h.rows.find((r) => r.id === old.sessionId)?.revokedAt).toEqual(now);
    expect(await svc.revokeAll("c1", later(20))).toBe(0);
  });
});

describe("return tokens", () => {
  it("round-trips an allow-listed target", () => {
    expect(svc.verifyReturnToken(svc.signReturnToken("AVAILABILITY", now), later(60))).toBe("AVAILABILITY");
  });
  it("expires after 30 minutes", () => {
    const t = svc.signReturnToken("MY_LOOP", now);
    expect(svc.verifyReturnToken(t, later(RETURN_TOKEN_SECONDS - 1))).toBe("MY_LOOP");
    expect(svc.verifyReturnToken(t, later(RETURN_TOKEN_SECONDS))).toBeNull();
  });
  it("rejects a tampered body or another secret", () => {
    const t = svc.signReturnToken("MY_LOOP", now);
    const sig = t.split(".")[1];
    const forged = Buffer.from(JSON.stringify({ t: "FOUNDING", exp: 9_999_999_999 })).toString("base64url");
    expect(svc.verifyReturnToken(`${forged}.${sig}`, now)).toBeNull();
    const other = new SessionService({ ...settings, sessionSecret: "x".repeat(32) });
    expect(svc.verifyReturnToken(other.signReturnToken("MY_LOOP", now), now)).toBeNull();
  });
  it("rejects a validly signed token naming an unknown target", () => {
    const body = Buffer.from(JSON.stringify({ t: "https://evil.example", exp: 9_999_999_999 })).toString("base64url");
    const signed = (svc as unknown as { mac: (s: string, d: string) => string }).mac(settings.sessionSecret, `return:${body}`);
    expect(svc.verifyReturnToken(`${body}.${signed}`, now)).toBeNull();
  });
  it("cannot be built from a cookie or CSRF value", () => {
    expect(svc.verifyReturnToken(svc.cookieValue("s1"), now)).toBeNull();
    expect(svc.verifyReturnToken(svc.csrfToken("s1"), now)).toBeNull();
  });
  it.each(["", "nodot", ".", "a.b", "a.b.c"])("rejects malformed %j", (t) => {
    expect(svc.verifyReturnToken(t, now)).toBeNull();
  });
});

describe("refresh", () => {
  it("rotates the token and the old one stops working", async () => {
    const first = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    const second = await svc.refresh(first.refreshToken ?? "", later(60));
    expect(second.refreshToken).toBeTruthy();
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(second.sessionId).toBe(first.sessionId);
    await expect(svc.refresh(first.refreshToken ?? "", later(120))).rejects.toThrow("Invalid refresh token");
    // Replaying the old token is reuse: the session is revoked, so even the newest token stops working.
    await expect(svc.refresh(second.refreshToken ?? "", later(120))).rejects.toThrow("Invalid refresh token");
  });
  it("keeps rotating while each token is used once", async () => {
    const first = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    const second = await svc.refresh(first.refreshToken ?? "", later(60));
    await expect(svc.refresh(second.refreshToken ?? "", later(120))).resolves.toBeDefined();
  });
  it("rejects unknown, revoked and expired sessions", async () => {
    await expect(svc.refresh("nope", now)).rejects.toThrow("Invalid refresh token");
    const a = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    await svc.revoke(a.sessionId, "c1", now);
    await expect(svc.refresh(a.refreshToken ?? "", now)).rejects.toThrow("Invalid refresh token");
    const b = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    await expect(svc.refresh(b.refreshToken ?? "", later(91 * 86_400))).rejects.toThrow("Invalid refresh token");
  });
});

describe("devices follow the session", () => {
  const addDevice = (sessionId: string, contractorId = "c1") => void h.devices.push({ sessionId, contractorId });
  it("revoke removes that session's device only", async () => {
    const a = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    const b = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    addDevice(a.sessionId);
    addDevice(b.sessionId);
    await svc.revoke(a.sessionId, "c1", now);
    expect(h.devices.map((d) => d.sessionId)).toEqual([b.sessionId]);
  });
  it("revokeAll removes every device of the contractor and no one else's", async () => {
    const a = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    const b = await svc.create({ contractorId: "c2", clientType: "MOBILE_APP", now });
    addDevice(a.sessionId);
    addDevice(b.sessionId, "c2");
    await svc.revokeAll("c1", now);
    expect(h.devices.map((d) => d.sessionId)).toEqual([b.sessionId]);
  });
  it("a refresh reuse removes the device", async () => {
    const a = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    addDevice(a.sessionId);
    await svc.refresh(a.refreshToken ?? "", later(60));
    await svc.refresh(a.refreshToken ?? "", later(120)).catch(() => undefined);
    expect(h.devices).toHaveLength(0);
  });
});

describe("refresh reuse detection", () => {
  it("retires the old hash when rotating", async () => {
    const first = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    await svc.refresh(first.refreshToken ?? "", later(60));
    expect(h.retired).toHaveLength(1);
    expect(h.retired[0]?.sessionId).toBe(first.sessionId);
    expect(h.retired[0]?.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(h.retired[0]?.hash).not.toBe(first.refreshToken);
  });
  it("revokes the session, audits and warns when a retired token is replayed", async () => {
    const first = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    const second = await svc.refresh(first.refreshToken ?? "", later(60));
    await expect(svc.refresh(first.refreshToken ?? "", later(120))).rejects.toThrow("Invalid refresh token");
    const row = h.rows.find((r) => r.id === first.sessionId);
    expect(row?.revokedAt).toEqual(later(120));
    expect(row?.refreshTokenHash).toBeNull();
    expect(h.audits).toEqual([
      expect.objectContaining({ action: "auth.refresh_reuse_detected", actorType: "SYSTEM", entityId: "c1", after: { sessionId: first.sessionId } }),
    ]);
    // The legitimate holder of the newest token is signed out too.
    await expect(svc.refresh(second.refreshToken ?? "", later(130))).rejects.toThrow("Invalid refresh token");
    expect(JSON.stringify([h.warns, h.audits])).not.toContain(first.refreshToken);
    expect(JSON.stringify([h.warns, h.audits])).not.toContain(second.refreshToken);
    expect(h.warns[0]?.[0]).toEqual({ sessionId: first.sessionId });
  });
  it("gives the same 401 for a reused token as for an unknown one, and audits once", async () => {
    const first = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    await svc.refresh(first.refreshToken ?? "", later(60));
    const unknown = await svc.refresh("nope", now).catch((e: unknown) => e);
    const reused = await svc.refresh(first.refreshToken ?? "", later(120)).catch((e: unknown) => e);
    expect((reused as Error).message).toBe((unknown as Error).message);
    expect((reused as { getStatus(): number }).getStatus()).toBe((unknown as { getStatus(): number }).getStatus());
    await svc.refresh(first.refreshToken ?? "", later(130)).catch(() => undefined);
    expect(h.audits).toHaveLength(1);
  });
  it("does not audit an unknown token", async () => {
    await svc.refresh("nope", now).catch(() => undefined);
    expect(h.audits).toHaveLength(0);
  });
  it("strict (D4): parallel refreshes with one token end the session", async () => {
    const first = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    const results = await Promise.allSettled([svc.refresh(first.refreshToken ?? "", later(60)), svc.refresh(first.refreshToken ?? "", later(60))]);
    // In-memory the two calls interleave, so at most one succeeds; either way the session ends up revoked.
    expect(results.filter((r) => r.status === "fulfilled").length).toBeLessThanOrEqual(1);
    expect(results.filter((r) => r.status === "rejected").length).toBeGreaterThanOrEqual(1);
    expect(h.rows.find((r) => r.id === first.sessionId)?.revokedAt).not.toBeNull();
  });
});

describe("resolve, revoke and list", () => {
  it("resolves only live sessions", async () => {
    const a = await svc.create({ contractorId: "c1", clientType: "WEB", now });
    expect(await svc.resolve(a.sessionId, now)).toEqual({ contractorId: "c1", sessionId: a.sessionId });
    expect(await svc.resolve(a.sessionId, later(31 * 86_400))).toBeNull();
    await svc.revoke(a.sessionId, "c1", now);
    expect(await svc.resolve(a.sessionId, now)).toBeNull();
    expect(await svc.resolve("missing", now)).toBeNull();
  });
  it("will not revoke another contractor's session", async () => {
    const a = await svc.create({ contractorId: "c1", clientType: "WEB", now });
    await svc.revoke(a.sessionId, "c2", now);
    expect(await svc.resolve(a.sessionId, now)).not.toBeNull();
  });
  it("expires an idle web session after 8 hours but not an app session", async () => {
    const web = await svc.create({ contractorId: "c1", clientType: "WEB", now });
    const app = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    expect(await svc.resolve(web.sessionId, later(WEB_IDLE_HOURS * 3600 - 1))).not.toBeNull();
    const web2 = await svc.create({ contractorId: "c1", clientType: "WEB", now });
    expect(await svc.resolve(web2.sessionId, later(WEB_IDLE_HOURS * 3600))).toBeNull();
    expect(await svc.resolve(app.sessionId, later(WEB_IDLE_HOURS * 3600))).not.toBeNull();
  });
  it("slides the idle window while the session is used, up to the absolute limit", async () => {
    const a = await svc.create({ contractorId: "c1", clientType: "WEB", now });
    for (let h = 7; h <= 7 * 4; h += 7) expect(await svc.resolve(a.sessionId, later(h * 3600))).not.toBeNull();
    expect(await svc.resolve(a.sessionId, later((WEB_SESSION_DAYS * 24 + 1) * 3600))).toBeNull();
  });
  it("touches lastUsedAt at most every 5 minutes", async () => {
    const a = await svc.create({ contractorId: "c1", clientType: "WEB", now });
    await svc.resolve(a.sessionId, later(299));
    expect(h.rows[0]?.lastUsedAt).toEqual(now);
    await svc.resolve(a.sessionId, later(300));
    expect(h.rows[0]?.lastUsedAt).toEqual(later(300));
  });
  it("does not resurrect a revoked session when touching", async () => {
    const a = await svc.create({ contractorId: "c1", clientType: "WEB", now });
    await svc.revoke(a.sessionId, "c1", now);
    expect(await svc.resolve(a.sessionId, later(600))).toBeNull();
    expect(h.rows[0]?.lastUsedAt).toEqual(now);
  });
  it("lists live sessions and flags the current one", async () => {
    const a = await svc.create({ contractorId: "c1", clientType: "WEB", now });
    const b = await svc.create({ contractorId: "c1", clientType: "MOBILE_APP", now });
    await svc.create({ contractorId: "c2", clientType: "WEB", now });
    await svc.revoke(b.sessionId, "c1", now);
    const items = await svc.list("c1", a.sessionId, now);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: a.sessionId, clientType: "WEB", current: true });
  });
});
