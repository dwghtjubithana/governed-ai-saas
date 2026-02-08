"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { LiveAccountSummary } from "./LiveAccountSummary";
import { LiveEquityChart } from "./LiveEquityChart";
import { LivePositionsTable } from "./LivePositionsTable";
import { ConnectorStatusBadge } from "./ConnectorStatusBadge";
import type {
  LiveAccount,
  LivePosition,
  LiveEquityPoint,
} from "@/lib/live-trading-api";
import {
  getLiveAccount,
  getLivePositions,
  getLiveEquityCurve,
} from "@/lib/live-trading-api";

interface LiveTradingDashboardProps {
  deploymentId: string;
  token: string;
}

export function LiveTradingDashboard({
  deploymentId,
}: LiveTradingDashboardProps) {
  const [account, setAccount] = useState<LiveAccount | null>(null);
  const [openPositions, setOpenPositions] = useState<LivePosition[]>([]);
  const [closedPositions, setClosedPositions] = useState<LivePosition[]>([]);
  const [equityCurve, setEquityCurve] = useState<LiveEquityPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);
  const [connectorStatus, setConnectorStatus] = useState<
    "connected" | "disconnected" | "connecting" | "error"
  >("connecting");
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [acct, open, closed, equity] = await Promise.all([
        getLiveAccount(deploymentId),
        getLivePositions(deploymentId, "open"),
        getLivePositions(deploymentId, "closed", 50),
        getLiveEquityCurve(deploymentId, 200),
      ]);
      setAccount(acct);
      setOpenPositions(open);
      setClosedPositions(closed);
      setEquityCurve(equity);
      setLastUpdate(new Date().toLocaleTimeString());

      // Determine connector status from account data
      if (acct) {
        if (acct.riskStatus === "halted") {
          setConnectorStatus("error");
        } else if (acct.lastSyncAt) {
          const sinceLast =
            Date.now() - new Date(acct.lastSyncAt).getTime();
          setConnectorStatus(sinceLast < 120_000 ? "connected" : "error");
        } else {
          setConnectorStatus("connecting");
        }
      } else {
        setConnectorStatus("disconnected");
      }
    } catch (error) {
      console.error("Failed to load live trading data:", error);
      setConnectorStatus("error");
    } finally {
      setLoading(false);
    }
  }, [deploymentId]);

  // Initial load + polling every 5s (faster than paper's 10s)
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
            Loading live trading dashboard...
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
              Live Trading Dashboard
            </p>
          </div>
          <ConnectorStatusBadge status={connectorStatus} />
        </div>
        {lastUpdate && (
          <p className="text-[10px] text-[var(--text-tertiary)]">
            Last update: {lastUpdate}
          </p>
        )}
      </div>

      {/* Account Summary */}
      <LiveAccountSummary account={account} />

      {/* Equity Chart */}
      <LiveEquityChart data={equityCurve} />

      {/* Open Positions */}
      <LivePositionsTable positions={openPositions} title="Open Positions" />

      {/* Trade History */}
      <LivePositionsTable positions={closedPositions} title="Trade History" />
    </div>
  );
}
