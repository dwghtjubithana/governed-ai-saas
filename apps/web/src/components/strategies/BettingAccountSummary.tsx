"use client";

import type { BettingAccount } from "@/lib/paper-betting-api";
import type { LiveBettingAccount } from "@/lib/live-betting-api";

type Account = BettingAccount | LiveBettingAccount;

interface BettingAccountSummaryProps {
  account: Account | null;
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

export function BettingAccountSummary({ account }: BettingAccountSummaryProps) {
  if (!account) {
    return (
      <div className="text-center py-4">
        <p className="text-sm text-[var(--text-tertiary)]">
          Betting account initializing...
        </p>
      </div>
    );
  }

  const winRate =
    account.totalBets > 0
      ? ((account.winningBets / account.totalBets) * 100).toFixed(1)
      : "0.0";

  const roiPct =
    account.initialBankroll > 0
      ? (
          ((account.bankroll - account.initialBankroll) /
            account.initialBankroll) *
          100
        ).toFixed(2)
      : "0.00";

  const roiColor =
    account.bankroll >= account.initialBankroll
      ? "text-[var(--accent-success)]"
      : "text-[var(--accent-error)]";

  const drawdownPct =
    account.peakBankroll > 0
      ? (
          ((account.peakBankroll - account.bankroll) / account.peakBankroll) *
          100
        ).toFixed(2)
      : "0.00";

  const dailyPnlColor =
    account.dailyPnl >= 0
      ? "text-[var(--accent-success)]"
      : "text-[var(--accent-error)]";

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <StatCard
        label="Bankroll"
        value={account.bankroll.toFixed(2)}
        prefix="$"
        color={roiColor}
      />
      <StatCard
        label="Exposure"
        value={account.exposure.toFixed(2)}
        prefix="$"
      />
      <StatCard
        label="Daily P&L"
        value={`${account.dailyPnl >= 0 ? "+" : ""}${account.dailyPnl.toFixed(2)}`}
        prefix="$"
        color={dailyPnlColor}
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
        label="Drawdown"
        value={drawdownPct}
        suffix="%"
        color={
          Number(drawdownPct) > 5
            ? "text-[var(--accent-error)]"
            : "text-[var(--text-primary)]"
        }
      />
      <StatCard
        label="Total Bets"
        value={String(account.totalBets)}
      />
      <StatCard
        label="W / L / V"
        value={`${account.winningBets} / ${account.losingBets} / ${account.voidBets}`}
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
        label="Unrealized P&L"
        value={`${account.unrealizedPnl >= 0 ? "+" : ""}${account.unrealizedPnl.toFixed(2)}`}
        prefix="$"
        color={
          account.unrealizedPnl >= 0
            ? "text-[var(--accent-success)]"
            : "text-[var(--accent-error)]"
        }
      />
      <StatCard
        label="Peak Bankroll"
        value={account.peakBankroll.toFixed(2)}
        prefix="$"
      />
      <StatCard
        label="Initial Bankroll"
        value={account.initialBankroll.toFixed(2)}
        prefix="$"
      />
    </div>
  );
}
