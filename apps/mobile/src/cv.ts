/** CV files the server accepts, matching the website. */
export const CV_TYPES = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

export const MAX_CV_BYTES = 10 * 1024 * 1024;

export type CvCheck = { ok: true; mimeType: string } | { ok: false; problem: string };

export function checkCv(name: string, sizeBytes: number | undefined): CvCheck {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  if (!Object.hasOwn(CV_TYPES, extension)) return { ok: false, problem: "Please choose a PDF or Word file." };
  if (!sizeBytes) return { ok: false, problem: "That file looks empty. Please choose another." };
  if (sizeBytes > MAX_CV_BYTES) return { ok: false, problem: "Please choose a file of 10 MB or less." };
  return { ok: true, mimeType: CV_TYPES[extension as keyof typeof CV_TYPES] };
}
