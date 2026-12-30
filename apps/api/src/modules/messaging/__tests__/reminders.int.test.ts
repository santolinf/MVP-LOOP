import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { prisma as prismaClient } from "@loop/db";
import type { MeService } from "../../me/me.service.js";
import type { RemindersService } from "../reminders.service.js";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

// Build 4 QA: the overdue fixed-date schedule and the confirmation audit trail, against real Postgres.
// Needs Docker (DOCKER_HOST honoured): `pnpm --filter @loop/api test:integration`.
const dbDir = fileURLToPath(new URL("../../../../../../packages/db", import.meta.url));

let container: StartedPostgreSqlContainer;
let prisma: typeof prismaClient;
let reminders: RemindersService;
let me: MeService;
const emails: string[] = [];

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:17").start();
  const url = container.getConnectionUri();
  process.env.DATABASE_URL = url;
  execSync("pnpm exec prisma migrate deploy", { cwd: dbDir, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  prisma = (await import("@loop/db")).prisma;
  const { AuditService } = await import("../../../common/audit.service.js");
  const { ConsentService } = await import("../../consent/consent.service.js");
  const { MeService } = await import("../../me/me.service.js");
  const { EmailChannelAdapter } = await import("../channel.js");
  const { ConfirmLinkService } = await import("../confirm-link.service.js");
  const { DeliveryService } = await import("../delivery.service.js");
  const { RemindersService } = await import("../reminders.service.js");
  const audit = new AuditService();
  const settings = { baseUrl: "https://loop.test", confirmLinkTtlHours: 72 };
  const sender = { send: async (_to: string, content: { subject: string }) => void emails.push(content.subject) };
  reminders = new RemindersService(
    new ConsentService(audit),
    new DeliveryService([new EmailChannelAdapter(sender as never)]),
    new ConfirmLinkService(settings),
    audit,
    settings,
  );
  me = new MeService(audit);
});

afterAll(async () => {
  await prisma?.$disconnect();
  await container?.stop();
});

beforeEach(async () => {
  emails.length = 0;
  await prisma.$executeRaw`TRUNCATE "Contractor", "ScheduledReminder", "Message", "DeliveryLog", "Notification", "LoopMessage", "ConfirmationEvent", "AuditEvent" CASCADE`;
});

const at = (day: string) => new Date(`2027-01-${day}T10:00:00Z`);

/** Permanent, notice handed in, fixed start date 13 January 2027, with email reminders on. */
async function permanent(): Promise<string> {
  const c = await prisma.contractor.create({
    data: {
      phone: "+447700900001",
      email: "test@example.com",
      firstName: "Test",
      employmentSituation: "PERMANENT",
      lastConfirmedAt: at("10"),
      createdAt: new Date("2026-11-01T09:00:00Z"),
    },
  });
  await prisma.contractorJoinProfile.create({ data: { contractorId: c.id, noticeGiven: true, earliestStartDate: new Date("2027-01-13T00:00:00Z") } });
  await prisma.consentRecord.create({ data: { contractorId: c.id, purpose: "OPERATIONAL_EMAIL", wordingVersion: "v1", source: "WEB", grantedAt: at("01") } });
  return c.id;
}

const notified = () => prisma.notification.count();

describe("overdue fixed start date reminders", () => {
  it("sends on days 1, 3 and 7 only, once each, however often the sweep runs", async () => {
    await permanent();
    const sentOn: string[] = [];
    for (const day of ["13", "14", "15", "16", "17", "18", "19", "20", "21", "25"]) {
      const before = emails.length;
      await reminders.runSweep(at(day));
      await reminders.runSweep(at(day)); // a second sweep the same day
      expect(emails.length - before).toBeLessThanOrEqual(1);
      if (emails.length > before) sentOn.push(day);
    }
    expect(sentOn).toEqual(["14", "16", "20"]);
    expect(await notified()).toBe(3);
    expect(await prisma.message.count()).toBe(3);
  });

  it("does not send twice when two sweeps race", async () => {
    await permanent();
    await Promise.all([reminders.runSweep(at("14")), reminders.runSweep(at("14"))]);
    expect(emails).toHaveLength(1);
    expect(await notified()).toBe(1);
  });

  it("stops once the contractor changes the date", async () => {
    const id = await permanent();
    await reminders.runSweep(at("14"));
    await prisma.contractorJoinProfile.update({ where: { contractorId: id }, data: { earliestStartDate: new Date("2027-03-01T00:00:00Z") } });
    for (const day of ["15", "16", "20", "25"]) await reminders.runSweep(at(day));
    expect(emails).toHaveLength(1);
    expect(await notified()).toBe(1);
  });

  it("carries on after Still correct, which leaves the passed date as it was", async () => {
    const id = await permanent();
    await reminders.runSweep(at("14"));
    await me.confirmAvailability(id, { employment: "PERMANENT", availableFrom: null }, at("15"), "APP");
    for (const day of ["16", "20"]) await reminders.runSweep(at(day));
    expect(emails).toHaveLength(3);
  });
});

describe("availability confirmation audit trail", () => {
  it("records who confirmed, from where, and the before and after, for a contractor and for staff", async () => {
    const id = await permanent();
    await me.confirmAvailability(id, { employment: "PERMANENT", availableFrom: null }, at("11"), "APP");
    await me.confirmAvailability(id, { employment: "PERMANENT", availableFrom: null }, at("12"), "ADMIN", { staffId: "staff1", reason: "Phone call" });

    const audit = await prisma.auditEvent.findMany({ where: { entityId: id, action: { startsWith: "availability." } }, orderBy: { createdAt: "asc" } });
    expect(audit.map((a) => [a.action, a.actorId])).toEqual([
      ["availability.confirmed", id],
      ["availability.confirmed_on_behalf", "staff1"],
    ]);
    expect(audit[0]?.before).toMatchObject({ lastConfirmedAt: at("10").toISOString() });
    expect(audit[0]?.after).toMatchObject({ lastConfirmedAt: at("11").toISOString(), confirmationSource: "APP" });
    expect(audit[1]?.after).toMatchObject({ confirmationSource: "ADMIN", reason: "Phone call" });
    const events = await prisma.confirmationEvent.findMany({ where: { contractorId: id }, orderBy: { confirmedAt: "asc" } });
    expect(events.map((e) => e.source)).toEqual(["APP", "ADMIN"]);
  });
});
