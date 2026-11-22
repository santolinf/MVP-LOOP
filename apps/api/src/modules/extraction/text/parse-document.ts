import { getDocumentProxy } from "unpdf";
import WordExtractor from "word-extractor";
import type { TextExtractionFailure } from "@loop/domain";

export interface ParseLimits {
  /** PDF pages read; later pages are ignored (not an error). */
  maxPages: number;
}

export type ParseResult = { ok: true; text: string; pages?: number } | { ok: false; reason: TextExtractionFailure };

/** pdf.js signals a password-protected file with a PasswordException (name) or code 1/2. */
function isPasswordError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { name?: unknown; code?: unknown };
  return e.name === "PasswordException" || e.code === 1 || e.code === 2;
}

/** Text of the first `maxPages` pages, joined with a blank line. Never logs or returns anything but text. */
export async function parsePdf(bytes: Uint8Array, limits: ParseLimits): Promise<ParseResult> {
  let pdf;
  try {
    pdf = await getDocumentProxy(bytes);
  } catch (err) {
    return { ok: false, reason: isPasswordError(err) ? "ENCRYPTED" : "CORRUPT" };
  }
  try {
    const last = Math.min(pdf.numPages, Math.max(1, limits.maxPages));
    const pages: string[] = [];
    for (let n = 1; n <= last; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      let text = "";
      for (const item of content.items) {
        if (!("str" in item)) continue;
        text += item.str;
        text += item.hasEOL ? "\n" : "";
      }
      pages.push(text);
      page.cleanup();
    }
    return { ok: true, text: pages.join("\n\n"), pages: last };
  } catch (err) {
    return { ok: false, reason: isPasswordError(err) ? "ENCRYPTED" : "CORRUPT" };
  } finally {
    // The worker thread exits after one parse, which frees pdf.js state; this releases page caches early.
    await pdf.cleanup().catch(() => undefined);
  }
}

/** DOC (OLE2) and DOCX (zip) both go through word-extractor: body plus headers and footers. */
export async function parseWord(bytes: Uint8Array): Promise<ParseResult> {
  try {
    const doc = await new WordExtractor().extract(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    const text = [doc.getHeaders({ includeFooters: false }), doc.getBody(), doc.getFooters()].filter((s) => s.trim()).join("\n\n");
    return { ok: true, text };
  } catch {
    return { ok: false, reason: "CORRUPT" };
  }
}

export async function parseDocument(bytes: Uint8Array, type: string, limits: ParseLimits): Promise<ParseResult> {
  switch (type.toUpperCase()) {
    case "PDF":
      return parsePdf(bytes, limits);
    case "DOC":
    case "DOCX":
      return parseWord(bytes);
    default:
      return { ok: false, reason: "UNSUPPORTED_TYPE" };
  }
}
