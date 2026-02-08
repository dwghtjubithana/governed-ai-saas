"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { StepProgress } from "@/components/ui/ProgressBar";
import type { Strategy, StrategyVersion, Deployment } from "@/lib/strategy-api";
import { VersionList } from "@/components/strategies/VersionList";
import { VersionCompare } from "@/components/strategies/VersionCompare";
import { BacktestTable } from "@/components/strategies/BacktestTable";
import { DeploymentPanel } from "@/components/strategies/DeploymentPanel";
import { PromotionEngine } from "@/components/strategies/PromotionEngine";
import { PerformanceAnalytics } from "@/components/strategies/PerformanceAnalytics";
import { VersionComparisonTable } from "@/components/strategies/VersionComparisonTable";
import { BettingAnalytics } from "@/components/strategies/BettingAnalytics";
import { WalkForwardResults } from "@/components/strategies/WalkForwardResults";
import { SportsBacktestResults } from "@/components/strategies/SportsBacktestResults";
import { CorrelationMatrix } from "@/components/strategies/CorrelationMatrix";
import { ModelCalibrationChart } from "@/components/strategies/ModelCalibrationChart";
import { fetchModelAccuracy } from "@/lib/analytics-api";

type Tab = "versions" | "backtests" | "analytics" | "deployment" | "promotion";

const TABS: Array<{ value: Tab; label: string }> = [
  { value: "versions", label: "Versions" },
  { value: "backtests", label: "Backtests & Simulations" },
  { value: "analytics", label: "Analytics" },
  { value: "deployment", label: "Deployment" },
  { value: "promotion", label: "Promotion Engine" },
];

