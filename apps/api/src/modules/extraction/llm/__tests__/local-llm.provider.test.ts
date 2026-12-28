import { describe, expect, it, vi } from "vitest";
import { LocalLlmProvider } from "../local-llm.provider.js";

const config = { baseUrl: "http://devdesktop:11434/", model: "qwen-test", timeoutMs: 5000 };
const CV = "Jane Doe. SECRETCVTEXT Senior Platform Engineer.";
const FIELDS = { fields: [{ key: "currentRole", value: "Senior Platform Engineer", sourceExcerpt: "Senior Platform Engineer", confidence: 0.9 }] };
const reply = (content: unknown) => ({ choices: [{ message: { content } }] });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

describe("LocalLlmProvider", () => {
  it("posts the CV to the OpenAI-compatible endpoint and returns the parsed JSON", async () => {
    const f = vi.fn<Fetch>(async () => json(reply(JSON.stringify(FIELDS))));
    const out = await new LocalLlmProvider(config, { fetch: f }).extractFields(CV);
    expect(out).toEqual(FIELDS);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://devdesktop:11434/v1/chat/completions");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ model: "qwen-test", temperature: 0, response_format: { type: "json_object" } });
    expect(body.messages[0].content).not.toContain("SECRETCVTEXT");
    expect(body.messages[1].content).toBe(`<cv>\n${CV}\n</cv>`);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ["no choices", {}],
    ["non-string content", reply(null)],
    ["non-JSON content", reply("sure! here you go")],
  ])("returns no fields for %s", async (_n, body) => {
    const p = new LocalLlmProvider(config, { fetch: async () => json(body) });
    expect(await p.extractFields(CV)).toEqual({ fields: [] });
  });

  it("throws status-only errors", async () => {
    const p = new LocalLlmProvider(config, { fetch: async () => json({ error: `leaked ${CV}` }, 500) });
    const err = await p.extractFields(CV).catch((e: unknown) => e as Error);
    expect((err as Error).message).toBe("local-llm: HTTP 500");
  });

  it("stops when the overall deadline aborts, as a timeout the job can end on", async () => {
    const controller = new AbortController();
    const f: Fetch = (_url, init) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(Object.assign(new Error("a"), { name: "AbortError" }))));
    const run = new LocalLlmProvider(config, { fetch: f }).extractFields(CV, { signal: controller.signal });
    controller.abort();
    await expect(run).rejects.toMatchObject({ name: "LlmUnavailableError", kind: "TIMEOUT" });
  });

  it("maps timeout, network failure and a malformed body", async () => {
    const timeout = Object.assign(new Error("t"), { name: "TimeoutError" });
    await expect(new LocalLlmProvider(config, { fetch: () => Promise.reject(timeout) }).extractFields(CV)).rejects.toThrow("local-llm: timeout");
    await expect(new LocalLlmProvider(config, { fetch: () => Promise.reject(new Error(CV)) }).extractFields(CV)).rejects.toThrow("local-llm: network error");
    await expect(new LocalLlmProvider(config, { fetch: async () => new Response("<html>") }).extractFields(CV)).rejects.toThrow("local-llm: malformed response");
  });
});
