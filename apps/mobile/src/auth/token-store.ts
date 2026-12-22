const REFRESH_KEY = "loop.refreshToken";
const INSTALL_KEY = "loop.installId";

/** The parts of expo-secure-store used here, injected so the store can be tested without a device. */
export interface SecureStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export interface TokenStore {
  getRefreshToken(): Promise<string | null>;
  setRefreshToken(token: string): Promise<void>;
  /** Removes the credentials. The install id stays: it identifies the install, not the person. */
  clear(): Promise<void>;
  getInstallId(): Promise<string>;
}

/** Only the refresh token and a random install id are persisted; the access token never touches disk. */
export function createTokenStore(storage: SecureStorage, randomUUID: () => string): TokenStore {
  let installId: Promise<string> | null = null;
  return {
    getRefreshToken: () => storage.getItemAsync(REFRESH_KEY),
    setRefreshToken: (token) => storage.setItemAsync(REFRESH_KEY, token),
    clear: () => storage.deleteItemAsync(REFRESH_KEY),
    getInstallId() {
      installId ??= (async () => {
        const existing = await storage.getItemAsync(INSTALL_KEY);
        if (existing) return existing;
        const created = randomUUID();
        await storage.setItemAsync(INSTALL_KEY, created);
        return created;
      })().catch((e: unknown) => {
        installId = null;
        throw e;
      });
      return installId;
    },
  };
}
