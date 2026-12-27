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

/** Presign, send the file to storage, then have it checked. `rejected` carries the server's words when it refuses it. */
export async function uploadCv(file: File, calls: CvUploadCalls): Promise<{ uploadId: string; rejected: string | null }> {
  const mimeType = MIME_BY_EXT[file.name.split(".").pop()?.toLowerCase() ?? ""];
  if (!mimeType) throw new Error("unsupported");
  const presigned = await calls.presign({ mimeType, sizeBytes: file.size });
  if (presigned.status !== 200) throw new Error("presign failed");
  const signed = presigned.data;
  const put = await fetch(signed.uploadUrl, { method: signed.method, headers: signed.headers, body: file });
  if (!put.ok) throw new Error("put failed");
  const completed = await calls.complete(signed.uploadId);
  if (completed.status !== 200) throw new Error("complete failed");
  const done = completed.data;
  return { uploadId: signed.uploadId, rejected: done.status === "REJECTED" ? (done.message ?? "We couldn't accept that file. Please choose another CV.") : null };
}
