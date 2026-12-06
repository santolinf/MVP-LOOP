import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { prisma as prismaClient } from "@loop/db";
import type { DeviceService } from "../device.service.js";
import type { SessionService } from "../../auth/session.service.js";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

// Phase 11A WP2: device registry against real Postgres.
// Needs Docker (DOCKER_HOST honoured): `pnpm --filter @loop/api test:integration`.
const dbDir = fileURLToPath(new URL("../../../../../../packages/db", import.meta.url));

let container: StartedPostgreSqlContainer;
let prisma: typeof prismaClient;
let sessions: SessionService;
let devices: DeviceService;
let seq = 0;
let contractorId: string;

const input = { platform: "IOS" as const, appVersion: "1.0.0", osVersion: "19.1", pushToken: null as string | null };

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:17").start();
  const url = container.getConnectionUri();
  process.env.DATABASE_URL = url;
  execSync("pnpm exec prisma migrate deploy", { cwd: dbDir, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  prisma = (await import("@loop/db")).prisma;
  const { SessionService } = await import("../../auth/session.service.js");
  const { AuditService } = await import("../../../common/audit.service.js");
  const { DeviceService } = await import("../device.service.js");
  sessions = new SessionService({ sessionSecret: "s".repeat(32), jwtSecret: "j".repeat(32), production: false });
  devices = new DeviceService(sessions, new AuditService());
});

afterAll(async () => {
  await prisma?.$disconnect();
  await container?.stop();
});

beforeEach(async () => {
  await prisma.$executeRaw`TRUNCATE "Session", "Contractor", "AuditEvent" CASCADE`;
  contractorId = (await prisma.contractor.create({ data: { phone: `+44700001${String(++seq).padStart(4, "0")}` } })).id;
});

const app = () => sessions.create({ contractorId, clientType: "MOBILE_APP", appPlatform: "IOS" });

describe("device registry", () => {
  it("upserts per session and audits creation and token changes only", async () => {
    const s = await app();
    await devices.register(contractorId, s.sessionId, "install-1", input);
    await devices.register(contractorId, s.sessionId, "install-1", { ...input, appVersion: "1.0.1" });
    await devices.register(contractorId, s.sessionId, "install-1", { ...input, appVersion: "1.0.1", pushToken: "tok-1" });
    expect(await prisma.device.count()).toBe(1);
    const row = await prisma.device.findUniqueOrThrow({ where: { sessionId: s.sessionId } });
    expect(row).toMatchObject({ appVersion: "1.0.1", pushToken: "tok-1" });
    const actions = (await prisma.auditEvent.findMany({ where: { entityType: "Device" }, orderBy: { createdAt: "asc" } })).map((e) => e.action);
    expect(actions).toEqual(["DEVICE_REGISTERED", "DEVICE_PUSH_TOKEN_CHANGED"]);
  });

  it("refuses a web session with 403", async () => {
    const web = await sessions.create({ contractorId, clientType: "WEB" });
    await expect(devices.register(contractorId, web.sessionId, "install-1", input)).rejects.toMatchObject({ status: 403 });
    expect(await prisma.device.count()).toBe(0);
  });

  it("removes the device on logout, keeping other sessions' devices", async () => {
    const a = await app();
    const b = await app();
    await devices.register(contractorId, a.sessionId, "install-1", { ...input, pushToken: "tok-a" });
    await devices.register(contractorId, b.sessionId, "install-2", { ...input, pushToken: "tok-b" });
    await sessions.revoke(a.sessionId, contractorId);
    const left = await prisma.device.findMany();
    expect(left.map((d) => d.sessionId)).toEqual([b.sessionId]);
  });

  it("removes every device on logout-all", async () => {
    const a = await app();
    const b = await app();
    await devices.register(contractorId, a.sessionId, "install-1", { ...input, pushToken: "tok-a" });
    await devices.register(contractorId, b.sessionId, "install-2", { ...input, pushToken: "tok-b" });
    await sessions.revokeAll(contractorId);
    expect(await prisma.device.count()).toBe(0);
  });

  it("lists the device platform and version on the session", async () => {
    const s = await app();
    await devices.register(contractorId, s.sessionId, "install-1", input);
    const [item] = await sessions.list(contractorId, s.sessionId);
    expect(item).toMatchObject({ platform: "IOS", appVersion: "1.0.0", current: true });
  });

  it("erasure removes the devices", async () => {
    const { eraseContractor } = await import("../../privacy/erasure.js");
    const s = await app();
    await devices.register(contractorId, s.sessionId, "install-1", { ...input, pushToken: "tok-a" });
    await eraseContractor(contractorId, { delete: async () => undefined });
    expect(await prisma.device.count()).toBe(0);
  });
});
