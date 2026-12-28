import { describe, expect, it } from "vitest";
import { loadEnv } from "../config/index.js";

const base = { DATABASE_URL: "postgresql://u:p@localhost:5432/db" };
const local = { ...base, LLM_PROVIDER: "local_llm", LOCAL_LLM_URL: "http://localhost:11434" };

describe("EXTRACTION_DEADLINE_MS", () => {
  it.each([
    ["the default", base, 90_000],
    ["local_llm: its request timeout plus 30 s", { ...local, LOCAL_LLM_TIMEOUT_MS: "300000" }, 330_000],
    ["an explicit value wins", { ...local, EXTRACTION_DEADLINE_MS: "60000" }, 60_000],
  ])("is %s", (_name, env, expected) => {
    expect(loadEnv(env).EXTRACTION_DEADLINE_MS).toBe(expected);
  });
});
