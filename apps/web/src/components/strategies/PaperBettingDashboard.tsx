"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { BettingAccountSummary } from "./BettingAccountSummary";
import { BankrollChart } from "./BankrollChart";
import { BetsTable } from "./BetsTable";
import type {
  BettingAccount,
  Bet,
  BankrollPoint,
} from "@/lib/paper-betting-api";
import {
  getPaperBettingAccount,
  getPaperBets,
  getPaperBankrollCurve,
} from "@/lib/paper-betting-api";

interface PaperBettingDashboardProps {
  deploymentId: string;
  token: string;
}

export function PaperBettingDashboard({
  deploymentId,
}: PaperBettingDashboardProps) {
  const [account, setAccount] = useState<BettingAccount | null>(null);
  const [activeBets, setActiveBets] = useState<Bet[]>([]);
  const [settledBets, setSettledBets] = useState<Bet[]>([]);
  const [bankrollCurve, setBankrollCurve] = useState<BankrollPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [acct, active, settled, curve] = await Promise.all([
        getPaperBettingAccount(deploymentId),
        getPaperBets(deploymentId, "active"),
        getPaperBets(deploymentId, undefined, 50),
        getPaperBankrollCurve(deploymentId, 200),
      ]);
      setAccount(acct);
      setActiveBets(active);
      // Filter settled from the general list (exclude active/pending)
      setSettledBets(
        settled.filter((b) => ["won", "lost", "void", "cashout"].includes(b.status)),
      );
      setBankrollCurve(curve);
      setLastUpdate(new Date().toLocaleTimeString());
    } catch (error) {
      console.error("Failed to load paper betting data:", error);
    } finally {
      setLoading(false);
    }
  }, [deploymentId]);

  // Initial load + polling every 10s
  useEffect(() => {
    loadData();
    intervalRef.current = setInterval(loadData, 10000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [loadData]);

  if (loading) {
    return (
      <div className="mt-6 rounded-lg border border-[var(--border-subtle)] p-6 bg-[var(--bg-tertiary)]">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-[var(--accent-primary)] animate-pulse" />
          <p className="text-sm text-[var(--text-secondary)]">
            Loading paper betting dashboard...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-[var(--accent-success)] animate-pulse" />
          <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
            Paper Betting Dashboard
          </p>
        </div>
        {lastUpdate && (
          <p className="text-[10px] text-[var(--text-tertiary)]">
            Last update: {lastUpdate}
          </p>
        )}
      </div>

      {/* Account Summary */}
      <BettingAccountSummary account={account} />

      {/* Bankroll Chart */}
      <BankrollChart data={bankrollCurve} />

      {/* Active Bets */}
      <BetsTable bets={activeBets} title="Active Bets" />

      {/* Settled Bets */}
      <BetsTable bets={settledBets} title="Bet History" />
    </div>
  );
}
