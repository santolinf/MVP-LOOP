import type { TokenStore } from "./token-store";

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

/** `rejected` means the server refused the token; `unavailable` means we could not ask (offline, 5xx, 429). */
export type RefreshOutcome = { kind: "ok"; tokens: Tokens } | { kind: "rejected" } | { kind: "unavailable" };

export type SessionStatus = "loading" | "signedOut" | "signedIn" | "unreachable";

export interface SessionDeps {
  store: TokenStore;
  requestRefresh(refreshToken: string): Promise<RefreshOutcome>;
  requestLogout(): Promise<void>;
  /** Drop anything cached for the signed-in person. */
  onSignedOut(): void;
}

export function createSession(deps: SessionDeps) {
  let status: SessionStatus = "loading";
  let accessToken: string | null = null;
  let inFlight: Promise<boolean> | null = null;
  /** Bumped on every sign-in and sign-out, so a slow refresh cannot bring back an ended session. */
  let generation = 0;
  const listeners = new Set<() => void>();

  const setStatus = (next: SessionStatus) => {
    status = next;
    listeners.forEach((l) => l());
  };

  async function end(): Promise<void> {
    generation++;
    accessToken = null;
    try {
      await deps.store.clear();
    } finally {
      deps.onSignedOut();
      setStatus("signedOut");
    }
  }

  async function rotate(): Promise<boolean> {
    const started = generation;
    const current = await deps.store.getRefreshToken();
    if (!current) {
      await end();
      return false;
    }
    const outcome = await deps.requestRefresh(current);
    if (started !== generation) return false;
    if (outcome.kind === "rejected") {
      await end();
      return false;
    }
    if (outcome.kind === "unavailable") return false;
    await deps.store.setRefreshToken(outcome.tokens.refreshToken);
    accessToken = outcome.tokens.accessToken;
    return true;
  }

  /**
   * Single-flight: refresh tokens are single use and the server revokes the session on reuse (D4), so
   * concurrent callers must share one request.
   */
  function refresh(): Promise<boolean> {
    inFlight ??= rotate().finally(() => {
      inFlight = null;
    });
    return inFlight;
  }

  return {
    getStatus: () => status,
    getAccessToken: () => accessToken,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    refresh,

    /** On launch: signed in only once a fresh access token is in hand. */
    async restore(): Promise<void> {
      setStatus("loading");
      try {
        if (!(await deps.store.getRefreshToken())) return setStatus("signedOut");
        if (await refresh()) return setStatus("signedIn");
        // Still holding a token means we could not ask; a rejected one has already signed us out.
        if (await deps.store.getRefreshToken()) setStatus("unreachable");
      } catch {
        setStatus("unreachable");
      }
    },

    async signIn(tokens: Tokens): Promise<void> {
      generation++;
      await deps.store.setRefreshToken(tokens.refreshToken);
      accessToken = tokens.accessToken;
      setStatus("signedIn");
    },

    /** Signs out here even if the server cannot be reached. */
    async signOut(): Promise<void> {
      try {
        // Logout is never retried on a 401, so get a live access token first for the server to revoke with.
        if (await refresh()) await deps.requestLogout();
      } catch {
        // Local sign-out still happens below.
      }
      await end();
    },
  };
}

export type Session = ReturnType<typeof createSession>;
