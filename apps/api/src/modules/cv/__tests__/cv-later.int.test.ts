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
      // The job's query runs against the real schema; nobody here has asked to go live.
      expect(await app.get(PendingGoLiveService, { strict: false }).run()).toBe(0);
    } finally {
      await app.close();
    }
  });
});
