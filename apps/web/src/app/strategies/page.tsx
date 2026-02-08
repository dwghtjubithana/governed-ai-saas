"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { AppLayout, PageHeader, EmptyState } from "@/components/AppLayout";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Textarea, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";

type Organization = { id: string; name: string; slug: string };
type StrategyVersion = {
  id: string;
  version: number;
  label?: string | null;
  isPromoted: boolean;
};
type Strategy = {
  id: string;
  name: string;
  description?: string | null;
  lane: string;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
  versions?: StrategyVersion[];
};

const TRADING_PAIRS = ["EURUSD", "GBPUSD", "USDJPY", "AUDUSD", "USDCAD", "NZDUSD", "EURGBP", "EURJPY", "XAUUSD"];
const TIMEFRAMES = ["M1", "M5", "M15", "M30", "H1", "H4", "D1", "W1"];
const STRATEGY_TYPES = [
  { value: "sma_crossover", label: "SMA Crossover" },
  { value: "rsi_reversal", label: "RSI Reversal" },
  { value: "breakout", label: "Breakout" },
  { value: "macd_crossover", label: "MACD Crossover" },
  { value: "bollinger_bounce", label: "Bollinger Bounce" },
  { value: "ema_ribbon", label: "EMA Ribbon" },
  { value: "stochastic_rsi", label: "Stochastic RSI" },
  { value: "supertrend", label: "Supertrend" },
  { value: "volume_breakout", label: "Volume Breakout" },
  { value: "multi_indicator", label: "Multi-Indicator Confluence" },
  { value: "mean_reversion", label: "Mean Reversion" },
];

const LANE_TABS = [
  { value: "all", label: "All" },
  { value: "trading", label: "Trading" },
  { value: "sports", label: "Sports" },
] as const;

