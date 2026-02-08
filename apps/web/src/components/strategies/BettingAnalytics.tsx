"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import {
  LeagueROI,
  OddsRangeROI,
  ModelAccuracy,
  fetchBettingLeagueROI,
  fetchBettingOddsROI,
  fetchModelAccuracy,
} from "@/lib/analytics-api";

interface BettingAnalyticsProps {
  deploymentId: string;
}

export function BettingAnalytics({ deploymentId }: BettingAnalyticsProps) {
  const { token } = useAuth();
  const [tab, setTab] = useState<"leagues" | "odds" | "accuracy">("leagues");
  const [leagues, setLeagues] = useState<LeagueROI[]>([]);
  const [oddsRanges, setOddsRanges] = useState<OddsRangeROI[]>([]);
  const [accuracy, setAccuracy] = useState<ModelAccuracy | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    const load = async () => {
      setLoading(true);
      try {
        const [l, o, a] = await Promise.all([
          fetchBettingLeagueROI(deploymentId, token),
          fetchBettingOddsROI(deploymentId, token),
          fetchModelAccuracy(deploymentId, token),
        ]);
        setLeagues(l);
        setOddsRanges(o);
        setAccuracy(a);
      } catch {
        // Betting analytics may not be available
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [token, deploymentId]);

  if (loading) {
    return (
      <Card padding="lg">
        <p className="text-sm text-[var(--text-tertiary)]">Loading betting analytics...</p>
      </Card>
    );
  }

  if (leagues.length === 0 && oddsRanges.length === 0 && !accuracy) {
    return (
      <Card padding="lg">
        <p className="text-sm text-[var(--text-tertiary)]">
          No betting data available yet. Settled bets are needed for analytics.
        </p>
      </Card>
    );
  }

  const tabs = [
    { value: "leagues", label: `Leagues (${leagues.length})` },
    { value: "odds", label: "Odds Ranges" },
    ...(accuracy ? [{ value: "accuracy", label: "Model Accuracy" }] : []),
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

      {/* Leagues Tab */}
      {tab === "leagues" && (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)]">
                  <th className="px-3 py-2 text-left text-[var(--text-tertiary)] font-medium">League</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Bets</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">W/L</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Staked</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">P&L</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">ROI</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Yield</th>
                </tr>
              </thead>
              <tbody>
                {leagues.map((l) => (
                  <tr key={l.league} className="border-b border-[var(--border-subtle)] last:border-0">
                    <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{l.league}</td>
                    <td className="px-3 py-2 text-right text-[var(--text-secondary)] tabular-nums">{l.totalBets}</td>
                    <td className="px-3 py-2 text-right text-[var(--text-secondary)] tabular-nums">
                      {l.wins}/{l.losses}
                    </td>
                    <td className="px-3 py-2 text-right text-[var(--text-secondary)] tabular-nums">
                      ${l.totalStaked.toFixed(2)}
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums font-medium ${
                      l.totalPnl >= 0 ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"
                    }`}>
                      {l.totalPnl >= 0 ? "+" : ""}${l.totalPnl.toFixed(2)}
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums ${
                      l.roi >= 0 ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"
                    }`}>
                      {(l.roi * 100).toFixed(1)}%
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums ${
                      l.yield >= 0 ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"
                    }`}>
                      {(l.yield * 100).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Odds Ranges Tab */}
      {tab === "odds" && (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)]">
                  <th className="px-3 py-2 text-left text-[var(--text-tertiary)] font-medium">Odds Range</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Bets</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Wins</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Win Rate</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Staked</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">P&L</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">ROI</th>
                </tr>
              </thead>
              <tbody>
                {oddsRanges.map((r) => (
                  <tr key={r.range} className="border-b border-[var(--border-subtle)] last:border-0">
                    <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{r.range}</td>
                    <td className="px-3 py-2 text-right text-[var(--text-secondary)] tabular-nums">{r.totalBets}</td>
                    <td className="px-3 py-2 text-right text-[var(--text-secondary)] tabular-nums">{r.wins}</td>
                    <td className="px-3 py-2 text-right text-[var(--text-secondary)] tabular-nums">
                      {r.totalBets > 0 ? ((r.wins / r.totalBets) * 100).toFixed(1) : "0.0"}%
                    </td>
                    <td className="px-3 py-2 text-right text-[var(--text-secondary)] tabular-nums">
                      ${r.totalStaked.toFixed(2)}
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums font-medium ${
                      r.totalPnl >= 0 ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"
                    }`}>
                      {r.totalPnl >= 0 ? "+" : ""}${r.totalPnl.toFixed(2)}
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums ${
                      r.roi >= 0 ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"
                    }`}>
                      {(r.roi * 100).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Model Accuracy Tab */}
      {tab === "accuracy" && accuracy && (
        <div className="space-y-4">
          <div className="grid gap-3 grid-cols-3">
            <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
              <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Total Predictions</p>
              <p className="text-lg font-semibold text-[var(--text-primary)]">{accuracy.totalPredictions}</p>
            </div>
            <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
              <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Correct</p>
              <p className="text-lg font-semibold text-[var(--accent-success)]">{accuracy.correctPredictions}</p>
            </div>
            <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
              <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Accuracy</p>
              <p className={`text-lg font-semibold ${
                accuracy.accuracy > 0.55 ? "text-[var(--accent-success)]" :
                accuracy.accuracy > 0.45 ? "text-[var(--text-primary)]" :
                "text-[var(--accent-error)]"
              }`}>
                {(accuracy.accuracy * 100).toFixed(1)}%
              </p>
            </div>
          </div>

          {accuracy.calibration.length > 0 && (
            <Card>
              <CardContent>
                <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider mb-3">
                  Calibration (Predicted vs Actual)
                </p>
                <div className="space-y-2">
                  {accuracy.calibration.map((c, i) => {
                    const diff = c.actualWinRate - c.predictedProb;
                    return (
                      <div key={i} className="flex items-center gap-3">
                        <span className="text-xs text-[var(--text-tertiary)] w-24 flex-shrink-0">
                          Pred: {(c.predictedProb * 100).toFixed(0)}%
                        </span>
                        <div className="flex-1 relative h-5 bg-[var(--bg-tertiary)] rounded overflow-hidden">
                          <div
                            className="absolute inset-y-0 left-0 bg-[var(--accent-primary)]/30 rounded"
                            style={{ width: `${c.predictedProb * 100}%` }}
                          />
                          <div
                            className={`absolute inset-y-0 left-0 rounded ${
                              Math.abs(diff) < 0.05 ? "bg-[var(--accent-success)]" :
                              diff > 0 ? "bg-[var(--accent-primary)]" : "bg-[var(--accent-error)]"
                            }`}
                            style={{ width: `${c.actualWinRate * 100}%`, opacity: 0.7 }}
                          />
                        </div>
                        <span className="text-xs text-[var(--text-secondary)] w-20 flex-shrink-0 text-right">
                          Actual: {(c.actualWinRate * 100).toFixed(0)}%
                        </span>
                        <Badge
                          variant={Math.abs(diff) < 0.05 ? "success" : "warning"}
                          size="sm"
                        >
                          n={c.count}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[10px] text-[var(--text-tertiary)] mt-3">
                  Well-calibrated models show predicted probability closely matching actual win rate.
                  Green bars indicate good calibration (&lt;5% deviation).
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
