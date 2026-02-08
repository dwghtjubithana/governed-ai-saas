"use client";

import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

interface WalkForwardWindow {
  windowIndex: number;
  inSampleMetrics: Record<string, number>;
  outOfSampleMetrics: Record<string, number>;
  bestParams: Record<string, number>;
  startDate: string;
  endDate: string;
}

interface WalkForwardResultData {
  windows: WalkForwardWindow[];
  overallOOS: Record<string, number>;
  degradationRatio: number;
  isRobust: boolean;
}

interface WalkForwardResultsProps {
  result: WalkForwardResultData;
}

export function WalkForwardResults({ result }: WalkForwardResultsProps) {
  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Windows</p>
          <p className="text-lg font-semibold text-[var(--text-primary)]">{result.windows.length}</p>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">OOS Sharpe</p>
          <p className={`text-lg font-semibold ${
            (result.overallOOS.sharpeRatio ?? 0) > 1 ? "text-[var(--accent-success)]" :
            (result.overallOOS.sharpeRatio ?? 0) > 0 ? "text-[var(--text-primary)]" :
            "text-[var(--accent-error)]"
          }`}>
            {(result.overallOOS.sharpeRatio ?? 0).toFixed(2)}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Degradation Ratio</p>
          <p className={`text-lg font-semibold ${
            result.degradationRatio > 0.5 ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"
          }`}>
            {result.degradationRatio.toFixed(2)}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Robustness</p>
          <Badge variant={result.isRobust ? "success" : "error"} size="sm">
            {result.isRobust ? "Robust" : "Not Robust"}
          </Badge>
        </div>
      </div>

      {/* OOS Metrics */}
      <Card>
        <CardContent>
          <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider mb-3">
            Overall Out-of-Sample Performance
          </p>
          <div className="grid gap-2 grid-cols-2 sm:grid-cols-4 text-xs">
            {[
              { key: "totalTrades", label: "Trades" },
              { key: "winRate", label: "Win Rate", pct: true },
              { key: "roi", label: "ROI", pct: true },
              { key: "profitFactor", label: "Profit Factor" },
              { key: "maxDrawdown", label: "Max DD", pct: true },
              { key: "sharpeRatio", label: "Sharpe" },
              { key: "sortinoRatio", label: "Sortino" },
              { key: "expectancy", label: "Expectancy", currency: true },
            ].map((m) => (
              <div key={m.key} className="p-2 rounded bg-[var(--bg-tertiary)]">
                <p className="text-[10px] text-[var(--text-tertiary)]">{m.label}</p>
                <p className="font-medium text-[var(--text-primary)]">
                  {m.pct
                    ? `${((result.overallOOS[m.key] ?? 0) * 100).toFixed(1)}%`
                    : m.currency
                    ? `$${(result.overallOOS[m.key] ?? 0).toFixed(2)}`
                    : (result.overallOOS[m.key] ?? 0).toFixed(2)}
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Window Details */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)]">
                <th className="px-3 py-2 text-left text-[var(--text-tertiary)] font-medium">Window</th>
                <th className="px-3 py-2 text-left text-[var(--text-tertiary)] font-medium">Period</th>
                <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">IS Sharpe</th>
                <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">OOS Sharpe</th>
                <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">IS WR</th>
                <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">OOS WR</th>
                <th className="px-3 py-2 text-left text-[var(--text-tertiary)] font-medium">Best Params</th>
              </tr>
            </thead>
            <tbody>
              {result.windows.map((w) => {
                const isSharpe = w.inSampleMetrics.sharpeRatio ?? 0;
                const oosSharpe = w.outOfSampleMetrics.sharpeRatio ?? 0;
                return (
                  <tr key={w.windowIndex} className="border-b border-[var(--border-subtle)] last:border-0">
                    <td className="px-3 py-2 font-medium text-[var(--text-primary)]">#{w.windowIndex + 1}</td>
                    <td className="px-3 py-2 text-[var(--text-tertiary)]">
                      {new Date(w.startDate).toLocaleDateString()} — {new Date(w.endDate).toLocaleDateString()}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--text-secondary)]">
                      {isSharpe.toFixed(2)}
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums font-medium ${
                      oosSharpe > 0 ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"
                    }`}>
                      {oosSharpe.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--text-secondary)]">
                      {((w.inSampleMetrics.winRate ?? 0) * 100).toFixed(1)}%
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--text-secondary)]">
                      {((w.outOfSampleMetrics.winRate ?? 0) * 100).toFixed(1)}%
                    </td>
                    <td className="px-3 py-2 text-[var(--text-tertiary)]">
                      {Object.entries(w.bestParams).map(([k, v]) => `${k}=${v}`).join(", ") || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="text-[10px] text-[var(--text-tertiary)]">
        Degradation ratio = OOS Sharpe / avg IS Sharpe. A ratio above 0.5 indicates the strategy is robust
        and not overfitted to historical data.
      </p>
    </div>
  );
}
