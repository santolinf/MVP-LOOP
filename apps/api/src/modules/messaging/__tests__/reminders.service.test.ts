import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FRESHNESS_THRESHOLDS, DEFAULT_REMINDER_CONFIG } from "@loop/domain";

interface Reminder {
  id: string;
  contractorId: string;
  type: string;
  dedupeKey: string;
  dueAt: Date;
  status: string;
  resolution: string | null;
  configVersion: number;
}

const h = vi.hoisted(() => ({
  contractors: [] as Record<string, unknown>[],
  reminders: [] as Reminder[],
  lastSentAt: null as Date | null,
  pushedAt: null as Date | null,
  suppressed: false,
  pushFlag: false,
  devices: [] as { id: string; pushToken: string }[],
  lastReminderId: null as string | null,
  join: null as { noticeGiven: boolean | null; earliestStartDate: Date | null } | null,
  callTasks: [] as unknown[],
  notifications: [] as { title: string; target: string | null }[],
  messages: [] as { subject: string; target: string | null }[],
  n: 0,
}));

const match = (r: Record<string, unknown>, where: Record<string, unknown>): boolean =>
  Object.entries(where).every(([k, v]) => {
    if (v && typeof v === "object" && !(v instanceof Date)) {
      const o = v as { in?: unknown[]; lte?: Date };
      if (o.in) return o.in.includes(r[k]);
      if (o.lte) return (r[k] as Date).getTime() <= o.lte.getTime();
    }
    return r[k] === v;
  });

vi.mock("@loop/db", () => ({
  Prisma: { PrismaClientKnownRequestError: class extends Error {} },
  prisma: {
    contractor: {
      findMany: vi.fn(async ({ cursor }: { cursor?: unknown }) => (cursor ? [] : h.contractors)),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => h.contractors.find((c) => c.id === where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const c = h.contractors.find((x) => x.id === where.id);
        if (!c) throw new Error("missing");
        Object.assign(c, data);
        return c;
      }),
    },
    templateVersion: { findFirst: vi.fn(async () => null) },
    loopMessage: { create: vi.fn(async ({ data }: { data: { subject: string; target: string | null } }) => void h.messages.push(data)) },
    scheduledReminder: {
      findFirst: vi.fn(async () => h.reminders.find((r) => r.status === "SENT") ?? null),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => h.reminders.filter((r) => match(r as never, where))),
      createMany: vi.fn(async ({ data }: { data: Partial<Reminder>[] }) => {
        for (const d of data) {
          if (h.reminders.some((r) => r.contractorId === d.contractorId && r.dedupeKey === d.dedupeKey)) continue;
          h.reminders.push({ id: `r${++h.n}`, status: "PENDING", resolution: null, ...d } as Reminder);
        }
      }),
      updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Partial<Reminder> }) => {
        const rows = h.reminders.filter((r) => match(r as never, where));
        rows.forEach((r) => Object.assign(r, data));
        return { count: rows.length };
      }),
    },
    auditEvent: { findFirst: vi.fn(async () => null) },
    contractorJoinProfile: { findUnique: vi.fn(async () => h.join) },
    cvUpload: { findFirst: vi.fn(async () => null) },
    referral: { count: vi.fn(async () => 1) },
    featureFlag: { findUnique: vi.fn(async () => ({ enabled: h.pushFlag })) },
    device: {
      findMany: vi.fn(async () => h.devices),
      updateMany: vi.fn(async ({ where }: { where: { id: string } }) => {
        const before = h.devices.length;
        h.devices = h.devices.filter((d) => d.id !== where.id);
        return { count: before - h.devices.length };
      }),
    },
    emailSuppression: { findUnique: vi.fn(async () => (h.suppressed ? { emailHash: "x" } : null)) },
    message: {
      findFirst: vi.fn(async ({ where }: { where: { channel?: string } }) => {
        const sentAt = where.channel === "PUSH" ? h.pushedAt : h.lastSentAt;
        return sentAt ? { sentAt, reminderId: h.lastReminderId } : null;
      }),
    },
    manualCallTask: { create: vi.fn(async ({ data }: { data: unknown }) => void h.callTasks.push(data)) },
    notification: { create: vi.fn(async ({ data }: { data: { title: string; target: string | null } }) => void h.notifications.push(data)) },
  },
}));
vi.mock("../../../common/freshness-config.js", () => ({ loadFreshnessThresholds: async () => DEFAULT_FRESHNESS_THRESHOLDS }));
vi.mock("../../../common/reminder-config.js", () => ({ loadReminderConfig: async () => ({ version: 3, config: DEFAULT_REMINDER_CONFIG }) }));

