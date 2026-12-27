// Registration funnel (issue #41): where an invitation came from, on what, and how far the person got.

export const INVITE_SOURCES = ["WHATSAPP", "LINKEDIN", "EMAIL", "QR", "APP", "COPY", "UNKNOWN"] as const;
export type InviteSource = (typeof INVITE_SOURCES)[number];

/** The short tag each share action adds to a link (`?s=`). */
export const SOURCE_TAGS = { wa: "WHATSAPP", li: "LINKEDIN", em: "EMAIL", qr: "QR", app: "APP", cp: "COPY" } as const satisfies Record<string, InviteSource>;
export type SourceTag = keyof typeof SOURCE_TAGS;

export const sourceFromTag = (tag: string | null | undefined): InviteSource =>
  tag && Object.hasOwn(SOURCE_TAGS, tag) ? SOURCE_TAGS[tag as SourceTag] : "UNKNOWN";

export const DEVICE_CLASSES = ["MOBILE", "TABLET", "DESKTOP", "UNKNOWN"] as const;
export type DeviceClass = (typeof DEVICE_CLASSES)[number];

/** Coarse class only; the user agent itself is never stored. */
export function deviceClass(userAgent: string | null | undefined): DeviceClass {
  if (!userAgent) return "UNKNOWN";
  if (/iPad|Tablet|Android(?!.*Mobi)/i.test(userAgent)) return "TABLET";
  return /Mobi|iPhone|iPod|Android/i.test(userAgent) ? "MOBILE" : "DESKTOP";
}

export const FUNNEL_STEPS = [
  { key: "linkOpenedAt", label: "Invitation link opened" },
  { key: "detailsSavedAt", label: "Account details saved" },
  { key: "emailVerifiedAt", label: "Email verified" },
  { key: "cvUploadedAt", label: "CV uploaded during registration" },
  { key: "cvDeferredAt", label: "Chose “Do it later”" },
  { key: "cvAddedLaterAt", label: "CV added later" },
  { key: "completedAt", label: "All steps completed" },
  { key: "liveAt", label: "Profile live" },
] as const;
export type FunnelStepKey = (typeof FUNNEL_STEPS)[number]["key"];

export type FunnelJourneyFacts = { source: string; device: string; reminderStep: number | null } & Record<FunnelStepKey, Date | null>;

export interface FunnelSummary {
  steps: { key: FunnelStepKey; label: string; total: number; bySource: number[]; byDevice: number[] }[];
  /** CVs added later, by the email that brought the upload: 0 the first link, 1 to 8 a reminder, null none (signed in). */
  cvAddedVia: { reminderStep: number | null; count: number }[];
}

/** Single journeys are kept this long (Richard, 27 December 2026); older ones survive only as monthly totals. */
export const FUNNEL_RETENTION_DAYS = 30;

export interface FunnelCount {
  step: string;
  source: string;
  device: string;
  /** Only on "cvAddedLaterAt" counts. */
  reminderStep: number | null;
  count: number;
}

/** Journeys as anonymous counts, one entry per step, source, device and (for a late CV) email. */
export function funnelCounts(journeys: readonly FunnelJourneyFacts[]): FunnelCount[] {
  const counts = new Map<string, FunnelCount>();
  for (const j of journeys) {
    for (const { key } of FUNNEL_STEPS) {
      if (!j[key]) continue;
      const reminderStep = key === "cvAddedLaterAt" ? j.reminderStep : null;
      const id = [key, j.source, j.device, reminderStep].join("|");
      const found = counts.get(id);
      if (found) found.count++;
      else counts.set(id, { step: key, source: j.source, device: j.device, reminderStep, count: 1 });
    }
  }
  return [...counts.values()];
}

/** `bySource` and `byDevice` follow INVITE_SOURCES and DEVICE_CLASSES; an unrecognised value counts as UNKNOWN. */
export function summariseFunnel(journeys: readonly FunnelJourneyFacts[], totals: readonly FunnelCount[] = []): FunnelSummary {
  const counts = [...funnelCounts(journeys), ...totals];
  const index = (list: readonly string[], v: string) => Math.max(0, list.includes(v) ? list.indexOf(v) : list.indexOf("UNKNOWN"));
  const steps = FUNNEL_STEPS.map(({ key, label }) => {
    const bySource = INVITE_SOURCES.map(() => 0);
    const byDevice = DEVICE_CLASSES.map(() => 0);
    let total = 0;
    for (const c of counts) {
      if (c.step !== key) continue;
      total += c.count;
      const s = index(INVITE_SOURCES, c.source);
      const d = index(DEVICE_CLASSES, c.device);
      bySource[s] = (bySource[s] ?? 0) + c.count;
      byDevice[d] = (byDevice[d] ?? 0) + c.count;
    }
    return { key, label, total, bySource, byDevice };
  });
  const via = new Map<number | null, number>();
  for (const c of counts) if (c.step === "cvAddedLaterAt") via.set(c.reminderStep, (via.get(c.reminderStep) ?? 0) + c.count);
  return { steps, cvAddedVia: [...via].sort(([a], [b]) => (a ?? 99) - (b ?? 99)).map(([reminderStep, count]) => ({ reminderStep, count })) };
}
