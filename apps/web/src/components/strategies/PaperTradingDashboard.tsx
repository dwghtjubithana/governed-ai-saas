"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { PaperAccountSummary } from "./PaperAccountSummary";
import { PaperEquityChart } from "./PaperEquityChart";
import { PaperPositionsTable } from "./PaperPositionsTable";
import type {
  PaperAccount,
  PaperPosition,
  PaperEquityPoint,
} from "@/lib/paper-trading-api";
import {
  getPaperAccount,
  getPaperPositions,
  getPaperEquityCurve,
} from "@/lib/paper-trading-api";

interface PaperTradingDashboardProps {
  deploymentId: string;
  token: string;
}

export function PaperTradingDashboard({
  deploymentId,
}: PaperTradingDashboardProps) {
  const [account, setAccount] = useState<PaperAccount | null>(null);
  const [openPositions, setOpenPositions] = useState<PaperPosition[]>([]);
  const [closedPositions, setClosedPositions] = useState<PaperPosition[]>([]);
  const [equityCurve, setEquityCurve] = useState<PaperEquityPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [acct, open, closed, equity] = await Promise.all([
        getPaperAccount(deploymentId),
        getPaperPositions(deploymentId, "open"),
        getPaperPositions(deploymentId, "closed", 50),
        getPaperEquityCurve(deploymentId, 200),
      ]);
      setAccount(acct);
      setOpenPositions(open);
      setClosedPositions(closed);
      setEquityCurve(equity);
      setLastUpdate(new Date().toLocaleTimeString());
    } catch (error) {
      console.error("Failed to load paper trading data:", error);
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
            Loading paper trading dashboard...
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
            Paper Trading Dashboard
          </p>
        </div>
        {lastUpdate && (
          <p className="text-[10px] text-[var(--text-tertiary)]">
            Last update: {lastUpdate}
          </p>
        )}
      </div>

      {/* Account Summary */}
      <PaperAccountSummary account={account} />

      {/* Equity Chart */}
      <PaperEquityChart data={equityCurve} />

      {/* Open Positions */}
      <PaperPositionsTable positions={openPositions} title="Open Positions" />

      {/* Trade History */}
      <PaperPositionsTable positions={closedPositions} title="Trade History" />
    </div>
  );
}