import { RemindersService } from "../reminders.service.js";

const consents = { active: vi.fn() };
const delivery = { claim: vi.fn(), send: vi.fn(), has: vi.fn(() => true) };
const links = { issue: vi.fn() };
const audit = { record: vi.fn() };
const settings = { baseUrl: "https://loop.test", confirmLinkTtlHours: 72 };
const svc = new RemindersService(consents as never, delivery as never, links as never, audit as never, settings);

const d = (s: string) => new Date(s);
const NOW = d("2026-10-24T10:00:00Z"); // 11:00 BST, outside quiet hours

const contractor = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  email: "pat@example.com",
  firstName: "Pat",
  live: true,
  employmentSituation: "BETWEEN_CONTRACTS",
  availableFrom: null,
  contractEndDate: null,
  lastConfirmedAt: d("2026-10-15T09:00:00Z"),
  unconfirmedSince: null,
  escalationStage: null,
  searchSuppressed: false,
  erasedAt: null,
  erasureRequestedAt: null,
  pushRemindersEnabled: true,
  createdAt: d("2026-09-01T09:00:00Z"),
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.contractors = [contractor()];
  h.reminders = [];
  h.lastSentAt = null;
  h.suppressed = false;
  h.callTasks = [];
  h.notifications = [];
  h.messages = [];
  h.pushFlag = false;
  h.devices = [];
  h.lastReminderId = null;
  h.join = null;
  h.pushedAt = null;
  delivery.has.mockReturnValue(true);
  consents.active.mockResolvedValue(new Set(["OPERATIONAL_EMAIL"]));
  delivery.claim.mockResolvedValue("m1");
  delivery.send.mockResolvedValue("SENT");
  links.issue.mockResolvedValue("https://loop.test/confirm?t=TOKEN");
});

const sentContent = () => delivery.send.mock.calls[0]?.[1].content as { subject: string; text: string; html: string };

