"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Input";
import { ConfirmModal } from "@/components/ui/Modal";
import type { Strategy, StrategyVersion, Deployment, DeploymentMode } from "@/lib/strategy-api";
import { deployStrategy, stopDeployment, pauseDeployment, resumeDeployment } from "@/lib/strategy-api";
import { PaperTradingDashboard } from "./PaperTradingDashboard";
import { LiveTradingDashboard } from "./LiveTradingDashboard";
import { ConnectorSetupWizard } from "./ConnectorSetupWizard";
import type { ConnectorInfo, ConnectorCredentials, RiskControls } from "@/lib/live-trading-api";
import { getConnectorsList, testConnectorConnection } from "@/lib/live-trading-api";
import { PaperBettingDashboard } from "./PaperBettingDashboard";
import { LiveBettingDashboard } from "./LiveBettingDashboard";
import { BookmakerSetupWizard } from "./BookmakerSetupWizard";
import type { BookmakerConnectorInfo, BookmakerCredentials, BettingRiskControls } from "@/lib/live-betting-api";
import { getBookmakersList, testBookmakerConnection } from "@/lib/live-betting-api";
import { AlertConfigModal } from "@/components/AlertConfigModal";

interface DeploymentPanelProps {
  strategy: Strategy;
  deployments: Deployment[];
  token: string;
  onReload: () => Promise<void>;
}

