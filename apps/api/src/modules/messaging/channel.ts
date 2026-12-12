import type { EmailSender, SendResult } from "../auth/email-sender.js";
import type { RenderedEmail } from "../auth/email-templates.js";

export const MESSAGE_CHANNELS = Symbol("MESSAGE_CHANNELS");

export type Channel = "EMAIL" | "PUSH";

export interface EmailMessage {
  channel: "EMAIL";
  /** Resolved from the contractor at send time and never stored on the Message. */
  email: string;
  content: RenderedEmail;
}

/** Fixed wording only: a push can be read on a locked screen, so it carries no personal data. */
export interface PushMessage {
  channel: "PUSH";
  /** The device's push token. Never logged. */
  token: string;
  title: string;
  body: string;
  /** Allow-listed return target id, never a URL. */
  target: string;
  /** The Message id, reused on a retry. */
  messageId: string;
  /** Repeats of the same reminder replace each other on the device. */
  collapseId: string;
}

export type OutboundMessage = EmailMessage | PushMessage;

/** The provider says this device can no longer be reached, so its token should be forgotten. */
export class DeadTokenError extends Error {
  constructor() {
    super("push token is no longer valid");
    this.name = "DeadTokenError";
  }
}

/** One delivery channel. A new one is added by implementing this and registering it in `createChannels`. */
export interface ChannelAdapter {
  readonly channel: Channel;
  send(message: OutboundMessage): Promise<SendResult>;
}

export class EmailChannelAdapter implements ChannelAdapter {
  readonly channel = "EMAIL" as const;
  constructor(private readonly sender: EmailSender) {}

  async send(message: OutboundMessage): Promise<SendResult> {
    if (message.channel !== "EMAIL") throw new Error("not an email message");
    return (await this.sender.send(message.email, message.content)) ?? {};
  }
}
