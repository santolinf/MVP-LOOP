import "reflect-metadata";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FRESHNESS_THRESHOLDS } from "@loop/domain";

const h = vi.hoisted(() => ({ join: null as Record<string, unknown> | null }));
const db = vi.hoisted(() => ({
  contractor: { findFirst: vi.fn() },
  referral: { findUnique: vi.fn(async () => null), count: vi.fn(async () => 0) },
  confirmationEvent: { findMany: vi.fn(async () => []) },
  manualCallTask: { findFirst: vi.fn(async () => null) },
  cvUpload: { findMany: vi.fn(async () => []) },
  contractorJoinProfile: { findUnique: vi.fn(async () => h.join) },
  contractorProfileDetails: { findUnique: vi.fn(async () => null) },
  confirmedProfileField: { findMany: vi.fn(async () => []) },
  cvVersion: { findMany: vi.fn(async () => []) },
}));
vi.mock("@loop/db", () => ({ prisma: db, Prisma: { PrismaClientKnownRequestError: class extends Error {} } }));
vi.mock("../../../common/freshness-config.js", () => ({ loadFreshnessThresholds: async () => DEFAULT_FRESHNESS_THRESHOLDS }));

const { AdminContractorsService } = await import("../admin-contractors.service.js");
const svc = new AdminContractorsService({ record: vi.fn() } as never, {} as never, {} as never, {} as never);

const day = (s: string) => new Date(`${s}T00:00:00Z`);
const on = (s: string) => new Date(`${s}T12:00:00Z`);
const contractor = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  phone: "+447700900001",
  email: "pat@example.com",
  firstName: "Pat",
  lastName: "Lee",
  employmentSituation: "PERMANENT",
  availableFrom: null,
  contractEndDate: null,
  lastConfirmedAt: on("2026-12-10"),
  confirmationSource: "WEB",
  createdAt: on("2026-11-01"),
  live: true,
  paused: false,
  searchSuppressed: false,
  foundingPlace: null,
  photoKey: null,
  ...over,
});
const join = (over: Record<string, unknown> = {}) => ({
  contractorId: "c1",
  preferredRoles: [],
  noticePeriodText: "4 weeks",
  noticePeriod: "FOUR_WEEKS",
  noticeGiven: false,
  earliestStartDate: null,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.contractor.findFirst.mockResolvedValue(contractor());
  h.join = join();
});

describe("Admin contractor detail: notice and earliest start", () => {
  it("shows the same calculated date the contractor sees, and it moves on with the day", async () => {
    const a = (await svc.detail("c1", on("2026-12-16"))).profile;
    const b = (await svc.detail("c1", on("2026-12-17"))).profile;
    expect(a).toMatchObject({ noticePeriod: "FOUR_WEEKS", noticeGiven: false, earliestStart: { date: "2027-01-13", state: "ROLLING" } });
    expect(b.earliestStart).toEqual({ date: "2027-01-14", state: "ROLLING" });
  });

  it("shows a fixed date as given, then as passed", async () => {
    h.join = join({ noticeGiven: true, earliestStartDate: day("2027-01-13") });
    expect((await svc.detail("c1", on("2026-12-16"))).profile.earliestStart).toEqual({ date: "2027-01-13", state: "FIXED" });
    expect((await svc.detail("c1", on("2027-01-14"))).profile.earliestStart).toEqual({ date: "2027-01-13", state: "FIXED_PASSED" });
  });

  it("shows an older record as not confirmed, with the text read where it is exact", async () => {
    h.join = join({ noticePeriod: null, noticeGiven: null, earliestStartDate: day("2026-12-14") });
    expect((await svc.detail("c1", on("2026-12-16"))).profile).toMatchObject({
      noticePeriod: "FOUR_WEEKS",
      noticeGiven: null,
      earliestStart: { date: "2026-12-14", state: "NEEDS_CONFIRMATION" },
    });
    h.join = join({ noticePeriod: null, noticePeriodText: "4-8 weeks", noticeGiven: null });
    expect((await svc.detail("c1", on("2026-12-16"))).profile).toMatchObject({ noticePeriod: null, noticePeriodText: "4-8 weeks" });
  });

  it("has no earliest start for anyone who is not permanent, whatever is stored", async () => {
    db.contractor.findFirst.mockResolvedValue(contractor({ employmentSituation: "CONTRACTING", contractEndDate: day("2027-06-01") }));
    expect((await svc.detail("c1", on("2026-12-16"))).profile.earliestStart).toBeNull();
  });

  it("copes with a contractor who has no join profile", async () => {
    h.join = null;
    expect((await svc.detail("c1", on("2026-12-16"))).profile).toMatchObject({ noticePeriod: null, noticeGiven: null, earliestStart: { date: null, state: "NEEDS_CONFIRMATION" } });
  });
});
