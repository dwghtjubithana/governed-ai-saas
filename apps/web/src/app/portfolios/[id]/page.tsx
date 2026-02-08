"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Input";
import { ConfirmModal } from "@/components/ui/Modal";
import { PortfolioItemList } from "@/components/portfolios/PortfolioItemList";
import type { Deployment, DeploymentMode } from "@/lib/strategy-api";
import {
  deployPortfolio,
  stopDeployment as stopDep,
  pauseDeployment as pauseDep,
  resumeDeployment as resumeDep,
} from "@/lib/strategy-api";
import { PortfolioAnalytics } from "@/components/portfolios/PortfolioAnalytics";

type PortfolioItem = {
  id: string;
  weight: number;
  rules?: Record<string, unknown>;
  isActive: boolean;
  strategyVersionId: string;
  strategyVersion: {
    version: number;
    label?: string | null;
    strategy: { name: string };
  };
};

type Portfolio = {
  id: string;
  name: string;
  description?: string | null;
  lane: string;
  items: PortfolioItem[];
  organizationId?: string | null;
};

type StrategySummary = {
  id: string;
  name: string;
  lane: string;
  versions?: Array<{ id: string; version: number; label?: string | null }>;
};

type Tab = "items" | "analytics" | "deployment";

const TABS: Array<{ value: Tab; label: string }> = [
  { value: "items", label: "Strategies" },
  { value: "analytics", label: "Analytics" },
  { value: "deployment", label: "Deployment" },
];