export default function StrategyDetailPage() {
  const { token } = useAuth();
  const params = useParams();
  const router = useRouter();
  const strategyId = Array.isArray(params?.id) ? params.id[0] : params?.id;

  const [strategy, setStrategy] = useState<Strategy | null>(null);
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("versions");

  const loadStrategy = async () => {
    if (!token || !strategyId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<Strategy>(`/api/v1/strategies/${strategyId}`, { token });
      setStrategy(data);
      const deploymentData = await apiFetch<Deployment[]>(
        `/api/v1/strategies/${strategyId}/deployments`,
        { token },
      );
      setDeployments(deploymentData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load strategy");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStrategy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, strategyId]);

  if (loading) {
    return (
      <AppLayout>
        <div className="p-6">
          <p className="text-sm text-[var(--text-tertiary)]">Loading strategy...</p>
        </div>
      </AppLayout>
    );
  }

  if (!strategy) {
    return (
      <AppLayout>
        <div className="p-6">
          <p className="text-sm text-[var(--text-tertiary)]">Strategy not found.</p>
          <button
            onClick={() => router.push("/strategies")}
            className="mt-2 text-sm text-[var(--accent-primary)] hover:underline"
          >
            Back to Strategies
          </button>
        </div>
      </AppLayout>
    );
  }

  const promotedVersion = strategy.versions?.find((v) => v.isPromoted);
  const activeDeployment = deployments.find(
    (d) => d.status === "running" || d.status === "paused",
  );

  // Lifecycle progress computation
  const LIFECYCLE_STEPS = ["Create", "Version", "Test", "Promote", "Deploy"];
  const versions = strategy.versions ?? [];
  const hasMultipleVersions = versions.length >= 2;
  const hasBacktests = versions.some(
    (v) => (v.backtests?.length ?? 0) > 0 || (v.simulations?.length ?? 0) > 0,
  );
  const hasPromotion = !!promotedVersion;
  const hasDeployment = deployments.length > 0;

  const lifecycleStep = hasDeployment ? 4 : hasPromotion ? 3 : hasBacktests ? 2 : hasMultipleVersions ? 1 : 0;
  const completedSteps: number[] = [0]; // Create is always done
  if (hasMultipleVersions) completedSteps.push(1);
  if (hasBacktests) completedSteps.push(2);
  if (hasPromotion) completedSteps.push(3);
  if (hasDeployment) completedSteps.push(4);

  const LIFECYCLE_HINTS: Record<number, string> = {
    0: "Clone this version to create a variant with different parameters.",
    1: "Run backtests or simulations to compare version performance.",
    2: "Promote your best-performing version to make it the active one.",
    3: "Deploy the promoted version in paper or live mode.",
    4: "Strategy is deployed. Monitor performance and iterate with new versions.",
  };

  const LIFECYCLE_TAB_MAP: Record<number, Tab> = {
    0: "versions",
    1: "backtests",
    2: "promotion",
    3: "deployment",
  };

  return (
    <AppLayout>
      <PageHeader
        title={strategy.name}
        description={strategy.description || "Strategy versions and performance"}
        backLink={{ href: "/strategies", label: "Back to strategies" }}
        action={
          <div className="flex items-center gap-2">
            <Badge variant={strategy.lane === "trading" ? "info" : "success"}>
              {strategy.lane}
            </Badge>
            {promotedVersion && (
              <Badge variant="success" size="sm">
                {promotedVersion.label || `v${promotedVersion.version}`} active
              </Badge>
            )}
            {activeDeployment && (
              <Badge variant={activeDeployment.mode === "live" ? "error" : "info"} size="sm">
                {activeDeployment.mode} {activeDeployment.status}
              </Badge>
            )}
          </div>
        }
      />

      {error && (
        <div className="mb-6 p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {/* Stats Row */}
      <div className="grid gap-4 sm:grid-cols-4 mb-6">
        <Card padding="md" className="border-l-4 border-l-[var(--accent-primary)]">
          <p className="text-xs text-[var(--text-tertiary)] uppercase">Versions</p>
          <p className="text-2xl font-semibold text-[var(--text-primary)]">
            {strategy.versions?.length ?? 0}
          </p>
        </Card>
        <Card padding="md" className="border-l-4 border-l-[var(--accent-success)]">
          <p className="text-xs text-[var(--text-tertiary)] uppercase">Active Version</p>
          <p className="text-lg font-semibold text-[var(--text-primary)] truncate">
            {promotedVersion?.label || `v${promotedVersion?.version ?? "-"}`}
          </p>
        </Card>
        <Card padding="md" className="border-l-4 border-l-blue-500">
          <p className="text-xs text-[var(--text-tertiary)] uppercase">Deployments</p>
          <p className="text-2xl font-semibold text-[var(--text-primary)]">
            {deployments.length}
          </p>
        </Card>
        <Card padding="md" className="border-l-4 border-l-[var(--accent-secondary)]">
          <p className="text-xs text-[var(--text-tertiary)] uppercase">Policy</p>
          <p className="text-lg font-semibold text-[var(--text-primary)]">
            {strategy.promotionPolicy ? "Configured" : "Not set"}
          </p>
        </Card>
      </div>

      {/* Strategy Lifecycle Progress */}
      <Card padding="md" className="mb-6">
        <div className="flex items-center justify-between mb-3">
          <div>
            <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
              Strategy Lifecycle
            </p>
            <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">
              {LIFECYCLE_HINTS[lifecycleStep]}
            </p>
          </div>
          {lifecycleStep < 4 && (
            <button
              onClick={() => setActiveTab(LIFECYCLE_TAB_MAP[lifecycleStep])}
              className="text-xs text-[var(--accent-primary)] hover:underline flex-shrink-0"
            >
              Go to next step &rarr;
            </button>
          )}
        </div>
        <StepProgress
          steps={LIFECYCLE_STEPS}
          currentStep={lifecycleStep}
          completedSteps={completedSteps}
        />
      </Card>

      {/* Tab Bar */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] mb-6 overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.value}
            onClick={() => setActiveTab(tab.value)}
            className={`px-4 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
              activeTab === tab.value
                ? "bg-[var(--accent-primary)] text-white font-medium"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <Card>
        <CardContent>
          {activeTab === "versions" && (
            <div className="space-y-6">
              <VersionList
                strategy={strategy}
                token={token!}
                onReload={loadStrategy}
                onLogRun={() => {
                  setActiveTab("backtests");
                }}
              />
              {(strategy.versions?.length ?? 0) >= 2 && (
                <div className="border-t border-[var(--border-subtle)] pt-6">
                  <p className="text-sm font-medium text-[var(--text-primary)] mb-4">
                    Compare Versions
                  </p>
                  <VersionCompare versions={strategy.versions ?? []} />
                </div>
              )}
            </div>
          )}

          {activeTab === "backtests" && (
            <div className="space-y-6">
              <BacktestTable
                strategy={strategy}
                token={token!}
                onReload={loadStrategy}
              />
              {strategy.lane === "trading" && (
                <WalkForwardSection strategyId={strategy.id} token={token!} />
              )}
              {strategy.lane === "sports" && (
                <SportsBacktestSection strategyId={strategy.id} token={token!} />
              )}
            </div>
          )}

          {activeTab === "analytics" && (
            <div className="space-y-8">
              {/* Performance Analytics — needs an active deployment */}
              {activeDeployment ? (
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)] mb-3">
                    Deployment Performance
                  </p>
                  <PerformanceAnalytics
                    deploymentId={activeDeployment.id}
                    versionId={activeDeployment.strategyVersionId ?? undefined}
                  />
                </div>
              ) : deployments.length > 0 ? (
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)] mb-3">
                    Last Deployment Performance
                  </p>
                  <PerformanceAnalytics
                    deploymentId={deployments[0].id}
                    versionId={deployments[0].strategyVersionId ?? undefined}
                  />
                </div>
              ) : (
                <Card padding="lg">
                  <p className="text-sm text-[var(--text-tertiary)]">
                    Deploy a strategy version to see performance analytics.
                  </p>
                </Card>
              )}

              {/* Betting-specific analytics for sports lane */}
              {strategy.lane === "sports" && (activeDeployment || deployments.length > 0) && (
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)] mb-3">
                    Betting Analytics
                  </p>
                  <BettingAnalytics
                    deploymentId={activeDeployment?.id ?? deployments[0].id}
                  />
                </div>
              )}

              {/* Version comparison — always available if multiple versions */}
              {(strategy.versions?.length ?? 0) >= 2 && (
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)] mb-3">
                    Version Comparison
                  </p>
                  <VersionComparisonTable strategyId={strategy.id} />
                </div>
              )}

              {/* Correlation Matrix — for trading lane with multiple backtests */}
              {strategy.lane === "trading" && (
                <CorrelationSection strategyId={strategy.id} token={token!} />
              )}

              {/* Model Calibration — for sports lane with deployments */}
              {strategy.lane === "sports" && (activeDeployment || deployments.length > 0) && (
                <ModelCalibrationSection
                  deploymentId={activeDeployment?.id ?? deployments[0].id}
                  token={token!}
                />
              )}
            </div>
          )}

          {activeTab === "deployment" && (
            <DeploymentPanel
              strategy={strategy}
              deployments={deployments}
              token={token!}
              onReload={loadStrategy}
            />
          )}

          {activeTab === "promotion" && (
            <PromotionEngine
              strategy={strategy}
              token={token!}
              onReload={loadStrategy}
            />
          )}
        </CardContent>
      </Card>
    </AppLayout>
  );
}

// ─── Self-fetching wrapper sections ─────────────────────────────────

function WalkForwardSection({ strategyId, token }: { strategyId: string; token: string }) {
  const [results, setResults] = useState<Array<{ id: string; config: Record<string, unknown>; result: Record<string, unknown> }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<Array<{ id: string; config: Record<string, unknown>; result: Record<string, unknown> }>>(
      `/api/v1/strategies/${strategyId}/backtests?type=walk_forward`,
      { token },
    )
      .then(setResults)
      .catch(() => setResults([]))
      .finally(() => setLoading(false));
  }, [strategyId, token]);

  if (loading) return <p className="text-xs text-[var(--text-tertiary)] py-2">Loading walk-forward results...</p>;

  if (results.length === 0) {
    return (
      <Card padding="lg">
        <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider mb-1">
          Walk-Forward Optimization
        </p>
        <p className="text-sm text-[var(--text-tertiary)]">
          No walk-forward tests yet. Run one from the backtest API to validate strategy robustness.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
        Walk-Forward Results
      </p>
      {results.map((r) => (
        <WalkForwardResults key={r.id} result={r.result as unknown as Parameters<typeof WalkForwardResults>[0]["result"]} />
      ))}
    </div>
  );
}

function SportsBacktestSection({ strategyId, token }: { strategyId: string; token: string }) {
  const [results, setResults] = useState<Array<{ id: string; result: Record<string, unknown> }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<Array<{ id: string; result: Record<string, unknown> }>>(
      `/api/v1/strategies/${strategyId}/backtests?type=sports`,
      { token },
    )
      .then(setResults)
      .catch(() => setResults([]))
      .finally(() => setLoading(false));
  }, [strategyId, token]);

  if (loading) return <p className="text-xs text-[var(--text-tertiary)] py-2">Loading sports backtest results...</p>;

  if (results.length === 0) {
    return (
      <Card padding="lg">
        <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider mb-1">
          Sports Backtesting
        </p>
        <p className="text-sm text-[var(--text-tertiary)]">
          No sports backtests yet. Run one via the sports backtest API to evaluate model performance.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
        Sports Backtest Results
      </p>
      {results.map((r) => (
        <SportsBacktestResults key={r.id} result={r.result as unknown as Parameters<typeof SportsBacktestResults>[0]["result"]} />
      ))}
    </div>
  );
}

function CorrelationSection({ strategyId, token }: { strategyId: string; token: string }) {
  const [data, setData] = useState<{ pairs: string[]; matrix: number[][] } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ pairs: string[]; matrix: number[][] }>(
      `/api/v1/analytics/strategies/${strategyId}/correlations`,
      { token },
    )
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [strategyId, token]);

  if (loading) return <p className="text-xs text-[var(--text-tertiary)] py-2">Loading correlations...</p>;
  if (!data || data.pairs.length === 0) return null;

  return (
    <div>
      <p className="text-sm font-medium text-[var(--text-primary)] mb-3">Pair Correlations</p>
      <CorrelationMatrix pairs={data.pairs} matrix={data.matrix} />
    </div>
  );
}

function ModelCalibrationSection({ deploymentId, token }: { deploymentId: string; token: string }) {
  const [data, setData] = useState<{ totalPredictions: number; correctPredictions: number; accuracy: number; calibration: { predictedProb: number; actualWinRate: number; count: number }[] } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchModelAccuracy(deploymentId, token)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [deploymentId, token]);

  if (loading) return <p className="text-xs text-[var(--text-tertiary)] py-2">Loading model calibration...</p>;
  if (!data || data.totalPredictions === 0) return null;

  return (
    <div>
      <p className="text-sm font-medium text-[var(--text-primary)] mb-3">Model Calibration</p>
      <ModelCalibrationChart
        totalPredictions={data.totalPredictions}
        correctPredictions={data.correctPredictions}
        accuracy={data.accuracy}
        calibration={data.calibration}
      />
    </div>
  );
}
