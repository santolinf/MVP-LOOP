import { z } from "zod";

const origin = z.url({ protocol: /^https?$/ }).transform((v) => v.replace(/\/+$/, ""));

const EnvSchema = z.object({
  EXPO_PUBLIC_API_BASE_URL: origin,
  /** Where the website lives. Defaults to the API origin, which serves it in production. */
  EXPO_PUBLIC_WEB_BASE_URL: origin.optional(),
});

export interface AppConfig {
  apiBaseUrl: string;
  webBaseUrl: string;
}

/** Validates the build-time environment. Everything here ships in the app, so none of it may be secret. */
export function parseConfig(env: Record<string, string | undefined>): AppConfig {
  const parsed = EnvSchema.safeParse({
    EXPO_PUBLIC_API_BASE_URL: env.EXPO_PUBLIC_API_BASE_URL,
    EXPO_PUBLIC_WEB_BASE_URL: env.EXPO_PUBLIC_WEB_BASE_URL || undefined,
  });
  if (!parsed.success) {
    throw new Error(`Invalid app configuration: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
  }
  const { EXPO_PUBLIC_API_BASE_URL: apiBaseUrl, EXPO_PUBLIC_WEB_BASE_URL: web } = parsed.data;
  return { apiBaseUrl, webBaseUrl: web ?? apiBaseUrl };
}
