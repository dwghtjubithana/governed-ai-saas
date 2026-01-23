import { getTokens, refreshAccessToken, clearTokens } from "./auth";

export const apiBaseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3000";

export type ApiError = {
  statusCode: number;
  message: string;
};

export type ApiFetchOptions = RequestInit & {
  token?: string;
  skipAuth?: boolean; // Skip auto-adding token from storage
  skipRefresh?: boolean; // Skip auto-refresh on 401
};

/**
 * Make an API request with automatic token handling and refresh
 * - Automatically adds Authorization header from stored token if not provided
 * - Automatically refreshes token and retries on 401 Unauthorized
 */
export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const { token, skipAuth, skipRefresh, ...rest } = options;

  // Get token from storage if not provided and not skipping auth
  let authToken = token;
  if (!authToken && !skipAuth) {
    const tokens = getTokens();
    authToken = tokens?.accessToken;
  }

  const makeRequest = async (accessToken?: string) => {
    return fetch(`${apiBaseUrl}${path}`, {
      ...rest,
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(rest.headers ?? {}),
      },
    });
  };

  let response = await makeRequest(authToken);

  // If 401 Unauthorized and we have a token, try to refresh
  if (response.status === 401 && authToken && !skipRefresh) {
    const newTokens = await refreshAccessToken();

    if (newTokens) {
      // Retry with new token
      response = await makeRequest(newTokens.accessToken);
    } else {
      // Refresh failed, clear tokens and throw
      clearTokens();
      throw new Error("Session expired. Please log in again.");
    }
  }

  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as ApiError | null;
    throw new Error(error?.message ?? "Request failed");
  }

  return (await response.json()) as T;
}

/**
 * Make an authenticated API request
 * Throws if not authenticated
 */
export async function authFetch<T>(
  path: string,
  options: Omit<ApiFetchOptions, "skipAuth"> = {},
): Promise<T> {
  const tokens = getTokens();
  if (!tokens?.accessToken) {
    throw new Error("Not authenticated");
  }
  return apiFetch<T>(path, { ...options, token: tokens.accessToken });
}
