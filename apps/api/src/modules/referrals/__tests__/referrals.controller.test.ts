import { describe, expect, it, vi } from "vitest";
import { ReferralsController } from "../referrals.controller.js";

describe("ReferralsController", () => {
  it("credits nobody for a link opened after registration", () => {
    const referrals = { attribute: vi.fn() };
    expect(new ReferralsController(referrals as never).attribute({ code: "ABCD2345" } as never)).toEqual({ attributed: false });
    expect(referrals.attribute).not.toHaveBeenCalled();
  });
});
