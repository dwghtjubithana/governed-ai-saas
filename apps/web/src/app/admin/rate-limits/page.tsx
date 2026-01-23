"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { SkeletonCard } from "@/components/ui/Skeleton";
import {
  getRateLimitStats,
  resetRateLimitProvider,
  RateLimitStats,
  ProviderUsageStats,
  ProviderName,
} from "@/lib/admin-api";

export default function AdminRateLimitsPage() {
  const { token, isAdmin, isLoading: authLoading } = useAuth();
  const router = useRouter();

  const [stats, setStats] = useState<RateLimitStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resetting, setResetting] = useState<ProviderName | null>(null);

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.push("/dashboard");
      return;
    }
  }, [authLoading, isAdmin, router]);

  const loadData = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const data = await getRateLimitStats(token);
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load rate limit stats");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token && isAdmin) {
      loadData();
      // Auto-refresh every 30 seconds
      const interval = setInterval(loadData, 30000);
      return () => clearInterval(interval);
    }
  }, [token, isAdmin, loadData]);

  const handleReset = async (provider: ProviderName) => {
    if (!token) return;
    setResetting(provider);
    try {
      await resetRateLimitProvider(token, provider);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to reset ${provider}`);
    } finally {
      setResetting(null);
    }
  };

  const getStatusColor = (provider: ProviderUsageStats) => {
    if (!provider.available) return "error";
    if (provider.rateLimitedUntil && provider.rateLimitedUntil > Date.now()) return "warning";
    if (provider.consecutiveErrors > 0) return "warning";
    return "success";
  };

  const getStatusLabel = (provider: ProviderUsageStats) => {
    if (!provider.available) return "Unavailable";
    if (provider.rateLimitedUntil && provider.rateLimitedUntil > Date.now()) {
      const remaining = Math.ceil((provider.rateLimitedUntil - Date.now()) / 1000);
      return `Rate Limited (${remaining}s)`;
    }
    if (provider.consecutiveErrors > 0) return `${provider.consecutiveErrors} Errors`;
    return "Available";
  };

  const getTokensPercent = (provider: ProviderUsageStats) => {
    const total = provider.tokensUsed + provider.tokensRemaining;
    if (total === 0) return 0;
    return Math.round((provider.tokensUsed / total) * 100);
  };

  const getRequestsPercent = (provider: ProviderUsageStats) => {
    const total = provider.requestsUsed + provider.requestsRemaining;
    if (total === 0) return 0;
    return Math.round((provider.requestsUsed / total) * 100);
  };

  if (authLoading || (!isAdmin && !authLoading)) {
    return (
      <AppLayout>
        <div className="p-6">
          <SkeletonCard />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <PageHeader
        title="Rate Limits"
        description="Monitor and manage LLM provider rate limits"
        action={
          <Button variant="secondary" onClick={loadData} disabled={loading}>
            <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Refresh
          </Button>
        }
      />

      <div className="p-6 space-y-6">
        {error && (
          <div className="p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/30 text-[var(--accent-error)]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : stats ? (
          <>
            {/* Last Updated */}
            <div className="text-sm text-[var(--text-tertiary)]">
              Last updated: {new Date(stats.timestamp).toLocaleTimeString()}
            </div>

            {/* Provider Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {stats.providers.map((provider) => (
                <Card key={provider.provider} className="p-6">
                  {/* Header */}
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                        provider.provider === "anthropic"
                          ? "bg-[#D4A574]/20"
                          : "bg-[#10A37F]/20"
                      }`}>
                        {provider.provider === "anthropic" ? (
                          <span className="text-lg font-bold text-[#D4A574]">A</span>
                        ) : (
                          <span className="text-lg font-bold text-[#10A37F]">O</span>
                        )}
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold text-[var(--text-primary)] capitalize">
                          {provider.provider}
                        </h3>
                        <Badge
                          variant={getStatusColor(provider) as "success" | "warning" | "error"}
                          size="sm"
                        >
                          {getStatusLabel(provider)}
                        </Badge>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleReset(provider.provider)}
                      disabled={resetting === provider.provider}
                    >
                      {resetting === provider.provider ? "Resetting..." : "Reset"}
                    </Button>
                  </div>

                  {/* Token Usage */}
                  <div className="mb-4">
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-[var(--text-secondary)]">Tokens (per minute)</span>
                      <span className="text-[var(--text-primary)]">
                        {provider.tokensUsed.toLocaleString()} / {(provider.tokensUsed + provider.tokensRemaining).toLocaleString()}
                      </span>
                    </div>
                    <div className="h-2 bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          getTokensPercent(provider) > 80
                            ? "bg-[var(--accent-error)]"
                            : getTokensPercent(provider) > 50
                              ? "bg-[var(--accent-warning)]"
                              : "bg-[var(--accent-success)]"
                        }`}
                        style={{ width: `${getTokensPercent(provider)}%` }}
                      />
                    </div>
                    <div className="text-xs text-[var(--text-tertiary)] mt-1">
                      {provider.tokensRemaining.toLocaleString()} remaining
                    </div>
                  </div>

                  {/* Request Usage */}
                  <div className="mb-4">
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-[var(--text-secondary)]">Requests (per minute)</span>
                      <span className="text-[var(--text-primary)]">
                        {provider.requestsUsed} / {provider.requestsUsed + provider.requestsRemaining}
                      </span>
                    </div>
                    <div className="h-2 bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          getRequestsPercent(provider) > 80
                            ? "bg-[var(--accent-error)]"
                            : getRequestsPercent(provider) > 50
                              ? "bg-[var(--accent-warning)]"
                              : "bg-[var(--accent-success)]"
                        }`}
                        style={{ width: `${getRequestsPercent(provider)}%` }}
                      />
                    </div>
                    <div className="text-xs text-[var(--text-tertiary)] mt-1">
                      {provider.requestsRemaining} remaining
                    </div>
                  </div>

                  {/* Error Info */}
                  {provider.consecutiveErrors > 0 && (
                    <div className="p-3 rounded-lg bg-[var(--accent-warning)]/10 border border-[var(--accent-warning)]/30">
                      <div className="flex items-center gap-2 text-sm text-[var(--accent-warning)]">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                        </svg>
                        {provider.consecutiveErrors} consecutive error{provider.consecutiveErrors > 1 ? "s" : ""}
                      </div>
                    </div>
                  )}

                  {/* Rate Limited Info */}
                  {provider.rateLimitedUntil && provider.rateLimitedUntil > Date.now() && (
                    <div className="mt-3 p-3 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/30">
                      <div className="flex items-center gap-2 text-sm text-[var(--accent-error)]">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        Rate limited until {new Date(provider.rateLimitedUntil).toLocaleTimeString()}
                      </div>
                    </div>
                  )}
                </Card>
              ))}
            </div>

            {/* Info Card */}
            <Card className="p-6">
              <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
                Rate Limit Information
              </h3>
              <div className="space-y-4 text-sm text-[var(--text-secondary)]">
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-[var(--accent-primary)]/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <span className="text-xs text-[var(--accent-primary)]">1</span>
                  </div>
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">Automatic Failover</p>
                    <p>When one provider hits rate limits, the system automatically switches to the alternate provider.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-[var(--accent-primary)]/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <span className="text-xs text-[var(--accent-primary)]">2</span>
                  </div>
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">Exponential Backoff</p>
                    <p>After errors, the system waits progressively longer before retrying (1s, 2s, 4s, up to 60s max).</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-[var(--accent-primary)]/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <span className="text-xs text-[var(--accent-primary)]">3</span>
                  </div>
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">Sliding Window</p>
                    <p>Usage is tracked in 60-second windows. Limits reset automatically as the window advances.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-[var(--accent-primary)]/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <span className="text-xs text-[var(--accent-primary)]">4</span>
                  </div>
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">Reset Button</p>
                    <p>Use the Reset button to manually clear a provider&apos;s error state and usage counters.</p>
                  </div>
                </div>
              </div>
            </Card>
          </>
        ) : (
          <div className="text-center py-12 text-[var(--text-tertiary)]">
            No rate limit data available
          </div>
        )}
      </div>
    </AppLayout>
  );
}
