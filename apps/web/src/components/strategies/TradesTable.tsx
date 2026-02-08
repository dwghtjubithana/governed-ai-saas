"use client";

import type { TradeRecord } from "@/lib/strategy-api";

interface TradesTableProps {
  trades: TradeRecord[];
}

export function TradesTable({ trades }: TradesTableProps) {
  if (trades.length === 0) {
    return (
      <p className="text-xs text-[var(--text-tertiary)] py-2">No trades</p>
    );
  }

  const totalPips = trades.reduce((sum, t) => sum + t.pips, 0);
  const totalPL = trades.reduce((sum, t) => sum + t.profitLoss, 0);
  const wins = trades.filter((t) => t.profitLoss > 0).length;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-[var(--border-subtle)]">
            <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">#</th>
            <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">Entry</th>
            <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">Exit</th>
            <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">Dir</th>
            <th className="text-right py-1.5 px-2 text-[var(--text-tertiary)] font-medium">Entry $</th>
            <th className="text-right py-1.5 px-2 text-[var(--text-tertiary)] font-medium">Exit $</th>
            <th className="text-right py-1.5 px-2 text-[var(--text-tertiary)] font-medium">Pips</th>
            <th className="text-right py-1.5 px-2 text-[var(--text-tertiary)] font-medium">P/L</th>
            <th className="text-left py-1.5 px-2 text-[var(--text-tertiary)] font-medium">Reason</th>
          </tr>
        </thead>
        <tbody>
          {trades.map((trade, i) => {
            const isWin = trade.profitLoss > 0;
            return (
              <tr
                key={i}
                className="border-b border-[var(--border-subtle)] last:border-0 hover:bg-[var(--bg-secondary)] transition-colors"
              >
                <td className="py-1.5 px-2 text-[var(--text-tertiary)]">{i + 1}</td>
                <td className="py-1.5 px-2 text-[var(--text-secondary)]">
                  {new Date(trade.entryDate).toLocaleDateString()}
                </td>
                <td className="py-1.5 px-2 text-[var(--text-secondary)]">
                  {new Date(trade.exitDate).toLocaleDateString()}
                </td>
                <td className="py-1.5 px-2">
                  <span
                    className={`font-medium ${
                      trade.direction === "buy"
                        ? "text-[var(--accent-success)]"
                        : "text-[var(--accent-error)]"
                    }`}
                  >
                    {trade.direction.toUpperCase()}
                  </span>
                </td>
                <td className="py-1.5 px-2 text-right text-[var(--text-primary)] font-mono">
                  {trade.entryPrice.toFixed(5)}
                </td>
                <td className="py-1.5 px-2 text-right text-[var(--text-primary)] font-mono">
                  {trade.exitPrice.toFixed(5)}
                </td>
                <td
                  className={`py-1.5 px-2 text-right font-medium font-mono ${
                    isWin ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"
                  }`}
                >
                  {trade.pips > 0 ? "+" : ""}
                  {trade.pips.toFixed(1)}
                </td>
                <td
                  className={`py-1.5 px-2 text-right font-medium font-mono ${
                    isWin ? "text-[var(--accent-success)]" : "text-[var(--accent-error)]"
                  }`}
                >
                  {trade.profitLoss > 0 ? "+" : ""}
                  ${trade.profitLoss.toFixed(2)}
                </td>
                <td className="py-1.5 px-2 text-[var(--text-tertiary)] uppercase">
                  {trade.exitReason}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-[var(--border-default)] font-medium">
            <td colSpan={3} className="py-2 px-2 text-[var(--text-secondary)]">
              {trades.length} trades ({wins}W / {trades.length - wins}L)
            </td>
            <td />
            <td />
            <td />
            <td
              className={`py-2 px-2 text-right font-mono ${
                totalPips > 0
                  ? "text-[var(--accent-success)]"
                  : "text-[var(--accent-error)]"
              }`}
            >
              {totalPips > 0 ? "+" : ""}
              {totalPips.toFixed(1)}
            </td>
            <td
              className={`py-2 px-2 text-right font-mono ${
                totalPL > 0
                  ? "text-[var(--accent-success)]"
                  : "text-[var(--accent-error)]"
              }`}
            >
              {totalPL > 0 ? "+" : ""}
              ${totalPL.toFixed(2)}
            </td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
