import type { Env } from "../../config/index.js";
import type { EmailSender } from "../auth/email-sender.js";
import { ApnsChannelAdapter } from "./apns.js";
import { EmailChannelAdapter, type ChannelAdapter } from "./channel.js";

const APNS_ORIGINS = { production: "https://api.push.apple.com", sandbox: "https://api.sandbox.push.apple.com" } as const;

/** Email always; push only when an Apple key is configured. Used by the API and by the hand-wired worker. */
export function createChannels(sender: EmailSender, env: Env): ChannelAdapter[] {
  const channels: ChannelAdapter[] = [new EmailChannelAdapter(sender)];
  const { APNS_KEY_ID: keyId, APNS_TEAM_ID: teamId, APNS_PRIVATE_KEY: privateKey, APNS_BUNDLE_ID: bundleId } = env;
  if (keyId && teamId && privateKey && bundleId) {
    channels.push(
      new ApnsChannelAdapter({
        keyId,
        teamId,
        // Secret stores and .env files often hold the key on one line with literal \n.
        privateKey: privateKey.replace(/\\n/g, "\n"),
        bundleId,
        origin: APNS_ORIGINS[env.APNS_ENVIRONMENT],
      }),
    );
  }
  return channels;
}
