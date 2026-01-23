import { apiBaseUrl } from "./api";

export type Tokens = {
  accessToken: string;
  refreshToken: string;
};

const ACCESS_KEY = "governed.accessToken";
const REFRESH_KEY = "governed.refreshToken";
const AUTH_EVENT = "governed.auth_change";

// Track if a refresh is in progress to prevent multiple simultaneous refreshes
let refreshPromise: Promise<Tokens | null> | null = null;

export function getTokens(): Tokens | null {
  if (typeof window === "undefined") {
    return null;
  }
  const accessToken = window.localStorage.getItem(ACCESS_KEY);
  const refreshToken = window.localStorage.getItem(REFRESH_KEY);
  if (!accessToken || !refreshToken) {
    return null;
  }
  return { accessToken, refreshToken };
}

export function setTokens(tokens: Tokens) {
  window.localStorage.setItem(ACCESS_KEY, tokens.accessToken);
  window.localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  // Dispatch custom event to notify other components/tabs
  window.dispatchEvent(new CustomEvent(AUTH_EVENT, { detail: { type: "login" } }));
}

export function clearTokens() {
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
  // Dispatch custom event to notify other components/tabs
  window.dispatchEvent(new CustomEvent(AUTH_EVENT, { detail: { type: "logout" } }));
}

/**
 * Refresh access token using refresh token
 * Returns new tokens or null if refresh failed
 */
export async function refreshAccessToken(): Promise<Tokens | null> {
  // If refresh already in progress, wait for it
  if (refreshPromise) {
    return refreshPromise;
  }

  const tokens = getTokens();
  if (!tokens?.refreshToken) {
    return null;
  }

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${apiBaseUrl}/api/v1/auth/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });

      if (!response.ok) {
        clearTokens();
        return null;
      }

      const data = await response.json();
      const newTokens: Tokens = {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
      };
      setTokens(newTokens);
      return newTokens;
    } catch {
      clearTokens();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/**
 * Subscribe to auth change events (login/logout)
 * Useful for syncing auth state across tabs
 */
export function onAuthChange(callback: (type: "login" | "logout") => void): () => void {
  const handler = (event: Event) => {
    const customEvent = event as CustomEvent<{ type: "login" | "logout" }>;
    callback(customEvent.detail.type);
  };

  window.addEventListener(AUTH_EVENT, handler);

  // Also listen to storage events for cross-tab sync
  const storageHandler = (event: StorageEvent) => {
    if (event.key === ACCESS_KEY) {
      callback(event.newValue ? "login" : "logout");
    }
  };
  window.addEventListener("storage", storageHandler);

  return () => {
    window.removeEventListener(AUTH_EVENT, handler);
    window.removeEventListener("storage", storageHandler);
  };
}
