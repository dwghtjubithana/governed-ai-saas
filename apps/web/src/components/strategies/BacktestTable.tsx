"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { TradesTable } from "./TradesTable";
import type { Strategy, StrategyVersion, BacktestRun, SimulationRun, TradeRecord } from "@/lib/strategy-api";
import { createBacktest, createSimulation, runBacktest, getBacktestRun } from "@/lib/strategy-api";

interface BacktestTableProps {
  strategy: Strategy;
  token: string;
  onReload: () => Promise<void>;
}

const STATUS_VARIANT: Record<string, "default" | "info" | "success" | "error" | "warning"> = {
  queued: "default",
  running: "info",
  completed: "success",
  failed: "error",
};

const STRATEGY_TYPES = [
  { value: "sma_crossover", label: "SMA Crossover" },
  { value: "rsi_reversal", label: "RSI Reversal" },
  { value: "breakout", label: "Breakout" },
];

function RunRow({ run, type }: { run: BacktestRun | SimulationRun; type: string }) {
  const [expanded, setExpanded] = useState(false);
  const btRun = run as BacktestRun;
  const trades = (btRun.trades ?? []) as TradeRecord[];
  const hasTrades = trades.length > 0;

  return (
    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-tertiary)]">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between gap-4 p-3 text-left hover:bg-[var(--bg-secondary)] transition-colors rounded-lg"
      >
        <div className="flex items-center gap-3 min-w-0">
          <Badge variant={STATUS_VARIANT[run.status] ?? "default"} size="sm">
            {run.status}
          </Badge>
          <span className="text-xs text-[var(--text-tertiary)] uppercase">{type}</span>
          {btRun.progress !== undefined && btRun.progress > 0 && btRun.progress < 100 && (
            <span className="text-xs text-[var(--accent-primary)] font-medium">
              {btRun.progress}%
            </span>
          )}
          {run.summary && (
            <span className="text-xs text-[var(--text-secondary)] truncate">{run.summary}</span>
          )}
          {hasTrades && (
            <Badge variant="info" size="sm">{trades.length} trades</Badge>
          )}
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <span className="text-xs text-[var(--text-tertiary)]">
            {new Date(run.createdAt).toLocaleDateString()}
          </span>
          <svg
            className={`w-4 h-4 text-[var(--text-tertiary)] transition-transform ${expanded ? "rotate-180" : ""}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>
      {expanded && (
        <div className="px-3 pb-3 border-t border-[var(--border-subtle)] space-y-3">
          {btRun.error && (
            <div className="mt-2 p-2 rounded bg-[var(--accent-error)]/10">
              <p className="text-xs text-[var(--accent-error)]">{btRun.error}</p>
            </div>
          )}
          {run.metrics && Object.keys(run.metrics).length > 0 && (
            <div>
              <p className="text-[10px] text-[var(--text-tertiary)] mt-2 mb-1 uppercase tracking-wider">
                Metrics
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                {Object.entries(run.metrics).map(([key, value]) => (
                  <div key={key} className="text-xs">
                    <span className="text-[var(--text-tertiary)]">{key}: </span>
                    <span className="text-[var(--text-primary)] font-medium">
                      {typeof value === "number" ? value.toFixed(4) : String(value)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {hasTrades && (
            <div>
              <p className="text-[10px] text-[var(--text-tertiary)] mt-2 mb-1 uppercase tracking-wider">
                Trades
              </p>
              <TradesTable trades={trades} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function BacktestTable({ strategy, token, onReload }: BacktestTableProps) {
  // ─── Log Run state (existing) ────────────────────────────────────────────────
  const [runModalOpen, setRunModalOpen] = useState(false);
  const [runType, setRunType] = useState<"backtest" | "simulation">("backtest");
  const [runTarget, setRunTarget] = useState<StrategyVersion | null>(null);
  const [runStatus, setRunStatus] = useState("completed");
  const [runSummary, setRunSummary] = useState("");
  const [runMetrics, setRunMetrics] = useState({
    winRate: "",
    maxDrawdown: "",
    roi: "",
    profitFactor: "",
    sharpeRatio: "",
    totalTrades: "",
  });
  const [runSaving, setRunSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justLoggedRun, setJustLoggedRun] = useState(false);

  // ─── Run Backtest state (new) ────────────────────────────────────────────────
  const [btModalOpen, setBtModalOpen] = useState(false);
  const [btTarget, setBtTarget] = useState<StrategyVersion | null>(null);
  const [btConfig, setBtConfig] = useState({
    strategyType: "sma_crossover",
    fastPeriod: "10",
    slowPeriod: "20",
    rsiPeriod: "14",
    rsiOverbought: "70",
    rsiOversold: "30",
    lookbackPeriod: "20",
  });
  const [btRunning, setBtRunning] = useState(false);
  const [btProgress, setBtProgress] = useState(0);
  const [btActiveRunId, setBtActiveRunId] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const versions = strategy.versions ?? [];

  // ─── Polling for active backtest ─────────────────────────────────────────────
  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopPolling();
  }, [stopPolling]);

  const startPolling = useCallback(
    (strategyId: string, versionId: string, backtestId: string) => {
      stopPolling();
      pollRef.current = setInterval(async () => {
        try {
          const result = await getBacktestRun(strategyId, versionId, backtestId);
          setBtProgress(result.progress ?? 0);

          if (result.status === "completed" || result.status === "failed") {
            stopPolling();
            setBtRunning(false);
            setBtActiveRunId(null);
            setBtProgress(0);
            if (typeof window !== "undefined") localStorage.setItem("governed_has_backtest", "true");
            await onReload();
          }
        } catch {
          // Ignore polling errors
        }
      }, 2000);
    },
    [stopPolling, onReload],
  );

  // ─── Collect all runs ────────────────────────────────────────────────────────
  const allRuns: Array<{
    run: BacktestRun | SimulationRun;
    type: "backtest" | "simulation";
    versionLabel: string;
  }> = [];
  for (const v of versions) {
    for (const bt of v.backtests ?? []) {
      allRuns.push({ run: bt, type: "backtest", versionLabel: v.label || `v${v.version}` });
    }
    for (const sim of v.simulations ?? []) {
      allRuns.push({ run: sim, type: "simulation", versionLabel: v.label || `v${v.version}` });
    }
  }
  allRuns.sort((a, b) => new Date(b.run.createdAt).getTime() - new Date(a.run.createdAt).getTime());

  // ─── Open Run Backtest Modal ─────────────────────────────────────────────────
  const openRunBacktest = (version: StrategyVersion) => {
    setBtTarget(version);
    const config = (version.config ?? {}) as Record<string, unknown>;
    setBtConfig({
      strategyType: String(config.strategyType ?? "sma_crossover"),
      fastPeriod: String(config.fastPeriod ?? "10"),
      slowPeriod: String(config.slowPeriod ?? "20"),
      rsiPeriod: String(config.rsiPeriod ?? "14"),
      rsiOverbought: String(config.rsiOverbought ?? "70"),
      rsiOversold: String(config.rsiOversold ?? "30"),
      lookbackPeriod: String(config.lookbackPeriod ?? "20"),
    });
    setBtModalOpen(true);
  };

  // ─── Execute Backtest ────────────────────────────────────────────────────────
  const executeBacktest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!btTarget) return;
    setBtRunning(true);
    setBtProgress(0);
    setError(null);
    setBtModalOpen(false);

    const configPayload: Record<string, unknown> = {
      strategyType: btConfig.strategyType,
    };
    if (btConfig.strategyType === "sma_crossover") {
      configPayload.fastPeriod = Number(btConfig.fastPeriod);
      configPayload.slowPeriod = Number(btConfig.slowPeriod);
    } else if (btConfig.strategyType === "rsi_reversal") {
      configPayload.rsiPeriod = Number(btConfig.rsiPeriod);
      configPayload.rsiOverbought = Number(btConfig.rsiOverbought);
      configPayload.rsiOversold = Number(btConfig.rsiOversold);
    } else if (btConfig.strategyType === "breakout") {
      configPayload.lookbackPeriod = Number(btConfig.lookbackPeriod);
    }

    try {
      const result = await runBacktest(strategy.id, btTarget.id, configPayload);
      setBtActiveRunId(result.id);

      if (result.status === "completed" || result.status === "failed") {
        // Sync mode completed immediately
        setBtRunning(false);
        setBtActiveRunId(null);
        if (typeof window !== "undefined") localStorage.setItem("governed_has_backtest", "true");
        await onReload();
      } else {
        // Start polling for async mode
        startPolling(strategy.id, btTarget.id, result.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start backtest");
      setBtRunning(false);
      setBtActiveRunId(null);
    }
  };

  // ─── Log Run (existing) ──────────────────────────────────────────────────────
  const openLogRun = (version: StrategyVersion) => {
    setRunTarget(version);
    setRunType("backtest");
    setRunStatus("completed");
    setRunSummary("");
    setRunMetrics({ winRate: "", maxDrawdown: "", roi: "", profitFactor: "", sharpeRatio: "", totalTrades: "" });
    setRunModalOpen(true);
  };

  const saveRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runTarget) return;
    setRunSaving(true);
    setError(null);
    const metricsPayload: Record<string, number> = {};
    if (runMetrics.winRate) metricsPayload.winRate = Number(runMetrics.winRate);
    if (runMetrics.maxDrawdown) metricsPayload.maxDrawdown = Number(runMetrics.maxDrawdown);
    if (runMetrics.roi) metricsPayload.roi = Number(runMetrics.roi);
    if (runMetrics.profitFactor) metricsPayload.profitFactor = Number(runMetrics.profitFactor);
    if (runMetrics.sharpeRatio) metricsPayload.sharpeRatio = Number(runMetrics.sharpeRatio);
    if (runMetrics.totalTrades) metricsPayload.totalTrades = Number(runMetrics.totalTrades);
    const finalMetrics = Object.keys(metricsPayload).length > 0 ? metricsPayload : undefined;
    try {
      if (runType === "backtest") {
        await createBacktest(strategy.id, runTarget.id, {
          status: runStatus,
          summary: runSummary || undefined,
          metrics: finalMetrics,
        });
      } else {
        await createSimulation(strategy.id, runTarget.id, {
          status: runStatus,
          summary: runSummary || undefined,
          metrics: finalMetrics,
        });
      }
      setRunModalOpen(false);
      setRunTarget(null);
      setJustLoggedRun(true);
      if (typeof window !== "undefined") localStorage.setItem("governed_has_backtest", "true");
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to log run");
    } finally {
      setRunSaving(false);
    }
  };

  return (
    <>
      {error && (
        <div className="mb-4 p-3 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {justLoggedRun && (
        <div className="mb-4 p-3 rounded-lg bg-[var(--accent-success)]/5 border border-[var(--accent-success)]/20 flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[var(--accent-success)]">Run logged!</p>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Log runs across multiple versions, then head to the Promotion Engine tab to set thresholds and auto-promote the best performer.
            </p>
          </div>
          <button
            onClick={() => setJustLoggedRun(false)}
            className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] flex-shrink-0 mt-0.5"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* Active backtest progress */}
      {btRunning && (
        <div className="mb-4 p-4 rounded-lg border border-[var(--accent-primary)]/20 bg-[var(--accent-primary)]/5">
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Backtest running...
            </p>
            <Badge variant="info" size="sm">{btProgress}%</Badge>
          </div>
          <ProgressBar value={btProgress} max={100} />
          <p className="text-xs text-[var(--text-tertiary)] mt-1.5">
            Fetching market data, generating signals, simulating trades...
          </p>
        </div>
      )}

      {/* Version selector + actions */}
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-[var(--text-secondary)]">
          {allRuns.length} run{allRuns.length !== 1 ? "s" : ""} across {versions.length} version{versions.length !== 1 ? "s" : ""}
        </p>
        <div className="flex items-center gap-2">
          <Select
            label=""
            value={runTarget?.id ?? btTarget?.id ?? versions[0]?.id ?? ""}
            onChange={(e) => {
              const v = versions.find((v) => v.id === e.target.value);
              if (v) {
                setRunTarget(v);
                setBtTarget(v);
              }
            }}
            options={versions.map((v) => ({
              value: v.id,
              label: v.label || `v${v.version}`,
            }))}
          />
          {strategy.lane === "trading" && (
            <Button
              variant="primary"
              size="sm"
              loading={btRunning}
              onClick={() => {
                const target = btTarget ?? runTarget ?? versions[0];
                if (target) openRunBacktest(target);
              }}
            >
              Run Backtest
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              const target = runTarget ?? btTarget ?? versions[0];
              if (target) openLogRun(target);
            }}
          >
            Log Run
          </Button>
        </div>
      </div>

      {/* Run list */}
      {allRuns.length === 0 ? (
        <div className="py-8 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">No backtests or simulations yet</p>
          <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-sm mx-auto">
            {strategy.lane === "trading"
              ? 'Click "Run Backtest" to execute a real backtest against historical market data, or "Log Run" to manually record external results.'
              : 'Click "Log Run" to record backtest or simulation results from your external testing.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {allRuns.map(({ run, type, versionLabel }) => (
            <div key={run.id}>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] text-[var(--text-tertiary)] font-medium">
                  {versionLabel}
                </span>
              </div>
              <RunRow run={run} type={type} />
            </div>
          ))}
        </div>
      )}

      {/* Run Backtest Modal */}
      <Modal
        isOpen={btModalOpen}
        onClose={() => setBtModalOpen(false)}
        title="Run Backtest"
        description={
          btTarget
            ? `Execute backtest for ${btTarget.label || `v${btTarget.version}`} against historical market data`
            : ""
        }
      >
        <form onSubmit={executeBacktest} className="space-y-4">
          <div className="p-3 rounded-lg bg-[var(--accent-primary)]/5 border border-[var(--accent-primary)]/10">
            <p className="text-xs text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">How it works:</strong>{" "}
              The engine fetches historical FX data, generates trading signals based on your strategy type, simulates trades with your TP/SL settings, and calculates real performance metrics.
            </p>
          </div>

          <Select
            label="Strategy Type"
            value={btConfig.strategyType}
            onChange={(e) => setBtConfig((prev) => ({ ...prev, strategyType: e.target.value }))}
            options={STRATEGY_TYPES}
          />

          {btConfig.strategyType === "sma_crossover" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Fast Period"
                type="number"
                min={2}
                value={btConfig.fastPeriod}
                onChange={(e) => setBtConfig((prev) => ({ ...prev, fastPeriod: e.target.value }))}
              />
              <Input
                label="Slow Period"
                type="number"
                min={5}
                value={btConfig.slowPeriod}
                onChange={(e) => setBtConfig((prev) => ({ ...prev, slowPeriod: e.target.value }))}
              />
            </div>
          )}

          {btConfig.strategyType === "rsi_reversal" && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="RSI Period"
                type="number"
                min={2}
                value={btConfig.rsiPeriod}
                onChange={(e) => setBtConfig((prev) => ({ ...prev, rsiPeriod: e.target.value }))}
              />
              <Input
                label="Overbought"
                type="number"
                min={50}
                max={100}
                value={btConfig.rsiOverbought}
                onChange={(e) => setBtConfig((prev) => ({ ...prev, rsiOverbought: e.target.value }))}
              />
              <Input
                label="Oversold"
                type="number"
                min={0}
                max={50}
                value={btConfig.rsiOversold}
                onChange={(e) => setBtConfig((prev) => ({ ...prev, rsiOversold: e.target.value }))}
              />
            </div>
          )}

          {btConfig.strategyType === "breakout" && (
            <Input
              label="Lookback Period"
              type="number"
              min={5}
              value={btConfig.lookbackPeriod}
              onChange={(e) => setBtConfig((prev) => ({ ...prev, lookbackPeriod: e.target.value }))}
            />
          )}

          <div className="flex justify-end gap-3">
            <Button variant="ghost" type="button" onClick={() => setBtModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit">
              Start Backtest
            </Button>
          </div>
        </form>
      </Modal>

      {/* Log Run Modal */}
      <Modal
        isOpen={runModalOpen}
        onClose={() => setRunModalOpen(false)}
        title={`Log ${runType === "backtest" ? "Backtest" : "Simulation"}`}
        description={
          runTarget
            ? `Version ${runTarget.label || `v${runTarget.version}`}`
            : ""
        }
      >
        <form onSubmit={saveRun} className="space-y-4">
          <Select
            label="Run Type"
            value={runType}
            onChange={(e) => setRunType(e.target.value as "backtest" | "simulation")}
            options={[
              { value: "backtest", label: "Backtest" },
              { value: "simulation", label: "Simulation" },
            ]}
          />
          <Select
            label="Status"
            value={runStatus}
            onChange={(e) => setRunStatus(e.target.value)}
            options={[
              { value: "queued", label: "Queued" },
              { value: "running", label: "Running" },
              { value: "completed", label: "Completed" },
              { value: "failed", label: "Failed" },
            ]}
          />
          <Input
            label="Summary"
            value={runSummary}
            onChange={(e) => setRunSummary(e.target.value)}
            placeholder="Optional summary of results"
          />
          <div className="space-y-2">
            <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
              Performance Metrics
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Win Rate"
                type="number"
                min={0}
                max={1}
                step={0.01}
                value={runMetrics.winRate}
                onChange={(e) => setRunMetrics((prev) => ({ ...prev, winRate: e.target.value }))}
                placeholder="0.55"
              />
              <Input
                label="Max Drawdown"
                type="number"
                min={0}
                max={1}
                step={0.01}
                value={runMetrics.maxDrawdown}
                onChange={(e) => setRunMetrics((prev) => ({ ...prev, maxDrawdown: e.target.value }))}
                placeholder="0.08"
              />
              <Input
                label="ROI"
                type="number"
                step={0.01}
                value={runMetrics.roi}
                onChange={(e) => setRunMetrics((prev) => ({ ...prev, roi: e.target.value }))}
                placeholder="0.12"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Profit Factor"
                type="number"
                min={0}
                step={0.01}
                value={runMetrics.profitFactor}
                onChange={(e) => setRunMetrics((prev) => ({ ...prev, profitFactor: e.target.value }))}
                placeholder="1.5"
              />
              <Input
                label="Sharpe Ratio"
                type="number"
                step={0.01}
                value={runMetrics.sharpeRatio}
                onChange={(e) => setRunMetrics((prev) => ({ ...prev, sharpeRatio: e.target.value }))}
                placeholder="1.2"
              />
              <Input
                label="Total Trades"
                type="number"
                min={0}
                step={1}
                value={runMetrics.totalTrades}
                onChange={(e) => setRunMetrics((prev) => ({ ...prev, totalTrades: e.target.value }))}
                placeholder="100"
              />
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" type="button" onClick={() => setRunModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={runSaving}>
              Save Run
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

// Re-export for parent to call
export { type BacktestTableProps };
