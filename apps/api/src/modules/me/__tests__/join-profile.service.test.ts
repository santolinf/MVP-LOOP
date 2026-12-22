import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_JOIN_PROFILE, JoinProfileSchema } from "@loop/contracts";

type Row = Record<string, unknown>;
let row: Row | null = null;

const db = vi.hoisted(() => ({
  contractor: { findUnique: vi.fn(), update: vi.fn() },
  contractorJoinProfile: { findUnique: vi.fn(), upsert: vi.fn() },
  confirmedProfileField: { findFirst: vi.fn() },
}));
vi.mock("@loop/db", () => ({ prisma: db }));

const { JoinProfileService } = await import("../join-profile.service.js");
const audit = { record: vi.fn() };
const profile = { get: vi.fn(), replace: vi.fn() };
const reminders = { refresh: vi.fn() };
const svc = new JoinProfileService(audit as never, profile as never, reminders as never);

const stored = (over: Row = {}): Row => ({
  contractorId: "c1",
  preferredRoles: [],
  additionalRoles: null,
  linkedinUrl: null,
  location: null,
  locationConfirmed: false,
  noticePeriodText: null,
  noticePeriod: null,
  noticeGiven: null,
  earliestStartDate: null,
  targetDayRatePence: null,
  minDayRatePence: null,
  usesUmbrella: null,
  umbrellaProvider: null,
  workLocations: [],
  otherLocations: null,
  otherPlaces: [],
  includeHomeCity: true,
  londonAreas: [],
  londonOther: null,
  workLocationsConfirmed: false,
  remoteUk: null,
  workPatterns: [],
  hybridDays: null,
  occasionalTravel: null,
  ...over,
});

const day = (s: string) => new Date(`${s}T00:00:00Z`);
const on = (d: string) => new Date(`${d}T12:00:00Z`);

beforeEach(() => {
  vi.clearAllMocks();
  row = null;
  db.contractor.findUnique.mockResolvedValue({ id: "c1", employmentSituation: "PERMANENT", searchEarliestStart: null });
  reminders.refresh.mockResolvedValue(undefined);
  db.confirmedProfileField.findFirst.mockResolvedValue(null);
  db.contractorJoinProfile.findUnique.mockImplementation(async () => row);
  db.contractorJoinProfile.upsert.mockImplementation(async (a: { update: Row }) => {
    row = stored(a.update);
  });
});

describe("reading the notice answer", () => {
  it("an unanswered contractor has nothing to show", async () => {
    expect((await svc.get("c1", on("2026-12-16"))).earliestStart).toBeUndefined();
    row = stored();
    expect((await svc.get("c1", on("2026-12-16"))).earliestStart).toEqual({ date: null, state: "NEEDS_CONFIRMATION" });
  });

  it("notice not handed in: the date is today plus the period, and moves on by a day each day", async () => {
    row = stored({ noticePeriod: "FOUR_WEEKS", noticeGiven: false, noticePeriodText: "4 weeks" });
    const days = [];
    for (const d of ["2026-12-16", "2026-12-17", "2026-12-18"]) {
      const p = await svc.get("c1", on(d));
      days.push([p.earliestStartDate, p.earliestStart?.date, p.earliestStart?.state]);
    }
    expect(days).toEqual([
      ["2027-01-13", "2027-01-13", "ROLLING"],
      ["2027-01-14", "2027-01-14", "ROLLING"],
      ["2027-01-15", "2027-01-15", "ROLLING"],
    ]);
    expect(db.contractorJoinProfile.upsert).not.toHaveBeenCalled();
  });

  it("handed in: the fixed date never moves, and is marked once it has passed", async () => {
    row = stored({ noticePeriod: "FOUR_WEEKS", noticeGiven: true, earliestStartDate: day("2027-01-13") });
    expect((await svc.get("c1", on("2026-12-16"))).earliestStart).toEqual({ date: "2027-01-13", state: "FIXED" });
    expect((await svc.get("c1", on("2027-01-14"))).earliestStart).toEqual({ date: "2027-01-13", state: "FIXED_PASSED" });
  });

  it("an older record: readable text becomes a period, the saved date is kept and nothing rolls", async () => {
    row = stored({ noticePeriodText: "4 weeks", earliestStartDate: day("2026-12-14") });
    const a = await svc.get("c1", on("2026-12-16"));
    const b = await svc.get("c1", on("2026-12-30"));
    for (const p of [a, b]) {
      expect(p).toMatchObject({ noticePeriod: "FOUR_WEEKS", noticeGiven: null, earliestStartDate: "2026-12-14" });
      expect(p.earliestStart).toEqual({ date: "2026-12-14", state: "NEEDS_CONFIRMATION" });
    }
  });

  it("an older record with text that cannot be read has no period, so the contractor is asked", async () => {
    row = stored({ noticePeriodText: "4-8 weeks, negotiable" });
    expect(await svc.get("c1", on("2026-12-16"))).toMatchObject({ noticePeriod: null, noticePeriodText: "4-8 weeks, negotiable" });
  });

  it("the response is valid against the contract, including the read-only part", async () => {
    row = stored({ noticePeriod: "ONE_MONTH", noticeGiven: false, noticePeriodText: "1 month" });
    expect(JoinProfileSchema.safeParse({ ...(await svc.get("c1", on("2026-12-16"))) }).success).toBe(true);
  });
});

