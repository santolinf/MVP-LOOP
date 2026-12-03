// Phase 4A.1 document text extraction: reason codes and text tidying. Pure: no I/O.

/** Why a stored CV could not be turned into text. Stored in `ExtractionRun.error`; never carries CV content. */
export const TEXT_EXTRACTION_FAILURES = [
  "UNSUPPORTED_TYPE", // detectedType not PDF/DOC/DOCX
  "TOO_LARGE", // file bytes over EXTRACTION_MAX_FILE_BYTES
  "ENCRYPTED", // password-protected PDF
  "CORRUPT", // parser could not open the file
  "TIMEOUT", // worker exceeded EXTRACTION_TIMEOUT_MS
  "RESOURCE_LIMIT", // worker hit its memory limit or exited abnormally
  "NO_TEXT", // parsed, but too little readable text (isReadableCvText false)
] as const;
export type TextExtractionFailure = (typeof TEXT_EXTRACTION_FAILURES)[number];

// C0 controls except \t (0x09) and \n (0x0A), plus DEL and the C1 range. \r is handled before this runs.
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

/**
 * Tidies parser output without changing words: drops control characters (keeps \n and \t), turns \r\n and \r into \n,
 * collapses runs of spaces/tabs, trims trailing spaces per line, caps blank lines at one, trims the ends.
 * Deliberately no Unicode normalisation or quote/dash rewriting: `normaliseForMatch` does that at comparison time.
 */
export function normaliseCvText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_CHARS, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
