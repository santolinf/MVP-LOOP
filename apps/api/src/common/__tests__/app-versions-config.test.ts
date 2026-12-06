import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ reminderConfig: { findUnique: vi.fn() } }));
vi.mock("@loop/db", () => ({ prisma: db }));

const { DEFAULT_APP_VERSIONS, loadAppVersions } = await import("../app-versions-config.js");

beforeEach(() => vi.clearAllMocks());

describe("loadAppVersions", () => {
  it("returns the defaults when there is no row", async () => {
    db.reminderConfig.findUnique.mockResolvedValue(null);
    expect(await loadAppVersions()).toEqual(DEFAULT_APP_VERSIONS);
    expect(db.reminderConfig.findUnique).toHaveBeenCalledWith({ where: { key: "app.versions" } });
  });
  it("reads stored values field by field", async () => {
    db.reminderConfig.findUnique.mockResolvedValue({ value: { ios: { minSupported: "1.2.0", latest: "1.4.1" }, android: { latest: "2.0.0" } } });
    expect(await loadAppVersions()).toEqual({
      ios: { minSupported: "1.2.0", latest: "1.4.1" },
      android: { minSupported: "1.0.0", latest: "2.0.0" },
    });
  });
  it.each([
    ["not an object", "oops"],
    ["an array", []],
    ["null", null],
    ["bad platform shape", { ios: "1.2.0", android: [] }],
    ["bad versions", { ios: { minSupported: "1.2", latest: 3 }, android: { minSupported: "v1.0.0", latest: "1.0.0-beta" } }],
  ])("falls back to defaults for %s", async (_n, value) => {
    db.reminderConfig.findUnique.mockResolvedValue({ value });
    expect(await loadAppVersions()).toEqual(DEFAULT_APP_VERSIONS);
  });
  it("does not mutate the defaults", async () => {
    db.reminderConfig.findUnique.mockResolvedValue({ value: { ios: { minSupported: "9.9.9", latest: "9.9.9" } } });
    await loadAppVersions();
    expect(DEFAULT_APP_VERSIONS.ios.minSupported).toBe("1.0.0");
  });
});
