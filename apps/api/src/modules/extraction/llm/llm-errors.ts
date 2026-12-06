/**
 * The LLM step could not produce an answer in time or at all. Carries a kind and never any prompt, CV text or model
 * output, so it is safe to log. The extraction job turns it into a recoverable failure the contractor can retry or work
 * around, instead of retrying the queue job for minutes.
 */
export type LlmUnavailableKind = "TIMEOUT" | "UNAVAILABLE";

export class LlmUnavailableError extends Error {
  constructor(
    readonly kind: LlmUnavailableKind,
    message: string,
    /** True when one quick retry may succeed (rate limit, 5xx, network). Never true for a timeout. */
    readonly retryable: boolean,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "LlmUnavailableError";
  }
}

export interface LlmCallOptions {
  /** Aborts the call when the overall extraction deadline passes. */
  signal?: AbortSignal;
}
