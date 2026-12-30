import { describe, expect, it } from "vitest";
import { pushTarget } from "../push-target";

describe("pushTarget", () => {
  it.each([
    ["the Apple payload", { content: { data: null }, trigger: { payload: { target: "AVAILABILITY" } } }, "AVAILABILITY"],
    ["the content data", { content: { data: { target: "AVAILABILITY" } }, trigger: null }, "AVAILABILITY"],
    ["no target", { content: {}, trigger: { payload: {} } }, null],
    ["a URL, which is not allow-listed", { content: {}, trigger: { payload: { target: "https://example.com" } } }, null],
  ])("reads %s", (_name, request, expected) => {
    expect(pushTarget(request)).toBe(expected);
  });
});
