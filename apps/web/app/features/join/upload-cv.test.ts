import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadCv, uploadFailureMessage, type CvUploadCalls } from "./upload-cv";

const file = new File(["x"], "cv.pdf");
const calls = (over: Partial<CvUploadCalls> = {}): CvUploadCalls => ({
  presign: async () => ({ status: 200, data: { uploadId: "u1", uploadUrl: "http://store/x", method: "PUT", headers: {}, expiresInSeconds: 300, maxBytes: 100 } }),
  complete: async () => ({ status: 200, data: { uploadId: "u1", status: "READY", message: null } }),
  ...over,
});
const failure = (run: Promise<unknown>) => run.then(() => "no error", (e: unknown) => uploadFailureMessage(e));

afterEach(() => vi.unstubAllGlobals());

describe("uploadCv failures", () => {
  it.each([
    ["the link is refused", calls({ presign: () => Promise.reject({ status: 500 }) }), async () => new Response(), "couldn't start your upload"],
    ["uploads are rate limited", calls({ presign: () => Promise.reject({ status: 429 }) }), async () => new Response(), "Too many uploads"],
    ["storage is unreachable", calls(), () => Promise.reject(new TypeError("Failed to fetch")), "didn't reach our file storage"],
    ["storage is too slow", calls(), () => Promise.reject(Object.assign(new Error("t"), { name: "TimeoutError" })), "took too long"],
    ["storage refuses the file", calls(), async () => new Response("", { status: 403 }), "didn't reach our file storage"],
    ["the check fails", calls({ complete: () => Promise.reject({ status: 500 }) }), async () => new Response(), "arrived, but we couldn't check it"],
  ])("says which step failed when %s", async (_name, api, put, words) => {
    vi.stubGlobal("fetch", put);
    expect(await failure(uploadCv(file, api))).toContain(words);
  });
});
