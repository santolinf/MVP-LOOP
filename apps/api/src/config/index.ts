import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

function loadEnvironmentFiles(): void {
  if (typeof process.loadEnvFile === "function") {
    const searchPaths = [
      resolve(process.cwd(), ".env"),
      resolve(process.cwd(), "../../.env"),
      resolve(import.meta.dirname, "../../../.env"),
    ];

    for (const envPath of searchPaths) {
      if (existsSync(envPath)) {
        try {
          process.loadEnvFile(envPath);
          break;
        } catch {
          // Continue if file is unreadable or malformed
        }
      }
    }
  }
}

loadEnvironmentFiles();

// Dev/test only; production must supply real secrets (from the platform's secret store).
const DEV_SECRET = "dev-only-secret-do-not-use-in-production-0000";
// Local scanner from docker-compose.yml (same token there).
const DEV_CLAMAV_URL = "http://localhost:8080";
const DEV_CLAMAV_TOKEN = "dev-only-clamav-token-0123456789abcdef";

const csvList = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_ROLE: z.enum(["all", "api", "worker"]).default("all"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: z.string().min(1),
    SESSION_SECRET: z.string().min(32).optional(),
    JWT_SECRET: z.string().min(32).optional(),
    EMAIL_FROM: z.string().min(1).default("LOOP <no-reply@loop.local>"),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().default(1025),
    /**
     * SMTP security (ADR 0013). `starttls` = port 587, `tls` = implicit TLS on 465, `none` = local Mailpit only.
     * Defaults to `none` outside production and `starttls` in production, where `none` is refused.
     */
    SMTP_TLS: z.enum(["none", "starttls", "tls"]).optional(),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),
    /** Postmark server token. When set, email goes through Postmark (OQ4); SMTP stays the local Mailpit path. */
    POSTMARK_SERVER_TOKEN: z.string().min(1).optional(),
    /** Shared secret for the provider-neutral bounce/complaint webhook, POST /webhooks/email (HTTP Basic password). */
    EMAIL_WEBHOOK_SECRET: z.string().min(16).optional(),
    /** Shared secret for the Postmark bounce/complaint webhook (HTTP Basic auth password). */
    POSTMARK_WEBHOOK_SECRET: z.string().min(16).optional(),
    /** Push (Phase 11B): all four or none. The key is the .p8 from the Apple developer account; keep it a secret. */
    APNS_KEY_ID: z.string().min(1).optional(),
    APNS_TEAM_ID: z.string().min(1).optional(),
    APNS_PRIVATE_KEY: z.string().min(1).optional(),
    APNS_BUNDLE_ID: z.string().min(1).optional(),
    /** `sandbox` for development builds of the app, `production` for TestFlight and the App Store. */
    APNS_ENVIRONMENT: z.enum(["production", "sandbox"]).default("production"),
    /** Public origin of the site, used to build links in emails. */
    APP_BASE_URL: z.string().url().default("http://localhost:3000"),
    /** Phase 8: how long a one-touch confirm link stays valid. */
    CONFIRM_LINK_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(72),
    /** Phase 10: staff IP allow-list (exact IPs or IPv4 CIDRs, comma separated). Empty = unrestricted here (use the edge). */
    ADMIN_IP_ALLOWLIST: csvList,
    /** Browser origins allowed for cross-origin API calls (comma separated). Same-origin needs none. */
    CORS_ORIGINS: csvList,
    /** Number of reverse-proxy hops to trust for client IP (ALB/CloudFront). 0 = none. */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    /** Global per-IP request budget per minute (complements the OTP-specific limits). */
    RATE_LIMIT_IP_PER_MIN: z.coerce.number().int().min(1).default(300),
    /** Global per-account (authenticated contractor) request budget per minute. */
    RATE_LIMIT_ACCOUNT_PER_MIN: z.coerce.number().int().min(1).default(600),
    /** Global per-device (x-device-id header) request budget per minute. */
    RATE_LIMIT_DEVICE_PER_MIN: z.coerce.number().int().min(1).default(300),
    /**
     * Object storage contract (ADR 0012): any private S3-compatible bucket with SigV4 presigned URLs (GCS interop, MinIO,
     * R2, ...). Set S3_ENDPOINT for the provider; the S3 client's default endpoint is only right for AWS S3. Personal
     * data: UK region only, which is a deployment requirement, so S3_REGION must be set explicitly in production.
     */
    S3_ENDPOINT: z.string().min(1).optional(),
    S3_REGION: z.string().min(1).optional(),
    /**
     * Endpoint the BROWSER uses for presigned upload/download URLs, when it differs from the one the API uses (e.g. the
     * API reaches MinIO as http://minio:9000 on a private network, the browser as http://localhost:9000). Defaults to
     * S3_ENDPOINT. Only affects the host baked into presigned URLs.
     */
    S3_PUBLIC_ENDPOINT: z.string().url().optional(),
    S3_BUCKET: z.string().min(1).default("loop-cv"),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    S3_FORCE_PATH_STYLE: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    /**
     * Malware scanner contract (ADR 0012): `POST {CLAMAV_URL}/scan` with the file bytes returns
     * `{"verdict":"CLEAN"|"INFECTED"}`. Hosted anywhere that runs a container (reference image: infra/clamav-scanner).
     * Local dev defaults to the compose service; production must set both explicitly and use https.
     */
    CLAMAV_URL: z.string().url().optional(),
    /** Shared bearer secret the scanner checks on every request. */
    CLAMAV_AUTH_TOKEN: z.string().min(32).optional(),
    // TODO(spec): final CV limits are set by the business (OQ2); these are placeholders.
    CV_MAX_BYTES_ANON: z.coerce.number().int().min(1).default(5 * 1024 * 1024),
    CV_MAX_BYTES_AUTH: z.coerce.number().int().min(1).default(10 * 1024 * 1024),
    /** A stored CV is re-scanned this often, since signatures improve after upload (ADR 0012). */
    CV_RESCAN_INTERVAL_DAYS: z.coerce.number().int().min(1).default(7),
    CV_ORPHAN_TTL_HOURS: z.coerce.number().int().min(1).default(24),
    /** Presigned URL lifetime in seconds (upload and download). */
    CV_PRESIGN_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(300),
    /** Anonymous upload quotas: per IP per hour, and across all anonymous users per hour. */
    CV_ANON_UPLOADS_PER_IP_PER_HOUR: z.coerce.number().int().min(1).default(5),
    CV_ANON_UPLOADS_GLOBAL_PER_HOUR: z.coerce.number().int().min(1).default(500),
    // TODO(spec): extraction thresholds are placeholders until the LLM vendor and accuracy bar are set (OQ4).
    EXTRACTION_MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.5),
    /** Fewer readable characters than this means the "couldn't read this CV" fallback. */
    EXTRACTION_MIN_CHARS: z.coerce.number().int().min(1).default(200),
    /** Cap on CV text handed to the LLM provider (data minimisation). */
    EXTRACTION_MAX_TEXT_CHARS: z.coerce.number().int().min(1000).default(60000),
    // TODO(spec): the four text-extraction limits below are placeholders until OQ2 (upload limits) and OQ4 are settled.
    /** Hard cap on bytes read from storage for parsing; larger files fail as TOO_LARGE. */
    EXTRACTION_MAX_FILE_BYTES: z.coerce.number().int().min(1).default(10 * 1024 * 1024),
    /** PDF pages read for text; later pages are ignored, not an error. */
    EXTRACTION_MAX_PAGES: z.coerce.number().int().min(1).default(30),
    /** Wall-clock limit per file in the parser worker thread; exceeded means TIMEOUT. */
    EXTRACTION_TIMEOUT_MS: z.coerce.number().int().min(100).default(20000),
    /** Old-generation heap limit for the parser worker thread; exceeded means RESOURCE_LIMIT. */
    EXTRACTION_MAX_MEMORY_MB: z.coerce.number().int().min(32).default(256),
    // CV field extraction (Phase 4A.2, ADR 0014). mock is the default: nothing leaves the app until vertex is chosen.
    LLM_PROVIDER: z.enum(["mock", "vertex", "local_llm"]).default("mock"),
    /** local_llm (dev/test only): base URL of an OpenAI-compatible server such as Ollama, e.g. http://devdesktop:11434 */
    LOCAL_LLM_URL: z.string().url().optional(),
    LOCAL_LLM_MODEL: z.string().default("qwen2.5:7b-instruct"),
    /** Small models on CPU are slow, so the default is generous. */
    LOCAL_LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).default(120000),
    VERTEX_PROJECT: z.string().optional(),
    /** CV text must stay in the UK (CLAUDE.md, OQ4); enforced in production below. */
    VERTEX_LOCATION: z.string().default("europe-west2"),
    // TODO(spec): verified callable in europe-west2 on 2 Dec 2026 (gemini-2.5-flash is listed there but returns 404). Confirm the
    // model and pin an exact version once the accuracy target is settled.
    VERTEX_MODEL: z.string().default("gemini-3.5-flash"),
    /** One Vertex request. 45 s from the 4A.3 plan: a placeholder until real timings (the eval harness prints them) confirm it. */
    VERTEX_TIMEOUT_MS: z.coerce.number().int().min(1000).default(45000),
    /** Whole extraction (text, LLM and its one retry). After this the run ends as TIMED_OUT and the contractor can retry or continue manually. */
    // Unset: 90 s, or for local_llm its request timeout plus 30 s, so a slow local model is not reported as timed out.
    EXTRACTION_DEADLINE_MS: z.coerce.number().int().min(5000).optional(),
    /** Manual Retry presses allowed per uploaded CV. */
    EXTRACTION_MANUAL_RETRIES: z.coerce.number().int().min(0).default(3),
  })
  .superRefine((env, ctx) => {
    if (env.LLM_PROVIDER === "vertex" && !env.VERTEX_PROJECT)
      ctx.addIssue({ code: "custom", path: ["VERTEX_PROJECT"], message: "VERTEX_PROJECT is required when LLM_PROVIDER=vertex" });
    if (env.LLM_PROVIDER === "local_llm" && !env.LOCAL_LLM_URL)
      ctx.addIssue({ code: "custom", path: ["LOCAL_LLM_URL"], message: "LOCAL_LLM_URL is required when LLM_PROVIDER=local_llm" });
    if (env.NODE_ENV === "production" && env.LLM_PROVIDER === "local_llm")
      ctx.addIssue({ code: "custom", path: ["LLM_PROVIDER"], message: "LLM_PROVIDER=local_llm is for development and test only" });
    if (env.NODE_ENV === "production" && env.LLM_PROVIDER === "vertex" && env.VERTEX_LOCATION !== "europe-west2")
      ctx.addIssue({ code: "custom", path: ["VERTEX_LOCATION"], message: "VERTEX_LOCATION must be europe-west2 in production (UK residency)" });
    const apns = ["APNS_KEY_ID", "APNS_TEAM_ID", "APNS_PRIVATE_KEY", "APNS_BUNDLE_ID"] as const;
    if (apns.some((key) => env[key])) {
      for (const key of apns) if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: `${key} is required when push is configured` });
    }
    if (env.NODE_ENV !== "production") return;
    for (const key of ["SESSION_SECRET", "JWT_SECRET"] as const) {
      const value = env[key];
      if (!value) ctx.addIssue({ code: "custom", path: [key], message: `${key} is required in production` });
      else if (value === DEV_SECRET)
        ctx.addIssue({ code: "custom", path: [key], message: `${key} must not be the development secret` });
    }
    if (!env.SMTP_HOST && !env.POSTMARK_SERVER_TOKEN)
      ctx.addIssue({ code: "custom", path: ["POSTMARK_SERVER_TOKEN"], message: "POSTMARK_SERVER_TOKEN (or SMTP_HOST) is required in production" });
    // SMTP is the effective provider only when there is no Postmark token. Plain-text or unauthenticated SMTP would
    // expose sign-in codes and can only ever reach an open relay.
    if (env.SMTP_HOST && !env.POSTMARK_SERVER_TOKEN) {
      if (env.SMTP_TLS === "none")
        ctx.addIssue({ code: "custom", path: ["SMTP_TLS"], message: "SMTP_TLS must be starttls or tls in production" });
      for (const key of ["SMTP_USER", "SMTP_PASSWORD"] as const) {
        if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: `${key} is required for SMTP in production` });
      }
    }
    if (env.POSTMARK_SERVER_TOKEN && !env.POSTMARK_WEBHOOK_SECRET)
      ctx.addIssue({ code: "custom", path: ["POSTMARK_WEBHOOK_SECRET"], message: "POSTMARK_WEBHOOK_SECRET is required with POSTMARK_SERVER_TOKEN" });
    for (const key of ["S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const) {
      if (!env[key])
        ctx.addIssue({ code: "custom", path: [key], message: `${key} is required in production` });
    }
    // Fail closed: without these, production would silently scan against localhost and reject every CV.
    if (!env.CLAMAV_URL || !env.CLAMAV_URL.startsWith("https://"))
      ctx.addIssue({ code: "custom", path: ["CLAMAV_URL"], message: "CLAMAV_URL (https) is required in production" });
    if (!env.CLAMAV_AUTH_TOKEN)
      ctx.addIssue({ code: "custom", path: ["CLAMAV_AUTH_TOKEN"], message: "CLAMAV_AUTH_TOKEN is required in production" });
    for (const origin of env.CORS_ORIGINS) {
      if (origin === "*" || !/^https:\/\/[^/\s]+$/.test(origin))
        ctx.addIssue({
          code: "custom",
          path: ["CORS_ORIGINS"],
          message: "CORS_ORIGINS must be exact https origins (no wildcard, path or trailing slash) in production",
        });
    }
  })
  .transform((env) => ({
    ...env,
    EXTRACTION_DEADLINE_MS: env.EXTRACTION_DEADLINE_MS ?? (env.LLM_PROVIDER === "local_llm" ? env.LOCAL_LLM_TIMEOUT_MS + 30_000 : 90_000),
    SESSION_SECRET: env.SESSION_SECRET ?? DEV_SECRET,
    JWT_SECRET: env.JWT_SECRET ?? DEV_SECRET,
    SMTP_TLS: env.SMTP_TLS ?? (env.NODE_ENV === "production" ? ("starttls" as const) : ("none" as const)),
    // MinIO ignores the region; production has already been forced to set all three explicitly.
    S3_REGION: env.S3_REGION ?? "us-east-1",
    CLAMAV_URL: env.CLAMAV_URL ?? DEV_CLAMAV_URL,
    CLAMAV_AUTH_TOKEN: env.CLAMAV_AUTH_TOKEN ?? DEV_CLAMAV_TOKEN,
    production: env.NODE_ENV === "production",
  }));
export type Env = z.infer<typeof EnvSchema>;

export class ConfigError extends Error {
  constructor(readonly issues: string[]) {
    super(`Invalid configuration:\n${issues.map((i) => `  - ${i}`).join("\n")}`);
    this.name = "ConfigError";
  }
}

/**
 * Validates the environment and fails closed: throws ConfigError listing every problem by variable
 * name and rule only. Values are never echoed, so a bad secret cannot leak into boot logs.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    throw new ConfigError(result.error.issues.map((i) => `${i.path.join(".") || "(env)"}: ${i.message}`));
  }
  return result.data;
}
