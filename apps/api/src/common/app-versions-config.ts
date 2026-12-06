import { prisma } from "@loop/db";
import type { AppVersions } from "@loop/contracts";

export const APP_VERSIONS_KEY = "app.versions";

export const DEFAULT_APP_VERSIONS: AppVersions = {
  ios: { minSupported: "1.0.0", latest: "1.0.0" },
  android: { minSupported: "1.0.0", latest: "1.0.0" },
};

const SEMVER = /^\d+\.\d+\.\d+$/;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Supported app versions from ReminderConfig row `app.versions`, field by field over the defaults, so a missing
 * row or a malformed field falls back rather than failing. There is no Admin editor until 11B: the row is changed
 * by seed or SQL, with an audit note.
 */
export async function loadAppVersions(): Promise<AppVersions> {
  const row = await prisma.reminderConfig.findUnique({ where: { key: APP_VERSIONS_KEY } });
  const out: AppVersions = {
    ios: { ...DEFAULT_APP_VERSIONS.ios },
    android: { ...DEFAULT_APP_VERSIONS.android },
  };
  if (row && isObject(row.value)) {
    for (const platform of ["ios", "android"] as const) {
      const p = row.value[platform];
      if (!isObject(p)) continue;
      for (const field of ["minSupported", "latest"] as const) {
        const candidate = p[field];
        if (typeof candidate === "string" && SEMVER.test(candidate)) out[platform][field] = candidate;
      }
    }
  }
  return out;
}
