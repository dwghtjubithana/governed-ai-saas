"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { AppLayout, PageHeader, EmptyState } from "@/components/AppLayout";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Input";
import {
  type Deployment,
  type DeploymentStatus,
  pauseDeployment,
  resumeDeployment,
  stopDeployment,
} from "@/lib/strategy-api";
import Link from "next/link";

type Organization = { id: string; name: string };
type Strategy = { id: string; name: string; lane: string; versions?: Array<{ id: string; deployments?: Deployment[] }> };
type Portfolio = { id: string; name: string; lane: string; deployments?: Deployment[] };

type EnrichedDeployment = Deployment & {
  sourceName: string;
  sourceType: "strategy" | "portfolio";
  sourceLane: string;
  sourceHref: string;
};

const STATUS_COLORS: Record<DeploymentStatus, string> = {
  running: "success",
  paused: "warning",
  stopped: "default",
  failed: "error",
};

function isStaleHeartbeat(lastHeartbeat: string | null): boolean {
  if (!lastHeartbeat) return false;
  const diff = Date.now() - new Date(lastHeartbeat).getTime();
  return diff > 5 * 60 * 1000; // 5 minutes
}

function formatRelative(dateStr: string | null): string {
  if (!dateStr) return "-";
  const diff = Date.now() - new Date(dateStr).getTime();
  if (diff < 60_000) return "just now";
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)}h ago`;
  return `${Math.floor(diff / 86400_000)}d ago`;
}

export default function DeploymentsPage() {
  const { token } = useAuth();
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<string>("");
  const [deployments, setDeployments] = useState<EnrichedDeployment[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [modeFilter, setModeFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    apiFetch<Organization[]>("/api/v1/organizations", { token }).then((data) => {
      setOrgs(data);
      if (data.length > 0) setSelectedOrgId(data[0].id);
    });
  }, [token]);

  const loadDeployments = async () => {
    if (!token || !selectedOrgId) return;
    setLoading(true);
    try {
      const [strategies, portfolios] = await Promise.all([
        apiFetch<Strategy[]>(`/api/v1/strategies?organizationId=${selectedOrgId}`, { token }),
        apiFetch<Portfolio[]>(`/api/v1/portfolios?organizationId=${selectedOrgId}`, { token }),
      ]);

      const enriched: EnrichedDeployment[] = [];

      // Collect deployments from strategies
      for (const strategy of strategies) {
        try {
          const deps = await apiFetch<Deployment[]>(
            `/api/v1/strategies/${strategy.id}/deployments`,
            { token },
          );
          for (const d of deps) {
            enriched.push({
              ...d,
              sourceName: strategy.name,
              sourceType: "strategy",
              sourceLane: strategy.lane,
              sourceHref: `/strategies/${strategy.id}`,
            });
          }
        } catch {
          // Strategy may have no deployments
        }
      }

      // Collect deployments from portfolios
      for (const portfolio of portfolios) {
        try {
          const deps = await apiFetch<Deployment[]>(
            `/api/v1/portfolios/${portfolio.id}/deployments`,
            { token },
          );
          for (const d of deps) {
            enriched.push({
              ...d,
              sourceName: portfolio.name,
              sourceType: "portfolio",
              sourceLane: portfolio.lane,
              sourceHref: `/portfolios/${portfolio.id}`,
            });
          }
        } catch {
          // Portfolio may have no deployments
        }
      }

      // Sort by most recent first
      enriched.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      setDeployments(enriched);
    } catch {
      // Silently handle
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDeployments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, selectedOrgId]);

  const filtered = deployments.filter((d) => {
    if (statusFilter !== "all" && d.status !== statusFilter) return false;
    if (modeFilter !== "all" && d.mode !== modeFilter) return false;
    return true;
  });

  const stats = {
    running: deployments.filter((d) => d.status === "running").length,
    paper: deployments.filter((d) => d.mode === "paper" && d.status === "running").length,
    live: deployments.filter((d) => d.mode === "live" && d.status === "running").length,
    failed: deployments.filter((d) => d.status === "failed").length,
  };

  const handleAction = async (
    deploymentId: string,
    action: "pause" | "resume" | "stop",
  ) => {
    setActionLoading(deploymentId);
    try {
      if (action === "pause") await pauseDeployment(deploymentId);
      else if (action === "resume") await resumeDeployment(deploymentId);
      else await stopDeployment(deploymentId);
      await loadDeployments();
    } catch {
      // Handle error
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <AppLayout>
      <PageHeader
        title="Deployments"
        description="Monitor and manage active strategy and portfolio deployments"
      />

      {/* Org Selector */}
      <div className="mb-6">
        <Select
          label="Organization"
          value={selectedOrgId}
          onChange={(e) => setSelectedOrgId(e.target.value)}
          options={[
            { value: "", label: "Select organization" },
            ...orgs.map((o) => ({ value: o.id, label: o.name })),
          ]}
        />
      </div>

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-4 mb-6">
        <Card padding="md" className="border-l-4 border-l-[var(--accent-success)]">
          <p className="text-xs text-[var(--text-tertiary)] uppercase">Running</p>
          <p className="text-2xl font-semibold text-[var(--text-primary)]">{stats.running}</p>
        </Card>
        <Card padding="md" className="border-l-4 border-l-blue-500">
          <p className="text-xs text-[var(--text-tertiary)] uppercase">Paper</p>
          <p className="text-2xl font-semibold text-[var(--text-primary)]">{stats.paper}</p>
        </Card>
        <Card padding="md" className="border-l-4 border-l-red-500">
          <p className="text-xs text-[var(--text-tertiary)] uppercase">Live</p>
          <p className="text-2xl font-semibold text-[var(--text-primary)]">{stats.live}</p>
        </Card>
        <Card padding="md" className="border-l-4 border-l-[var(--accent-error)]">
          <p className="text-xs text-[var(--text-tertiary)] uppercase">Failed</p>
          <p className="text-2xl font-semibold text-[var(--text-primary)]">{stats.failed}</p>
        </Card>
      </div>

      {/* Filters */}
      <div className="grid gap-4 sm:grid-cols-2 mb-6">
        <Select
          label="Status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          options={[
            { value: "all", label: "All statuses" },
            { value: "running", label: "Running" },
            { value: "paused", label: "Paused" },
            { value: "stopped", label: "Stopped" },
            { value: "failed", label: "Failed" },
          ]}
        />
        <Select
          label="Mode"
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value)}
          options={[
            { value: "all", label: "All modes" },
            { value: "paper", label: "Paper" },
            { value: "live", label: "Live" },
          ]}
        />
      </div>

      {/* Deployment List */}
      {loading ? (
        <Card padding="lg">
          <p className="text-sm text-[var(--text-tertiary)]">Loading deployments...</p>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              title="No deployments"
              description={
                deployments.length === 0
                  ? "Deployments run your promoted strategies in paper mode (simulated) or live mode (real execution). Create and promote a strategy first, then deploy from its detail page."
                  : "No deployments match the current filters."
              }
              action={
                <Link href="/strategies">
                  <Button variant="primary">Go to Strategies</Button>
                </Link>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((d) => (
            <Card key={d.id} padding="md">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-4 min-w-0">
                  {/* Status indicator */}
                  <div
                    className={`w-3 h-3 rounded-full flex-shrink-0 ${
                      d.status === "running"
                        ? "bg-[var(--accent-success)] animate-pulse"
                        : d.status === "paused"
                        ? "bg-[var(--accent-warning)]"
                        : d.status === "failed"
                        ? "bg-[var(--accent-error)]"
                        : "bg-[var(--text-tertiary)]"
                    }`}
                  />

                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        href={d.sourceHref}
                        className="text-sm font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)] transition-colors"
                      >
                        {d.sourceName}
                      </Link>
                      <Badge variant={d.sourceType === "strategy" ? "default" : "info"}>
                        {d.sourceType}
                      </Badge>
                      <Badge variant={d.mode === "live" ? "error" : "info"}>
                        {d.mode}
                      </Badge>
                      <Badge
                        variant={STATUS_COLORS[d.status] as "success" | "warning" | "error" | "default"}
                      >
                        {d.status}
                      </Badge>
                      {d.status === "running" && isStaleHeartbeat(d.lastHeartbeat) && (
                        <span className="text-xs text-[var(--accent-warning)]">
                          stale heartbeat
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-xs text-[var(--text-tertiary)]">
                      <span>{d.sourceLane}</span>
                      <span>Started {formatRelative(d.startedAt)}</span>
                      {d.lastHeartbeat && (
                        <span>Heartbeat {formatRelative(d.lastHeartbeat)}</span>
                      )}
                      <span className="font-mono">{d.id.slice(0, 8)}</span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2">
                  {d.status === "running" && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={actionLoading === d.id}
                      onClick={() => handleAction(d.id, "pause")}
                    >
                      Pause
                    </Button>
                  )}
                  {d.status === "paused" && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={actionLoading === d.id}
                      onClick={() => handleAction(d.id, "resume")}
                    >
                      Resume
                    </Button>
                  )}
                  {(d.status === "running" || d.status === "paused") && (
                    <Button
                      variant="danger"
                      size="sm"
                      loading={actionLoading === d.id}
                      onClick={() => handleAction(d.id, "stop")}
                    >
                      Stop
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </AppLayout>
  );
}