function StrategiesContent() {
  const { token } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedOrgId, setSelectedOrgId] = useState<string>("");
  const [laneFilter, setLaneFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: "",
    description: "",
    lane: "trading",
  });
  const [tradingConfig, setTradingConfig] = useState({
    pair: "EURUSD",
    timeframe: "H1",
    lotSize: "0.01",
    takeProfit: "",
    stopLoss: "",
    strategyType: "sma_crossover",
    fastPeriod: "10",
    slowPeriod: "20",
    rsiPeriod: "14",
    rsiOverbought: "70",
    rsiOversold: "30",
    lookbackPeriod: "20",
    // MACD
    macdFast: "12",
    macdSlow: "26",
    macdSignal: "9",
    // Bollinger
    bbPeriod: "20",
    bbStdDev: "2",
    // EMA Ribbon
    emaFast: "8",
    emaMid: "21",
    emaSlow: "55",
    // Stochastic
    stochKPeriod: "14",
    stochDPeriod: "3",
    // Supertrend
    supertrendPeriod: "10",
    supertrendMultiplier: "3",
    // Volume
    volumeMultiplier: "1.5",
    // Multi-indicator
    confluenceThreshold: "3",
    // Friction
    spreadPips: "",
    slippagePips: "0.5",
    commissionPerLot: "7",
    // MTF
    useMultiTimeframe: false as boolean,
    htfTrendMethod: "ema",
    // Position sizing
    positionSizing: "fixed",
    riskPercentPerTrade: "1",
    atrMultiplier: "1.5",
    // Regime filter
    useRegimeFilter: false as boolean,
    regimeMethod: "adx",
  });
  const [sportsConfig, setSportsConfig] = useState({
    sport: "soccer",
    league: "",
    market: "h2h",
    modelType: "elo",
    oddsFormat: "decimal",
    stakingStrategy: "flat",
    baseStake: "10",
    bankroll: "1000",
    minEdgePercent: "3",
    minOdds: "1.2",
    maxOdds: "10",
    maxStakePercentBankroll: "5",
    maxOpenBets: "10",
  });

  // Auto-open create modal from query param
  useEffect(() => {
    if (searchParams?.get("action") === "create") {
      setShowCreate(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!token) return;
    const loadOrgs = async () => {
      try {
        const data = await apiFetch<Organization[]>("/api/v1/organizations", { token });
        setOrgs(data);
        if (data.length > 0) {
          setSelectedOrgId(data[0].id);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load organizations");
      }
    };
    loadOrgs();
  }, [token]);

  useEffect(() => {
    if (!token || !selectedOrgId) return;
    const loadStrategies = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await apiFetch<Strategy[]>(
          `/api/v1/strategies?organizationId=${selectedOrgId}`,
          { token },
        );
        setStrategies(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load strategies");
      } finally {
        setLoading(false);
      }
    };
    loadStrategies();
  }, [token, selectedOrgId]);

  const createStrategy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !selectedOrgId || !createForm.name.trim()) return;
    setCreating(true);
    setError(null);

    let config: Record<string, unknown> | undefined;
    if (createForm.lane === "trading") {
      config = {
        pair: tradingConfig.pair,
        timeframe: tradingConfig.timeframe,
        lotSize: Number(tradingConfig.lotSize) || 0.01,
        strategyType: tradingConfig.strategyType,
        ...(tradingConfig.takeProfit ? { takeProfit: Number(tradingConfig.takeProfit) } : {}),
        ...(tradingConfig.stopLoss ? { stopLoss: Number(tradingConfig.stopLoss) } : {}),
        // Strategy-specific params
        ...(tradingConfig.strategyType === "sma_crossover" ? {
          fastPeriod: Number(tradingConfig.fastPeriod) || 10,
          slowPeriod: Number(tradingConfig.slowPeriod) || 20,
        } : {}),
        ...(tradingConfig.strategyType === "rsi_reversal" ? {
          rsiPeriod: Number(tradingConfig.rsiPeriod) || 14,
          rsiOverbought: Number(tradingConfig.rsiOverbought) || 70,
          rsiOversold: Number(tradingConfig.rsiOversold) || 30,
        } : {}),
        ...(tradingConfig.strategyType === "breakout" ? {
          lookbackPeriod: Number(tradingConfig.lookbackPeriod) || 20,
        } : {}),
        ...(tradingConfig.strategyType === "macd_crossover" ? {
          macdFast: Number(tradingConfig.macdFast) || 12,
          macdSlow: Number(tradingConfig.macdSlow) || 26,
          macdSignal: Number(tradingConfig.macdSignal) || 9,
        } : {}),
        ...(tradingConfig.strategyType === "bollinger_bounce" ? {
          bbPeriod: Number(tradingConfig.bbPeriod) || 20,
          bbStdDev: Number(tradingConfig.bbStdDev) || 2,
          rsiPeriod: Number(tradingConfig.rsiPeriod) || 14,
        } : {}),
        ...(tradingConfig.strategyType === "ema_ribbon" ? {
          emaFast: Number(tradingConfig.emaFast) || 8,
          emaMid: Number(tradingConfig.emaMid) || 21,
          emaSlow: Number(tradingConfig.emaSlow) || 55,
        } : {}),
        ...(tradingConfig.strategyType === "stochastic_rsi" ? {
          stochKPeriod: Number(tradingConfig.stochKPeriod) || 14,
          stochDPeriod: Number(tradingConfig.stochDPeriod) || 3,
          rsiPeriod: Number(tradingConfig.rsiPeriod) || 14,
        } : {}),
        ...(tradingConfig.strategyType === "supertrend" ? {
          supertrendPeriod: Number(tradingConfig.supertrendPeriod) || 10,
          supertrendMultiplier: Number(tradingConfig.supertrendMultiplier) || 3,
        } : {}),
        ...(tradingConfig.strategyType === "volume_breakout" ? {
          lookbackPeriod: Number(tradingConfig.lookbackPeriod) || 20,
          volumeMultiplier: Number(tradingConfig.volumeMultiplier) || 1.5,
        } : {}),
        ...(tradingConfig.strategyType === "multi_indicator" ? {
          confluenceThreshold: Number(tradingConfig.confluenceThreshold) || 3,
        } : {}),
        ...(tradingConfig.strategyType === "mean_reversion" ? {
          bbPeriod: Number(tradingConfig.bbPeriod) || 20,
          bbStdDev: Number(tradingConfig.bbStdDev) || 2,
        } : {}),
        // Friction params
        ...(tradingConfig.spreadPips ? { spreadPips: Number(tradingConfig.spreadPips) } : {}),
        ...(tradingConfig.slippagePips ? { slippagePips: Number(tradingConfig.slippagePips) } : {}),
        ...(tradingConfig.commissionPerLot ? { commissionPerLot: Number(tradingConfig.commissionPerLot) } : {}),
        // Multi-timeframe
        ...(tradingConfig.useMultiTimeframe ? {
          useMultiTimeframe: true,
          htfTrendMethod: tradingConfig.htfTrendMethod,
        } : {}),
        // Position sizing
        ...(tradingConfig.positionSizing !== "fixed" ? {
          positionSizing: tradingConfig.positionSizing,
          riskPercentPerTrade: Number(tradingConfig.riskPercentPerTrade) || 1,
          ...(tradingConfig.positionSizing === "atr_based" ? {
            atrMultiplier: Number(tradingConfig.atrMultiplier) || 1.5,
          } : {}),
        } : {}),
        // Regime filter
        ...(tradingConfig.useRegimeFilter ? {
          useRegimeFilter: true,
          regimeMethod: tradingConfig.regimeMethod,
        } : {}),
      };
    } else {
      config = {
        sport: sportsConfig.sport,
        league: sportsConfig.league || undefined,
        market: sportsConfig.market,
        modelType: sportsConfig.modelType,
        oddsFormat: sportsConfig.oddsFormat,
        stakingStrategy: sportsConfig.stakingStrategy,
        baseStake: Number(sportsConfig.baseStake) || 10,
        initialBankroll: Number(sportsConfig.bankroll) || 1000,
        minEdgePercent: Number(sportsConfig.minEdgePercent) || 3,
        minOdds: Number(sportsConfig.minOdds) || 1.2,
        maxOdds: Number(sportsConfig.maxOdds) || 10,
        maxStakePercentBankroll: Number(sportsConfig.maxStakePercentBankroll) || 5,
        maxOpenBets: Number(sportsConfig.maxOpenBets) || 10,
      };
    }

    try {
      const result = await apiFetch<{ strategy: Strategy }>("/api/v1/strategies", {
        token,
        method: "POST",
        body: JSON.stringify({
          organizationId: selectedOrgId,
          name: createForm.name.trim(),
          description: createForm.description.trim() || undefined,
          lane: createForm.lane,
          config,
        }),
      });
      setCreateForm({ name: "", description: "", lane: "trading" });
      setTradingConfig({
        pair: "EURUSD", timeframe: "H1", lotSize: "0.01", takeProfit: "", stopLoss: "",
        strategyType: "sma_crossover", fastPeriod: "10", slowPeriod: "20",
        rsiPeriod: "14", rsiOverbought: "70", rsiOversold: "30", lookbackPeriod: "20",
        macdFast: "12", macdSlow: "26", macdSignal: "9",
        bbPeriod: "20", bbStdDev: "2",
        emaFast: "8", emaMid: "21", emaSlow: "55",
        stochKPeriod: "14", stochDPeriod: "3",
        supertrendPeriod: "10", supertrendMultiplier: "3",
        volumeMultiplier: "1.5", confluenceThreshold: "3",
        spreadPips: "", slippagePips: "0.5", commissionPerLot: "7",
        useMultiTimeframe: false, htfTrendMethod: "ema",
        positionSizing: "fixed", riskPercentPerTrade: "1", atrMultiplier: "1.5",
        useRegimeFilter: false, regimeMethod: "adx",
      });
      setSportsConfig({
        sport: "soccer", league: "", market: "h2h", modelType: "elo",
        oddsFormat: "decimal", stakingStrategy: "flat", baseStake: "10",
        bankroll: "1000", minEdgePercent: "3", minOdds: "1.2", maxOdds: "10",
        maxStakePercentBankroll: "5", maxOpenBets: "10",
      });
      setShowCreate(false);
      router.push(`/strategies/${result.strategy.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create strategy");
    } finally {
      setCreating(false);
    }
  };

  const filtered = strategies.filter((s) => {
    if (laneFilter !== "all" && s.lane !== laneFilter) return false;
    if (search && !s.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const laneCounts = {
    all: strategies.length,
    trading: strategies.filter((s) => s.lane === "trading").length,
    sports: strategies.filter((s) => s.lane === "sports").length,
  };

  return (
    <AppLayout>
      <PageHeader
        title="Strategies"
        description="Versioned strategy library for trading and sports betting"
        action={
          <Button variant="primary" onClick={() => setShowCreate(true)}>
            New Strategy
          </Button>
        }
      />

      {error && (
        <div className="mb-6 p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {/* Org Selector */}
      <div className="mb-6 max-w-xs">
        <Select
          label="Organization"
          value={selectedOrgId}
          onChange={(e) => setSelectedOrgId(e.target.value)}
          options={[
            { value: "", label: orgs.length === 0 ? "No organizations" : "Select organization" },
            ...orgs.map((org) => ({ value: org.id, label: org.name })),
          ]}
        />
      </div>

      {/* Lane Tabs + Search */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
          {LANE_TABS.map((tab) => (
            <button
              key={tab.value}
              onClick={() => setLaneFilter(tab.value)}
              className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                laneFilter === tab.value
                  ? "bg-[var(--accent-primary)] text-white font-medium"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
              }`}
            >
              {tab.label}
              <span className="ml-1.5 text-xs opacity-70">
                {laneCounts[tab.value as keyof typeof laneCounts]}
              </span>
            </button>
          ))}
        </div>
        <div className="w-full sm:w-64">
          <Input
            placeholder="Search strategies..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Strategy Grid */}
      {loading ? (
        <Card padding="lg">
          <p className="text-sm text-[var(--text-tertiary)]">Loading strategies...</p>
        </Card>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={search ? "No matching strategies" : "No strategies yet"}
          description={
            search
              ? "Try a different search term or clear the filter."
              : "A strategy defines your trading logic or betting model. Once created, you'll version it, backtest, promote the best version, then deploy — all governed and tracked."
          }
          action={
            !search ? (
              <Button variant="primary" onClick={() => setShowCreate(true)}>
                Create Strategy
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((strategy) => {
            const promoted = strategy.versions?.find((v) => v.isPromoted);
            return (
              <Link key={strategy.id} href={`/strategies/${strategy.id}`}>
                <Card hover className="h-full">
                  <CardContent className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                          {strategy.name}
                        </p>
                        {strategy.description && (
                          <p className="text-xs text-[var(--text-tertiary)] mt-0.5 line-clamp-2">
                            {strategy.description}
                          </p>
                        )}
                      </div>
                      <Badge variant={strategy.lane === "trading" ? "info" : "success"} size="sm">
                        {strategy.lane}
                      </Badge>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-[var(--text-tertiary)]">
                      <span className="font-medium text-[var(--text-secondary)]">
                        v{strategy.currentVersion}
                      </span>
                      {promoted && (
                        <Badge variant="success" size="sm">
                          {promoted.label || `v${promoted.version}`} active
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
                      <span className="text-[10px] text-[var(--text-tertiary)]">
                        {new Date(strategy.updatedAt ?? strategy.createdAt).toLocaleDateString()}
                      </span>
                      <svg
                        className="w-4 h-4 text-[var(--text-tertiary)]"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M9 5l7 7-7 7"
                        />
                      </svg>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      <Modal
        isOpen={showCreate}
        onClose={() => setShowCreate(false)}
        title="Create Strategy"
        description="Define a new trading algorithm or sports betting model. This creates the strategy with an initial v1 — you can clone and iterate from there."
      >
        <form onSubmit={createStrategy} className="space-y-4">
          <div className="p-3 rounded-lg bg-[var(--accent-primary)]/5 border border-[var(--accent-primary)]/10">
            <p className="text-xs text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">What happens next:</strong>{" "}
              After creation, you&apos;ll land on the strategy detail page where you can clone versions, run backtests, set promotion policies, and deploy.
            </p>
          </div>
          <Input
            label="Name"
            value={createForm.name}
            onChange={(e) => setCreateForm((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="My Trading Strategy"
            required
          />
          <Textarea
            label="Description"
            value={createForm.description}
            onChange={(e) => setCreateForm((prev) => ({ ...prev, description: e.target.value }))}
            placeholder="Brief description of this strategy"
          />
          <Select
            label="Lane"
            value={createForm.lane}
            onChange={(e) => setCreateForm((prev) => ({ ...prev, lane: e.target.value }))}
            options={[
              { value: "trading", label: "Trading" },
              { value: "sports", label: "Sports Betting" },
            ]}
          />
          {/* Lane-specific config fields */}
          {createForm.lane === "trading" ? (
            <div className="space-y-3">
              <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
                Trading Configuration
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  label="Pair"
                  value={tradingConfig.pair}
                  onChange={(e) => setTradingConfig((prev) => ({ ...prev, pair: e.target.value }))}
                  options={TRADING_PAIRS.map((p) => ({ value: p, label: p }))}
                />
                <Select
                  label="Timeframe"
                  value={tradingConfig.timeframe}
                  onChange={(e) => setTradingConfig((prev) => ({ ...prev, timeframe: e.target.value }))}
                  options={TIMEFRAMES.map((t) => ({ value: t, label: t }))}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  label="Lot Size"
                  type="number"
                  min={0.01}
                  step={0.01}
                  value={tradingConfig.lotSize}
                  onChange={(e) => setTradingConfig((prev) => ({ ...prev, lotSize: e.target.value }))}
                />
                <Input
                  label="Take Profit (pips)"
                  type="number"
                  min={0}
                  value={tradingConfig.takeProfit}
                  onChange={(e) => setTradingConfig((prev) => ({ ...prev, takeProfit: e.target.value }))}
                  placeholder="Optional"
                />
                <Input
                  label="Stop Loss (pips)"
                  type="number"
                  min={0}
                  value={tradingConfig.stopLoss}
                  onChange={(e) => setTradingConfig((prev) => ({ ...prev, stopLoss: e.target.value }))}
                  placeholder="Optional"
                />
              </div>
              <Select
                label="Strategy Type"
                value={tradingConfig.strategyType}
                onChange={(e) => setTradingConfig((prev) => ({ ...prev, strategyType: e.target.value }))}
                options={STRATEGY_TYPES}
              />
              {tradingConfig.strategyType === "sma_crossover" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Fast Period"
                    type="number"
                    min={2}
                    value={tradingConfig.fastPeriod}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, fastPeriod: e.target.value }))}
                  />
                  <Input
                    label="Slow Period"
                    type="number"
                    min={5}
                    value={tradingConfig.slowPeriod}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, slowPeriod: e.target.value }))}
                  />
                </div>
              )}
              {tradingConfig.strategyType === "rsi_reversal" && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    label="RSI Period"
                    type="number"
                    min={2}
                    value={tradingConfig.rsiPeriod}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, rsiPeriod: e.target.value }))}
                  />
                  <Input
                    label="Overbought"
                    type="number"
                    min={50}
                    max={100}
                    value={tradingConfig.rsiOverbought}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, rsiOverbought: e.target.value }))}
                  />
                  <Input
                    label="Oversold"
                    type="number"
                    min={0}
                    max={50}
                    value={tradingConfig.rsiOversold}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, rsiOversold: e.target.value }))}
                  />
                </div>
              )}
              {tradingConfig.strategyType === "breakout" && (
                <Input
                  label="Lookback Period"
                  type="number"
                  min={5}
                  value={tradingConfig.lookbackPeriod}
                  onChange={(e) => setTradingConfig((prev) => ({ ...prev, lookbackPeriod: e.target.value }))}
                />
              )}
              {tradingConfig.strategyType === "macd_crossover" && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    label="MACD Fast"
                    type="number"
                    min={2}
                    value={tradingConfig.macdFast}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, macdFast: e.target.value }))}
                  />
                  <Input
                    label="MACD Slow"
                    type="number"
                    min={5}
                    value={tradingConfig.macdSlow}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, macdSlow: e.target.value }))}
                  />
                  <Input
                    label="Signal Period"
                    type="number"
                    min={2}
                    value={tradingConfig.macdSignal}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, macdSignal: e.target.value }))}
                  />
                </div>
              )}
              {tradingConfig.strategyType === "bollinger_bounce" && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    label="BB Period"
                    type="number"
                    min={5}
                    value={tradingConfig.bbPeriod}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, bbPeriod: e.target.value }))}
                  />
                  <Input
                    label="Std Dev Multiplier"
                    type="number"
                    min={0.5}
                    step={0.1}
                    value={tradingConfig.bbStdDev}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, bbStdDev: e.target.value }))}
                  />
                  <Input
                    label="RSI Period"
                    type="number"
                    min={2}
                    value={tradingConfig.rsiPeriod}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, rsiPeriod: e.target.value }))}
                  />
                </div>
              )}
              {tradingConfig.strategyType === "ema_ribbon" && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    label="Fast EMA"
                    type="number"
                    min={2}
                    value={tradingConfig.emaFast}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, emaFast: e.target.value }))}
                  />
                  <Input
                    label="Mid EMA"
                    type="number"
                    min={5}
                    value={tradingConfig.emaMid}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, emaMid: e.target.value }))}
                  />
                  <Input
                    label="Slow EMA"
                    type="number"
                    min={10}
                    value={tradingConfig.emaSlow}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, emaSlow: e.target.value }))}
                  />
                </div>
              )}
              {tradingConfig.strategyType === "stochastic_rsi" && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    label="Stoch %K Period"
                    type="number"
                    min={2}
                    value={tradingConfig.stochKPeriod}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, stochKPeriod: e.target.value }))}
                  />
                  <Input
                    label="Stoch %D Period"
                    type="number"
                    min={2}
                    value={tradingConfig.stochDPeriod}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, stochDPeriod: e.target.value }))}
                  />
                  <Input
                    label="RSI Period"
                    type="number"
                    min={2}
                    value={tradingConfig.rsiPeriod}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, rsiPeriod: e.target.value }))}
                  />
                </div>
              )}
              {tradingConfig.strategyType === "supertrend" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="ATR Period"
                    type="number"
                    min={2}
                    value={tradingConfig.supertrendPeriod}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, supertrendPeriod: e.target.value }))}
                  />
                  <Input
                    label="Multiplier"
                    type="number"
                    min={0.5}
                    step={0.1}
                    value={tradingConfig.supertrendMultiplier}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, supertrendMultiplier: e.target.value }))}
                  />
                </div>
              )}
              {tradingConfig.strategyType === "volume_breakout" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Lookback Period"
                    type="number"
                    min={5}
                    value={tradingConfig.lookbackPeriod}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, lookbackPeriod: e.target.value }))}
                  />
                  <Input
                    label="Volume Spike Multiplier"
                    type="number"
                    min={1}
                    step={0.1}
                    value={tradingConfig.volumeMultiplier}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, volumeMultiplier: e.target.value }))}
                  />
                </div>
              )}
              {tradingConfig.strategyType === "multi_indicator" && (
                <Input
                  label="Confluence Threshold (out of 5)"
                  type="number"
                  min={1}
                  max={5}
                  value={tradingConfig.confluenceThreshold}
                  onChange={(e) => setTradingConfig((prev) => ({ ...prev, confluenceThreshold: e.target.value }))}
                />
              )}
              {tradingConfig.strategyType === "mean_reversion" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="BB Period"
                    type="number"
                    min={5}
                    value={tradingConfig.bbPeriod}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, bbPeriod: e.target.value }))}
                  />
                  <Input
                    label="Std Dev Multiplier"
                    type="number"
                    min={0.5}
                    step={0.1}
                    value={tradingConfig.bbStdDev}
                    onChange={(e) => setTradingConfig((prev) => ({ ...prev, bbStdDev: e.target.value }))}
                  />
                </div>
              )}

              {/* Advanced Settings */}
              <details className="group">
                <summary className="cursor-pointer text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider flex items-center gap-1.5 select-none">
                  <svg className="w-3 h-3 transition-transform group-open:rotate-90" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                  Advanced Settings
                </summary>
                <div className="mt-3 space-y-3 pl-1">
                  <p className="text-[10px] text-[var(--text-tertiary)]">
                    Friction modeling — adds realistic spread, slippage, and commission to backtests.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Input
                      label="Spread (pips)"
                      type="number"
                      min={0}
                      step={0.1}
                      value={tradingConfig.spreadPips}
                      onChange={(e) => setTradingConfig((prev) => ({ ...prev, spreadPips: e.target.value }))}
                      placeholder="Auto"
                    />
                    <Input
                      label="Slippage (pips)"
                      type="number"
                      min={0}
                      step={0.1}
                      value={tradingConfig.slippagePips}
                      onChange={(e) => setTradingConfig((prev) => ({ ...prev, slippagePips: e.target.value }))}
                    />
                    <Input
                      label="Commission ($/lot)"
                      type="number"
                      min={0}
                      step={0.5}
                      value={tradingConfig.commissionPerLot}
                      onChange={(e) => setTradingConfig((prev) => ({ ...prev, commissionPerLot: e.target.value }))}
                    />
                  </div>
                  <div className="pt-2 border-t border-[var(--border-subtle)]">
                    <p className="text-[10px] text-[var(--text-tertiary)] mb-2">
                      Multi-timeframe — filters signals by the trend on a higher timeframe.
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tradingConfig.useMultiTimeframe}
                          onChange={(e) => setTradingConfig((prev) => ({ ...prev, useMultiTimeframe: e.target.checked }))}
                          className="rounded border-[var(--border-default)] text-[var(--accent-primary)]"
                        />
                        <span className="text-sm text-[var(--text-secondary)]">Enable MTF Filter</span>
                      </label>
                      {tradingConfig.useMultiTimeframe && (
                        <Select
                          label="HTF Trend Method"
                          value={tradingConfig.htfTrendMethod}
                          onChange={(e) => setTradingConfig((prev) => ({ ...prev, htfTrendMethod: e.target.value }))}
                          options={[
                            { value: "ema", label: "EMA (21/55)" },
                            { value: "adx", label: "ADX + SMA" },
                            { value: "sma200", label: "SMA 200" },
                          ]}
                        />
                      )}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[var(--border-subtle)]">
                    <p className="text-[10px] text-[var(--text-tertiary)] mb-2">
                      Position sizing — dynamically adjust lot size based on risk management rules.
                    </p>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Select
                        label="Position Sizing"
                        value={tradingConfig.positionSizing}
                        onChange={(e) => setTradingConfig((prev) => ({ ...prev, positionSizing: e.target.value }))}
                        options={[
                          { value: "fixed", label: "Fixed Lot" },
                          { value: "atr_based", label: "ATR-Based" },
                          { value: "percent_risk", label: "Percent Risk" },
                          { value: "kelly", label: "Kelly Criterion" },
                        ]}
                      />
                      {tradingConfig.positionSizing !== "fixed" && (
                        <Input
                          label="Risk Per Trade (%)"
                          type="number"
                          min={0.1}
                          max={10}
                          step={0.1}
                          value={tradingConfig.riskPercentPerTrade}
                          onChange={(e) => setTradingConfig((prev) => ({ ...prev, riskPercentPerTrade: e.target.value }))}
                        />
                      )}
                      {tradingConfig.positionSizing === "atr_based" && (
                        <Input
                          label="ATR Multiplier"
                          type="number"
                          min={0.5}
                          max={5}
                          step={0.1}
                          value={tradingConfig.atrMultiplier}
                          onChange={(e) => setTradingConfig((prev) => ({ ...prev, atrMultiplier: e.target.value }))}
                        />
                      )}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[var(--border-subtle)]">
                    <p className="text-[10px] text-[var(--text-tertiary)] mb-2">
                      Regime filter — only trades when market conditions suit the strategy type.
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tradingConfig.useRegimeFilter}
                          onChange={(e) => setTradingConfig((prev) => ({ ...prev, useRegimeFilter: e.target.checked }))}
                          className="rounded border-[var(--border-default)] text-[var(--accent-primary)]"
                        />
                        <span className="text-sm text-[var(--text-secondary)]">Enable Regime Filter</span>
                      </label>
                      {tradingConfig.useRegimeFilter && (
                        <Select
                          label="Detection Method"
                          value={tradingConfig.regimeMethod}
                          onChange={(e) => setTradingConfig((prev) => ({ ...prev, regimeMethod: e.target.value }))}
                          options={[
                            { value: "adx", label: "ADX (Trend Strength)" },
                            { value: "volatility", label: "Volatility (ATR)" },
                            { value: "slope", label: "Slope (Regression)" },
                          ]}
                        />
                      )}
                    </div>
                  </div>
                </div>
              </details>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
                Sports Configuration
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  label="Sport"
                  value={sportsConfig.sport}
                  onChange={(e) => setSportsConfig((prev) => ({ ...prev, sport: e.target.value }))}
                  options={[
                    { value: "soccer", label: "Soccer" },
                    { value: "basketball", label: "Basketball" },
                    { value: "tennis", label: "Tennis" },
                    { value: "american_football", label: "American Football" },
                    { value: "ice_hockey", label: "Ice Hockey" },
                  ]}
                />
                <Input
                  label="League"
                  value={sportsConfig.league}
                  onChange={(e) => setSportsConfig((prev) => ({ ...prev, league: e.target.value }))}
                  placeholder="e.g. epl, la_liga (optional)"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Select
                  label="Prediction Model"
                  value={sportsConfig.modelType}
                  onChange={(e) => setSportsConfig((prev) => ({ ...prev, modelType: e.target.value }))}
                  options={[
                    { value: "elo", label: "ELO Rating" },
                    { value: "poisson", label: "Poisson Distribution" },
                    { value: "composite", label: "Composite (ELO + Poisson)" },
                  ]}
                />
                <Select
                  label="Market"
                  value={sportsConfig.market}
                  onChange={(e) => setSportsConfig((prev) => ({ ...prev, market: e.target.value }))}
                  options={[
                    { value: "h2h", label: "Match Winner" },
                    { value: "totals", label: "Over/Under" },
                    { value: "spreads", label: "Spread/Handicap" },
                  ]}
                />
                <Select
                  label="Staking Method"
                  value={sportsConfig.stakingStrategy}
                  onChange={(e) => setSportsConfig((prev) => ({ ...prev, stakingStrategy: e.target.value }))}
                  options={[
                    { value: "flat", label: "Flat Stake" },
                    { value: "kelly", label: "Kelly Criterion (1/4)" },
                    { value: "percentage", label: "% of Bankroll" },
                  ]}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  label="Base Stake"
                  type="number"
                  min={1}
                  step={1}
                  value={sportsConfig.baseStake}
                  onChange={(e) => setSportsConfig((prev) => ({ ...prev, baseStake: e.target.value }))}
                />
                <Input
                  label="Initial Bankroll"
                  type="number"
                  min={100}
                  step={100}
                  value={sportsConfig.bankroll}
                  onChange={(e) => setSportsConfig((prev) => ({ ...prev, bankroll: e.target.value }))}
                />
                <Input
                  label="Min Edge %"
                  type="number"
                  min={0.5}
                  max={20}
                  step={0.5}
                  value={sportsConfig.minEdgePercent}
                  onChange={(e) => setSportsConfig((prev) => ({ ...prev, minEdgePercent: e.target.value }))}
                />
              </div>
              <details className="group">
                <summary className="cursor-pointer text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider flex items-center gap-1.5 select-none">
                  <svg className="w-3 h-3 transition-transform group-open:rotate-90" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                  Risk Controls
                </summary>
                <div className="mt-3 space-y-3 pl-1">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Select
                      label="Odds Format"
                      value={sportsConfig.oddsFormat}
                      onChange={(e) => setSportsConfig((prev) => ({ ...prev, oddsFormat: e.target.value }))}
                      options={[
                        { value: "decimal", label: "Decimal" },
                        { value: "american", label: "American" },
                      ]}
                    />
                    <Input
                      label="Max Open Bets"
                      type="number"
                      min={1}
                      max={50}
                      value={sportsConfig.maxOpenBets}
                      onChange={(e) => setSportsConfig((prev) => ({ ...prev, maxOpenBets: e.target.value }))}
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Input
                      label="Min Odds"
                      type="number"
                      min={1.01}
                      step={0.1}
                      value={sportsConfig.minOdds}
                      onChange={(e) => setSportsConfig((prev) => ({ ...prev, minOdds: e.target.value }))}
                    />
                    <Input
                      label="Max Odds"
                      type="number"
                      min={1.5}
                      step={0.5}
                      value={sportsConfig.maxOdds}
                      onChange={(e) => setSportsConfig((prev) => ({ ...prev, maxOdds: e.target.value }))}
                    />
                    <Input
                      label="Max Stake % Bankroll"
                      type="number"
                      min={1}
                      max={25}
                      step={0.5}
                      value={sportsConfig.maxStakePercentBankroll}
                      onChange={(e) => setSportsConfig((prev) => ({ ...prev, maxStakePercentBankroll: e.target.value }))}
                    />
                  </div>
                </div>
              </details>
            </div>
          )}
          <div className="flex justify-end gap-3">
            <Button variant="ghost" type="button" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={creating}>
              Create Strategy
            </Button>
          </div>
        </form>
      </Modal>
    </AppLayout>
  );
}

export default function StrategiesPage() {
  return (
    <Suspense>
      <StrategiesContent />
    </Suspense>
  );
}
