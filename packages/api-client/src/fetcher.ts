function csrfToken(): string | undefined {
  if (typeof document === "undefined") return undefined;
  // The admin portal (served under /admin) is a separate realm with its own readable CSRF cookie.
  const name = typeof location !== "undefined" && location.pathname.startsWith("/admin") ? "staff_csrf" : "csrf";
  return document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]+)`))?.[1];
}

/**
 * Optional transport settings for clients that are not a same-origin browser (the app). Unset, the web and admin
 * behaviour is unchanged: relative URLs, `credentials: "include"` and the CSRF header.
 */
export interface ApiClientOptions {
  /** Absolute API origin (no trailing slash), prefixed to the generated paths. */
  baseUrl?: string;
  /** Fetch credentials mode. The app uses `"omit"`: it authenticates with a bearer token, not cookies. */
  credentials?: RequestCredentials;
  /** Extra headers per request, e.g. `Authorization` and `x-device-id`. Read fresh on every attempt. */
  getHeaders?: () => Record<string, string> | Promise<Record<string, string>>;
  /** Called once after a 401: refresh the token and resolve `true` if the request should be retried once. */
  onUnauthorized?: () => Promise<boolean>;
}

let options: ApiClientOptions | null = null;

/** Configures the shared transport. Call once at start-up; pass `null` to restore the browser defaults. */
export function configureApiClient(next: ApiClientOptions | null): void {
  options = next;
}

/** Sign-in and token endpoints never trigger a refresh-and-retry: a 401 there is the answer, not a stale token. */
const isAuthEndpoint = (url: string): boolean => url.includes("/auth/");

async function send(url: string, init: RequestInit, method: string, opts: ApiClientOptions | null): Promise<Response> {
  const headers = new Headers(init.headers);
  if (opts) {
    // Bearer clients carry no cookie, so there is no CSRF token to add.
    const extra = opts.getHeaders ? await opts.getHeaders() : {};
    for (const [k, v] of Object.entries(extra)) headers.set(k, v);
    return fetch((opts.baseUrl ?? "") + url, { ...init, headers, credentials: opts.credentials ?? "include" });
  }
  const csrf = csrfToken();
  if (csrf && method !== "GET" && method !== "HEAD") headers.set("x-csrf-token", csrf);
  return fetch(url, { ...init, headers, credentials: "include" });
}

/** Orval mutator: same-origin cookie auth plus CSRF header on mutating requests (or the configured transport). */
export async function customFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const opts = options;
  let res = await send(url, init, method, opts);
  if (res.status === 401 && opts?.onUnauthorized && !isAuthEndpoint(url) && (await opts.onUnauthorized())) {
    res = await send(url, init, method, opts);
  }
  // Read as text first: an empty or non-JSON body (proxy page, 304, truncated reply) must surface as a readable
  // problem with the HTTP status, not as an opaque SyntaxError that the UI can only show as "Something went wrong".
  const text = res.status === 204 ? "" : await res.text();
  let body: unknown;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      if (res.ok) throw { title: "Unexpected response", status: res.status, detail: `The server returned a non-JSON reply (HTTP ${res.status}).` };
    }
  }
  if (!res.ok) throw body && typeof body === "object" ? { status: res.status, ...(body as object) } : { title: res.statusText || "Request failed", status: res.status };
  if (res.status !== 204 && body === undefined) throw { title: "Empty response", status: res.status, detail: `The server returned no data (HTTP ${res.status}).` };
  return { data: body, status: res.status, headers: res.headers } as T;
}