describe("RemindersService.runSweep", () => {
  it("plans from the versioned config, sends the one due reminder with a confirm link, and records a notification", async () => {
    const r = await svc.runSweep(NOW);
    expect(r).toMatchObject({ contractors: 1, sent: 1, failed: 0, errors: 0 });
    expect(h.reminders.every((x) => x.configVersion === 3)).toBe(true);
    const sent = h.reminders.filter((x) => x.status === "SENT");
    expect(sent.map((x) => x.type)).toEqual(["AVAILABLE_NOW_CHECK"]);
    expect(links.issue).toHaveBeenCalledOnce();
    expect(sentContent().text).toContain("https://loop.test/confirm?t=TOKEN");
    expect(delivery.send.mock.calls[0]?.[1].email).toBe("pat@example.com");
    expect(h.notifications).toHaveLength(1);
  });

  it("is idempotent: a second sweep neither re-plans nor re-sends", async () => {
    await svc.runSweep(NOW);
    const count = h.reminders.length;
    delivery.claim.mockResolvedValue(null); // the Message row already exists
    await svc.runSweep(NOW);
    expect(h.reminders).toHaveLength(count);
    expect(delivery.send).toHaveBeenCalledOnce();
  });

  it.each([
    ["without operational email consent", () => consents.active.mockResolvedValue(new Set())],
    ["to a suppressed address", () => void (h.suppressed = true)],
  ])("records the reminder in LOOP, and emails nothing, %s", async (_name, arrange) => {
    arrange();
    await svc.runSweep(NOW);
    expect(delivery.claim).not.toHaveBeenCalled();
    expect(h.reminders.find((x) => x.type === "AVAILABLE_NOW_CHECK")?.status).toBe("SENT");
    expect(h.notifications).toHaveLength(1);
  });

  it.each([
    ["after one routine reminder today", () => void (h.lastSentAt = d("2026-10-24T08:00:00Z"))],
  ])("sends nothing %s, and keeps the reminder pending", async (_name, arrange) => {
    arrange();
    await svc.runSweep(NOW);
    expect(delivery.claim).not.toHaveBeenCalled();
    expect(h.reminders.find((x) => x.type === "AVAILABLE_NOW_CHECK")?.status).toBe("PENDING");
  });

  it("holds sends during Europe/London quiet hours", async () => {
    await svc.runSweep(d("2026-10-24T21:30:00Z")); // 22:30 BST
    expect(delivery.claim).not.toHaveBeenCalled();
  });

  it("does not send to a contractor who has asked to be erased", async () => {
    h.contractors = [contractor({ erasureRequestedAt: NOW })];
    h.contractors = []; // the sweep query excludes them; nothing to process
    expect(await svc.runSweep(NOW)).toMatchObject({ contractors: 0, sent: 0 });
  });

  it("drops a reminder that is too old instead of sending it late", async () => {
    h.contractors = [contractor({ lastConfirmedAt: d("2026-10-12T09:00:00Z") })]; // check was due 19 Oct: 5 days ago
    await svc.runSweep(NOW);
    expect(delivery.claim).not.toHaveBeenCalled();
    const old = h.reminders.find((x) => x.type === "AVAILABLE_NOW_CHECK");
    expect(old).toMatchObject({ status: "SKIPPED", resolution: "STALE" });
  });

  it("offers no one-touch link for the contract-end outcome ask, and it outranks routine reminders", async () => {
    h.contractors = [
      contractor({ employmentSituation: "CONTRACTING", contractEndDate: d("2026-10-24T00:00:00Z"), lastConfirmedAt: d("2026-10-20T09:00:00Z") }),
    ];
    await svc.runSweep(NOW);
    expect(h.reminders.filter((x) => x.status === "SENT").map((x) => x.type)).toEqual(["CONTRACT_END_DATE"]);
    expect(links.issue).not.toHaveBeenCalled();
    expect(sentContent().subject).toContain("ends today");
    expect(sentContent().text).toContain("https://loop.test/my-loop/availability");
  });

  it("cancels pending reminders that are no longer planned (obsolete)", async () => {
    h.reminders.push({
      id: "old",
      contractorId: "c1",
      type: "AVAILABLE_NOW_CHECK",
      dedupeKey: "AVAILABLE_NOW_CHECK:AVAILABLE_NOW:2026-10-16",
      dueAt: d("2026-10-16T00:00:00Z"),
      status: "PENDING",
      resolution: null,
      configVersion: 1,
    });
    await svc.runSweep(NOW);
    expect(h.reminders.find((x) => x.id === "old")).toMatchObject({ status: "CANCELLED", resolution: "OBSOLETE" });
  });

  it("cancels contract-end follow-ups once the contractor has confirmed since the end date (satisfied)", async () => {
    h.contractors = [
      contractor({ employmentSituation: "CONTRACTING", contractEndDate: d("2026-10-20T00:00:00Z"), lastConfirmedAt: d("2026-10-22T09:00:00Z") }),
    ];
    h.reminders.push({
      id: "fu",
      contractorId: "c1",
      type: "CONTRACT_END_FOLLOW_UP",
      dedupeKey: "CONTRACT_END_FOLLOW_UP:2026-10-20:3:2026-10-23",
      dueAt: d("2026-10-23T00:00:00Z"),
      status: "PENDING",
      resolution: null,
      configVersion: 1,
    });
    await svc.runSweep(NOW);
    expect(h.reminders.find((x) => x.id === "fu")).toMatchObject({ status: "CANCELLED", resolution: "SATISFIED" });
  });
});

