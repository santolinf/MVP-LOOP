import { getRefreshTokenUrl } from "@loop/api-client";
import { AuthResultSchema } from "@loop/contracts";
import type { RefreshOutcome } from "../auth/session";

/**
 * Calls the refresh endpoint with plain fetch, not the configured client: that would attach the expired access
 * token, which the server's guard rejects before it looks at the refresh token.
 */
export async function requestRefresh(apiBaseUrl: string, installId: string, refreshToken: string): Promise<RefreshOutcome> {
  try {
    const res = await fetch(apiBaseUrl + getRefreshTokenUrl(), {
      method: "POST",
      credentials: "omit",
      headers: { "content-type": "application/json", "x-device-id": installId },
      body: JSON.stringify({ refreshToken }),
    });
    if (res.status === 401) return { kind: "rejected" };
    if (!res.ok) return { kind: "unavailable" };
    const body = AuthResultSchema.safeParse(await res.json());
    if (!body.success || !body.data.accessToken || !body.data.refreshToken) return { kind: "unavailable" };
    return { kind: "ok", tokens: { accessToken: body.data.accessToken, refreshToken: body.data.refreshToken } };
  } catch {
    return { kind: "unavailable" };
  }
}
