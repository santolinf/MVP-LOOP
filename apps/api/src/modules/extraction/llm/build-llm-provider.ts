import type { loadEnv } from "../../../config/index.js";
import type { LlmProvider } from "../../../jobs/cv-extract.job.js";
import { LocalLlmProvider } from "./local-llm.provider.js";
import { VertexGeminiProvider } from "./vertex-gemini.provider.js";

/**
 * The configured real provider, or null for `mock`. Config validation guarantees the settings each provider needs.
 * Shared by the extraction job and the evaluation script so both use the same provider the same way.
 */
export function buildRealLlmProvider(env: ReturnType<typeof loadEnv>): LlmProvider | null {
  if (env.LLM_PROVIDER === "local_llm" && env.LOCAL_LLM_URL)
    return new LocalLlmProvider({ baseUrl: env.LOCAL_LLM_URL, model: env.LOCAL_LLM_MODEL, timeoutMs: env.LOCAL_LLM_TIMEOUT_MS });
  if (env.LLM_PROVIDER === "vertex" && env.VERTEX_PROJECT)
    return new VertexGeminiProvider({
      project: env.VERTEX_PROJECT,
      location: env.VERTEX_LOCATION,
      model: env.VERTEX_MODEL,
      timeoutMs: env.VERTEX_TIMEOUT_MS,
    });
  return null;
}
