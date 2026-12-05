// Phase 4A.3: what a failed extraction run means for the contractor. Pure: no I/O.

/** Reason codes the extraction job itself stores in `ExtractionRun.error` (text-parser codes are in text.ts). */
export const RUN_ERROR_NO_FIELDS = "NO_FIELDS";
export const RUN_ERROR_AI_UNAVAILABLE = "AI_UNAVAILABLE";
export const RUN_ERROR_TIMED_OUT = "TIMED_OUT";
export const RUN_ERROR_RETRIES_EXHAUSTED = "RETRIES_EXHAUSTED";

export type ExtractionFailureKind = "UNREADABLE" | "AI_UNAVAILABLE" | "TIMED_OUT" | "NO_FIELDS";

export interface FailureDescription {
  reason: ExtractionFailureKind;
  /** Retry reuses the stored CV, so it only helps when the AI step (not the file) failed. */
  retryable: boolean;
}

/**
 * Turns the stored reason code into what the client should offer. A file the parser cannot read stays unreadable however
 * often it is retried; an AI failure, a timeout or an empty result may succeed next time. An unknown or missing code
 * (a run stored before this existed) is treated as an AI failure so the contractor is never stranded.
 */
export function describeFailure(error: string | null): FailureDescription {
  switch (error) {
    case RUN_ERROR_TIMED_OUT:
      return { reason: "TIMED_OUT", retryable: true };
    case RUN_ERROR_NO_FIELDS:
      return { reason: "NO_FIELDS", retryable: true };
    case "UNSUPPORTED_TYPE":
    case "TOO_LARGE":
    case "ENCRYPTED":
    case "CORRUPT":
    case "TIMEOUT":
    case "RESOURCE_LIMIT":
    case "NO_TEXT":
      return { reason: "UNREADABLE", retryable: false };
    default:
      return { reason: "AI_UNAVAILABLE", retryable: true };
  }
}

/**
 * A run still PENDING well after the extraction deadline will not finish on its own (a crashed worker, a lost job), so it
 * is reported as timed out. `graceMs` allows for the job's own deadline handling to land first.
 */
export function isStalePending(startedAt: Date, now: Date, deadlineMs: number, graceMs = 30_000): boolean {
  return now.getTime() - startedAt.getTime() > deadlineMs + graceMs;
}
