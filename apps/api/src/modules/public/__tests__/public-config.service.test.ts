import { beforeEach, describe, expect, it, vi } from "vitest";
import { PublicConfigSchema } from "@loop/contracts";

const db = vi.hoisted(() => ({
  featureFlag: { findMany: vi.fn() },
  foundingCounter: { findUnique: vi.fn() },
  reminderConfig: { findUnique: vi.fn() },
}));
vi.mock("@loop/db", () => ({ prisma: db }));

const { PublicConfigService } = await import("../public-config.service.js");

beforeEach(() => {
  vi.clearAllMocks();
  db.featureFlag.findMany.mockResolvedValue([]);
  db.foundingCounter.findUnique.mockResolvedValue({ cap: 50000, allocated: 10 });
  db.reminderConfig.findUnique.mockResolvedValue({ value: { ios: { minSupported: "1.1.0", latest: "1.2.0" } } });
});

describe("PublicConfigService", () => {
  it("includes the supported app versions and still satisfies the public contract", async () => {
    const cfg = await new PublicConfigService().get();
    expect(PublicConfigSchema.parse(cfg)).toEqual(cfg);
    expect(cfg.app).toEqual({ ios: { minSupported: "1.1.0", latest: "1.2.0" }, android: { minSupported: "1.0.0", latest: "1.0.0" } });
  });
  it("leaves the existing fields as they were", async () => {
    const cfg = await new PublicConfigService().get();
    expect(cfg.flags).toEqual({ payoutsLive: false, agencyAccess: false, profitShare: false });
    expect(cfg.founding).toMatchObject({ cap: 50000, claimed: 10 });
  });
  it("is optional for consumers: a config without `app` still parses", () => {
    expect(PublicConfigSchema.safeParse({ flags: { payoutsLive: false, agencyAccess: false, profitShare: false }, founding: { cap: 1, claimed: 0, placesLeft: 1 } }).success).toBe(true);
  });
});
