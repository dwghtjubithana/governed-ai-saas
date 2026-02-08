"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { VersionComparison, fetchVersionComparison } from "@/lib/analytics-api";

interface VersionComparisonTableProps {
  strategyId: string;
}

const METRICS = [
  { value: "sharpeRatio", label: "Sharpe Ratio" },
  { value: "sortinoRatio", label: "Sortino Ratio" },
  { value: "winRate", label: "Win Rate" },
  { value: "profitFactor", label: "Profit Factor" },
  { value: "roi", label: "ROI" },
  { value: "maxDrawdown", label: "Max Drawdown" },
  { value: "totalTrades", label: "Total Trades" },
];

const DISPLAY_METRICS = [
  "winRate", "profitFactor", "sharpeRatio", "sortinoRatio",
  "maxDrawdown", "roi", "totalTrades",
];

function formatMetric(key: string, value: number): string {
  if (key === "winRate" || key === "maxDrawdown" || key === "roi") {
    return `${(value * 100).toFixed(1)}%`;
  }
  if (key === "totalTrades" || key === "sampleSize") {
    return String(Math.round(value));
  }
  return value.toFixed(2);
}

export function VersionComparisonTable({ strategyId }: VersionComparisonTableProps) {
  const { token } = useAuth();
  const [sortMetric, setSortMetric] = useState("sharpeRatio");
  const [versions, setVersions] = useState<VersionComparison[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    const load = async () => {
      setLoading(true);
      try {
        const data = await fetchVersionComparison(strategyId, sortMetric, token);
        setVersions(data);
      } catch {
        // May not have data yet
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [token, strategyId, sortMetric]);

  if (loading) {
    return (
      <Card padding="lg">
        <p className="text-sm text-[var(--text-tertiary)]">Loading comparison...</p>
      </Card>
    );
  }

  if (versions.length === 0) {
    return (
      <Card padding="lg">
        <p className="text-sm text-[var(--text-tertiary)]">No version metrics available. Run backtests to populate.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="text-xs text-[var(--text-secondary)]">Sort by:</span>
        <div className="w-48">
          <Select
            value={sortMetric}
            onChange={(e) => setSortMetric(e.target.value)}
            options={METRICS}
          />
        </div>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)]">
                <th className="px-3 py-2 text-left text-[var(--text-tertiary)] font-medium">Version</th>
                {DISPLAY_METRICS.map((m) => (
                  <th key={m} className={`px-3 py-2 text-right font-medium ${
                    m === sortMetric ? "text-[var(--accent-primary)]" : "text-[var(--text-tertiary)]"
                  }`}>
                    {METRICS.find((x) => x.value === m)?.label || m}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {versions.map((v, i) => (
                <tr key={v.versionId} className="border-b border-[var(--border-subtle)] last:border-0">
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[var(--text-primary)]">
                        v{v.version}
                      </span>
                      {v.label && (
                        <span className="text-[var(--text-tertiary)]">{v.label}</span>
                      )}
                      {i === 0 && (
                        <Badge variant="success" size="sm">Best</Badge>
                      )}
                    </div>
                  </td>
                  {DISPLAY_METRICS.map((m) => (
                    <td key={m} className="px-3 py-2 text-right text-[var(--text-secondary)] tabular-nums">
                      {v.metrics[m] !== undefined ? formatMetric(m, v.metrics[m]) : "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
