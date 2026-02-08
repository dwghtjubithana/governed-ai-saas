"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import {
  PerformanceSummary,
  DrawdownPeriod,
  RiskMetrics,
  OptimizationHint,
  fetchPerformance,
  fetchDrawdowns,
  fetchRiskMetrics,
  fetchOptimizationHints,
} from "@/lib/analytics-api";

interface PerformanceAnalyticsProps {
  deploymentId: string;
  versionId?: string;
}

function MetricCard({ label, value, format = "number", good }: {
  label: string;
  value: number;
  format?: "number" | "percent" | "currency" | "ratio";
  good?: boolean | null;
}) {
  const formatted = (() => {
    switch (format) {
      case "percent": return `${(value * 100).toFixed(1)}%`;
      case "currency": return `$${value.toFixed(2)}`;
      case "ratio": return value.toFixed(2);
      default: return value.toFixed(2);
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

export function PerformanceAnalytics({ deploymentId, versionId }: PerformanceAnalyticsProps) {
  const { token } = useAuth();
  const [tab, setTab] = useState<"overview" | "drawdowns" | "risk" | "hints">("overview");
  const [performance, setPerformance] = useState<PerformanceSummary | null>(null);
  const [drawdowns, setDrawdowns] = useState<DrawdownPeriod[]>([]);
  const [risk, setRisk] = useState<RiskMetrics | null>(null);
  const [hints, setHints] = useState<OptimizationHint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    const load = async () => {
      setLoading(true);
      try {
        const [perf, dd, riskData] = await Promise.all([
          fetchPerformance(deploymentId, token),
          fetchDrawdowns(deploymentId, token),
          fetchRiskMetrics(deploymentId, token),
        ]);
        setPerformance(perf);
        setDrawdowns(dd);
        setRisk(riskData);

        if (versionId) {
          const h = await fetchOptimizationHints(versionId, token);
          setHints(h);
        }
      } catch {
        // Analytics may not be available yet
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [token, deploymentId, versionId]);

  if (loading) {
    return (
      <Card padding="lg">
        <p className="text-sm text-[var(--text-tertiary)]">Loading analytics...</p>
      </Card>
    );
  }

  if (!performance || performance.totalTrades === 0) {
    return (
      <Card padding="lg">
        <p className="text-sm text-[var(--text-tertiary)]">
          No closed trades/bets yet. Analytics will appear after the first settlement.
        </p>
      </Card>
    );
  }

  const tabs = [
    { value: "overview", label: "Overview" },
    { value: "drawdowns", label: "Drawdowns" },
    { value: "risk", label: "Risk" },
    ...(hints.length > 0 ? [{ value: "hints", label: `Hints (${hints.length})` }] : []),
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

      {/* Overview Tab */}
      {tab === "overview" && (
        <div className="space-y-4">
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            <MetricCard label="Total Trades" value={performance.totalTrades} />
            <MetricCard label="Win Rate" value={performance.winRate} format="percent" good={performance.winRate > 0.5} />
            <MetricCard label="Profit/Loss" value={performance.profitLoss} format="currency" good={performance.profitLoss > 0} />
            <MetricCard label="Profit Factor" value={performance.profitFactor} format="ratio" good={performance.profitFactor > 1} />
          </div>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            <MetricCard label="Sharpe Ratio" value={performance.sharpeRatio} format="ratio" good={performance.sharpeRatio > 1} />
            <MetricCard label="Sortino Ratio" value={performance.sortinoRatio} format="ratio" good={performance.sortinoRatio > 1.5} />
            <MetricCard label="Max Drawdown" value={performance.maxDrawdown} format="percent" good={performance.maxDrawdown < 0.15 ? true : performance.maxDrawdown > 0.3 ? false : null} />
            <MetricCard label="Expectancy" value={performance.expectancy} format="currency" good={performance.expectancy > 0} />
          </div>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            <MetricCard label="Avg Win" value={performance.avgWin} format="currency" />
            <MetricCard label="Avg Loss" value={performance.avgLoss} format="currency" />
            <MetricCard label="Payoff Ratio" value={performance.payoffRatio} format="ratio" good={performance.payoffRatio > 1} />
            <MetricCard label="Recovery Factor" value={performance.recoveryFactor} format="ratio" good={performance.recoveryFactor > 1} />
          </div>
          <div className="grid gap-3 grid-cols-2">
            <MetricCard label="Best Trade" value={performance.bestTrade} format="currency" good={true} />
            <MetricCard label="Worst Trade" value={performance.worstTrade} format="currency" good={false} />
          </div>
        </div>
      )}

      {/* Drawdowns Tab */}
      {tab === "drawdowns" && (
        <div className="space-y-3">
          {drawdowns.length === 0 ? (
            <Card padding="lg">
              <p className="text-sm text-[var(--text-tertiary)]">No significant drawdowns detected.</p>
            </Card>
          ) : (
            <div className="space-y-2">
              {drawdowns.slice(0, 10).map((dd, i) => (
                <Card key={i}>
                  <CardContent className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {dd.drawdownPct.toFixed(1)}% drawdown
                      </p>
                      <p className="text-xs text-[var(--text-tertiary)]">
                        Peak: ${dd.peakValue.toFixed(2)} → Trough: ${dd.troughValue.toFixed(2)}
                      </p>
                      <p className="text-[10px] text-[var(--text-tertiary)]">
                        {new Date(dd.startDate).toLocaleDateString()} — {dd.endDate ? new Date(dd.endDate).toLocaleDateString() : "ongoing"}
                      </p>
                    </div>
                    <Badge
                      variant={dd.recovered ? "success" : "warning"}
                      size="sm"
                    >
                      {dd.recovered ? "Recovered" : "Active"}
                    </Badge>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Risk Tab */}
      {tab === "risk" && risk && (
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3">
          <MetricCard label="VaR (95%)" value={risk.var95} format="currency" />
          <MetricCard label="VaR (99%)" value={risk.var99} format="currency" />
          <MetricCard label="Expected Shortfall" value={risk.expectedShortfall} format="currency" />
          <MetricCard label="Max Adverse Excursion" value={risk.maxAdverseExcursion} format="currency" />
          <MetricCard label="Max Favorable Excursion" value={risk.maxFavorableExcursion} format="currency" />
        </div>
      )}

      {/* Optimization Hints Tab */}
      {tab === "hints" && (
        <div className="space-y-2">
          {hints.map((hint, i) => (
            <Card key={i}>
              <CardContent className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge
                    variant={hint.severity === "critical" ? "error" : hint.severity === "warning" ? "warning" : "info"}
                    size="sm"
                  >
                    {hint.category}
                  </Badge>
                  <p className="text-sm font-medium text-[var(--text-primary)]">{hint.message}</p>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">{hint.suggestion}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
