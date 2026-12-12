import { describe, expect, it } from "vitest";
import { MAX_CV_BYTES, checkCv } from "../cv";

describe("checkCv", () => {
  it.each([
    ["cv.pdf", "application/pdf"],
    ["CV.DOC", "application/msword"],
    ["my.cv.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ])("accepts %s", (name, mimeType) => {
    expect(checkCv(name, 100)).toEqual({ ok: true, mimeType });
  });

  it.each([
    ["photo.png", 100],
    ["constructor", 100],
    ["cv.pdf", 0],
    ["cv.pdf", undefined],
    ["cv.pdf", MAX_CV_BYTES + 1],
  ])("refuses %s of size %s", (name, size) => {
    expect(checkCv(name, size).ok).toBe(false);
  });
});
