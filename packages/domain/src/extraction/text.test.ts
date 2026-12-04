import { describe, expect, it } from "vitest";
import { normaliseCvText, TEXT_EXTRACTION_FAILURES } from "./text.js";

describe("normaliseCvText", () => {
  it.each([
    ["empty", "", ""],
    ["plain text unchanged", "Jane Doe\nDeveloper", "Jane Doe\nDeveloper"],
    ["CRLF to LF", "a\r\nb", "a\nb"],
    ["lone CR to LF", "a\rb", "a\nb"],
    ["strips NUL and other C0 controls", "a\u0000b\u0007c\u001Fd", "abcd"],
    ["strips DEL and C1 controls", "a\u007Fb\u0085c\u009Fd", "abcd"],
    ["keeps tab as a single space", "a\tb", "a b"],
    ["collapses runs of spaces and tabs", "a   \t  b", "a b"],
    ["trims trailing and leading spaces per line", "a  \n  b", "a\nb"],
    ["caps blank lines at one", "a\n\n\n\n\nb", "a\n\nb"],
    ["blank lines made of spaces collapse too", "a\n   \n   \n   \nb", "a\n\nb"],
    ["trims the ends", "\n\n  a  \n\n", "a"],
    ["leaves smart quotes, dashes and NFKC-sensitive chars alone", "“x” – ﬁne  y", "“x” – ﬁne  y"],
  ])("%s", (_name, input, expected) => {
    expect(normaliseCvText(input)).toBe(expected);
  });

  it("is idempotent", () => {
    const once = normaliseCvText("a \r\n\r\n\r\n\r\n b\u0000  c\t\td ");
    expect(normaliseCvText(once)).toBe(once);
  });
});

describe("TEXT_EXTRACTION_FAILURES", () => {
  it("has the documented codes", () => {
    expect([...TEXT_EXTRACTION_FAILURES]).toEqual([
      "UNSUPPORTED_TYPE", "TOO_LARGE", "ENCRYPTED", "CORRUPT", "TIMEOUT", "RESOURCE_LIMIT", "NO_TEXT",
    ]);
  });
});