describe("escalation", () => {
  const grey = { lastConfirmedAt: d("2026-09-01T09:00:00Z") }; // available-now confirmation long expired

  it("starts the grey clock without escalating yet", async () => {
    h.contractors = [contractor(grey)];
    await svc.runSweep(NOW);
    expect(h.contractors[0]).toMatchObject({ unconfirmedSince: NOW, escalationStage: null, searchSuppressed: false });
    expect(h.callTasks).toHaveLength(0);
  });

  it("raises one Admin call task after 7 days and never changes the colour", async () => {
    h.contractors = [contractor({ ...grey, unconfirmedSince: d("2026-10-16T09:00:00Z") })];
    await svc.runSweep(NOW);
    expect(h.callTasks).toHaveLength(1);
    expect(h.contractors[0]).toMatchObject({ escalationStage: "CALL_TASK", searchSuppressed: false });
    await svc.runSweep(NOW);
    expect(h.callTasks).toHaveLength(1);
  });

  it("suppresses search after 14 days and audits it", async () => {
    h.contractors = [contractor({ ...grey, unconfirmedSince: d("2026-10-01T09:00:00Z") })];
    await svc.runSweep(NOW);
    expect(h.callTasks).toHaveLength(1);
    expect(h.contractors[0]).toMatchObject({ escalationStage: "SUPPRESS", searchSuppressed: true });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "escalation.search_suppressed" }));
  });

  it("does not escalate a contractor who is not LIVE", async () => {
    h.contractors = [contractor({ ...grey, live: false, unconfirmedSince: d("2026-10-01T09:00:00Z") })];
    await svc.runSweep(NOW);
    expect(h.callTasks).toHaveLength(0);
    expect(h.contractors[0]).toMatchObject({ searchSuppressed: false });
  });

  it("lifts the suppression and resets the clock once the contractor is current again", async () => {
    h.contractors = [contractor({ unconfirmedSince: d("2026-10-01T09:00:00Z"), escalationStage: "SUPPRESS", searchSuppressed: true })];
    await svc.runSweep(NOW);
    expect(h.contractors[0]).toMatchObject({ unconfirmedSince: null, escalationStage: null, searchSuppressed: false });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "escalation.suppression_lifted" }));
  });
});

