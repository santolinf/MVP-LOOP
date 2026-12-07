import { configureApiClient } from "@loop/api-client";
import type { Session } from "../auth/session";
import type { TokenStore } from "../auth/token-store";

export function configureApi(apiBaseUrl: string, session: Session, store: TokenStore): void {
  configureApiClient({
    baseUrl: apiBaseUrl,
    credentials: "omit",
    async getHeaders() {
      const headers: Record<string, string> = { "x-device-id": await store.getInstallId() };
      const token = session.getAccessToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      return headers;
    },
    onUnauthorized: () => session.refresh(),
  });
}
