import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { prisma as prismaClient } from "@loop/db";
import type { SessionService } from "../session.service.js";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

// Phase 11A WP1: refresh-token reuse detection against real Postgres.
// Needs Docker (DOCKER_HOST honoured): `pnpm --filter @loop/api test:integration`.
const dbDir = fileURLToPath(new URL("../../../../../../packages/db", import.meta.url));

let container: StartedPostgreSqlContainer;
let prisma: typeof prismaClient;
let sessions: SessionService;
let seq = 0;
let contractorId: string;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:17").start();
  const url = container.getConnectionUri();
  process.env.DATABASE_URL = url;
  execSync("pnpm exec prisma migrate deploy", { cwd: dbDir, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  prisma = (await import("@loop/db")).prisma;
  const { SessionService } = await import("../session.service.js");
  sessions = new SessionService({ sessionSecret: "s".repeat(32), jwtSecret: "j".repeat(32), production: false });
});

afterAll(async () => {
  await prisma?.$disconnect();
  await container?.stop();
});

beforeEach(async () => {
  await prisma.$executeRaw`TRUNCATE "Session", "Contractor", "AuditEvent" CASCADE`;
  const c = await prisma.contractor.create({ data: { phone: `+44700000${String(++seq).padStart(4, "0")}` } });
  contractorId = c.id;
});

const start = () => sessions.create({ contractorId, clientType: "MOBILE_APP", appPlatform: "IOS" });

describe("refresh reuse detection", () => {
  it("revokes the session when a rotated token is replayed, and the guard-level resolve then fails", async () => {
    const first = await start();
    const second = await sessions.refresh(first.refreshToken ?? "");
    const third = await sessions.refresh(second.refreshToken ?? "");
    expect(await sessions.resolve(first.sessionId)).not.toBeNull();

    await expect(sessions.refresh(first.refreshToken ?? "")).rejects.toThrow("Invalid refresh token");

    const row = await prisma.session.findUniqueOrThrow({ where: { id: first.sessionId } });
    expect(row.revokedAt).not.toBeNull();
    expect(row.refreshTokenHash).toBeNull();
    // A previously valid access token for this sid is rejected: the guard re-checks the session each request.
    const claims = sessions.verifyAccessToken(third.accessToken ?? "");
    expect(claims?.sid).toBe(first.sessionId);
    expect(await sessions.resolve(first.sessionId)).toBeNull();
    // The newest token is dead too.
    await expect(sessions.refresh(third.refreshToken ?? "")).rejects.toThrow("Invalid refresh token");

    const events = await prisma.auditEvent.findMany({ where: { action: "auth.refresh_reuse_detected" } });
    expect(events).toHaveLength(1);
    expect(events[0]?.entityId).toBe(contractorId);
  });

  it("strict (D4): two parallel refreshes with the same token leave the session revoked", async () => {
    const first = await start();
    const results = await Promise.allSettled([sessions.refresh(first.refreshToken ?? ""), sessions.refresh(first.refreshToken ?? "")]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBeLessThanOrEqual(1);
    expect(results.filter((r) => r.status === "rejected").length).toBeGreaterThanOrEqual(1);
    const row = await prisma.session.findUniqueOrThrow({ where: { id: first.sessionId } });
    expect(row.revokedAt).not.toBeNull();
    expect(await prisma.auditEvent.count({ where: { action: "auth.refresh_reuse_detected" } })).toBe(1);
  });

  it("cleanup removes retired hashes of revoked or expired sessions and keeps live ones", async () => {
    const { runRetiredRefreshCleanup } = await import("../../../jobs/retired-refresh-cleanup.job.js");
    const live = await start();
    const dead = await start();
    await sessions.refresh(live.refreshToken ?? "");
    await sessions.refresh(dead.refreshToken ?? "");
    await sessions.revoke(dead.sessionId, contractorId);
    expect(await runRetiredRefreshCleanup()).toBe(1);
    expect(await prisma.retiredRefreshToken.count({ where: { sessionId: live.sessionId } })).toBe(1);
    expect(await prisma.retiredRefreshToken.count({ where: { sessionId: dead.sessionId } })).toBe(0);
    // Idempotent.
    expect(await runRetiredRefreshCleanup()).toBe(0);
    // Expired sessions go too.
    expect(await runRetiredRefreshCleanup(new Date(Date.now() + 91 * 86_400_000))).toBe(1);
  });

  it("erasure removes retired hashes with the sessions", async () => {
    const { eraseContractor } = await import("../../privacy/erasure.js");
    const s = await start();
    await sessions.refresh(s.refreshToken ?? "");
    await eraseContractor(contractorId, { delete: async () => undefined });
    expect(await prisma.retiredRefreshToken.count()).toBe(0);
    expect(await prisma.session.count({ where: { contractorId } })).toBe(0);
  });
});
