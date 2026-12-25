import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { prisma as prismaClient } from "@loop/db";
import type { UnsubscribeController } from "../unsubscribe.controller.js";
import { unsubscribeUrl } from "../unsubscribe-link.js";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

// Issue 81: the emailed unsubscribe link against real Postgres.
// Needs Docker (DOCKER_HOST honoured): `pnpm --filter @loop/api test:integration`.
const dbDir = fileURLToPath(new URL("../../../../../../packages/db", import.meta.url));
const settings = { baseUrl: "https://loop.test", secret: "s".repeat(32) };

let container: StartedPostgreSqlContainer;
let prisma: typeof prismaClient;
let controller: UnsubscribeController;

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:17").start();
  const url = container.getConnectionUri();
  process.env.DATABASE_URL = url;
  execSync("pnpm exec prisma migrate deploy", { cwd: dbDir, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  prisma = (await import("@loop/db")).prisma;
  const { AuditService } = await import("../../../common/audit.service.js");
  const { ConsentService } = await import("../../consent/consent.service.js");
  const { UnsubscribeController } = await import("../unsubscribe.controller.js");
  controller = new UnsubscribeController(settings, new ConsentService(new AuditService()));
});

afterAll(async () => {
  await prisma?.$disconnect();
  await container?.stop();
});

const tokenFor = (id: string) => new URL(unsubscribeUrl(settings, id)).searchParams.get("t") ?? "";

describe("unsubscribe link", () => {
  it("withdraws LOOP marketing only, keeps the Terms row, and can be pressed twice", async () => {
    const { id } = await prisma.contractor.create({ data: { phone: "+447000020001", marketingConsent: true } });
    const grant = { contractorId: id, source: "WEB", grantedAt: new Date() };
    await prisma.consentRecord.createMany({
      data: ["TERMS_ACCEPTANCE", "LOOP_MARKETING", "OPERATIONAL_EMAIL"].map((purpose) => ({ ...grant, purpose, wordingVersion: "v" })),
    });

    expect(await controller.unsubscribe({ token: tokenFor(id) }, {})).toEqual({ unsubscribed: true });
    expect(await controller.unsubscribe({ token: tokenFor(id) }, {})).toEqual({ unsubscribed: true });

    const open = await prisma.consentRecord.findMany({ where: { contractorId: id, withdrawnAt: null } });
    expect(open.map((r) => r.purpose).sort()).toEqual(["OPERATIONAL_EMAIL", "TERMS_ACCEPTANCE"]);
    expect((await prisma.contractor.findUniqueOrThrow({ where: { id } })).marketingConsent).toBe(false);
    expect(await prisma.auditEvent.count({ where: { entityId: id, action: "consent.withdrawn" } })).toBe(1);
  });

  it("refuses an altered token and a token signed for someone else", async () => {
    const { id } = await prisma.contractor.create({ data: { phone: "+447000020002" } });
    const other = tokenFor("00000000-0000-0000-0000-000000000000").split(".")[1];
    for (const token of [`${id}.${other}`, `${tokenFor(id)}x`, `${id}.`, "not-a-token-at-all-really"]) {
      expect(await controller.unsubscribe({ token }, {})).toEqual({ unsubscribed: false });
    }
  });
});
