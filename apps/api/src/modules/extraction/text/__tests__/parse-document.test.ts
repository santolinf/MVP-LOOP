import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { normaliseCvText } from "@loop/domain";
import { parseDocument } from "../parse-document.js";

const fixture = (name: string) =>
  new Uint8Array(readFileSync(fileURLToPath(new URL(`../../../../../test/fixtures/cv/${name}`, import.meta.url))));
const limits = { maxPages: 30 };

describe("parseDocument: readable fixtures", () => {
  it.each([
    ["cv-text.pdf", "PDF"],
    ["cv-text.docx", "DOCX"],
    ["cv-text.doc", "DOC"],
  ])("%s yields text with both page markers", async (file, type) => {
    const r = await parseDocument(fixture(file), type, limits);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const marker of ["Morgan Testcase", "Kubernetes", "ZEBRA7Q2", "PAGETWOONLY"]) expect(r.text).toContain(marker);
    const clean = normaliseCvText(r.text);
    const isControl = (c: number) => (c < 0x20 && c !== 0x09 && c !== 0x0a) || (c >= 0x7f && c <= 0x9f);
    expect([...clean].some((ch) => isControl(ch.charCodeAt(0)))).toBe(false);
  });

  it("dispatches on type case-insensitively", async () => {
    expect((await parseDocument(fixture("cv-text.pdf"), "pdf", limits)).ok).toBe(true);
  });
});

describe("parseDocument: PDF page cap", () => {
  it("maxPages 1 returns page 1 but not page 2", async () => {
    const r = await parseDocument(fixture("cv-text.pdf"), "PDF", { maxPages: 1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.text).toContain("ZEBRA7Q2");
    expect(r.text).not.toContain("PAGETWOONLY");
    expect(r.pages).toBe(1);
  });
});

describe("parseDocument: failures", () => {
  it.each([
    ["cv-encrypted.pdf", "PDF", "ENCRYPTED"],
    ["cv-corrupt.pdf", "PDF", "CORRUPT"],
    ["cv-fake-header.pdf", "PDF", "CORRUPT"],
  ])("%s -> %s", async (file, type, reason) => {
    expect(await parseDocument(fixture(file), type, limits)).toEqual({ ok: false, reason });
  });

  it("scanned PDF parses with (almost) no text", async () => {
    const r = await parseDocument(fixture("cv-scanned.pdf"), "PDF", limits);
    expect(r.ok).toBe(true);
    if (r.ok) expect(normaliseCvText(r.text).length).toBeLessThan(20);
  });

  it("garbage bytes as DOC or DOCX -> CORRUPT", async () => {
    const junk = new TextEncoder().encode("this is not a word document");
    expect(await parseDocument(junk, "DOC", limits)).toEqual({ ok: false, reason: "CORRUPT" });
    expect(await parseDocument(junk, "DOCX", limits)).toEqual({ ok: false, reason: "CORRUPT" });
  });

  it("unknown type -> UNSUPPORTED_TYPE", async () => {
    expect(await parseDocument(fixture("cv-text.pdf"), "RTF", limits)).toEqual({ ok: false, reason: "UNSUPPORTED_TYPE" });
  });
});
