import { z } from "zod";

/** `MAJOR.MINOR.PATCH`. The app compares its own version to these; the server never decides who is blocked. */
export const AppVersionSchema = z.string().regex(/^\d+\.\d+\.\d+$/);

export const AppPlatformVersionsSchema = z.object({
  /** Installs below this must update before they can be used (the app shows a blocking screen). */
  minSupported: AppVersionSchema,
  latest: AppVersionSchema,
});
export type AppPlatformVersions = z.infer<typeof AppPlatformVersionsSchema>;

export const AppVersionsSchema = z.object({ ios: AppPlatformVersionsSchema, android: AppPlatformVersionsSchema });
export type AppVersions = z.infer<typeof AppVersionsSchema>;

export const PublicConfigSchema = z.object({
  flags: z.object({
    payoutsLive: z.boolean(),
    agencyAccess: z.boolean(),
    profitShare: z.boolean(),
  }),
  founding: z.object({ cap: z.number().int(), claimed: z.number().int(), placesLeft: z.number().int() }),
  /** Supported app versions (Phase 11A). Optional and additive, so existing clients are unaffected. */
  app: AppVersionsSchema.optional(),
});
export type PublicConfig = z.infer<typeof PublicConfigSchema>;

/** Issue #41: an invitation link was opened. `source` is the link's `s` tag, if any. */
export const InvitationOpenedSchema = z.object({ source: z.string().max(10).optional() }).strict();
export const InvitationOpenedResultSchema = z.object({ ok: z.literal(true) });

/** Whether this browser is counted in registration statistics. The Privacy page lets a visitor turn it off (PECR). */
export const VisitCountingSchema = z.object({ counted: z.boolean() }).strict();
export type VisitCounting = z.infer<typeof VisitCountingSchema>;
