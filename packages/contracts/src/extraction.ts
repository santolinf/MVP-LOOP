import { z } from "zod";

// "headline" is no longer requested from the model (the title is `currentRole`) but stays valid so that runs stored
// before the field list changed still parse.
export const ExtractionFieldKeySchema = z.enum([
  "headline",
  "fullName",
  "currentRole",
  "previousRole",
  "skill",
  "location",
  "yearsExperience",
  "summary",
  "roleDates",
  "clearance",
]);
export type ExtractionFieldKey = z.infer<typeof ExtractionFieldKeySchema>;

/** Fixed schema the LLM provider must return (A4). Anything that fails to parse is discarded. */
export const LlmCandidateFieldSchema = z.object({
  key: z.string(),
  value: z.string(),
  sourceExcerpt: z.string(),
  confidence: z.number().min(0).max(1),
});
export const LlmOutputSchema = z.object({ fields: z.array(LlmCandidateFieldSchema) });
export type LlmOutput = z.infer<typeof LlmOutputSchema>;

export const ExtractedFieldSchema = z.object({
  id: z.string(),
  key: ExtractionFieldKeySchema,
  /** AI suggestion, never overwritten. */
  suggestedValue: z.string(),
  sourceExcerpt: z.string(),
  confidence: z.number(),
  /** Contractor-confirmed value; null until they confirm or edit. */
  confirmedValue: z.string().nullable().meta({ type: "string", nullable: true } as never),
});
export type ExtractedField = z.infer<typeof ExtractedFieldSchema>;

/**
 * Why a CV could not be pre-filled, so the client can offer the right next step.
 * UNREADABLE: the file has no usable text (re-upload or type details). AI_UNAVAILABLE and TIMED_OUT: the AI step failed
 * or ran out of time. NO_FIELDS: the text was read but nothing could be evidenced.
 */
export const ExtractionFailureReasonSchema = z.enum(["UNREADABLE", "AI_UNAVAILABLE", "TIMED_OUT", "NO_FIELDS"]);
export type ExtractionFailureReason = z.infer<typeof ExtractionFailureReasonSchema>;

export const ExtractionReviewSchema = z.object({
  uploadId: z.string(),
  /** PENDING = still processing; READY = review the fields; COULD_NOT_READ = retry or enter details manually. */
  status: z.enum(["PENDING", "READY", "COULD_NOT_READ"]),
  fields: z.array(ExtractedFieldSchema),
  /** Present when status is PENDING: how long to keep asking before giving up. Additive: older clients ignore it. */
  waitMs: z.number().int().optional(),
  /** Present when status is COULD_NOT_READ. Additive: older clients ignore it. */
  reason: ExtractionFailureReasonSchema.optional(),
  /** True when Retry can help (the stored CV is reused; nothing is uploaded again). */
  retryable: z.boolean().optional(),
  /** Manual retries still available for this upload. */
  retriesLeft: z.number().int().min(0).optional(),
});
export type ExtractionReview = z.infer<typeof ExtractionReviewSchema>;

export const ConfirmExtractedFieldRequestSchema = z
  .object({
    /** Omit to accept the suggestion as-is; supply to edit it. */
    value: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();
export type ConfirmExtractedFieldRequest = z.infer<typeof ConfirmExtractedFieldRequestSchema>;
