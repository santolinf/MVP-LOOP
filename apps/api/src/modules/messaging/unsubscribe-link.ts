import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The one-click opt-out link in marketing emails. It is signed, not stored: it must keep working however old the email
 * is, and all it can do is switch LOOP marketing off for one contractor. Rotating SESSION_SECRET voids old links, which
 * then point the reader to My LOOP.
 */
export interface UnsubscribeSettings {
  /** Public site origin used for links in emails. */
  baseUrl: string;
  secret: string;
}

export const UNSUBSCRIBE_SETTINGS = Symbol("UNSUBSCRIBE_SETTINGS");

const sign = (contractorId: string, secret: string, purpose = "unsubscribe") => createHmac("sha256", secret).update(`${purpose}:${contractorId}`).digest("base64url");

export function unsubscribeUrl(settings: UnsubscribeSettings, contractorId: string): string {
  return `${settings.baseUrl.replace(/\/$/, "")}/unsubscribe?t=${contractorId}.${sign(contractorId, settings.secret)}`;
}

/** The contractor the token was signed for, or null if it was altered or not ours. */
export function verifyUnsubscribeToken(token: string, secret: string): string | null {
  return verify(token, secret, "unsubscribe");
}

/** Issue #41: the same kind of link, signed for a different purpose, stops the "add your CV" reminders only. */
export function stopCvRemindersUrl(settings: UnsubscribeSettings, contractorId: string): string {
  return `${settings.baseUrl.replace(/\/$/, "")}/stop-reminders?t=${contractorId}.${sign(contractorId, settings.secret, "cv-reminders")}`;
}

export function verifyStopCvRemindersToken(token: string, secret: string): string | null {
  return verify(token, secret, "cv-reminders");
}

function verify(token: string, secret: string, purpose: string): string | null {
  const [contractorId, signature, ...rest] = token.split(".");
  if (!contractorId || !signature || rest.length > 0) return null;
  const expected = Buffer.from(sign(contractorId, secret, purpose));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected) ? contractorId : null;
}
