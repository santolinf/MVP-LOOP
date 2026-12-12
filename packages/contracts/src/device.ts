import { z } from "zod";

/** Phase 11A WP2: the app install behind a MOBILE_APP session. */
export const AppPlatformSchema = z.enum(["IOS", "ANDROID"]);
export type AppPlatformValue = z.infer<typeof AppPlatformSchema>;

export const RegisterDeviceSchema = z
  .object({
    platform: AppPlatformSchema,
    appVersion: z.string().trim().min(1).max(32),
    osVersion: z.string().trim().min(1).max(32),
    /** APNs / FCM token, or null while notifications are not set up. Never echoed back or logged. */
    pushToken: z.string().trim().min(1).max(512).nullable().meta({ type: "string", nullable: true } as never),
  })
  .strict();
export type RegisterDevice = z.infer<typeof RegisterDeviceSchema>;

export const RegisterDeviceResultSchema = z.object({
  id: z.string(),
  platform: AppPlatformSchema,
  appVersion: z.string(),
  osVersion: z.string(),
  pushTokenRegistered: z.boolean(),
  lastSeenAt: z.string().datetime(),
});
export type RegisterDeviceResult = z.infer<typeof RegisterDeviceResultSchema>;

/** The contractor's own switches for how reminders reach them. Email is a consent; this is not. */
export const NotificationSettingsSchema = z.object({ push: z.boolean() }).strict();
export type NotificationSettings = z.infer<typeof NotificationSettingsSchema>;