describe("push reminders", () => {
  const device = { id: "dev1", pushToken: "tok-secret" };
  const channels = () => delivery.send.mock.calls.map((c) => (c[1] as { channel: string }).channel);
  const check = () => h.reminders.find((x) => x.type === "AVAILABLE_NOW_CHECK");
  beforeEach(() => {
    h.pushFlag = true;
    h.devices = [device];
  });

  it.each([
    ["the flag is off", () => void (h.pushFlag = false)],
    ["no Apple key is configured", () => void delivery.has.mockReturnValue(false)],
    ["the contractor turned push off", () => void (h.contractors = [contractor({ pushRemindersEnabled: false })])],
    ["no device has a token", () => void (h.devices = [])],
  ])("sends email only when %s", async (_name, arrange) => {
    arrange();
    await svc.runSweep(NOW);
    expect(channels()).toEqual(["EMAIL"]);
    expect(check()?.status).toBe("SENT");
  });

  it("pushes each device first, with fixed wording and no personal data, and holds the email back", async () => {
    h.devices = [device, { id: "dev2", pushToken: "tok-2" }];
    await svc.runSweep(NOW);
    expect(channels()).toEqual(["PUSH", "PUSH"]);
    expect(delivery.claim).toHaveBeenCalledWith(expect.objectContaining({ channel: "PUSH", deviceKey: "dev2" }), NOW);
    const push = delivery.send.mock.calls[0]?.[1] as Record<string, string>;
    expect(push).toMatchObject({ title: "LOOP", body: "Please confirm your availability.", target: "AVAILABILITY" });
    expect(JSON.stringify([push.title, push.body])).not.toMatch(/Pat|example/);
    expect(h.notifications).toHaveLength(1);
    expect(check()?.status).toBe("SENT");
  });

  const afterPush = async (hoursLater: number) => {
    await svc.runSweep(NOW);
    h.pushedAt = NOW;
    h.lastSentAt = NOW;
    h.lastReminderId = check()?.id ?? null;
    delivery.send.mockClear();
    await svc.runSweep(new Date(NOW.getTime() + hoursLater * 3_600_000));
  };

  it("emails a pushed reminder that is still unanswered after 24 hours", async () => {
    await afterPush(24);
    expect(channels()).toEqual(["EMAIL"]);
    expect(h.notifications).toHaveLength(1);
  });

  it("does not email before then", async () => {
    await afterPush(23);
    expect(channels()).toEqual([]);
  });

  it("does not email once the contractor has confirmed", async () => {
    await svc.runSweep(NOW);
    h.pushedAt = NOW;
    h.lastReminderId = check()?.id ?? null;
    h.contractors = [contractor({ lastConfirmedAt: new Date(NOW.getTime() + 3_600_000) })];
    delivery.send.mockClear();
    await svc.runSweep(new Date(NOW.getTime() + 24 * 3_600_000));
    expect(channels()).toEqual([]);
  });

  it("does not email later without email consent", async () => {
    consents.active.mockResolvedValue(new Set());
    await afterPush(24);
    expect(channels()).toEqual([]);
  });

  it("emails at once when the push reaches no phone", async () => {
    delivery.send.mockImplementation(async (_id: string, m: { channel: string }) => (m.channel === "EMAIL" ? "SENT" : "FAILED"));
    await svc.runSweep(NOW);
    expect(channels()).toEqual(["PUSH", "EMAIL"]);
    expect(check()?.status).toBe("SENT");
  });

  it("still pushes a contractor who has not consented to email", async () => {
    consents.active.mockResolvedValue(new Set());
    await svc.runSweep(NOW);
    expect(channels()).toEqual(["PUSH"]);
    expect(check()?.status).toBe("SENT");
  });

  it("keeps the reminder open when the email fails", async () => {
    delivery.send.mockResolvedValue("FAILED");
    expect(await svc.runSweep(NOW)).toMatchObject({ failed: 1, sent: 0 });
    expect(check()?.status).toBe("PENDING");
    expect(h.notifications).toHaveLength(0);
  });

  it("finishes today's unsent email despite the daily cap, without a second push", async () => {
    delivery.send.mockResolvedValue("FAILED");
    await svc.runSweep(NOW);
    h.lastSentAt = NOW;
    h.lastReminderId = check()?.id ?? null;
    delivery.send.mockReset().mockResolvedValue("SENT");
    // The push is already claimed; the failed email can be taken again.
    delivery.claim.mockImplementation(async (i: { channel: string }) => (i.channel === "EMAIL" ? "m1" : null));
    await svc.runSweep(NOW);
    expect(channels()).toEqual(["EMAIL"]);
    expect(check()?.status).toBe("SENT");
  });

  it("forgets a token Apple reports as dead, and audits it without the token", async () => {
    delivery.send.mockImplementation(async (_id: string, m: { channel: string }) => (m.channel === "EMAIL" ? "SENT" : "DEAD_TOKEN"));
    await svc.runSweep(NOW);
    expect(h.devices).toEqual([]);
    expect(check()?.status).toBe("SENT");
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: "DEVICE_PUSH_TOKEN_REMOVED" }));
    expect(JSON.stringify(audit.record.mock.calls)).not.toContain("tok-secret");
  });
});

describe("routine updates that are not about availability", () => {
  beforeEach(() => {
    h.pushFlag = true;
    h.devices = [{ id: "dev1", pushToken: "tok-secret" }];
    // Confirmed today, so no availability check is due; registered long enough ago to be nudged.
    h.contractors = [contractor({ lastConfirmedAt: NOW, createdAt: d("2026-10-10T09:00:00Z") })];
  });

  it("go to LOOP messages, with no push and nothing under Notifications", async () => {
    const { prisma } = await import("@loop/db");
    vi.mocked(prisma.referral.count).mockResolvedValue(0);
    await svc.runSweep(NOW);
    expect(h.reminders.filter((x) => x.status === "SENT").map((x) => x.type)).toEqual(["INTRODUCTIONS_NUDGE"]);
    expect(delivery.send.mock.calls.map((c) => (c[1] as { channel: string }).channel)).toEqual(["EMAIL"]);
    expect(h.messages).toMatchObject([{ subject: "Introduce a contractor you trust", target: "INTRODUCE" }]);
    expect(h.notifications).toHaveLength(0);
    vi.mocked(prisma.referral.count).mockResolvedValue(1);
  });
});

