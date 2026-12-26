import { describe, expect, it } from "vitest";
import { joinPathFor } from "./resume";

describe("joinPathFor", () => {
  it("resumes the profile review with the CV's suggestions", () => {
    expect(joinPathFor({ nextStep: "PROFILE", latestCvUploadId: "u1" })).toBe("/join/profile?upload=u1");
    expect(joinPathFor({ nextStep: "PROFILE", latestCvUploadId: null })).toBe("/join/profile");
  });

  it("goes to My LOOP when there is nothing left to do", () => {
    expect(joinPathFor({ nextStep: null, latestCvUploadId: "u1" })).toBe("/my-loop");
  });
});
