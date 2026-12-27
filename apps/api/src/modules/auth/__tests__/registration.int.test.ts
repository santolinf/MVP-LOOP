import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { prisma as prismaClient } from "@loop/db";
import type { OtpService } from "../otp.service.js";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";

// Issue #41: account-first registration against real Postgres, including the migration.
// Needs Docker (DOCKER_HOST honoured): `pnpm --filter @loop/api test:integration`.
const dbDir = fileURLToPath(new URL("../../../../../../packages/db", import.meta.url));

let container: StartedPostgreSqlContainer;
let prisma: typeof prismaClient;
let otp: OtpService;
let lastText = "";

beforeAll(async () => {
  container = await new PostgreSqlContainer("postgres:17").start();
  const url = container.getConnectionUri();
  process.env.DATABASE_URL = url;
  execSync("pnpm exec prisma migrate deploy", { cwd: dbDir, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  prisma = (await import("@loop/db")).prisma;
  const { AuditService } = await import("../../../common/audit.service.js");
  const { SessionService } = await import("../session.service.js");
  const { OtpService } = await import("../otp.service.js");
  const settings = { sessionSecret: "s".repeat(32), jwtSecret: "j".repeat(32), production: false };
  const sender = { send: async (_to: string, message: { text: string }) => void (lastText = message.text) };
  otp = new OtpService(settings, sender as never, new SessionService(settings), new AuditService(), {} as never, {} as never);
});

afterAll(async () => {
  await prisma?.$disconnect();
  await container?.stop();
});

const code = () => /\b(\d{6})\b/.exec(lastText)?.[1] ?? "";
const registration = { firstName: "Sam", lastName: "Lee", mobile: "07700 900001", termsAccepted: true, marketingOptIn: true, eligibilityDeclared: true } as const;

describe("account-first registration", () => {
  it("holds the details apart from contractors, then turns them into one account on a later sign-in code", async () => {
    const email = "new@example.com";
    await otp.request({ email, purpose: "REGISTER", clientType: "WEB", registration }, "1.1.1.1");
    expect(await prisma.contractor.count()).toBe(0);
    expect(await prisma.pendingRegistration.findUnique({ where: { email } })).toMatchObject({ phone: "+447700900001", marketingOptIn: true });

    // Back later, past the resend cooldown, asking only to sign in.
    await otp.request({ email, purpose: "SIGN_IN", clientType: "WEB" }, "1.1.1.1", new Date(Date.now() + 120_000));
    const result = await otp.verify({ email, code: code(), purpose: "SIGN_IN", clientType: "WEB" }, new Date(Date.now() + 121_000));

    expect(result.registered).toBe(true);
    expect(await prisma.pendingRegistration.count()).toBe(0);
    const id = result.contractorId;
    expect(await prisma.contractor.findUniqueOrThrow({ where: { id } })).toMatchObject({ firstName: "Sam", phone: "+447700900001", marketingConsent: true });
    expect((await prisma.consentRecord.findMany({ where: { contractorId: id } })).map((c) => c.purpose).sort()).toEqual(["LOOP_MARKETING", "TERMS_ACCEPTANCE"]);
    expect(await prisma.eligibilityDeclaration.count({ where: { contractorId: id, ukBased: true, rightToWork: true } })).toBe(1);
  });

  it("follows one person through the funnel, from the invitation to the account", async () => {
    const { recordLinkOpened, recordStep, recordCvIn, recordCvLink } = await import("../../funnel/funnel-record.js");
    const visitorId = "11111111-2222-4333-8444-555555555555";
    await recordLinkOpened(visitorId, "WHATSAPP", "iPhone Mobile");
    await recordLinkOpened(visitorId, "EMAIL", "Windows");
    const email = "funnel@example.com";
    await otp.request({ email, purpose: "REGISTER", clientType: "WEB", registration: { ...registration, mobile: "07700 900003" } }, "3.3.3.3", new Date(), { visitorId, userAgent: "iPhone Mobile" });
    const { contractorId } = await otp.verify({ email, code: code(), purpose: "REGISTER", clientType: "WEB" });
    await recordStep(contractorId, "cvDeferredAt");
    await recordCvIn(contractorId);
    await recordCvLink(contractorId, 2);
    const journey = await prisma.funnelJourney.findUniqueOrThrow({ where: { contractorId } });
    expect(journey).toMatchObject({ visitorId, source: "WHATSAPP", device: "MOBILE", cvUploadedAt: null, reminderStep: 2 });
    for (const step of [journey.linkOpenedAt, journey.detailsSavedAt, journey.emailVerifiedAt, journey.cvAddedLaterAt]) expect(step).toBeInstanceOf(Date);
  });

  it("does not let an unverified record take a mobile number", async () => {
    await otp.request({ email: "typo@example.com", purpose: "REGISTER", clientType: "WEB", registration: { ...registration, mobile: "07700 900002" } }, "2.2.2.2");
    const email = "owner@example.com";
    await otp.request({ email, purpose: "REGISTER", clientType: "WEB", registration: { ...registration, mobile: "07700 900002" } }, "2.2.2.2");
    const result = await otp.verify({ email, code: code(), purpose: "REGISTER", clientType: "WEB" });
    expect(result.registered).toBe(true);
  });
});