describe("saving the notice answer", () => {
  const save = (over: Record<string, unknown>, now: Date) => svc.replace("c1", { ...EMPTY_JOIN_PROFILE, ...over } as never, now);
  const written = () => db.contractorJoinProfile.upsert.mock.calls.at(-1)?.[0].update as Row;

  it("not handed in stores the period and no date, and the response calculates it", async () => {
    const out = await save({ noticePeriod: "FOUR_WEEKS", noticeGiven: false, earliestStartDate: "2027-01-13" }, on("2026-12-16"));
    expect(written()).toMatchObject({ noticePeriod: "FOUR_WEEKS", noticeGiven: false, earliestStartDate: null, noticePeriodText: "4 weeks" });
    expect(out.earliestStart).toEqual({ date: "2027-01-13", state: "ROLLING" });
  });

  it("handed in stores the fixed date, which then does not move with the clock", async () => {
    await save({ noticePeriod: "FOUR_WEEKS", noticeGiven: true, earliestStartDate: "2027-01-13" }, on("2026-12-16"));
    expect(written()).toMatchObject({ noticeGiven: true, earliestStartDate: day("2027-01-13") });
    expect((await svc.get("c1", on("2027-01-05"))).earliestStart).toEqual({ date: "2027-01-13", state: "FIXED" });
  });

  it("rejects a new fixed date in the past, without saving", async () => {
    await expect(save({ noticePeriod: "FOUR_WEEKS", noticeGiven: true, earliestStartDate: "2026-12-01" }, on("2026-12-16"))).rejects.toThrow("past");
    expect(db.contractorJoinProfile.upsert).not.toHaveBeenCalled();
  });

  it("ignores a calculated value sent back with the save", async () => {
    await save({ noticePeriod: "FOUR_WEEKS", noticeGiven: false, earliestStart: { date: "1999-01-01", state: "FIXED" } }, on("2026-12-16"));
    expect(written()).not.toHaveProperty("earliestStart");
  });

  it("the first TestFlight build: text and date only, read back as it sent them", async () => {
    // It reads the stored profile, changes two fields, and sends the whole thing back.
    row = stored();
    const read = await svc.get("c1", on("2026-12-16"));
    await svc.replace("c1", { ...read, noticePeriodText: "4 weeks", earliestStartDate: "2027-01-13" }, on("2026-12-16"));
    expect(written()).toMatchObject({ noticePeriod: "FOUR_WEEKS", noticeGiven: null, noticePeriodText: "4 weeks", earliestStartDate: day("2027-01-13") });
    expect((await svc.get("c1", on("2026-12-20"))).earliestStart).toEqual({ date: "2027-01-13", state: "NEEDS_CONFIRMATION" });
  });

  it("saving something else sends back a rolling answer and does not turn it into a fixed date", async () => {
    row = stored({ noticePeriod: "FOUR_WEEKS", noticeGiven: false, noticePeriodText: "4 weeks" });
    const read = await svc.get("c1", on("2026-12-16"));
    await svc.replace("c1", { ...read, location: "Leeds" }, on("2026-12-16"));
    expect(written()).toMatchObject({ noticeGiven: false, earliestStartDate: null, noticePeriod: "FOUR_WEEKS" });
    expect((await svc.get("c1", on("2026-12-17"))).earliestStartDate).toBe("2027-01-14");
  });

  it("writes an audit event with what is stored, not the calculated date", async () => {
    row = stored({ noticePeriod: "FOUR_WEEKS", noticeGiven: false, noticePeriodText: "4 weeks" });
    await save({ noticePeriod: "FOUR_WEEKS", noticeGiven: false, location: "Leeds" }, on("2026-12-16"));
    const event = audit.record.mock.calls[0]?.[0];
    expect(event).toMatchObject({ action: "profile.join.updated", entityId: "c1" });
    expect(event.before).not.toHaveProperty("earliestStart");
    expect(event.before.earliestStartDate).toBeNull();
    expect(event.after.earliestStartDate).toBeNull();
  });
});

