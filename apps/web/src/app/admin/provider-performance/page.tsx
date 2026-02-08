"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SkeletonCard } from "@/components/ui/Skeleton";
import {
  getProviderPerformance,
  ProviderPerformanceResponse,
  ProviderPerformanceStats,
  AgentProviderStats,
} from "@/lib/admin-api";

const PROVIDER_INFO: Record<string, { name: string; color: string }> = {
  anthropic: { name: "Anthropic (Claude)", color: "bg-orange-500" },
  openai: { name: "OpenAI (GPT)", color: "bg-green-500" },
  gemini: { name: "Google (Gemini)", color: "bg-blue-500" },
};

const DAYS_OPTIONS = [
  { value: 1, label: "Last 24 hours" },
  { value: 7, label: "Last 7 days" },
  { value: 30, label: "Last 30 days" },
  { value: 90, label: "Last 90 days" },
];

export default function AdminProviderPerformancePage() {
  const { token, isAdmin, isLoading: authLoading } = useAuth();
  const router = useRouter();

  const [data, setData] = useState<ProviderPerformanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState(7);

  const fetchData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const result = await getProviderPerformance(token, days);
      setData(result);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [token, days]);

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.push("/dashboard");
      return;
    }
    if (token) {
      fetchData();
    }
  }, [token, authLoading, isAdmin, router, fetchData]);

  const formatNumber = (n: number) => n.toLocaleString();
  const formatPercent = (n: number) => `${n.toFixed(1)}%`;
  const formatMs = (n: number) => n > 1000 ? `${(n / 1000).toFixed(1)}s` : `${n}ms`;

  // Sort providers by total requests
  const sortedProviders = data?.providers.sort((a, b) => b.totalRequests - a.totalRequests) || [];

  // Group agent stats by agent
  const agentGroups = data?.byAgent.reduce((acc, stat) => {
    if (!acc[stat.agentName]) acc[stat.agentName] = [];
    acc[stat.agentName].push(stat);
    return acc;
  }, {} as Record<string, AgentProviderStats[]>) || {};

  if (authLoading || (loading && !data)) {
    return (
      <AppLayout>
        <PageHeader
          title="Provider Performance Analytics"
          description="Track which AI provider performs best for different tasks"
        />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <PageHeader
        title="Provider Performance Analytics"
        description="Track which AI provider performs best for different tasks"
      />

      {error && (
        <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300 text-sm">
          {error}
          <button onClick={() => setError(null)} className="ml-2 underline">Dismiss</button>
        </div>
      )}

      {/* Time Period Selector */}
      <div className="mb-6 flex items-center gap-4">
        <span className="text-sm text-gray-600 dark:text-gray-400">Time period:</span>
        <div className="flex gap-2">
          {DAYS_OPTIONS.map((opt) => (
            <Button
              key={opt.value}
              size="sm"
              variant={days === opt.value ? "primary" : "secondary"}
              onClick={() => setDays(opt.value)}
            >
              {opt.label}
            </Button>
          ))}
        </div>
        <Button size="sm" variant="secondary" onClick={fetchData} disabled={loading}>
          {loading ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Provider Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {sortedProviders.map((provider) => {
          const info = PROVIDER_INFO[provider.provider] || {
            name: provider.provider,
            color: "bg-gray-500",
          };

          return (
            <Card key={provider.provider} className="p-6">
              {/* Header */}
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className={`w-3 h-3 rounded-full ${info.color}`} />
                  <h3 className="font-semibold text-gray-900 dark:text-white">
                    {info.name}
                  </h3>
                </div>
                <Badge variant={provider.successRate >= 95 ? "success" : provider.successRate >= 80 ? "warning" : "error"}>
                  {formatPercent(provider.successRate)} success
                </Badge>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div>
                  <div className="text-2xl font-bold text-gray-900 dark:text-white">
                    {formatNumber(provider.totalRequests)}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    Total Requests
                  </div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-gray-900 dark:text-white">
                    {formatMs(provider.avgLatencyMs)}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    Avg Latency
                  </div>
                </div>
              </div>

              {/* Detailed Stats */}
              <div className="space-y-2 pt-4 border-t border-gray-200 dark:border-gray-700">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Successful</span>
                  <span className="text-green-600 dark:text-green-400">
                    {formatNumber(provider.successfulRequests)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Failed</span>
                  <span className="text-red-600 dark:text-red-400">
                    {formatNumber(provider.failedRequests)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Fallback uses</span>
                  <span className="text-amber-600 dark:text-amber-400">
                    {formatNumber(provider.fallbackCount)} ({formatPercent(provider.fallbackRate)})
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Total Tokens</span>
                  <span className="text-gray-700 dark:text-gray-300">
                    {formatNumber(provider.totalTokens)}
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Avg Duration</span>
                  <span className="text-gray-700 dark:text-gray-300">
                    {formatMs(provider.avgDurationMs)}
                  </span>
                </div>
              </div>
            </Card>
          );
        })}

        {sortedProviders.length === 0 && !loading && (
          <Card className="p-6 col-span-3 text-center text-gray-500 dark:text-gray-400">
            No provider data available for this time period. Run some strategies to start collecting analytics.
          </Card>
        )}
      </div>

      {/* Agent-Provider Breakdown */}
      {Object.keys(agentGroups).length > 0 && (
        <Card className="p-6">
          <h3 className="font-semibold text-gray-900 dark:text-white mb-4">
            Agent-Provider Breakdown
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
            See which provider each agent uses most and their performance metrics
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 dark:text-gray-400 border-b dark:border-gray-700">
                  <th className="pb-2">Agent</th>
                  <th className="pb-2">Provider</th>
                  <th className="pb-2 text-right">Requests</th>
                  <th className="pb-2 text-right">Avg Latency</th>
                  <th className="pb-2 text-right">Avg Duration</th>
                  <th className="pb-2 text-right">Tokens</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(agentGroups).map(([agentName, stats]) =>
                  stats
                    .sort((a, b) => b.requestCount - a.requestCount)
                    .map((stat, idx) => {
                      const providerInfo = PROVIDER_INFO[stat.provider] || {
                        name: stat.provider,
                        color: "bg-gray-500",
                      };
                      return (
                        <tr
                          key={`${agentName}-${stat.provider}`}
                          className="border-b dark:border-gray-800"
                        >
                          <td className="py-2 font-medium text-gray-900 dark:text-white">
                            {idx === 0 ? agentName : ""}
                          </td>
                          <td className="py-2">
                            <div className="flex items-center gap-2">
                              <div className={`w-2 h-2 rounded-full ${providerInfo.color}`} />
                              {providerInfo.name}
                            </div>
                          </td>
                          <td className="py-2 text-right">{formatNumber(stat.requestCount)}</td>
                          <td className="py-2 text-right">{formatMs(stat.avgLatencyMs)}</td>
                          <td className="py-2 text-right">{formatMs(stat.avgDurationMs)}</td>
                          <td className="py-2 text-right">{formatNumber(stat.totalTokens)}</td>
                        </tr>
                      );
                    })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Period Info */}
      {data && (
        <div className="mt-4 text-xs text-gray-500 dark:text-gray-400 text-center">
          Data from {new Date(data.period.start).toLocaleDateString()} to{" "}
          {new Date(data.period.end).toLocaleDateString()}
        </div>
      )}
    </AppLayout>
  );
}
