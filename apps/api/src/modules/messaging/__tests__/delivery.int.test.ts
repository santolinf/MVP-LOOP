import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { prisma as prismaClient } from "@loop/db";
import type { DeliveryService } from "../delivery.service.js";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

// Phase 11B WP4: "send once" per reminder, channel and device, against real Postgres.
// Needs Docker (DOCKER_HOST honoured): `pnpm --filter @loop/api test:integration`.
const dbDir = fileURLToPath(new URL("../../../../../../packages/db", import.meta.url));

let container: StartedPostgreSqlContainer;
let prisma: typeof prismaClient;
let delivery: DeliveryService;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:17").start();
  const url = container.getConnectionUri();
  process.env.DATABASE_URL = url;
  execSync("pnpm exec prisma migrate deploy", { cwd: dbDir, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  prisma = (await import("@loop/db")).prisma;
  const { DeliveryService } = await import("../delivery.service.js");
  delivery = new DeliveryService([]);
});

afterAll(async () => {
  await prisma?.$disconnect();
  await container?.stop();
});

beforeEach(async () => {
  await prisma.$executeRaw`TRUNCATE "Message", "DeliveryLog" CASCADE`;
});

const now = new Date("2026-12-12T10:00:00Z");
const base = { contractorId: "c1", kind: "REMINDER" as const, templateKey: "t", templateVersion: 1, reminderId: "r1" };
const email = () => delivery.claim({ ...base, channel: "EMAIL" }, now);
const push = (deviceKey: string) => delivery.claim({ ...base, channel: "PUSH", deviceKey }, now);

describe("message claims", () => {
  it("allows one email and one push per device for a reminder, even when raced", async () => {
    const claimed = await Promise.all([email(), email(), push("d1"), push("d1"), push("d2")]);
    expect(claimed.filter(Boolean)).toHaveLength(3);
    expect(await prisma.message.count()).toBe(3);
    expect(await email()).toBeNull();
    expect(await push("d1")).toBeNull();
  });

  it("lets exactly one retrier take back a failed push, leaving the email alone", async () => {
    await email();
    const id = await push("d1");
    await prisma.message.update({ where: { id: id ?? "" }, data: { status: "FAILED" } });
    expect(await email()).toBeNull();
    const retried = await Promise.all([push("d1"), push("d1")]);
    expect(retried.filter(Boolean)).toEqual([id]);
  });
});