describe("the date search may rely on", () => {
  const save = (over: Record<string, unknown>, now: Date) => svc.replace("c1", { ...EMPTY_JOIN_PROFILE, ...over } as never, now);
  const cached = () => db.contractor.update.mock.calls.at(-1)?.[0].data.searchEarliestStart as Date | null | undefined;

  it("is the calculated date while notice has not been handed in", async () => {
    await save({ noticePeriod: "FOUR_WEEKS", noticeGiven: false }, on("2026-12-16"));
    expect(cached()).toEqual(day("2027-01-13"));
  });

  it("is the fixed date once notice has been handed in", async () => {
    await save({ noticePeriod: "FOUR_WEEKS", noticeGiven: true, earliestStartDate: "2027-02-01" }, on("2026-12-16"));
    expect(cached()).toEqual(day("2027-02-01"));
  });

  it("is unknown for an older app's save, which has not said whether notice was handed in", async () => {
    db.contractor.findUnique.mockResolvedValue({ id: "c1", employmentSituation: "PERMANENT", searchEarliestStart: day("2027-01-13") });
    await save({ noticePeriodText: "4 weeks", earliestStartDate: "2027-01-13" }, on("2026-12-16"));
    expect(cached()).toBeNull();
  });

  it("is unknown for someone who is not permanent", async () => {
    db.contractor.findUnique.mockResolvedValue({ id: "c1", employmentSituation: "CONTRACTING", searchEarliestStart: day("2027-01-13") });
    await save({ noticePeriod: "FOUR_WEEKS", noticeGiven: false }, on("2026-12-16"));
    expect(cached()).toBeNull();
  });

  it("is not rewritten when it has not changed", async () => {
    db.contractor.findUnique.mockResolvedValue({ id: "c1", employmentSituation: "PERMANENT", searchEarliestStart: day("2027-01-13") });
    await save({ noticePeriod: "FOUR_WEEKS", noticeGiven: false }, on("2026-12-16"));
    expect(db.contractor.update).not.toHaveBeenCalled();
  });
});

describe("after a notice save", () => {
  it("asks for the reminders to be re-planned", async () => {
    await svc.replace("c1", { ...EMPTY_JOIN_PROFILE, noticePeriod: "FOUR_WEEKS", noticeGiven: false } as never, on("2026-12-16"));
    expect(reminders.refresh).toHaveBeenCalledWith("c1", on("2026-12-16"));
  });

  it("still saves when re-planning fails", async () => {
    reminders.refresh.mockRejectedValue(new Error("boom"));
    const out = await svc.replace("c1", { ...EMPTY_JOIN_PROFILE, noticePeriod: "FOUR_WEEKS", noticeGiven: false } as never, on("2026-12-16"));
    expect(out.noticePeriod).toBe("FOUR_WEEKS");
  });
});
