import { Inject, Injectable } from "@nestjs/common";
import { Prisma, prisma } from "@loop/db";
import type { Channel, ChannelAdapter, OutboundMessage } from "./channel.js";
import { DeadTokenError, MESSAGE_CHANNELS } from "./channel.js";

export interface ClaimInput {
  contractorId: string;
  channel: Channel;
  kind: "REMINDER" | "SECURITY" | "CONFIRMATION";
  templateKey: string;
  templateVersion: number;
  reminderId: string;
  /** Push only: the device this message is for. */
  deviceKey?: string;
}

export type SendOutcome = "SENT" | "FAILED" | "DEAD_TOKEN";

/**
 * Records and sends outbound messages. A Message row is claimed before anything leaves the building, and the unique
 * reminder + channel + device means two workers (or a retried job) can never both send the same one. The recipient address is
 * passed in for the send and is never stored on the Message or the log.
 */
@Injectable()
export class DeliveryService {
  // Explicit @Inject: the dev runner (tsx/esbuild) does not emit design:paramtypes metadata.
  constructor(@Inject(MESSAGE_CHANNELS) private readonly channels: readonly ChannelAdapter[]) {}

  has(channel: Channel): boolean {
    return this.channels.some((c) => c.channel === channel);
  }

  /** Returns the message id to send, or null when another worker holds it or it has already gone out. */
  async claim(input: ClaimInput, now: Date): Promise<string | null> {
    try {
      const m = await prisma.message.create({ data: { ...input, status: "QUEUED" } });
      await this.log(m.id, "QUEUED", now);
      return m.id;
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== "P2002") throw e;
    }
    // A previous attempt failed: take it back to QUEUED for exactly one retrier.
    const key = { reminderId: input.reminderId, channel: input.channel, deviceKey: input.deviceKey ?? "" };
    const existing = await prisma.message.findUnique({ where: { reminderId_channel_deviceKey: key } });
    if (!existing || existing.status !== "FAILED") return null;
    const retake = await prisma.message.updateMany({ where: { id: existing.id, status: "FAILED" }, data: { status: "QUEUED" } });
    if (retake.count !== 1) return null;
    await this.log(existing.id, "QUEUED", now);
    return existing.id;
  }

  async send(messageId: string, message: OutboundMessage, now: Date): Promise<SendOutcome> {
    const adapter = this.channels.find((c) => c.channel === message.channel);
    try {
      if (!adapter) throw new Error("no adapter");
      const result = await adapter.send(message);
      await prisma.message.update({
        where: { id: messageId },
        data: { status: "SENT", sentAt: now, ...(result.providerMessageId ? { providerMessageId: result.providerMessageId } : {}) },
      });
      await this.log(messageId, "SENT", now);
      return "SENT";
    } catch (e) {
      // The provider's error text can echo the recipient, so only the fact of failure is stored.
      await prisma.message.update({ where: { id: messageId }, data: { status: "FAILED" } });
      await this.log(messageId, "FAILED", now);
      return e instanceof DeadTokenError ? "DEAD_TOKEN" : "FAILED";
    }
  }

  private async log(messageId: string, event: string, occurredAt: Date): Promise<void> {
    await prisma.deliveryLog.create({ data: { messageId, event, occurredAt } });
  }
}
