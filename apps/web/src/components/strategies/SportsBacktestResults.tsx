"use client";

import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

interface SportsBacktestResult {
  totalEvents: number;
  betsPlaced: number;
  wins: number;
  losses: number;
  initialBankroll: number;
  finalBankroll: number;
  roi: number;
  yield: number;
  accuracy: number;
  maxDrawdown: number;
  bankrollCurve: { date: string; bankroll: number }[];
  monthlyReturns: { month: string; pnl: number; bets: number }[];
  byOddsRange: { range: string; bets: number; roi: number }[];
}

interface SportsBacktestResultsProps {
  result: SportsBacktestResult;
}

export function SportsBacktestResults({ result }: SportsBacktestResultsProps) {
  const pnl = result.finalBankroll - result.initialBankroll;

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Events Analyzed</p>
          <p className="text-lg font-semibold text-[var(--text-primary)]">{result.totalEvents}</p>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Bets Placed</p>
          <p className="text-lg font-semibold text-[var(--text-primary)]">{result.betsPlaced}</p>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">W/L</p>
          <p className="text-lg font-semibold text-[var(--text-primary)]">
            <span className="text-[var(--accent-success)]">{result.wins}</span>
            <span className="text-[var(--text-tertiary)]">/</span>
            <span className="text-[var(--accent-error)]">{result.losses}</span>
          </p>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Accuracy</p>
          <p className={`text-lg font-semibold ${
            result.accuracy > 0.55 ? "text-[var(--accent-success)]" :
            result.accuracy > 0.45 ? "text-[var(--text-primary)]" :
            "text-[var(--accent-error)]"
          }`}>
            {(result.accuracy * 100).toFixed(1)}%
          </p>
        </div>
      </div>

      <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">P&L</p>
          <p className={`text-lg font-semibold ${pnl >= 0 ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"}`}>
            {pnl >= 0 ? "+" : ""}${pnl.toFixed(2)}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">ROI</p>
          <p className={`text-lg font-semibold ${result.roi >= 0 ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"}`}>
            {(result.roi * 100).toFixed(1)}%
          </p>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Yield</p>
          <p className={`text-lg font-semibold ${result.yield >= 0 ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"}`}>
            {(result.yield * 100).toFixed(1)}%
          </p>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Max Drawdown</p>
          <p className={`text-lg font-semibold ${
            result.maxDrawdown < 0.15 ? "text-[var(--accent-success)]" :
            result.maxDrawdown < 0.3 ? "text-[var(--accent-warning)]" :
            "text-[var(--accent-error)]"
          }`}>
            {(result.maxDrawdown * 100).toFixed(1)}%
          </p>
        </div>
      </div>

      {/* Bankroll Curve */}
      {result.bankrollCurve.length > 1 && (
        <Card>
          <CardContent>
            <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider mb-3">
              Bankroll Over Time
            </p>
            <div className="flex items-end gap-px h-24">
              {(() => {
                const min = Math.min(...result.bankrollCurve.map((p) => p.bankroll));
                const max = Math.max(...result.bankrollCurve.map((p) => p.bankroll));
                const range = max - min || 1;
                return result.bankrollCurve.map((p, i) => {
                  const height = ((p.bankroll - min) / range) * 100;
                  const isUp = p.bankroll >= result.initialBankroll;
                  return (
                    <div
                      key={i}
                      className={`flex-1 min-w-[1px] rounded-t-sm ${
                        isUp ? "bg-[var(--accent-success)]/50" : "bg-[var(--accent-error)]/50"
                      }`}
                      style={{ height: `${Math.max(5, height)}%` }}
                      title={`${new Date(p.date).toLocaleDateString()}: $${p.bankroll.toFixed(2)}`}
                    />
                  );
                });
              })()}
            </div>
            <div className="flex justify-between text-[10px] text-[var(--text-tertiary)] mt-1">
              <span>${result.initialBankroll.toFixed(0)}</span>
              <span>${result.finalBankroll.toFixed(2)}</span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Monthly Returns */}
      {result.monthlyReturns.length > 0 && (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)]">
                  <th className="px-3 py-2 text-left text-[var(--text-tertiary)] font-medium">Month</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Bets</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">P&L</th>
                </tr>
              </thead>
              <tbody>
                {result.monthlyReturns.map((m) => (
                  <tr key={m.month} className="border-b border-[var(--border-subtle)] last:border-0">
                    <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{m.month}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--text-secondary)]">{m.bets}</td>
                    <td className={`px-3 py-2 text-right tabular-nums font-medium ${
                      m.pnl >= 0 ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"
                    }`}>
                      {m.pnl >= 0 ? "+" : ""}${m.pnl.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* ROI by Odds Range */}
      {result.byOddsRange.length > 0 && (
        <Card>
          <CardContent>
            <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider mb-3">
              Performance by Odds Range
            </p>
            <div className="space-y-2">
              {result.byOddsRange.map((r) => (
                <div key={r.range} className="flex items-center gap-3">
                  <span className="text-xs text-[var(--text-primary)] w-20 flex-shrink-0 font-medium">{r.range}</span>
                  <div className="flex-1 relative h-5 bg-[var(--bg-tertiary)] rounded overflow-hidden">
                    <div
                      className={`absolute inset-y-0 left-1/2 rounded ${
                        r.roi >= 0 ? "bg-[var(--accent-success)]/60" : "bg-[var(--accent-error)]/60"
                      }`}
                      style={{
                        width: `${Math.min(50, Math.abs(r.roi * 100))}%`,
                        ...(r.roi >= 0 ? { left: "50%" } : { right: "50%", left: "auto" }),
                      }}
                    />
                  </div>
                  <span className={`text-xs w-14 flex-shrink-0 text-right tabular-nums ${
                    r.roi >= 0 ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"
                  }`}>
                    {(r.roi * 100).toFixed(1)}%
                  </span>
                  <Badge variant="info" size="sm">n={r.bets}</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
