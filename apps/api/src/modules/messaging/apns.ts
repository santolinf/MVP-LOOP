import { createPrivateKey, createSign, type KeyObject } from "node:crypto";
import { connect, type ClientHttp2Session } from "node:http2";
import type { SendResult } from "../auth/email-sender.js";
import { DeadTokenError, type ChannelAdapter, type OutboundMessage } from "./channel.js";

export interface ApnsOptions {
  keyId: string;
  teamId: string;
  /** The .p8 key from the Apple developer account, as PEM. */
  privateKey: string;
  bundleId: string;
  /** e.g. https://api.push.apple.com */
  origin: string;
}

/** Apple rejects provider tokens older than an hour and complains about ones renewed within 20 minutes. */
const TOKEN_LIFETIME_MS = 45 * 60_000;
const TIMEOUT_MS = 10_000;
/** How long Apple keeps trying a phone that is off. A day-old "please confirm" is still useful; older is not. */
const EXPIRY_SECONDS = 86_400;

const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Direct APNs over HTTP/2 with token authentication, using only Node's own modules (D14). */
export class ApnsChannelAdapter implements ChannelAdapter {
  readonly channel = "PUSH" as const;
  private readonly key: KeyObject;
  private session: ClientHttp2Session | null = null;
  private jwt: { value: string; issuedAt: number } | null = null;

  constructor(
    private readonly options: ApnsOptions,
    private readonly now: () => number = Date.now,
  ) {
    this.key = createPrivateKey(options.privateKey);
  }

  private providerToken(): string {
    const at = this.now();
    if (this.jwt && at - this.jwt.issuedAt < TOKEN_LIFETIME_MS) return this.jwt.value;
    const unsigned = `${encode({ alg: "ES256", kid: this.options.keyId })}.${encode({ iss: this.options.teamId, iat: Math.floor(at / 1000) })}`;
    const signature = createSign("SHA256").update(unsigned).sign({ key: this.key, dsaEncoding: "ieee-p1363" });
    this.jwt = { value: `${unsigned}.${signature.toString("base64url")}`, issuedAt: at };
    return this.jwt.value;
  }

  private connection(): ClientHttp2Session {
    if (this.session && !this.session.closed && !this.session.destroyed) return this.session;
    const session = connect(this.options.origin);
    const drop = () => {
      if (this.session === session) this.session = null;
    };
    // Without a listener a dropped connection would end the process; the failed request reports it.
    session.on("error", drop);
    session.on("goaway", drop);
    session.on("close", drop);
    session.unref();
    this.session = session;
    return session;
  }

  close(): void {
    this.session?.close();
    this.session = null;
  }

  send(message: OutboundMessage): Promise<SendResult> {
    if (message.channel !== "PUSH") return Promise.reject(new Error("not a push message"));
    const payload = JSON.stringify({ aps: { alert: { title: message.title, body: message.body }, sound: "default" }, target: message.target });

    return new Promise((resolve, reject) => {
      const request = this.connection().request({
        ":method": "POST",
        ":path": `/3/device/${encodeURIComponent(message.token)}`,
        authorization: `bearer ${this.providerToken()}`,
        "apns-topic": this.options.bundleId,
        "apns-push-type": "alert",
        "apns-priority": "10",
        "apns-id": message.messageId,
        "apns-collapse-id": message.collapseId,
        "apns-expiration": String(Math.floor(this.now() / 1000) + EXPIRY_SECONDS),
      });
      let status = 0;
      let apnsId: string | undefined;
      let body = "";
      request.setTimeout(TIMEOUT_MS, () => request.destroy(new Error("APNs timed out")));
      request.setEncoding("utf8");
      request.on("response", (headers) => {
        status = Number(headers[":status"]);
        const id = headers["apns-id"];
        apnsId = typeof id === "string" ? id : undefined;
      });
      request.on("data", (chunk: string) => (body += chunk));
      request.on("error", reject);
      request.on("end", () => {
        // APNs may repeat the id we sent; keep it unique per message rather than per device.
        if (status === 200) return resolve(apnsId ? { providerMessageId: apnsId } : {});
        // 410 only: a 400 BadDeviceToken also happens when sandbox and production are mixed up.
        if (status === 410) return reject(new DeadTokenError());
        if (status === 403) this.jwt = null;
        reject(new Error(`APNs refused the message (${status}) ${body.slice(0, 100)}`));
      });
      request.end(payload);
    });
  }
}
