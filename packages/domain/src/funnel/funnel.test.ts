import { describe, expect, it } from "vitest";
import { deviceClass, sourceFromTag, summariseFunnel, type FunnelJourneyFacts } from "./index.js";

describe("registration funnel", () => {
  it.each([
    ["wa", "WHATSAPP"],
    ["li", "LINKEDIN"],
    ["qr", "QR"],
    ["toString", "UNKNOWN"],
    [null, "UNKNOWN"],
  ])("reads the source tag %s", (tag, source) => expect(sourceFromTag(tag)).toBe(source));

  it.each([
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Mobile/15E148", "MOBILE"],
    ["Mozilla/5.0 (Linux; Android 16; Pixel 10) Mobile Safari", "MOBILE"],
    ["Mozilla/5.0 (Linux; Android 16; SM-X710) Safari", "TABLET"],
    ["Mozilla/5.0 (iPad; CPU OS 19_0 like Mac OS X)", "TABLET"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "DESKTOP"],
    ["", "UNKNOWN"],
  ])("classes %s", (ua, device) => expect(deviceClass(ua)).toBe(device));

  it("counts each step by source and device, and which email brought a late CV", () => {
    const at = new Date("2026-12-01T10:00:00Z");
    const none = { linkOpenedAt: null, detailsSavedAt: null, emailVerifiedAt: null, cvUploadedAt: null, cvDeferredAt: null, cvAddedLaterAt: null, completedAt: null, liveAt: null };
    const journeys: FunnelJourneyFacts[] = [
      { ...none, source: "WHATSAPP", device: "MOBILE", reminderStep: null, linkOpenedAt: at },
      { ...none, source: "WHATSAPP", device: "MOBILE", reminderStep: 2, linkOpenedAt: at, detailsSavedAt: at, cvAddedLaterAt: at },
      { ...none, source: "nonsense", device: "DESKTOP", reminderStep: null, detailsSavedAt: at },
    ];
    const s = summariseFunnel(journeys);
    expect(s.steps[0]).toMatchObject({ total: 2, bySource: [2, 0, 0, 0, 0, 0, 0], byDevice: [2, 0, 0, 0] });
    expect(s.steps[1]).toMatchObject({ total: 2, bySource: [1, 0, 0, 0, 0, 0, 1], byDevice: [1, 0, 1, 0] });
    expect(s.cvAddedVia).toEqual([{ reminderStep: 2, count: 1 }]);
  });
});
