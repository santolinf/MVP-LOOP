import { generateKeyPairSync, verify } from "node:crypto";
import { createServer, type Http2Server, type IncomingHttpHeaders, type ServerHttp2Stream } from "node:http2";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ApnsChannelAdapter } from "../apns.js";
import { DeadTokenError, type PushMessage } from "../channel.js";

// A local HTTP/2 server stands in for Apple.
const keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
const privateKey = keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString();

let server: Http2Server;
let origin: string;
let status = 200;
const seen: { headers: IncomingHttpHeaders; body: string }[] = [];

beforeAll(async () => {
  server = createServer();
  server.on("stream", (stream: ServerHttp2Stream, headers: IncomingHttpHeaders) => {
    let body = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk: string) => (body += chunk));
    stream.on("end", () => {
      seen.push({ headers, body });
      stream.respond({ ":status": status, "apns-id": String(headers["apns-id"]) });
      stream.end(status === 200 ? "" : JSON.stringify({ reason: "Unregistered" }));
    });
  });
  await new Promise<void>((done) => server.listen(0, done));
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  status = 200;
  seen.length = 0;
});

const message: PushMessage = {
  channel: "PUSH",
  token: "abc123",
  title: "LOOP",
  body: "Please confirm your availability.",
  target: "AVAILABILITY",
  messageId: "11111111-1111-4111-8111-111111111111",
  collapseId: "22222222-2222-4222-8222-222222222222",
};
const adapter = (now = () => 1_800_000_000_000) => new ApnsChannelAdapter({ keyId: "KEY123", teamId: "TEAM123", privateKey, bundleId: "uk.example.loop", origin }, now);
const jwtOf = (i: number) => String(seen[i]?.headers.authorization).replace("bearer ", "");

describe("ApnsChannelAdapter", () => {
  it("posts the fixed wording and target with a signed provider token", async () => {
    const a = adapter();
    await expect(a.send(message)).resolves.toEqual({ providerMessageId: message.messageId });
    a.close();

    const sent = seen[0];
    expect(sent?.headers[":path"]).toBe("/3/device/abc123");
    expect(sent?.headers["apns-topic"]).toBe("uk.example.loop");
    expect(sent?.headers["apns-push-type"]).toBe("alert");
    expect(sent?.headers["apns-collapse-id"]).toBe(message.collapseId);
    expect(JSON.parse(sent?.body ?? "")).toEqual({ aps: { alert: { title: "LOOP", body: message.body }, sound: "default" }, target: "AVAILABILITY" });

    const [header, claims, signature] = jwtOf(0).split(".");
    expect(JSON.parse(Buffer.from(header ?? "", "base64url").toString())).toEqual({ alg: "ES256", kid: "KEY123" });
    expect(JSON.parse(Buffer.from(claims ?? "", "base64url").toString())).toEqual({ iss: "TEAM123", iat: 1_800_000_000 });
    expect(verify("SHA256", Buffer.from(`${header}.${claims}`), { key: keys.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature ?? "", "base64url"))).toBe(true);
  });

  it("reuses the provider token until it is due for renewal", async () => {
    let now = 1_800_000_000_000;
    const a = adapter(() => now);
    await a.send(message);
    now += 30 * 60_000;
    await a.send(message);
    now += 20 * 60_000;
    await a.send(message);
    a.close();
    expect(jwtOf(1)).toBe(jwtOf(0));
    expect(jwtOf(2)).not.toBe(jwtOf(0));
  });

  it("reports a token Apple no longer knows as dead", async () => {
    status = 410;
    const a = adapter();
    await expect(a.send(message)).rejects.toBeInstanceOf(DeadTokenError);
    a.close();
  });

  it.each([400, 429, 503])("treats %s as a failure to retry, not a dead token", async (code) => {
    status = code;
    const a = adapter();
    const error = await a.send(message).catch((e: unknown) => e);
    a.close();
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(DeadTokenError);
    expect((error as Error).message).not.toContain(message.token);
  });
});
