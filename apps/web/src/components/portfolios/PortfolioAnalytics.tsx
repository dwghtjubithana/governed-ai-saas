"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

interface PortfolioPerformance {
  portfolioId: string;
  totalStrategies: number;
  activeDeployments: number;
  totalPnl: number;
  roi: number;
  sharpeRatio: number;
  maxDrawdown: number;
  bestStrategy: { name: string; pnl: number } | null;
  worstStrategy: { name: string; pnl: number } | null;
}

interface WeightSuggestion {
  strategyName: string;
  currentWeight: number;
  suggestedWeight: number;
  sharpeRatio: number;
  reason: string;
}

interface CorrelationData {
  strategies: string[];
  matrix: number[][];
}

interface DrawdownData {
  portfolioDrawdown: number;
  strategyDrawdowns: { name: string; drawdown: number }[];
}

interface PortfolioAnalyticsProps {
  portfolioId: string;
}

export function PortfolioAnalytics({ portfolioId }: PortfolioAnalyticsProps) {
  const { token } = useAuth();
  const [tab, setTab] = useState<"overview" | "correlations" | "weights" | "drawdown">("overview");
  const [performance, setPerformance] = useState<PortfolioPerformance | null>(null);
  const [correlations, setCorrelations] = useState<CorrelationData | null>(null);
  const [weights, setWeights] = useState<WeightSuggestion[]>([]);
  const [drawdown, setDrawdown] = useState<DrawdownData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    const load = async () => {
      setLoading(true);
      try {
        const [perf, corr, w, dd] = await Promise.all([
          apiFetch<PortfolioPerformance>(`/api/v1/analytics/portfolios/${portfolioId}/performance`, { token }),
          apiFetch<CorrelationData>(`/api/v1/analytics/portfolios/${portfolioId}/correlations`, { token }),
          apiFetch<WeightSuggestion[]>(`/api/v1/analytics/portfolios/${portfolioId}/weights`, { token }),
          apiFetch<DrawdownData>(`/api/v1/analytics/portfolios/${portfolioId}/drawdown`, { token }),
        ]);
        setPerformance(perf);
        setCorrelations(corr);
        setWeights(w);
        setDrawdown(dd);
      } catch {
        // Portfolio analytics may not be available
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [token, portfolioId]);

  if (loading) {
    return (
      <Card padding="lg">
        <p className="text-sm text-[var(--text-tertiary)]">Loading portfolio analytics...</p>
      </Card>
    );
  }

  if (!performance || performance.totalStrategies === 0) {
    return (
      <Card padding="lg">
        <p className="text-sm text-[var(--text-tertiary)]">
          No strategies in this portfolio. Add strategies to see analytics.
        </p>
      </Card>
    );
  }

  const tabs = [
    { value: "overview", label: "Overview" },
    { value: "correlations", label: "Correlations" },
    { value: "weights", label: "Weight Optimization" },
    { value: "drawdown", label: "Drawdown" },
  ];

  return (
    <div className="space-y-4">
      {/* Tab bar */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] w-fit">
        {tabs.map((t) => (
          <button
            key={t.value}
            onClick={() => setTab(t.value as typeof tab)}
            className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
              tab === t.value
                ? "bg-[var(--accent-primary)] text-white font-medium"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === "overview" && (
        <div className="space-y-4">
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            <MetricCard label="Strategies" value={performance.totalStrategies} />
            <MetricCard label="Active Deployments" value={performance.activeDeployments} />
            <MetricCard
              label="Total P&L"
              value={performance.totalPnl}
              format="currency"
              good={performance.totalPnl > 0}
            />
            <MetricCard
              label="ROI"
              value={performance.roi}
              format="percent"
              good={performance.roi > 0}
            />
          </div>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3">
            <MetricCard
              label="Sharpe Ratio"
              value={performance.sharpeRatio}
              format="ratio"
              good={performance.sharpeRatio > 1}
            />
            <MetricCard
              label="Max Drawdown"
              value={performance.maxDrawdown}
              format="percent"
              good={performance.maxDrawdown < 0.15}
            />
            <div className="space-y-2">
              {performance.bestStrategy && (
                <div className="p-2 rounded bg-[var(--accent-success)]/10 border border-[var(--accent-success)]/20">
                  <p className="text-[10px] text-[var(--accent-success)] uppercase">Best</p>
                  <p className="text-xs font-medium text-[var(--text-primary)]">{performance.bestStrategy.name}</p>
                  <p className="text-xs text-[var(--accent-success)]">+${performance.bestStrategy.pnl.toFixed(2)}</p>
                </div>
              )}
              {performance.worstStrategy && (
                <div className="p-2 rounded bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
                  <p className="text-[10px] text-[var(--accent-error)] uppercase">Worst</p>
                  <p className="text-xs font-medium text-[var(--text-primary)]">{performance.worstStrategy.name}</p>
                  <p className="text-xs text-[var(--accent-error)]">${performance.worstStrategy.pnl.toFixed(2)}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Correlations */}
      {tab === "correlations" && correlations && correlations.strategies.length > 0 && (
        <Card>
          <div className="overflow-x-auto">
            <table className="text-xs">
              <thead>
                <tr>
                  <th className="px-2 py-1.5 text-left text-[var(--text-tertiary)] font-medium" />
                  {correlations.strategies.map((s) => (
                    <th key={s} className="px-2 py-1.5 text-center text-[var(--text-tertiary)] font-medium min-w-[60px]">
                      {s}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {correlations.strategies.map((rowName, i) => (
                  <tr key={rowName}>
                    <td className="px-2 py-1.5 font-medium text-[var(--text-secondary)] whitespace-nowrap">{rowName}</td>
                    {correlations.matrix[i].map((val, j) => {
                      const abs = Math.abs(val);
                      const color = i === j
                        ? "bg-[var(--accent-primary)]/20 text-[var(--accent-primary)]"
                        : abs > 0.7
                        ? "bg-red-500/20 text-red-300"
                        : abs > 0.4
                        ? "bg-orange-500/15 text-orange-200"
                        : "bg-[var(--bg-tertiary)] text-[var(--text-tertiary)]";
                      return (
                        <td key={j} className="px-1 py-1">
                          <div className={`px-2 py-1.5 rounded text-center tabular-nums text-[11px] ${color}`}>
                            {val.toFixed(2)}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Weight Optimization */}
      {tab === "weights" && weights.length > 0 && (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)]">
                  <th className="px-3 py-2 text-left text-[var(--text-tertiary)] font-medium">Strategy</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Sharpe</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Current</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Suggested</th>
                  <th className="px-3 py-2 text-left text-[var(--text-tertiary)] font-medium">Reason</th>
                </tr>
              </thead>
              <tbody>
                {weights.map((w) => {
                  const diff = w.suggestedWeight - w.currentWeight;
                  return (
                    <tr key={w.strategyName} className="border-b border-[var(--border-subtle)] last:border-0">
                      <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{w.strategyName}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${
                        w.sharpeRatio > 1 ? "text-[var(--accent-success)]" : "text-[var(--text-secondary)]"
                      }`}>
                        {w.sharpeRatio.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-[var(--text-secondary)]">
                        {(w.currentWeight * 100).toFixed(0)}%
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        <Badge
                          variant={diff > 0.05 ? "success" : diff < -0.05 ? "error" : "info"}
                          size="sm"
                        >
                          {(w.suggestedWeight * 100).toFixed(0)}%
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-[var(--text-tertiary)]">{w.reason}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Drawdown */}
      {tab === "drawdown" && drawdown && (
        <div className="space-y-3">
          <div className="p-4 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
            <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">
              Portfolio Max Drawdown
            </p>
            <p className={`text-2xl font-semibold ${
              drawdown.portfolioDrawdown < 0.15 ? "text-[var(--accent-success)]" :
              drawdown.portfolioDrawdown < 0.3 ? "text-[var(--accent-warning)]" :
              "text-[var(--accent-error)]"
            }`}>
              {(drawdown.portfolioDrawdown * 100).toFixed(1)}%
            </p>
          </div>

          {drawdown.strategyDrawdowns.length > 0 && (
            <Card>
              <CardContent>
                <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider mb-3">
                  Strategy Drawdowns
                </p>
                <div className="space-y-2">
                  {drawdown.strategyDrawdowns.map((sd) => (
                    <div key={sd.name} className="flex items-center gap-3">
                      <span className="text-xs text-[var(--text-primary)] w-32 flex-shrink-0 font-medium truncate">
                        {sd.name}
                      </span>
                      <div className="flex-1 relative h-4 bg-[var(--bg-tertiary)] rounded overflow-hidden">
                        <div
                          className={`absolute inset-y-0 left-0 rounded ${
                            sd.drawdown < 0.15 ? "bg-[var(--accent-success)]/60" :
                            sd.drawdown < 0.3 ? "bg-[var(--accent-warning)]/60" :
                            "bg-[var(--accent-error)]/60"
                          }`}
                          style={{ width: `${Math.min(100, sd.drawdown * 100 * 3)}%` }}
                        />
                      </div>
                      <span className="text-xs tabular-nums text-[var(--text-secondary)] w-12 text-right">
                        {(sd.drawdown * 100).toFixed(1)}%
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value, format = "number", good }: {
  label: string;
  value: number;
  format?: "number" | "percent" | "currency" | "ratio";
  good?: boolean;
}) {
  const formatted = (() => {
    switch (format) {
      case "percent": return `${(value * 100).toFixed(1)}%`;
      case "currency": return `$${value.toFixed(2)}`;
      case "ratio": return value.toFixed(2);
      default: return String(Math.round(value));
    }
  })();

  return (
    <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
      <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">{label}</p>
      <p className={`text-lg font-semibold ${
        good === true ? "text-[var(--accent-success)]" :
        good === false ? "text-[var(--accent-error)]" :
        "text-[var(--text-primary)]"
      }`}>
        {formatted}
      </p>
    </div>
  );
}
