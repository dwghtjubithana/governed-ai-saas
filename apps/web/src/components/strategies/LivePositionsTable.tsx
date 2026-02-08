"use client";

import type { LivePosition } from "@/lib/live-trading-api";

interface LivePositionsTableProps {
  positions: LivePosition[];
  title: string;
}

export function LivePositionsTable({
  positions,
  title,
}: LivePositionsTableProps) {
  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-tertiary)] overflow-hidden">
      <div className="px-4 py-2 border-b border-[var(--border-subtle)]">
        <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
          {title}{" "}
          <span className="text-[var(--text-tertiary)]">
            ({positions.length})
          </span>
        </p>
      </div>

      {positions.length === 0 ? (
        <div className="px-4 py-6 text-center">
          <p className="text-xs text-[var(--text-tertiary)]">
            No {title.toLowerCase()} yet
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)]">
                <th className="text-left py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Pair
                </th>
                <th className="text-left py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Side
                </th>
                <th className="text-left py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Ticket
                </th>
                <th className="text-right py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Entry
                </th>
                <th className="text-right py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Current
                </th>
                <th className="text-right py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Exit
                </th>
                <th className="text-right py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Lot
                </th>
                <th className="text-right py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Pips
                </th>
                <th className="text-right py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  P&L
                </th>
                <th className="text-left py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Reason
                </th>
                <th className="text-left py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Time
                </th>
              </tr>
            </thead>
            <tbody>
              {positions.map((pos) => {
                const isWin = (pos.profitLoss ?? 0) > 0;
                const isOpen = pos.status === "open";

                return (
                  <tr
                    key={pos.id}
                    className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-[var(--bg-secondary)] transition-colors"
                  >
                    <td className="py-1.5 px-3 text-[var(--text-primary)] font-medium">
                      {pos.pair}
                    </td>
                    <td className="py-1.5 px-3">
                      <span
                        className={`font-medium ${
                          pos.side === "buy"
                            ? "text-[var(--accent-success)]"
                            : "text-[var(--accent-error)]"
                        }`}
                      >
                        {pos.side.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-1.5 px-3 font-mono text-[var(--text-tertiary)]">
                      {pos.brokerTicket
                        ? `#${pos.brokerTicket.slice(0, 8)}`
                        : "-"}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono text-[var(--text-primary)]">
                      {pos.entryPrice.toFixed(5)}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono text-[var(--text-primary)]">
                      {isOpen && pos.currentPrice
                        ? pos.currentPrice.toFixed(5)
                        : "-"}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono text-[var(--text-primary)]">
                      {isOpen ? (
                        <span className="text-[var(--accent-warning)]">
                          open
                        </span>
                      ) : (
                        pos.exitPrice?.toFixed(5) ?? "-"
                      )}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono text-[var(--text-secondary)]">
                      {pos.lotSize}
                    </td>
                    <td
                      className={`py-1.5 px-3 text-right font-mono font-medium ${
                        isOpen
                          ? "text-[var(--text-tertiary)]"
                          : isWin
                            ? "text-[var(--accent-success)]"
                            : "text-[var(--accent-error)]"
                      }`}
                    >
                      {pos.pips !== null
                        ? `${pos.pips > 0 ? "+" : ""}${pos.pips.toFixed(1)}`
                        : "-"}
                    </td>
                    <td
                      className={`py-1.5 px-3 text-right font-mono font-medium ${
                        isOpen
                          ? "text-[var(--text-tertiary)]"
                          : isWin
                            ? "text-[var(--accent-success)]"
                            : "text-[var(--accent-error)]"
                      }`}
                    >
                      {pos.profitLoss !== null
                        ? `${pos.profitLoss > 0 ? "+" : ""}$${pos.profitLoss.toFixed(2)}`
                        : "-"}
                    </td>
                    <td className="py-1.5 px-3 text-[var(--text-tertiary)] uppercase">
                      {isOpen ? (
                        <span className="text-[var(--accent-warning)]">
                          active
                        </span>
                      ) : (
                        pos.exitReason ?? "-"
                      )}
                    </td>
                    <td className="py-1.5 px-3 text-[var(--text-tertiary)]">
                      {isOpen
                        ? formatRelative(pos.openedAt)
                        : formatRelative(pos.closedAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function formatRelative(dateStr: string | null): string {
  if (!dateStr) return "-";
  const diff = Date.now() - new Date(dateStr).getTime();
  if (diff < 60_000) return "just now";
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)}h ago`;
  return `${Math.floor(diff / 86400_000)}d ago`;
}
