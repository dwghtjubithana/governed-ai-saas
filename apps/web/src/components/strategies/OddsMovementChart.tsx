"use client";

import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

interface OddsSnapshot {
  odds: number;
  timestamp: string;
}

interface BookmakerTimeline {
  bookmaker: string;
  market: string;
  snapshots: OddsSnapshot[];
}

interface OddsMovement {
  bookmaker: string;
  market: string;
  fromOdds: number;
  toOdds: number;
  changeImpliedProb: number;
  timestamp: string;
  isSignificant: boolean;
}

interface OddsMovementChartProps {
  timelines: BookmakerTimeline[];
  movements?: OddsMovement[];
  openingClosing?: { bookmaker: string; openingOdds: number; closingOdds: number; movementPct: number }[];
}

export function OddsMovementChart({ timelines, movements, openingClosing }: OddsMovementChartProps) {
  if (timelines.length === 0) {
    return (
      <Card padding="lg">
        <p className="text-sm text-[var(--text-tertiary)]">No odds data available for this event.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Odds Timeline */}
      <Card>
        <CardContent>
          <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider mb-3">
            Odds Timeline
          </p>
          <div className="space-y-3">
            {timelines.map((tl) => {
              const first = tl.snapshots[0];
              const last = tl.snapshots[tl.snapshots.length - 1];
              const change = last && first ? last.odds - first.odds : 0;
              const minOdds = Math.min(...tl.snapshots.map((s) => s.odds));
              const maxOdds = Math.max(...tl.snapshots.map((s) => s.odds));
              const range = maxOdds - minOdds || 1;

              return (
                <div key={`${tl.bookmaker}-${tl.market}`} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--text-primary)]">
                      {tl.bookmaker} ({tl.market})
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[var(--text-tertiary)] tabular-nums">
                        {first?.odds.toFixed(2)} → {last?.odds.toFixed(2)}
                      </span>
                      <Badge
                        variant={change < 0 ? "success" : change > 0 ? "error" : "info"}
                        size="sm"
                      >
                        {change >= 0 ? "+" : ""}{change.toFixed(2)}
                      </Badge>
                    </div>
                  </div>
                  {/* Simple sparkline representation */}
                  <div className="flex items-end gap-px h-6">
                    {tl.snapshots.map((s, i) => {
                      const height = ((s.odds - minOdds) / range) * 100;
                      return (
                        <div
                          key={i}
                          className="flex-1 bg-[var(--accent-primary)]/40 rounded-t-sm min-w-[2px]"
                          style={{ height: `${Math.max(10, height)}%` }}
                          title={`${s.odds.toFixed(2)} @ ${new Date(s.timestamp).toLocaleString()}`}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Significant Movements */}
      {movements && movements.length > 0 && (
        <Card>
          <CardContent>
            <p className="text-xs font-medium text-[var(--accent-warning)] uppercase tracking-wider mb-3">
              Significant Odds Movements
            </p>
            <div className="space-y-2">
              {movements.map((m, i) => (
                <div key={i} className="flex items-center justify-between text-xs py-1.5 border-b border-[var(--border-subtle)] last:border-0">
                  <div>
                    <span className="font-medium text-[var(--text-primary)]">{m.bookmaker}</span>
                    <span className="text-[var(--text-tertiary)]"> ({m.market})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--text-secondary)] tabular-nums">
                      {m.fromOdds.toFixed(2)} → {m.toOdds.toFixed(2)}
                    </span>
                    <Badge variant={m.isSignificant ? "warning" : "info"} size="sm">
                      {(m.changeImpliedProb * 100).toFixed(1)}%
                    </Badge>
                    <span className="text-[10px] text-[var(--text-tertiary)]">
                      {new Date(m.timestamp).toLocaleString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Opening vs Closing */}
      {openingClosing && openingClosing.length > 0 && (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)]">
                  <th className="px-3 py-2 text-left text-[var(--text-tertiary)] font-medium">Bookmaker</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Opening</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Closing</th>
                  <th className="px-3 py-2 text-right text-[var(--text-tertiary)] font-medium">Movement</th>
                </tr>
              </thead>
              <tbody>
                {openingClosing.map((oc) => (
                  <tr key={oc.bookmaker} className="border-b border-[var(--border-subtle)] last:border-0">
                    <td className="px-3 py-2 font-medium text-[var(--text-primary)]">{oc.bookmaker}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--text-secondary)]">
                      {oc.openingOdds.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--text-secondary)]">
                      {oc.closingOdds.toFixed(2)}
                    </td>
                    <td className={`px-3 py-2 text-right tabular-nums font-medium ${
                      oc.movementPct < 0 ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"
                    }`}>
                      {oc.movementPct >= 0 ? "+" : ""}{oc.movementPct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
