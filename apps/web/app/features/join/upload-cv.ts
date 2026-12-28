import type { CvPresignRequestDto, CvPresignResponseDto, CvUploadStatusDto } from "@loop/api-client";

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export const CV_ACCEPT = `.pdf,.doc,.docx,${Object.values(MIME_BY_EXT).join(",")}`;

export function validateCv(file: { name: string; size: number }): string | null {
  const ok = /\.(pdf|doc|docx)$/i.test(file.name) && file.size > 0 && file.size <= 10 * 1024 * 1024;
  return ok ? null : "Please choose a non-empty PDF, DOC or DOCX file under 10 MB.";
}

export interface CvUploadCalls {
  presign: (input: CvPresignRequestDto) => Promise<{ status: number; data: CvPresignResponseDto }>;
  complete: (uploadId: string) => Promise<{ status: number; data: CvUploadStatusDto }>;
}

/** Long enough for 10 MB on a slow connection; without it an unreachable storage host can hang for minutes. */
const STORAGE_TIMEOUT_MS = 120_000;

/** Which of the three steps failed: getting the upload link, sending the file to storage, or the server's check. */
export type CvUploadStage = "link" | "storage" | "check";

export class CvUploadError extends Error {
  constructor(
    readonly stage: CvUploadStage,
    readonly timedOut: boolean,
    readonly status: number | undefined,
    options?: ErrorOptions,
  ) {
    super(`cv upload failed: ${stage}`, options);
    this.name = "CvUploadError";
  }
}

const FAILURE_WORDS: Record<CvUploadStage, string> = {
  link: "We couldn't start your upload.",
  storage: "Your file didn't reach our file storage. Check your connection.",
  check: "Your file arrived, but we couldn't check it.",
};

/** What the contractor is told. `next` is what they can do from the screen they are on. */
export function uploadFailureMessage(err: unknown, next = "Please try again."): string {
  if (!(err instanceof CvUploadError)) return `We couldn't upload your CV. ${next}`;
  if (err.status === 429) return "Too many uploads. Please try again later.";
  const words = err.timedOut && err.stage === "storage" ? "Sending your file took too long. Check your connection." : FAILURE_WORDS[err.stage];
  return `${words} ${next}`;
}

async function inStage<T extends { status: number } | Response>(stage: CvUploadStage, call: () => Promise<T>): Promise<T> {
  let result: T;
  try {
    result = await call();
  } catch (cause) {
    const { name, status } = (cause ?? {}) as { name?: string; status?: unknown };
    throw new CvUploadError(stage, name === "TimeoutError", typeof status === "number" ? status : undefined, { cause });
  }
  if (result.status < 200 || result.status >= 300) throw new CvUploadError(stage, false, result.status);
  return result;
}

/** Presign, send the file to storage, then have it checked. `rejected` carries the server's words when it refuses it. */
export async function uploadCv(file: File, calls: CvUploadCalls): Promise<{ uploadId: string; rejected: string | null }> {
  const mimeType = MIME_BY_EXT[file.name.split(".").pop()?.toLowerCase() ?? ""];
  if (!mimeType) throw new Error("unsupported");
  const presigned = await inStage("link", () => calls.presign({ mimeType, sizeBytes: file.size }));
  const signed = presigned.data;
  await inStage("storage", () =>
    fetch(signed.uploadUrl, { method: signed.method, headers: signed.headers, body: file, signal: AbortSignal.timeout(STORAGE_TIMEOUT_MS) }),
  );
  const completed = await inStage("check", () => calls.complete(signed.uploadId));
  const done = completed.data;
  return { uploadId: signed.uploadId, rejected: done.status === "REJECTED" ? (done.message ?? "We couldn't accept that file. Please choose another CV.") : null };
}
