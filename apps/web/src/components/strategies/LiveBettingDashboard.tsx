"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { BettingAccountSummary } from "./BettingAccountSummary";
import { BankrollChart } from "./BankrollChart";
import { BetsTable } from "./BetsTable";
import { BookmakerStatusBadge } from "./BookmakerStatusBadge";
import { BettingRiskStatusBadge } from "./BettingRiskStatusBadge";
import type {
  LiveBettingAccount,
  LiveBet,
  BankrollPoint,
} from "@/lib/live-betting-api";
import {
  getLiveBettingAccount,
  getLiveBets,
  getLiveBankrollCurve,
} from "@/lib/live-betting-api";

interface LiveBettingDashboardProps {
  deploymentId: string;
  token: string;
}

export function LiveBettingDashboard({
  deploymentId,
}: LiveBettingDashboardProps) {
  const [account, setAccount] = useState<LiveBettingAccount | null>(null);
  const [activeBets, setActiveBets] = useState<LiveBet[]>([]);
  const [settledBets, setSettledBets] = useState<LiveBet[]>([]);
  const [bankrollCurve, setBankrollCurve] = useState<BankrollPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);
  const [bookmakerStatus, setBookmakerStatus] = useState<
    "connected" | "disconnected" | "connecting" | "error"
  >("connecting");
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [acct, active, settled, curve] = await Promise.all([
        getLiveBettingAccount(deploymentId),
        getLiveBets(deploymentId, "active"),
        getLiveBets(deploymentId, undefined, 50),
        getLiveBankrollCurve(deploymentId, 200),
      ]);
      setAccount(acct);
      setActiveBets(active);
      setSettledBets(
        settled.filter((b) => ["won", "lost", "void", "cashout"].includes(b.status)),
      );
      setBankrollCurve(curve);
      setLastUpdate(new Date().toLocaleTimeString());

      // Determine bookmaker status from account data
      if (acct) {
        if (acct.riskStatus === "halted") {
          setBookmakerStatus("error");
        } else if (acct.lastSyncAt) {
          const sinceLast = Date.now() - new Date(acct.lastSyncAt).getTime();
          setBookmakerStatus(sinceLast < 120_000 ? "connected" : "error");
        } else {
          setBookmakerStatus("connecting");
        }
      } else {
        setBookmakerStatus("disconnected");
      }
    } catch (error) {
      console.error("Failed to load live betting data:", error);
      setBookmakerStatus("error");
    } finally {
      setLoading(false);
    }
  }, [deploymentId]);

  // Initial load + polling every 5s (faster than paper)
  useEffect(() => {
    loadData();
    intervalRef.current = setInterval(loadData, 5000);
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
            Loading live betting dashboard...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-[var(--accent-error)] animate-pulse" />
            <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
              Live Betting Dashboard
            </p>
          </div>
          <BookmakerStatusBadge status={bookmakerStatus} />
          {account?.riskStatus && (
            <BettingRiskStatusBadge
              riskStatus={account.riskStatus}
              dailyLossPct={account.dailyLossPct}
              drawdownPct={account.drawdownPct}
            />
          )}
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
