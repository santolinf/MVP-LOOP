import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { prisma as prismaClient } from "@loop/db";
import type { CvLaterService } from "../cv-later.service.js";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

// Issue #41 "Do it later" against real Postgres, including the migration. Needs Docker (DOCKER_HOST honoured).
const dbDir = fileURLToPath(new URL("../../../../../../packages/db", import.meta.url));

let container: StartedPostgreSqlContainer;
let prisma: typeof prismaClient;
let later: CvLaterService;
const sent: { to: string; text: string }[] = [];

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:17").start();
  const url = container.getConnectionUri();
  process.env.DATABASE_URL = url;
  execSync("pnpm exec prisma migrate deploy", { cwd: dbDir, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  prisma = (await import("@loop/db")).prisma;
  const { AuditService } = await import("../../../common/audit.service.js");
  const { CvLaterService } = await import("../cv-later.service.js");
  const sender = { send: async (to: string, message: { text: string }) => void sent.push({ to, text: message.text }) };
  later = new CvLaterService(new AuditService(), {} as never, sender as never, "https://loop.test");
});

afterAll(async () => {
  await prisma?.$disconnect();
  await container?.stop();
});

describe("add your CV later", () => {
  it("emails one hashed link that stops being useful when a CV is accepted, or after seven days", async () => {
    const c = await prisma.contractor.create({ data: { email: "later@example.com", phone: "+447700900010", firstName: "Sam" } });
    await later.defer(c.id);
    await later.defer(c.id);
    expect(sent).toHaveLength(1);
    const token = /add-cv\?t=([\w-]+)/.exec(sent[0]?.text ?? "")?.[1] ?? "";
    expect(await prisma.cvUploadLink.findMany()).toMatchObject([{ contractorId: c.id }]);
    expect((await prisma.cvUploadLink.findFirstOrThrow()).tokenHash).not.toBe(token);

    expect(await later.state(token)).toBe("NEEDED");
    expect(await later.state("x".repeat(43))).toBe("EXPIRED");
    expect(await later.state(token, new Date(Date.now() + 8 * 86_400_000))).toBe("EXPIRED");

    const upload = await prisma.cvUpload.create({
      data: { contractorId: c.id, status: "READY", declaredMime: "application/pdf", declaredSize: 10, quarantineKey: "q/1", completedAt: new Date() },
    });
    await prisma.extractionRun.create({ data: { cvUploadId: upload.id, contractorId: c.id, status: "COULD_NOT_READ", error: "NO_TEXT" } });
    expect(await later.state(token)).toBe("UNREADABLE");
    await prisma.extractionRun.update({ where: { cvUploadId: upload.id }, data: { error: "AI_UNAVAILABLE" } });
    expect(await later.state(token)).toBe("DONE");
    await expect(later.presign(token, { mimeType: "application/pdf", sizeBytes: 10 }, undefined)).rejects.toThrow("already have your CV");
  });
});

