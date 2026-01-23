"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import { getTokens, setTokens, clearTokens, refreshAccessToken, onAuthChange } from "@/lib/auth";
import { apiFetch } from "@/lib/api";

type UserRole = "user" | "admin" | "super_admin";

interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string) => Promise<void>;
  logout: () => void;
  token: string | null;
  refreshAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Pages that don't require authentication
const PUBLIC_PATHS = ["/", "/login"];

// Refresh token 2 minutes before expiry (JWT expires in 15m, so refresh at 13m)
const TOKEN_REFRESH_INTERVAL = 13 * 60 * 1000; // 13 minutes

// Minimum time between refreshes to avoid excessive API calls
const MIN_REFRESH_INTERVAL = 60 * 1000; // 1 minute

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const refreshIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const lastRefreshRef = useRef<number>(0);

  // Check if current page requires auth
  const requiresAuth = !PUBLIC_PATHS.includes(pathname);

  // Fetch current user
  const fetchUser = useCallback(async (accessToken: string) => {
    try {
      const userData = await apiFetch<User>("/api/v1/auth/me", {
        token: accessToken,
        skipRefresh: true, // Avoid infinite loop during initial fetch
      });
      setUser(userData);
      setToken(accessToken);
      return true;
    } catch {
      // Token invalid, clear it
      clearTokens();
      setUser(null);
      setToken(null);
      return false;
    }
  }, []);

  // Refresh authentication (get new tokens and re-fetch user)
  const refreshAuth = useCallback(async () => {
    const now = Date.now();
    // Avoid refreshing too frequently
    if (now - lastRefreshRef.current < MIN_REFRESH_INTERVAL) {
      return;
    }

    const newTokens = await refreshAccessToken();
    if (newTokens) {
      lastRefreshRef.current = now;
      await fetchUser(newTokens.accessToken);
    } else {
      setUser(null);
      setToken(null);
    }
  }, [fetchUser]);

  // Start token refresh polling
  const startRefreshPolling = useCallback(() => {
    // Clear any existing interval
    if (refreshIntervalRef.current) {
      clearInterval(refreshIntervalRef.current);
    }

    // Set up new interval
    refreshIntervalRef.current = setInterval(async () => {
      const tokens = getTokens();
      if (tokens?.refreshToken) {
        console.log("[Auth] Proactively refreshing token...");
        const newTokens = await refreshAccessToken();
        if (newTokens) {
          lastRefreshRef.current = Date.now();
          setToken(newTokens.accessToken);
          console.log("[Auth] Token refreshed successfully");
        } else {
          console.log("[Auth] Token refresh failed, clearing session");
          setUser(null);
          setToken(null);
        }
      }
    }, TOKEN_REFRESH_INTERVAL);
  }, []);

  // Stop token refresh polling
  const stopRefreshPolling = useCallback(() => {
    if (refreshIntervalRef.current) {
      clearInterval(refreshIntervalRef.current);
      refreshIntervalRef.current = null;
    }
  }, []);

  // Initialize auth state
  useEffect(() => {
    const initAuth = async () => {
      const tokens = getTokens();

      if (tokens?.accessToken) {
        const valid = await fetchUser(tokens.accessToken);
        if (valid) {
          startRefreshPolling();
        } else if (requiresAuth) {
          router.push("/login");
        }
      } else if (requiresAuth) {
        router.push("/login");
      }

      setIsLoading(false);
    };

    initAuth();

    // Cleanup on unmount
    return () => {
      stopRefreshPolling();
    };
  }, [fetchUser, requiresAuth, router, startRefreshPolling, stopRefreshPolling]);

  // Listen for auth changes from other tabs/components
  useEffect(() => {
    const unsubscribe = onAuthChange(async (type) => {
      console.log("[Auth] Auth change detected:", type);
      if (type === "login") {
        const tokens = getTokens();
        if (tokens?.accessToken) {
          await fetchUser(tokens.accessToken);
          startRefreshPolling();
        }
      } else {
        setUser(null);
        setToken(null);
        stopRefreshPolling();
        if (requiresAuth) {
          router.push("/login");
        }
      }
    });

    return unsubscribe;
  }, [fetchUser, requiresAuth, router, startRefreshPolling, stopRefreshPolling]);

  // Redirect to login when accessing protected route without auth
  useEffect(() => {
    if (!isLoading && !user && requiresAuth) {
      router.push("/login");
    }
  }, [isLoading, user, requiresAuth, router]);

  // Refresh token when tab becomes visible (handles browser throttling inactive tabs)
  useEffect(() => {
    const handleVisibilityChange = async () => {
      if (document.visibilityState === "visible" && user) {
        const tokens = getTokens();
        if (tokens?.refreshToken) {
          // Check if we haven't refreshed recently
          const timeSinceLastRefresh = Date.now() - lastRefreshRef.current;
          if (timeSinceLastRefresh > MIN_REFRESH_INTERVAL) {
            console.log("[Auth] Tab visible, checking token freshness...");
            const newTokens = await refreshAccessToken();
            if (newTokens) {
              lastRefreshRef.current = Date.now();
              setToken(newTokens.accessToken);
              console.log("[Auth] Token refreshed after visibility change");
            }
          }
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [user]);

  const login = async (email: string, password: string) => {
    const response = await apiFetch<{
      accessToken: string;
      refreshToken: string;
      user: User;
    }>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
      skipAuth: true,
    });

    setTokens({
      accessToken: response.accessToken,
      refreshToken: response.refreshToken,
    });
    setUser(response.user);
    setToken(response.accessToken);
    startRefreshPolling();

    // Redirect admins to admin dashboard, regular users to user dashboard
    const userIsAdmin = response.user.role === "admin" || response.user.role === "super_admin";
    router.push(userIsAdmin ? "/admin" : "/dashboard");
  };

  const register = async (email: string, password: string, name: string) => {
    const response = await apiFetch<{
      accessToken: string;
      refreshToken: string;
      user: User;
    }>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, name }),
      skipAuth: true,
    });

    setTokens({
      accessToken: response.accessToken,
      refreshToken: response.refreshToken,
    });
    setUser(response.user);
    setToken(response.accessToken);
    startRefreshPolling();
    router.push("/dashboard");
  };

  const logout = () => {
    stopRefreshPolling();
    clearTokens();
    setUser(null);
    setToken(null);
    router.push("/login");
  };

  const isAdmin = user?.role === "admin" || user?.role === "super_admin";
  const isSuperAdmin = user?.role === "super_admin";

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        isAdmin,
        isSuperAdmin,
        login,
        register,
        logout,
        token,
        refreshAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

// HOC for protected pages
export function withAuth<P extends object>(Component: React.ComponentType<P>) {
  return function ProtectedRoute(props: P) {
    const { isLoading, isAuthenticated } = useAuth();
    const router = useRouter();

    useEffect(() => {
      if (!isLoading && !isAuthenticated) {
        router.push("/login");
      }
    }, [isLoading, isAuthenticated, router]);

    if (isLoading) {
      return (
        <div className="min-h-screen flex items-center justify-center">
          <div className="flex flex-col items-center gap-4">
            <div className="w-10 h-10 border-3 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
            <p className="text-[var(--text-secondary)] text-sm">Loading...</p>
          </div>
        </div>
      );
    }

    if (!isAuthenticated) {
      return null;
    }

    return <Component {...props} />;
  };
}
