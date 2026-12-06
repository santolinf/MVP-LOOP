import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureApiClient, customFetch } from "../fetcher.js";

const fetchMock = vi.fn();

const json = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const call = (n: number) => {
  const [url, init] = fetchMock.mock.calls[n] as [string, RequestInit];
  return { url, init, headers: new Headers(init.headers) };
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  configureApiClient(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  configureApiClient(null);
});

describe("customFetch, unconfigured (web and admin)", () => {
  const withCookies = (cookie: string, pathname = "/") => {
    vi.stubGlobal("document", { cookie });
    vi.stubGlobal("location", { pathname });
  };

  it("sends relative URLs with cookies included and no extra headers", async () => {
    withCookies("csrf=abc");
    fetchMock.mockResolvedValue(json(200, { ok: true }));
    const res = await customFetch<{ data: unknown; status: number }>("/api/v1/me", { method: "GET" });
    expect(call(0).url).toBe("/api/v1/me");
    expect(call(0).init.credentials).toBe("include");
    expect(call(0).headers.has("x-csrf-token")).toBe(false);
    expect(res).toMatchObject({ data: { ok: true }, status: 200 });
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])("adds the CSRF header on %s", async (method) => {
    withCookies("a=1; csrf=abc");
    fetchMock.mockResolvedValue(json(200));
    await customFetch("/api/v1/me/x", { method });
    expect(call(0).headers.get("x-csrf-token")).toBe("abc");
    expect(call(0).init.credentials).toBe("include");
  });

  it("uses the staff CSRF cookie under /admin", async () => {
    withCookies("csrf=user; staff_csrf=staff", "/admin/contractors");
    fetchMock.mockResolvedValue(json(200));
    await customFetch("/api/v1/admin/x", { method: "POST" });
    expect(call(0).headers.get("x-csrf-token")).toBe("staff");
  });

  it("does not retry a 401 and keeps the problem shape", async () => {
    withCookies("");
    fetchMock.mockResolvedValue(json(401, { title: "Unauthorized", detail: "Sign in required" }));
    await expect(customFetch("/api/v1/me")).rejects.toEqual({ status: 401, title: "Unauthorized", detail: "Sign in required" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("surfaces non-JSON and empty replies as readable problems", async () => {
    withCookies("");
    fetchMock.mockResolvedValueOnce(new Response("<html>proxy</html>", { status: 200 }));
    await expect(customFetch("/api/v1/me")).rejects.toMatchObject({ title: "Unexpected response", status: 200 });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 502, statusText: "Bad Gateway" }));
    await expect(customFetch("/api/v1/me")).rejects.toEqual({ title: "Bad Gateway", status: 502 });
  });
});

describe("customFetch, configured (app)", () => {
  const configure = (extra: Parameters<typeof configureApiClient>[0] = {}) => {
    const getHeaders = vi.fn(async () => ({ Authorization: "Bearer t1", "x-device-id": "install-1" }));
    configureApiClient({ baseUrl: "https://api.example.test", credentials: "omit", getHeaders, ...extra });
    return getHeaders;
  };

  it("prefixes the base URL, omits credentials and adds the headers", async () => {
    configure();
    fetchMock.mockResolvedValue(json(200));
    await customFetch("/api/v1/me", { method: "GET" });
    expect(call(0).url).toBe("https://api.example.test/api/v1/me");
    expect(call(0).init.credentials).toBe("omit");
    expect(call(0).headers.get("authorization")).toBe("Bearer t1");
    expect(call(0).headers.get("x-device-id")).toBe("install-1");
  });

  it("never adds a CSRF header, even if a cookie jar exists", async () => {
    vi.stubGlobal("document", { cookie: "csrf=abc" });
    configure();
    fetchMock.mockResolvedValue(json(200));
    await customFetch("/api/v1/me/device", { method: "PUT" });
    expect(call(0).headers.has("x-csrf-token")).toBe(false);
  });

  it("keeps the caller's own headers", async () => {
    configure();
    fetchMock.mockResolvedValue(json(200));
    await customFetch("/api/v1/me", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": "k1" } });
    expect(call(0).headers.get("content-type")).toBe("application/json");
    expect(call(0).headers.get("idempotency-key")).toBe("k1");
  });

  it("on 401 refreshes once and retries once with fresh headers", async () => {
    let token = "t1";
    const getHeaders = vi.fn(async () => ({ Authorization: `Bearer ${token}` }));
    const onUnauthorized = vi.fn(async () => {
      token = "t2";
      return true;
    });
    configureApiClient({ baseUrl: "https://api.example.test", credentials: "omit", getHeaders, onUnauthorized });
    fetchMock.mockResolvedValueOnce(json(401, { title: "Unauthorized" })).mockResolvedValueOnce(json(200, { name: "A" }));
    const res = await customFetch<{ data: unknown }>("/api/v1/me", { method: "GET" });
    expect(res.data).toEqual({ name: "A" });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(call(0).headers.get("authorization")).toBe("Bearer t1");
    expect(call(1).headers.get("authorization")).toBe("Bearer t2");
  });

  it("does not loop: a second 401 after the retry is returned as the error", async () => {
    const onUnauthorized = vi.fn(async () => true);
    configure({ onUnauthorized });
    fetchMock.mockResolvedValue(json(401, { title: "Unauthorized" }));
    await expect(customFetch("/api/v1/me")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("does not retry when the refresh fails", async () => {
    const onUnauthorized = vi.fn(async () => false);
    configure({ onUnauthorized });
    fetchMock.mockResolvedValue(json(401, { title: "Unauthorized" }));
    await expect(customFetch("/api/v1/me")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    "/api/v1/auth/otp/verify",
    "/api/v1/auth/token/refresh",
    "/api/v1/auth/logout",
    "/api/v1/auth/logout-all",
  ])("never retries or refreshes for %s", async (path) => {
    const onUnauthorized = vi.fn(async () => true);
    configure({ onUnauthorized });
    fetchMock.mockResolvedValue(json(401, { title: "Unauthorized" }));
    await expect(customFetch(path, { method: "POST" })).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not call onUnauthorized for other errors", async () => {
    const onUnauthorized = vi.fn(async () => true);
    configure({ onUnauthorized });
    fetchMock.mockResolvedValue(json(403, { title: "Forbidden" }));
    await expect(customFetch("/api/v1/me")).rejects.toMatchObject({ status: 403 });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("passing null restores the browser defaults", async () => {
    configure();
    configureApiClient(null);
    fetchMock.mockResolvedValue(json(200));
    await customFetch("/api/v1/me");
    expect(call(0).url).toBe("/api/v1/me");
    expect(call(0).init.credentials).toBe("include");
  });
});
