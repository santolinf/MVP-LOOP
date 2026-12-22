import { describe, expect, it } from "vitest";
import { parseConfig } from "../config";
import { isBelowVersion } from "../version";

describe("parseConfig", () => {
  it("trims the trailing slash and defaults the web origin to the API", () => {
    expect(parseConfig({ EXPO_PUBLIC_API_BASE_URL: "http://localhost:3000/" })).toEqual({
      apiBaseUrl: "http://localhost:3000",
      webBaseUrl: "http://localhost:3000",
    });
  });
  it("accepts a separate web origin", () => {
    const config = parseConfig({ EXPO_PUBLIC_API_BASE_URL: "http://localhost:3000", EXPO_PUBLIC_WEB_BASE_URL: "http://localhost:5173" });
    expect(config.webBaseUrl).toBe("http://localhost:5173");
  });
  it.each([undefined, "", "localhost:3000", "ftp://x.test"])("rejects API origin %s", (value) => {
    expect(() => parseConfig({ EXPO_PUBLIC_API_BASE_URL: value })).toThrow("EXPO_PUBLIC_API_BASE_URL");
  });
});

describe("isBelowVersion", () => {
  it.each([
    ["1.0.0", "1.0.0", false],
    ["1.0.0", "1.0.1", true],
    ["1.10.0", "1.9.0", false],
    ["2.0.0", "10.0.0", true],
    ["1.0", "1.0.0", false],
    [null, "1.0.0", false],
    ["dev", "1.0.0", false],
  ])("%s below %s is %s", (current, minimum, expected) => {
    expect(isBelowVersion(current, minimum)).toBe(expected);
  });
});