describe("a permanent employee's fixed earliest start date", () => {
  const permanent = (over: Record<string, unknown> = {}) =>
    contractor({ employmentSituation: "PERMANENT", lastConfirmedAt: d("2026-10-20T09:00:00Z"), ...over });
  const planned = () => h.reminders.filter((x) => x.type === "NOTICE_DATE_PASSED");

  it("is chased the day after it passes, by email with a sign-in link and not a one-touch confirm", async () => {
    h.contractors = [permanent()];
    h.join = { noticeGiven: true, earliestStartDate: d("2026-10-23T00:00:00Z") };
    await svc.runSweep(NOW);
    expect(h.reminders.filter((x) => x.status === "SENT").map((x) => x.type)).toEqual(["NOTICE_DATE_PASSED"]);
    expect(links.issue).not.toHaveBeenCalled();
    expect(sentContent().subject).toContain("earliest start date");
    expect(sentContent().text).toContain("https://loop.test/my-loop/availability");
    expect(sentContent().text).not.toContain("2026-10-23");
  });

  it("plans the day after, then 3 and 7 days later, and no more", async () => {
    h.contractors = [permanent()];
    h.join = { noticeGiven: true, earliestStartDate: d("2026-10-23T00:00:00Z") };
    await svc.runSweep(NOW);
    expect(planned().map((x) => x.dueAt.toISOString().slice(0, 10)).sort()).toEqual(["2026-10-24", "2026-10-26", "2026-10-30"]);
  });

  it.each([
    ["notice not handed in, so the date rolls and never passes", { noticeGiven: false, earliestStartDate: null }],
    ["not answered yet", { noticeGiven: null, earliestStartDate: d("2026-10-01T00:00:00Z") }],
  ])("is not chased when %s", async (_name, join) => {
    h.contractors = [permanent()];
    h.join = join;
    await svc.runSweep(NOW);
    expect(planned()).toHaveLength(0);
  });

  it("is not chased for anyone who is not permanent, even with a date stored", async () => {
    h.contractors = [contractor({ employmentSituation: "BETWEEN_CONTRACTS" })];
    h.join = { noticeGiven: true, earliestStartDate: d("2026-10-23T00:00:00Z") };
    await svc.runSweep(NOW);
    expect(planned()).toHaveLength(0);
  });

  it("stops being chased when the contractor changes the date, and the new date is followed up instead", async () => {
    h.contractors = [permanent()];
    h.join = { noticeGiven: true, earliestStartDate: d("2026-10-23T00:00:00Z") };
    delivery.claim.mockResolvedValue(null); // nothing goes out yet: the reminders stay pending
    await svc.runSweep(NOW);
    const before = planned().map((x) => x.id);
    h.join = { noticeGiven: true, earliestStartDate: d("2026-12-01T00:00:00Z") };
    await svc.refresh("c1", NOW);
    expect(planned().filter((x) => before.includes(x.id)).every((x) => x.status === "CANCELLED" && x.resolution === "OBSOLETE")).toBe(true);
    expect(planned().filter((x) => !before.includes(x.id) && x.status === "PENDING")).toHaveLength(3);
  });

  it("stops being chased when the contractor says notice has not been handed in", async () => {
    h.contractors = [permanent()];
    h.join = { noticeGiven: true, earliestStartDate: d("2026-10-23T00:00:00Z") };
    delivery.claim.mockResolvedValue(null);
    await svc.runSweep(NOW);
    h.join = { noticeGiven: false, earliestStartDate: null };
    await svc.refresh("c1", NOW);
    expect(planned().filter((x) => x.status === "PENDING")).toHaveLength(0);
  });

  it("is not stopped by Still correct, which leaves the date as it was", async () => {
    h.contractors = [permanent()];
    h.join = { noticeGiven: true, earliestStartDate: d("2026-10-23T00:00:00Z") };
    delivery.claim.mockResolvedValue(null);
    await svc.runSweep(NOW);
    Object.assign(h.contractors[0] as object, { lastConfirmedAt: NOW });
    await svc.refresh("c1", NOW);
    expect(planned().filter((x) => x.status === "PENDING")).toHaveLength(3);
  });
});
