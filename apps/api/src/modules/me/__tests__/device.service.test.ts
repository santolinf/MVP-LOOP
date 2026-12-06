import { beforeEach, describe, expect, it, vi } from "vitest";

interface Row {
  id: string;
  contractorId: string;
  sessionId: string;
  platform: "IOS" | "ANDROID";
  installIdHash: string;
  appVersion: string;
  osVersion: string;
  pushToken: string | null;
  pushTokenUpdatedAt: Date | null;
  lastSeenAt: Date;
}

const h = vi.hoisted(() => ({ rows: [] as Row[], seq: 0 }));

vi.mock("@loop/db", () => {
  const db = {
    device: {
      findUnique: async ({ where }: { where: { sessionId: string } }) => h.rows.find((r) => r.sessionId === where.sessionId) ?? null,
      updateMany: async ({ where, data }: { where: { pushToken: string; NOT: { sessionId: string } }; data: Partial<Row> }) => {
        const hits = h.rows.filter((r) => r.pushToken === where.pushToken && r.sessionId !== where.NOT.sessionId);
        hits.forEach((r) => Object.assign(r, data));
        return { count: hits.length };
      },
      create: async ({ data }: { data: Omit<Row, "id"> }) => {
        const row = { id: `d${++h.seq}`, ...data } as Row;
        h.rows.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { sessionId: string }; data: Partial<Row> }) => {
        const row = h.rows.find((r) => r.sessionId === where.sessionId);
        if (!row) throw new Error("missing");
        return Object.assign(row, data);
      },
    },
  };
  return { prisma: { ...db, $transaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => fn(db) } };
});

const { DeviceService } = await import("../device.service.js");

const sessions = { clientTypeOf: vi.fn() };
const audit = { record: vi.fn() };
const svc = new DeviceService(sessions as never, audit as never);
const now = new Date("2026-12-06T10:00:00Z");
const input = { platform: "IOS" as const, appVersion: "1.0.0", osVersion: "19.1", pushToken: null };

beforeEach(() => {
  h.rows.length = 0;
  h.seq = 0;
  vi.clearAllMocks();
  sessions.clientTypeOf.mockResolvedValue("MOBILE_APP");
});

describe("DeviceService.register", () => {
  it("creates a device, hashes the install id and audits once", async () => {
    const out = await svc.register("c1", "s1", "install-1", input, now);
    expect(out).toMatchObject({ platform: "IOS", appVersion: "1.0.0", osVersion: "19.1", pushTokenRegistered: false });
    expect(h.rows[0]?.installIdHash).toMatch(/^[0-9a-f]{64}$/);
    expect(h.rows[0]?.installIdHash).not.toBe("install-1");
    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(audit.record.mock.calls[0]?.[0]).toMatchObject({ action: "DEVICE_REGISTERED", entityType: "Device" });
  });
  it("does not audit a plain touch, and updates version and last seen", async () => {
    await svc.register("c1", "s1", "install-1", input, now);
    audit.record.mockClear();
    const later = new Date(now.getTime() + 60_000);
    const out = await svc.register("c1", "s1", "install-1", { ...input, appVersion: "1.0.1" }, later);
    expect(h.rows).toHaveLength(1);
    expect(out.appVersion).toBe("1.0.1");
    expect(out.lastSeenAt).toBe(later.toISOString());
    expect(audit.record).not.toHaveBeenCalled();
  });
  it("audits a push token change without recording the token", async () => {
    await svc.register("c1", "s1", "install-1", input, now);
    audit.record.mockClear();
    const out = await svc.register("c1", "s1", "install-1", { ...input, pushToken: "tok-secret" }, now);
    expect(out.pushTokenRegistered).toBe(true);
    expect(JSON.stringify(out)).not.toContain("tok-secret");
    expect(audit.record).toHaveBeenCalledTimes(1);
    const evt = audit.record.mock.calls[0]?.[0];
    expect(evt.action).toBe("DEVICE_PUSH_TOKEN_CHANGED");
    expect(JSON.stringify(evt)).not.toContain("tok-secret");
    audit.record.mockClear();
    await svc.register("c1", "s1", "install-1", { ...input, pushToken: "tok-secret" }, now);
    expect(audit.record).not.toHaveBeenCalled();
  });
  it("moves a push token from a stale device to the new one", async () => {
    await svc.register("c1", "s1", "install-1", { ...input, pushToken: "tok" }, now);
    await svc.register("c1", "s2", "install-1", { ...input, pushToken: "tok" }, now);
    expect(h.rows.find((r) => r.sessionId === "s1")?.pushToken).toBeNull();
    expect(h.rows.find((r) => r.sessionId === "s2")?.pushToken).toBe("tok");
  });
  it("refuses web sessions, unknown sessions and missing sessions with 403", async () => {
    sessions.clientTypeOf.mockResolvedValue("WEB");
    await expect(svc.register("c1", "s1", "install-1", input, now)).rejects.toMatchObject({ status: 403 });
    sessions.clientTypeOf.mockResolvedValue(null);
    await expect(svc.register("c1", "s1", "install-1", input, now)).rejects.toMatchObject({ status: 403 });
    await expect(svc.register("c1", undefined, "install-1", input, now)).rejects.toMatchObject({ status: 403 });
    expect(h.rows).toHaveLength(0);
  });
  it("requires a valid x-device-id", async () => {
    await expect(svc.register("c1", "s1", undefined, input, now)).rejects.toMatchObject({ status: 400 });
    await expect(svc.register("c1", "s1", "x".repeat(129), input, now)).rejects.toMatchObject({ status: 400 });
  });
});