describe("reminders to add a CV", () => {
  const at = (iso: string) => new Date(iso); // December: London is UTC.
  const settings = { baseUrl: "https://loop.test", secret: "test-secret-at-least-32-characters-long" };

  async function service() {
    const { AuditService } = await import("../../../common/audit.service.js");
    const { CvReminderService } = await import("../cv-reminder.service.js");
    const sender = { send: async (to: string, message: { text: string; subject: string }) => void sent.push({ to, text: `${message.subject}\n${message.text}` }) };
    return new CvReminderService(new AuditService(), later, sender as never, settings);
  }

  it("sends after an hour then daily, adds a call task, and stops when asked or when the CV arrives", async () => {
    const reminders = await service();
    const make = (n: number) =>
      prisma.contractor.create({ data: { email: `r${n}@example.com`, phone: `+44770090002${n}`, firstName: "Ria", cvDeferredAt: at("2026-12-01T10:00:00Z") } });
    const waits = await make(1);
    const stops = await make(2);
    const to = (email: string) => sent.filter((m) => m.to === email);

    await reminders.run(at("2026-12-01T10:30:00Z"));
    expect(to("r1@example.com")).toHaveLength(0);
    await reminders.run(at("2026-12-01T11:00:00Z"));
    await reminders.run(at("2026-12-01T11:05:00Z"));
    expect(to("r1@example.com")).toHaveLength(1);
    expect(to("r1@example.com")[0]?.text).toContain("Finish your LOOP profile");

    const stop = /stop-reminders\?t=([\w.-]+)/.exec(to("r2@example.com")[0]?.text ?? "")?.[1] ?? "";
    expect(await reminders.stop(`${stops.id}.forged`)).toBe(false);
    expect(await reminders.stop(stop)).toBe(true);

    for (let day = 2; day <= 8; day++) await reminders.run(at(`2026-12-0${day}T10:00:00Z`));
    expect(to("r1@example.com")).toHaveLength(8);
    expect(to("r1@example.com")[7]?.text).toContain("Last reminder");
    expect(to("r2@example.com")).toHaveLength(1);
    expect(await prisma.cvUploadLink.count({ where: { contractorId: waits.id, reminderStep: { not: null } } })).toBe(8);

    await reminders.run(at("2026-12-09T10:00:00Z"));
    await reminders.run(at("2026-12-09T10:05:00Z"));
    const tasks = () => prisma.manualCallTask.findMany({ where: { contractorId: waits.id } });
    expect(await tasks()).toMatchObject([{ reason: "CV_MISSING", status: "OPEN" }]);

    const upload = await prisma.cvUpload.create({
      data: { contractorId: waits.id, status: "READY", declaredMime: "application/pdf", declaredSize: 10, quarantineKey: "q/2", completedAt: at("2026-12-09T11:00:00Z"), createdAt: at("2026-12-09T11:00:00Z") },
    });
    await prisma.extractionRun.create({ data: { cvUploadId: upload.id, contractorId: waits.id, status: "COULD_NOT_READ", error: "NO_TEXT" } });
    await reminders.run(at("2026-12-09T11:30:00Z"));
    await reminders.run(at("2026-12-09T11:35:00Z"));
    expect(to("r1@example.com")).toHaveLength(9);
    expect(to("r1@example.com")[8]?.text).toContain("We couldn’t read your CV");

    await prisma.extractionRun.update({ where: { cvUploadId: upload.id }, data: { status: "READY", error: null } });
    await reminders.run(at("2026-12-09T12:00:00Z"));
    expect(await tasks()).toMatchObject([{ status: "CANCELLED" }]);
  });
});

describe("over HTTP, with the real application wiring", () => {
  it("serves the link endpoints without a session, and takes a waiting contractor live", async () => {
    const { NestFactory } = await import("@nestjs/core");
    const { AppModule } = await import("../../../app.module.js");
    const { PendingGoLiveService } = await import("../../me/pending-go-live.service.js");
    const app = await NestFactory.create(AppModule, { logger: ["error"] });
    app.setGlobalPrefix("api/v1");
    await app.listen(0);
    try {
      const base = `${(await app.getUrl()).replace("[::1]", "localhost")}/api/v1`;
      const post = (path: string, body?: unknown) =>
        fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const status = await post("/cv-links/status", { token: "y".repeat(43) });
      expect(status.status).toBe(200);
      expect(await status.json()).toEqual({ state: "EXPIRED" });
      expect((await post("/cv-links/status", { token: "short" })).status).toBe(400);
      expect((await post("/cv-links/uploads", { token: "y".repeat(43), mimeType: "application/pdf", sizeBytes: 10 })).status).toBe(404);
      expect((await post("/me/cv/defer")).status).toBe(401);
      const opened = await post("/public/invitations/opened", { source: "li" });
      expect(opened.status).toBe(200);
      expect(opened.headers.get("set-cookie")).toMatch(/^loop_visitor=[0-9a-f-]{36};.*HttpOnly/i);
      expect(await prisma.funnelJourney.findFirst({ where: { source: "LINKEDIN" } })).not.toBeNull();
      const { AdminOverviewService } = await import("../../admin/admin-overview.service.js");
      expect((await app.get(AdminOverviewService, { strict: false }).funnel("all")).steps[0]?.total).toBe(1);
      const stopped = await post("/cv-links/stop-reminders", { token: "someone-at-all.not-signed-by-us" });
      expect(await stopped.json()).toEqual({ unsubscribed: false });
      const { CvReminderService } = await import("../cv-reminder.service.js");
      expect(await app.get(CvReminderService, { strict: false }).run()).toMatchObject({ errors: 0 });
      const { AdminContractorsService } = await import("../../admin/admin-contractors.service.js");
      const followUps = await app.get(AdminContractorsService, { strict: false }).cvFollowUps({ stage: "ALL", page: 1, pageSize: 25 });
      expect(followUps.total).toBeGreaterThanOrEqual(3);
      expect((await app.get(AdminContractorsService, { strict: false }).cvFollowUps({ stage: "LIVE", page: 1, pageSize: 25 })).total).toBe(0);
      // The job's query runs against the real schema; nobody here has asked to go live.
      expect(await app.get(PendingGoLiveService, { strict: false }).run()).toBe(0);
    } finally {
      await app.close();
    }
  });
});
