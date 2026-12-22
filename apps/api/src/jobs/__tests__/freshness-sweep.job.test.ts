import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FRESHNESS_THRESHOLDS } from "@loop/domain";

const h = vi.hoisted(() => ({
  contractors: [] as Record<string, unknown>[],
  joins: [] as Record<string, unknown>[],
  updates: [] as { id: string; data: Record<string, unknown> }[],
}));

vi.mock("@loop/db", () => ({
  prisma: {
    contractor: {
      findMany: vi.fn(async ({ cursor }: { cursor?: unknown }) => (cursor ? [] : h.contractors)),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        h.updates.push({ id: where.id, data });
        Object.assign(h.contractors.find((c) => c.id === where.id) ?? {}, data);
      }),
    },
    contractorJoinProfile: {
      findMany: vi.fn(async ({ where }: { where: { contractorId: { in: string[] } } }) => h.joins.filter((j) => where.contractorId.in.includes(j.contractorId as string))),
    },
  },
}));
vi.mock("../../common/freshness-config.js", () => ({ loadFreshnessThresholds: async () => DEFAULT_FRESHNESS_THRESHOLDS }));

import { runFreshnessSweep } from "../freshness-sweep.job.js";

const day = (s: string) => new Date(`${s}T00:00:00Z`);
const on = (s: string) => new Date(`${s}T12:00:00Z`);

const permanent = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  employmentSituation: "PERMANENT",
  availableFrom: null,
  contractEndDate: null,
  lastConfirmedAt: on("2026-12-10"),
  underlyingStatus: "PERMANENT",
  freshnessState: "CURRENT",
  searchColour: "BLUE",
  searchEarliestStart: null,
  ...over,
});
const rolling = { contractorId: "c1", noticePeriod: "FOUR_WEEKS", noticePeriodText: "4 weeks", noticeGiven: false, earliestStartDate: null };

beforeEach(() => {
  h.contractors = [permanent()];
  h.joins = [rolling];
  h.updates = [];
});

describe("runFreshnessSweep: the earliest start date search may rely on", () => {
  it("moves on by a day each day while notice has not been handed in", async () => {
    await runFreshnessSweep(on("2026-12-16"));
    await runFreshnessSweep(on("2026-12-17"));
    await runFreshnessSweep(on("2026-12-18"));
    expect(h.updates.map((u) => u.data.searchEarliestStart)).toEqual([day("2027-01-13"), day("2027-01-14"), day("2027-01-15")]);
  });

  it("changes over at London midnight, which in summer is 23:00 UTC", async () => {
    h.contractors = [permanent({ lastConfirmedAt: on("2026-06-10") })];
    await runFreshnessSweep(new Date("2026-06-16T22:00:00Z"));
    await runFreshnessSweep(new Date("2026-06-16T23:00:00Z"));
    expect(h.updates.map((u) => u.data.searchEarliestStart)).toEqual([day("2026-07-14"), day("2026-07-15")]);
  });

  it("writes nothing when nothing has changed in the day", async () => {
    await runFreshnessSweep(on("2026-12-16"));
    h.updates = [];
    await runFreshnessSweep(on("2026-12-16"));
    expect(h.updates).toEqual([]);
  });

  it("keeps a fixed date still ahead, and clears it once it has passed", async () => {
    h.joins = [{ ...rolling, noticeGiven: true, earliestStartDate: day("2027-01-13") }];
    await runFreshnessSweep(on("2026-12-16"));
    await runFreshnessSweep(on("2027-01-13"));
    expect(h.updates.map((u) => u.data.searchEarliestStart)).toEqual([day("2027-01-13")]);
    await runFreshnessSweep(on("2027-01-14"));
    expect(h.updates.map((u) => u.data.searchEarliestStart)).toEqual([day("2027-01-13"), null]);
  });

  it("is unknown until the contractor has answered whether notice was handed in", async () => {
    h.joins = [{ ...rolling, noticeGiven: null, earliestStartDate: day("2027-01-13") }];
    await runFreshnessSweep(on("2026-12-16"));
    expect(h.updates).toEqual([]);
  });

  it("clears the date for someone who is no longer permanent", async () => {
    h.contractors = [permanent({ employmentSituation: "CONTRACTING", underlyingStatus: "IN_CONTRACT", searchColour: "RED", contractEndDate: day("2027-06-01"), searchEarliestStart: day("2027-01-13") })];
    await runFreshnessSweep(on("2026-12-16"));
    expect(h.updates.at(-1)?.data.searchEarliestStart).toBeNull();
  });

  it("still keeps colour and freshness up to date", async () => {
    h.contractors = [permanent({ underlyingStatus: null, freshnessState: null, searchColour: null })];
    await runFreshnessSweep(on("2026-12-16"));
    expect(h.updates[0]?.data).toMatchObject({ underlyingStatus: "PERMANENT", searchColour: "BLUE" });
  });
});
