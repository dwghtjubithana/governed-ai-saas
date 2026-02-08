"use client";

import type { Bet } from "@/lib/paper-betting-api";
import type { LiveBet } from "@/lib/live-betting-api";

type BetItem = Bet | LiveBet;

interface BetsTableProps {
  bets: BetItem[];
  title: string;
}

function formatRelative(dateStr: string | null): string {
  if (!dateStr) return "-";
  const diff = Date.now() - new Date(dateStr).getTime();
  if (diff < 60_000) return "just now";
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)}h ago`;
  return `${Math.floor(diff / 86400_000)}d ago`;
}

function statusColor(status: string): string {
  switch (status) {
    case "won":
      return "text-[var(--accent-success)]";
    case "lost":
      return "text-[var(--accent-error)]";
    case "active":
    case "pending":
      return "text-[var(--accent-warning)]";
    case "void":
      return "text-[var(--text-tertiary)]";
    case "cashout":
      return "text-[var(--accent-primary)]";
    default:
      return "text-[var(--text-secondary)]";
  }
}

export function BetsTable({ bets, title }: BetsTableProps) {
  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-tertiary)] overflow-hidden">
      <div className="px-4 py-2 border-b border-[var(--border-subtle)]">
        <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
          {title}{" "}
          <span className="text-[var(--text-tertiary)]">({bets.length})</span>
        </p>
      </div>

      {bets.length === 0 ? (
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
                  Event
                </th>
                <th className="text-left py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Selection
                </th>
                <th className="text-right py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Odds
                </th>
                <th className="text-right py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Stake
                </th>
                <th className="text-right py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Payout
                </th>
                <th className="text-center py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Status
                </th>
                <th className="text-right py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  P&L
                </th>
                <th className="text-left py-1.5 px-3 text-[var(--text-tertiary)] font-medium">
                  Time
                </th>
              </tr>
            </thead>
            <tbody>
              {bets.map((bet) => {
                const isSettled = ["won", "lost", "void", "cashout"].includes(
                  bet.status,
                );
                const pnl = bet.profitLoss;

                return (
                  <tr
                    key={bet.id}
                    className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-[var(--bg-secondary)] transition-colors"
                  >
                    <td className="py-1.5 px-3 text-[var(--text-primary)] font-medium max-w-[200px] truncate">
                      {bet.eventName}
                    </td>
                    <td className="py-1.5 px-3 text-[var(--text-secondary)]">
                      {bet.selection}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono text-[var(--text-primary)]">
                      {bet.odds.toFixed(2)}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono text-[var(--text-primary)]">
                      ${bet.stake.toFixed(2)}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono text-[var(--text-secondary)]">
                      ${bet.potentialPayout.toFixed(2)}
                    </td>
                    <td className="py-1.5 px-3 text-center">
                      <span
                        className={`font-medium uppercase ${statusColor(bet.status)}`}
                      >
                        {bet.status}
                      </span>
                    </td>
                    <td
                      className={`py-1.5 px-3 text-right font-mono font-medium ${
                        !isSettled
                          ? "text-[var(--text-tertiary)]"
                          : pnl !== null && pnl > 0
                            ? "text-[var(--accent-success)]"
                            : pnl !== null && pnl < 0
                              ? "text-[var(--accent-error)]"
                              : "text-[var(--text-tertiary)]"
                      }`}
                    >
                      {pnl !== null
                        ? `${pnl > 0 ? "+" : ""}$${pnl.toFixed(2)}`
                        : "-"}
                    </td>
                    <td className="py-1.5 px-3 text-[var(--text-tertiary)]">
                      {isSettled
                        ? formatRelative(bet.settledAt)
                        : formatRelative(bet.placedAt)}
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
