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

/** `bySource` and `byDevice` follow INVITE_SOURCES and DEVICE_CLASSES; an unrecognised value counts as UNKNOWN. */
export function summariseFunnel(journeys: readonly FunnelJourneyFacts[]): FunnelSummary {
  const index = (list: readonly string[], v: string) => Math.max(0, list.includes(v) ? list.indexOf(v) : list.indexOf("UNKNOWN"));
  const steps = FUNNEL_STEPS.map(({ key, label }) => {
    const bySource = INVITE_SOURCES.map(() => 0);
    const byDevice = DEVICE_CLASSES.map(() => 0);
    let total = 0;
    for (const j of journeys) {
      if (!j[key]) continue;
      total++;
      const s = index(INVITE_SOURCES, j.source);
      const d = index(DEVICE_CLASSES, j.device);
      bySource[s] = (bySource[s] ?? 0) + 1;
      byDevice[d] = (byDevice[d] ?? 0) + 1;
    }
    return { key, label, total, bySource, byDevice };
  });
  const via = new Map<number | null, number>();
  for (const j of journeys) if (j.cvAddedLaterAt) via.set(j.reminderStep, (via.get(j.reminderStep) ?? 0) + 1);
  return { steps, cvAddedVia: [...via].sort(([a], [b]) => (a ?? 99) - (b ?? 99)).map(([reminderStep, count]) => ({ reminderStep, count })) };
}
