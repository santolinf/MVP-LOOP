import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FRESHNESS_THRESHOLDS } from "@loop/domain";

const db = vi.hoisted(() => ({
  notification: { findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn(async () => 0) },
  contractor: { findUnique: vi.fn() },
  contractorJoinProfile: { findUnique: vi.fn() },
}));
vi.mock("@loop/db", () => ({ prisma: db }));
vi.mock("../../../common/freshness-config.js", () => ({ loadFreshnessThresholds: async () => DEFAULT_FRESHNESS_THRESHOLDS }));

import { InboxService } from "../inbox.service.js";

const NOW = new Date("2026-10-24T10:00:00Z");
const row = (id: string, day: string) => ({ id, kind: "REMINDER", title: "t", body: "b", target: "AVAILABILITY", createdAt: new Date(`2026-10-${day}T09:00:00Z`), readAt: NOW });

const contractor = (lastConfirmed: string) => ({
  id: "c1",
  employmentSituation: "BETWEEN_CONTRACTS",
  availableFrom: new Date("2026-10-01T00:00:00Z"),
  contractEndDate: null,
  lastConfirmedAt: new Date(`2026-10-${lastConfirmed}T09:00:00Z`),
});

const open = async () => (await new InboxService().notifications("c1", NOW)).items.map((i) => i.open);

describe("InboxService open reminder", () => {
  beforeEach(() => {
    db.notification.findMany.mockResolvedValue([row("new", "22"), row("old", "15")]);
    db.notification.findFirst.mockResolvedValue(row("new", "22"));
  });

  it("keeps only the latest reminder open, although it has been read", async () => {
    db.contractor.findUnique.mockResolvedValue(contractor("20"));
    expect(await open()).toEqual([true, false]);
  });

  it("closes it once availability is confirmed afterwards", async () => {
    db.contractor.findUnique.mockResolvedValue(contractor("23"));
    expect(await open()).toEqual([false, false]);
  });
});
