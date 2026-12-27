import { describe, expect, it } from "vitest";
import { taggedLink } from "../invite-link";

describe("taggedLink", () => {
  it.each([
    ["https://loop.test/?ref=ABCD2345", "https://loop.test/?ref=ABCD2345&s=app"],
    ["https://loop.test/join", "https://loop.test/join?s=app"],
  ])("tags %s", (url, expected) => expect(taggedLink(url, "app")).toBe(expected));
});
