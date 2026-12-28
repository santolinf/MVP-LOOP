import { logger } from "../../../common/logger.js";
import type { LlmProvider } from "../../../jobs/cv-extract.job.js";
import { LlmUnavailableError, type LlmCallOptions } from "./llm-errors.js";
import { SYSTEM_INSTRUCTION } from "./vertex-gemini.provider.js";

export interface LocalLlmConfig {
  /** Base URL of an OpenAI-compatible server (Ollama, llama.cpp, LM Studio, vLLM), e.g. http://devdesktop:11434 */
  baseUrl: string;
  model: string;
  timeoutMs: number;
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

const OUTPUT_SHAPE =
  'Reply with JSON only, in exactly this shape: {"fields":[{"key":"<allowed key>","value":"<string>","sourceExcerpt":"<verbatim from the CV>","confidence":<0 to 1>}]}';

/**
 * Dev and test only: a small model served on the developer's own machine, so the real extraction path can be exercised
 * without Vertex. Same instruction as Gemini; the job's schema check and verifyExtraction (A4) still drop anything
 * malformed or without a verbatim excerpt. Refused in production by config. Errors carry a status or code only.
 */
export class LocalLlmProvider implements LlmProvider {
  private readonly doFetch: FetchLike;

  constructor(
    private readonly config: LocalLlmConfig,
    deps: { fetch?: FetchLike } = {},
  ) {
    this.doFetch = deps.fetch ?? ((url, init) => fetch(url, init));
  }

  async extractFields(cvText: string, options: LlmCallOptions = {}): Promise<unknown> {
    const { baseUrl, model, timeoutMs } = this.config;
    const url = `${baseUrl.replace(/\/+$/, "")}/v1/chat/completions`;
    const started = Date.now();
    let res: Response;
    try {
      res = await this.doFetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: `${SYSTEM_INSTRUCTION}\n${OUTPUT_SHAPE}` },
            { role: "user", content: `<cv>\n${cvText}\n</cv>` },
          ],
        }),
        signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(options.signal ? [options.signal] : [])]),
      });
    } catch (err) {
      const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      logger.warn({ model, durationMs: Date.now() - started, reason: timedOut ? "TIMEOUT" : "NETWORK" }, "local llm request failed");
      throw new LlmUnavailableError(timedOut ? "TIMEOUT" : "UNAVAILABLE", timedOut ? "local-llm: timeout" : "local-llm: network error", false, { cause: err });
    }
    if (!res.ok) {
      logger.warn({ model, status: res.status, durationMs: Date.now() - started }, "local llm request failed");
      throw new LlmUnavailableError("UNAVAILABLE", `local-llm: HTTP ${res.status}`, false);
    }

    let payload: { choices?: { message?: { content?: unknown } }[] } | null;
    try {
      payload = (await res.json()) as typeof payload;
    } catch {
      throw new LlmUnavailableError("UNAVAILABLE", "local-llm: malformed response", false);
    }
    logger.info({ model, durationMs: Date.now() - started }, "local llm extraction finished");
    const text = payload?.choices?.[0]?.message?.content;
    if (typeof text !== "string") return { fields: [] };
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return { fields: [] }; // small models sometimes break JSON; the job would drop it anyway
    }
  }
}
