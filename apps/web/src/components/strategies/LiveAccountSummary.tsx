"use client";

import type { LiveAccount } from "@/lib/live-trading-api";
import { RiskStatusBadge } from "./RiskStatusBadge";

interface LiveAccountSummaryProps {
  account: LiveAccount | null;
}

function StatCard({
  label,
  value,
  color,
  prefix = "",
  suffix = "",
}: {
  label: string;
  value: string;
  color?: string;
  prefix?: string;
  suffix?: string;
}) {
  return (
    <div className="rounded-lg border border-[var(--border-subtle)] p-3 bg-[var(--bg-tertiary)]">
      <p className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)] mb-1">
        {label}
      </p>
      <p
        className={`text-lg font-semibold font-mono ${color ?? "text-[var(--text-primary)]"}`}
      >
        {prefix}
        {value}
        {suffix}
      </p>
    </div>
  );
}

export function LiveAccountSummary({ account }: LiveAccountSummaryProps) {
  if (!account) {
    return (
      <div className="text-center py-4">
        <p className="text-sm text-[var(--text-tertiary)]">
          Live account initializing...
        </p>
      </div>
    );
  }

  const winRate =
    account.totalTrades > 0
      ? ((account.winningTrades / account.totalTrades) * 100).toFixed(1)
      : "0.0";

  const roiPct =
    account.initialBalance > 0
      ? (
          ((account.equity - account.initialBalance) /
            account.initialBalance) *
          100
        ).toFixed(2)
      : "0.00";

  const roiColor =
    account.equity >= account.initialBalance
      ? "text-[var(--accent-success)]"
      : "text-[var(--accent-error)]";

  const dailyPnlColor =
    account.dailyPnl >= 0
      ? "text-[var(--accent-success)]"
      : "text-[var(--accent-error)]";

  const drawdownPct = account.drawdownPct ?? 0;

  return (
    <div>
      {/* Risk Status */}
      {account.riskStatus && (
        <div className="mb-3">
          <RiskStatusBadge
            status={account.riskStatus}
            dailyLossPct={account.dailyLossPct}
            drawdownPct={account.drawdownPct}
          />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label="Balance"
          value={account.balance.toFixed(2)}
          prefix="$"
        />
        <StatCard
          label="Equity"
          value={account.equity.toFixed(2)}
          prefix="$"
          color={roiColor}
        />
        <StatCard
          label="Margin"
          value={account.margin.toFixed(2)}
          prefix="$"
        />
        <StatCard
          label="Free Margin"
          value={account.freeMargin.toFixed(2)}
          prefix="$"
        />
        <StatCard
          label="Daily P&L"
          value={`${account.dailyPnl >= 0 ? "+" : ""}${account.dailyPnl.toFixed(2)}`}
          prefix="$"
          color={dailyPnlColor}
        />
        <StatCard
          label="Drawdown"
          value={drawdownPct.toFixed(2)}
          suffix="%"
          color={
            drawdownPct > 5
              ? "text-[var(--accent-error)]"
              : drawdownPct > 3
                ? "text-[var(--accent-warning)]"
                : "text-[var(--text-primary)]"
          }
        />
        <StatCard
          label="Win Rate"
          value={winRate}
          suffix="%"
          color={
            Number(winRate) >= 50
              ? "text-[var(--accent-success)]"
              : "text-[var(--accent-error)]"
          }
        />
        <StatCard
          label="ROI"
          value={`${Number(roiPct) >= 0 ? "+" : ""}${roiPct}`}
          suffix="%"
          color={roiColor}
        />
        <StatCard
          label="Realized P&L"
          value={`${account.realizedPnl >= 0 ? "+" : ""}${account.realizedPnl.toFixed(2)}`}
          prefix="$"
          color={
            account.realizedPnl >= 0
              ? "text-[var(--accent-success)]"
              : "text-[var(--accent-error)]"
          }
        />
        <StatCard
          label="Total Trades"
          value={String(account.totalTrades)}
        />
        <StatCard
          label="W / L"
          value={`${account.winningTrades} / ${account.losingTrades}`}
        />
        <StatCard
          label="Connector"
          value={account.connectorType === "metaapi" ? "MetaApi" : "REST Bridge"}
        />
      </div>
    </div>
  );
}