function formatRelative(dateStr: string | null): string {
  if (!dateStr) return "-";
  const diff = Date.now() - new Date(dateStr).getTime();
  if (diff < 60_000) return "just now";
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)}h ago`;
  return `${Math.floor(diff / 86400_000)}d ago`;
}

export default function PortfolioDetailPage() {
  const { token } = useAuth();
  const params = useParams();
  const router = useRouter();
  const portfolioId = Array.isArray(params?.id) ? params.id[0] : params?.id;

  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("items");

  const [strategies, setStrategies] = useState<StrategySummary[]>([]);
  const [strategiesLoading, setStrategiesLoading] = useState(false);

  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [deploymentMode, setDeploymentMode] = useState<DeploymentMode>("paper");
  const [deploying, setDeploying] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [stopConfirm, setStopConfirm] = useState<string | null>(null);

  const loadPortfolio = async () => {
    if (!token || !portfolioId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<Portfolio>(`/api/v1/portfolios/${portfolioId}`, { token });
      setPortfolio(data);
      const deploymentData = await apiFetch<Deployment[]>(
        `/api/v1/portfolios/${portfolioId}/deployments`,
        { token },
      );
      setDeployments(deploymentData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load portfolio");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPortfolio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, portfolioId]);

  useEffect(() => {
    if (!token || !portfolio?.organizationId) return;
    const loadStrategies = async () => {
      setStrategiesLoading(true);
      try {
        const data = await apiFetch<StrategySummary[]>(
          `/api/v1/strategies?organizationId=${portfolio.organizationId}`,
          { token },
        );
        setStrategies(data);
      } catch {
        setStrategies([]);
      } finally {
        setStrategiesLoading(false);
      }
    };
    loadStrategies();
  }, [token, portfolio?.organizationId]);

  const activeDeployment = deployments.find(
    (d) => d.status === "running" || d.status === "paused",
  );
  const itemCount = portfolio?.items?.length ?? 0;
  const activeItemCount = portfolio?.items?.filter((i) => i.isActive).length ?? 0;
  const totalWeight = portfolio?.items?.reduce((s, i) => s + i.weight, 0) ?? 0;

  const startDeployment = async () => {
    if (!portfolioId) return;
    setDeploying(true);
    setError(null);
    try {
      await deployPortfolio(portfolioId, { mode: deploymentMode });
      await loadPortfolio();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start deployment");
    } finally {
      setDeploying(false);
    }
  };

  const handleStop = async (id: string) => {
    setActionLoading(id);
    setError(null);
    try {
      await stopDep(id);
      setStopConfirm(null);
      await loadPortfolio();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to stop deployment");
    } finally {
      setActionLoading(null);
    }
  };

  const handlePause = async (id: string) => {
    setActionLoading(id);
    try {
      await pauseDep(id);
      await loadPortfolio();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to pause deployment");
    } finally {
      setActionLoading(null);
    }
  };

  const handleResume = async (id: string) => {
    setActionLoading(id);
    try {
      await resumeDep(id);
      await loadPortfolio();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resume deployment");
    } finally {
      setActionLoading(null);
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="p-6">
          <p className="text-sm text-[var(--text-tertiary)]">Loading portfolio...</p>
        </div>
      </AppLayout>
    );
  }

  if (!portfolio) {
    return (
      <AppLayout>
        <div className="p-6">
          <p className="text-sm text-[var(--text-tertiary)]">Portfolio not found.</p>
          <button
            onClick={() => router.push("/portfolios")}
            className="mt-2 text-sm text-[var(--accent-primary)] hover:underline"
          >
            Back to Portfolios
          </button>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <PageHeader
        title={portfolio.name}
        description={portfolio.description || "Portfolio configuration and deployment"}
        backLink={{ href: "/portfolios", label: "Back to portfolios" }}
        action={
          <div className="flex items-center gap-2">
            <Badge variant={portfolio.lane === "trading" ? "info" : "success"}>
              {portfolio.lane}
            </Badge>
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
          <p className="text-xs text-[var(--text-tertiary)] uppercase">Strategies</p>
          <p className="text-2xl font-semibold text-[var(--text-primary)]">{itemCount}</p>
        </Card>
        <Card padding="md" className="border-l-4 border-l-[var(--accent-success)]">
          <p className="text-xs text-[var(--text-tertiary)] uppercase">Active</p>
          <p className="text-2xl font-semibold text-[var(--text-primary)]">{activeItemCount}</p>
        </Card>
        <Card padding="md" className="border-l-4 border-l-blue-500">
          <p className="text-xs text-[var(--text-tertiary)] uppercase">Total Weight</p>
          <p className="text-2xl font-semibold text-[var(--text-primary)]">{totalWeight}</p>
        </Card>
        <Card padding="md" className="border-l-4 border-l-[var(--accent-secondary)]">
          <p className="text-xs text-[var(--text-tertiary)] uppercase">Deployments</p>
          <p className="text-2xl font-semibold text-[var(--text-primary)]">{deployments.length}</p>
        </Card>
      </div>

      {/* Tab Bar */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] mb-6">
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
          {activeTab === "items" && (
            <PortfolioItemList
              portfolioId={portfolioId!}
              portfolioLane={portfolio.lane}
              items={portfolio.items}
              token={token!}
              strategies={strategies}
              strategiesLoading={strategiesLoading}
              onReload={loadPortfolio}
            />
          )}

          {activeTab === "analytics" && (
            <PortfolioAnalytics portfolioId={portfolioId!} />
          )}

          {activeTab === "deployment" && (
            <>
              {/* Deploy Action */}
              <div className="rounded-lg border border-[var(--border-subtle)] p-4 bg-[var(--bg-tertiary)] mb-6">
                <div className="flex items-center justify-between gap-4 mb-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      New Deployment
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
                      Deploy this portfolio ({activeItemCount} active strategies)
                    </p>
                  </div>
                  {activeDeployment && (
                    <Badge
                      variant={activeDeployment.status === "running" ? "success" : "warning"}
                      size="sm"
                    >
                      {activeDeployment.status} ({activeDeployment.mode})
                    </Badge>
                  )}
                </div>
                <div className="flex items-end gap-3">
                  <div className="w-32">
                    <Select
                      label="Mode"
                      value={deploymentMode}
                      onChange={(e) => setDeploymentMode(e.target.value as DeploymentMode)}
                      options={[
                        { value: "paper", label: "Paper" },
                        { value: "live", label: "Live" },
                      ]}
                    />
                  </div>
                  <Button variant="primary" onClick={startDeployment} loading={deploying}>
                    Start Deployment
                  </Button>
                </div>
                {deploymentMode === "live" && (
                  <p className="text-[10px] text-[var(--accent-warning)] mt-2">
                    Live mode will execute real trades. Ensure your portfolio has been validated
                    with paper trading first.
                  </p>
                )}
              </div>

              {/* Deployment History */}
              <div>
                <p className="text-xs font-medium text-[var(--text-secondary)] mb-3 uppercase tracking-wider">
                  Deployment History
                </p>
                {deployments.length === 0 ? (
                  <p className="text-sm text-[var(--text-tertiary)] py-4">
                    No deployments yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {deployments.map((dep) => {
                      const isActive =
                        dep.status === "running" || dep.status === "paused";
                      return (
                        <div
                          key={dep.id}
                          className={`flex items-center justify-between gap-4 rounded-lg border p-3 ${
                            isActive
                              ? "border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/5"
                              : "border-[var(--border-subtle)] bg-[var(--bg-tertiary)]"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                                dep.status === "running"
                                  ? "bg-[var(--accent-success)] animate-pulse"
                                  : dep.status === "paused"
                                  ? "bg-[var(--accent-warning)]"
                                  : dep.status === "failed"
                                  ? "bg-[var(--accent-error)]"
                                  : "bg-[var(--text-tertiary)]"
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <Badge
                                  variant={dep.mode === "live" ? "error" : "info"}
                                  size="sm"
                                >
                                  {dep.mode}
                                </Badge>
                                <Badge
                                  variant={
                                    dep.status === "running"
                                      ? "success"
                                      : dep.status === "paused"
                                      ? "warning"
                                      : dep.status === "failed"
                                      ? "error"
                                      : "default"
                                  }
                                  size="sm"
                                >
                                  {dep.status}
                                </Badge>
                              </div>
                              <div className="flex items-center gap-3 mt-0.5 text-[10px] text-[var(--text-tertiary)]">
                                <span>
                                  Started {formatRelative(dep.startedAt ?? dep.createdAt)}
                                </span>
                                {dep.lastHeartbeat && (
                                  <span>
                                    Heartbeat {formatRelative(dep.lastHeartbeat)}
                                  </span>
                                )}
                                <span className="font-mono">{dep.id.slice(0, 8)}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-shrink-0">
                            {dep.status === "running" && (
                              <Button
                                variant="secondary"
                                size="sm"
                                loading={actionLoading === dep.id}
                                onClick={() => handlePause(dep.id)}
                              >
                                Pause
                              </Button>
                            )}
                            {dep.status === "paused" && (
                              <Button
                                variant="secondary"
                                size="sm"
                                loading={actionLoading === dep.id}
                                onClick={() => handleResume(dep.id)}
                              >
                                Resume
                              </Button>
                            )}
                            {isActive && (
                              <Button
                                variant="danger"
                                size="sm"
                                loading={actionLoading === dep.id}
                                onClick={() => setStopConfirm(dep.id)}
                              >
                                Stop
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <ConfirmModal
                isOpen={!!stopConfirm}
                onClose={() => setStopConfirm(null)}
                onConfirm={() => stopConfirm && handleStop(stopConfirm)}
                title="Stop deployment"
                message="Are you sure you want to stop this deployment?"
                confirmLabel="Stop"
                variant="danger"
                loading={!!actionLoading}
              />
            </>
          )}
        </CardContent>
      </Card>
    </AppLayout>
  );
}