function formatRelative(dateStr: string | null): string {
  if (!dateStr) return "-";
  const diff = Date.now() - new Date(dateStr).getTime();
  if (diff < 60_000) return "just now";
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)}h ago`;
  return `${Math.floor(diff / 86400_000)}d ago`;
}

export function DeploymentPanel({ strategy, deployments, token, onReload }: DeploymentPanelProps) {
  const [deploymentMode, setDeploymentMode] = useState<DeploymentMode>("paper");
  const [deploying, setDeploying] = useState(false);
  const [stopConfirm, setStopConfirm] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [justDeployed, setJustDeployed] = useState<"paper" | "live" | null>(null);
  const [showWizard, setShowWizard] = useState(false);
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [showBookmakerWizard, setShowBookmakerWizard] = useState(false);
  const [bookmakers, setBookmakers] = useState<BookmakerConnectorInfo[]>([]);
  const [showAlertConfig, setShowAlertConfig] = useState(false);

  const promotedVersion = strategy.versions?.find((v) => v.isPromoted) ?? strategy.versions?.[0] ?? null;

  const isSports = strategy.lane === "sports";

  // Load connectors/bookmakers info when component mounts
  useEffect(() => {
    if (isSports) {
      getBookmakersList()
        .then(setBookmakers)
        .catch(() => {});
    } else {
      getConnectorsList()
        .then(setConnectors)
        .catch(() => {});
    }
  }, [isSports]);
  const activeDeployment = deployments.find(
    (d) => d.status === "running" || d.status === "paused",
  ) ?? null;

  const startDeployment = async () => {
    if (!promotedVersion) return;

    // For live mode, show the appropriate setup wizard first
    if (deploymentMode === "live") {
      if (isSports) {
        setShowBookmakerWizard(true);
      } else {
        setShowWizard(true);
      }
      return;
    }

    setDeploying(true);
    setError(null);
    try {
      await deployStrategy(promotedVersion.id, { mode: deploymentMode });
      setJustDeployed(deploymentMode);
      if (typeof window !== "undefined") localStorage.setItem("governed_has_deployment", "true");
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start deployment");
    } finally {
      setDeploying(false);
    }
  };

  const handleLiveDeployComplete = async (config: {
    connector: ConnectorCredentials;
    riskControls: RiskControls;
  }) => {
    if (!promotedVersion) return;
    setShowWizard(false);
    setDeploying(true);
    setError(null);
    try {
      await deployStrategy(promotedVersion.id, {
        mode: "live" as DeploymentMode,
        config: {
          connector: config.connector,
          riskControls: config.riskControls,
        },
      });
      setJustDeployed("live");
      if (typeof window !== "undefined") localStorage.setItem("governed_has_deployment", "true");
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start live deployment");
    } finally {
      setDeploying(false);
    }
  };

  const handleBookmakerLiveDeployComplete = async (config: {
    connector: BookmakerCredentials;
    riskControls: BettingRiskControls;
  }) => {
    if (!promotedVersion) return;
    setShowBookmakerWizard(false);
    setDeploying(true);
    setError(null);
    try {
      await deployStrategy(promotedVersion.id, {
        mode: "live" as DeploymentMode,
        config: {
          connector: config.connector,
          riskControls: config.riskControls,
        },
      });
      setJustDeployed("live");
      if (typeof window !== "undefined") localStorage.setItem("governed_has_deployment", "true");
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start live betting deployment");
    } finally {
      setDeploying(false);
    }
  };

  const handleStop = async (id: string) => {
    setActionLoading(id);
    setError(null);
    try {
      await stopDeployment(id);
      setStopConfirm(null);
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to stop deployment");
    } finally {
      setActionLoading(null);
    }
  };

  const handlePause = async (id: string) => {
    setActionLoading(id);
    setError(null);
    try {
      await pauseDeployment(id);
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to pause deployment");
    } finally {
      setActionLoading(null);
    }
  };

  const handleResume = async (id: string) => {
    setActionLoading(id);
    setError(null);
    try {
      await resumeDeployment(id);
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resume deployment");
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <>
      {error && (
        <div className="mb-4 p-3 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {justDeployed && (
        <div className="mb-4 p-3 rounded-lg bg-[var(--accent-success)]/5 border border-[var(--accent-success)]/20 flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[var(--accent-success)]">Deployment started!</p>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {justDeployed === "paper"
                ? "Your strategy is running in paper mode — no real capital at risk. Monitor performance on the Deployments page, then upgrade to live when confident."
                : "Your strategy is live. Monitor it closely on the Deployments page. You can pause or stop it at any time."
              }
            </p>
          </div>
          <button
            onClick={() => setJustDeployed(null)}
            className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] flex-shrink-0 mt-0.5"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* Deploy Action */}
      <div className="rounded-lg border border-[var(--border-subtle)] p-4 bg-[var(--bg-tertiary)] mb-6">
        <div className="flex items-center justify-between gap-4 mb-3">
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">New Deployment</p>
            <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
              Deploy the active version ({promotedVersion?.label || `v${promotedVersion?.version ?? "?"}`})
            </p>
          </div>
          {activeDeployment && (
            <Badge variant={activeDeployment.status === "running" ? "success" : "warning"} size="sm">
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
            {isSports
              ? "Live mode will place real bets. Ensure your strategy has been validated with paper betting first."
              : "Live mode will execute real trades. Ensure your strategy has been validated with paper trading first."
            }
          </p>
        )}
      {activeDeployment && (
        <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
          <button
            onClick={() => setShowAlertConfig(true)}
            className="text-xs text-[var(--accent-primary)] hover:underline"
          >
            Configure Alerts for this deployment
          </button>
        </div>
      )}
      </div>

      {/* Deployment History */}
      <div>
        <p className="text-xs font-medium text-[var(--text-secondary)] mb-3 uppercase tracking-wider">
          Deployment History
        </p>
        {deployments.length === 0 ? (
          <div className="py-6 text-center">
            <p className="text-sm font-medium text-[var(--text-primary)]">No deployments yet</p>
            <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-sm mx-auto">
              Once you promote a version, deploy it here. Start with &quot;Paper&quot; mode to validate in a safe sandbox before going live.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {deployments.map((dep) => {
              const isActive = dep.status === "running" || dep.status === "paused";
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
                        <span className="text-xs font-medium text-[var(--text-primary)]">
                          {dep.strategyVersion?.label || `v${dep.strategyVersion?.version ?? "?"}`}
                        </span>
                        <Badge variant={dep.mode === "live" ? "error" : "info"} size="sm">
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
                        <span>Started {formatRelative(dep.startedAt ?? dep.createdAt)}</span>
                        {dep.lastHeartbeat && (
                          <span>Heartbeat {formatRelative(dep.lastHeartbeat)}</span>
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

      {/* Lane-aware Dashboards */}
      {activeDeployment && activeDeployment.mode === "paper" && !isSports && (
        <PaperTradingDashboard
          deploymentId={activeDeployment.id}
          token={token}
        />
      )}
      {activeDeployment && activeDeployment.mode === "live" && !isSports && (
        <LiveTradingDashboard
          deploymentId={activeDeployment.id}
          token={token}
        />
      )}
      {activeDeployment && activeDeployment.mode === "paper" && isSports && (
        <PaperBettingDashboard
          deploymentId={activeDeployment.id}
          token={token}
        />
      )}
      {activeDeployment && activeDeployment.mode === "live" && isSports && (
        <LiveBettingDashboard
          deploymentId={activeDeployment.id}
          token={token}
        />
      )}

      {/* Trading Connector Setup Wizard */}
      {showWizard && (
        <ConnectorSetupWizard
          connectors={connectors}
          onComplete={handleLiveDeployComplete}
          onCancel={() => setShowWizard(false)}
          onTestConnection={async (credentials) => {
            return testConnectorConnection("test", credentials);
          }}
        />
      )}

      {/* Bookmaker Setup Wizard */}
      {showBookmakerWizard && (
        <BookmakerSetupWizard
          connectors={bookmakers}
          onComplete={handleBookmakerLiveDeployComplete}
          onCancel={() => setShowBookmakerWizard(false)}
          onTestConnection={async (credentials) => {
            return testBookmakerConnection("test", credentials);
          }}
        />
      )}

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

      {showAlertConfig && activeDeployment && (
        <AlertConfigModal
          deploymentId={activeDeployment.id}
          strategyId={strategy.id}
          onClose={() => setShowAlertConfig(false)}
          onCreated={() => setShowAlertConfig(false)}
        />
      )}
    </>
  );
}
