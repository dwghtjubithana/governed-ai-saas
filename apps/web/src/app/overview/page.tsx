"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, PageHeader, EmptyState } from "@/components/AppLayout";
import { Card, CardHeader, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { ProgressBar } from "@/components/ui/ProgressBar";

type Organization = { id: string; name: string; slug: string };
type Strategy = {
  id: string;
  name: string;
  description?: string | null;
  lane: string;
  currentVersion: number;
  createdAt: string;
};
type Portfolio = {
  id: string;
  name: string;
  description?: string | null;
  lane: string;
  items?: Array<{ id: string }>;
  createdAt: string;
};

export default function OverviewPage() {
  const { token } = useAuth();
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<string>("");
  const [laneFilter, setLaneFilter] = useState<string>("all");
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [gettingStartedOpen, setGettingStartedOpen] = useState(true);
  const [dismissedGuide, setDismissedGuide] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (localStorage.getItem("governed_guide_dismissed") === "true") setDismissedGuide(true);
    if (localStorage.getItem("governed_guide_collapsed") === "true") setGettingStartedOpen(false);
  }, []);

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
    const loadData = async () => {
      setLoading(true);
      setError(null);
      try {
        const [strategyData, portfolioData] = await Promise.all([
          apiFetch<Strategy[]>(`/api/v1/strategies?organizationId=${selectedOrgId}`, { token }),
          apiFetch<Portfolio[]>(`/api/v1/portfolios?organizationId=${selectedOrgId}`, { token }),
        ]);
        setStrategies(strategyData);
        setPortfolios(portfolioData);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load overview data");
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [token, selectedOrgId]);

  const filteredStrategies =
    laneFilter === "all" ? strategies : strategies.filter((s) => s.lane === laneFilter);
  const filteredPortfolios =
    laneFilter === "all" ? portfolios : portfolios.filter((p) => p.lane === laneFilter);

  const tradingCounts = useMemo(() => ({
    strategies: strategies.filter((s) => s.lane === "trading").length,
    portfolios: portfolios.filter((p) => p.lane === "trading").length,
  }), [strategies, portfolios]);

  const sportsCounts = useMemo(() => ({
    strategies: strategies.filter((s) => s.lane === "sports").length,
    portfolios: portfolios.filter((p) => p.lane === "sports").length,
  }), [strategies, portfolios]);

  const gettingStartedSteps = useMemo(() => {
    const hasStrategy = strategies.length > 0;
    const hasMultipleVersions = strategies.some((s) => s.currentVersion > 1);
    const hasBacktest = typeof window !== "undefined" && localStorage.getItem("governed_has_backtest") === "true";
    const hasDeployment = typeof window !== "undefined" && localStorage.getItem("governed_has_deployment") === "true";
    return [
      { label: "Create your first strategy", done: hasStrategy, href: "/strategies?action=create", desc: "Define a trading algorithm or sports betting model" },
      { label: "Clone to create version 2", done: hasMultipleVersions, href: hasStrategy ? `/strategies/${strategies[0]?.id}` : "/strategies", desc: "Tweak parameters to explore variants" },
      { label: "Log a backtest or simulation", done: hasBacktest, href: hasStrategy ? `/strategies/${strategies[0]?.id}` : "/strategies", desc: "Record performance metrics to compare versions" },
      { label: "Promote your best version", done: hasMultipleVersions && hasBacktest, href: hasStrategy ? `/strategies/${strategies[0]?.id}` : "/strategies", desc: "Set the active version for deployment" },
      { label: "Deploy to paper trading", done: hasDeployment, href: "/deployments", desc: "Test with simulated execution before going live" },
    ];
  }, [strategies]);
  const completedCount = gettingStartedSteps.filter((s) => s.done).length;
  const showGuide = !loading && !dismissedGuide && completedCount < gettingStartedSteps.length;

  return (
    <AppLayout>
      <PageHeader
        title="Command Center"
        description="Unified control center for trading and sports betting strategies"
        action={
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/strategies?action=create">
              <Button variant="primary">New Strategy</Button>
            </Link>
            <Link href="/portfolios?action=create">
              <Button variant="secondary">New Portfolio</Button>
            </Link>
          </div>
        }
      />

      {error && (
        <div className="mb-6 p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {/* Getting Started Guide */}
      {showGuide && (
        <Card padding="none" className="mb-6 overflow-hidden border-[var(--accent-primary)]/20">
          <button
            onClick={() => {
              const next = !gettingStartedOpen;
              setGettingStartedOpen(next);
              localStorage.setItem("governed_guide_collapsed", String(!next));
            }}
            className="w-full flex items-center justify-between p-4 hover:bg-[var(--bg-tertiary)] transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-[var(--accent-primary)]/10 flex items-center justify-center">
                <svg className="w-5 h-5 text-[var(--accent-primary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <div className="text-left">
                <p className="text-sm font-medium text-[var(--text-primary)]">Getting Started</p>
                <p className="text-xs text-[var(--text-tertiary)]">
                  {completedCount} of {gettingStartedSteps.length} steps complete
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <ProgressBar value={completedCount} max={gettingStartedSteps.length} size="sm" className="w-24" />
              <svg
                className={`w-4 h-4 text-[var(--text-tertiary)] transition-transform ${gettingStartedOpen ? "rotate-180" : ""}`}
                fill="none" viewBox="0 0 24 24" stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </button>
          {gettingStartedOpen && (
            <div className="px-4 pb-4 space-y-2 border-t border-[var(--border-subtle)]">
              <p className="text-xs text-[var(--text-secondary)] pt-3 pb-1">
                Follow these steps to go from idea to live deployment. Each strategy goes through a governed lifecycle: create, version, test, promote, then deploy.
              </p>
              {gettingStartedSteps.map((step, i) => (
                <Link
                  key={step.label}
                  href={step.href}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
                    step.done
                      ? "bg-[var(--accent-success)]/5 border border-[var(--accent-success)]/20"
                      : i === completedCount
                      ? "bg-[var(--accent-primary)]/5 border border-[var(--accent-primary)]/20 hover:bg-[var(--accent-primary)]/10"
                      : "bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] hover:border-[var(--border-default)]"
                  }`}
                >
                  <div className={`w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0 text-xs font-medium ${
                    step.done
                      ? "bg-[var(--accent-success)] text-white"
                      : i === completedCount
                      ? "bg-[var(--accent-primary)] text-white"
                      : "bg-[var(--bg-secondary)] text-[var(--text-tertiary)]"
                  }`}>
                    {step.done ? (
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    ) : (
                      i + 1
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className={`text-sm ${
                      step.done
                        ? "text-[var(--text-tertiary)] line-through"
                        : i === completedCount
                        ? "text-[var(--text-primary)] font-medium"
                        : "text-[var(--text-secondary)]"
                    }`}>
                      {step.label}
                    </span>
                    <p className="text-[10px] text-[var(--text-tertiary)]">{step.desc}</p>
                  </div>
                  {i === completedCount && !step.done && (
                    <Badge variant="primary" size="sm" className="ml-auto flex-shrink-0">Next</Badge>
                  )}
                </Link>
              ))}
              <div className="flex justify-end pt-2">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setDismissedGuide(true);
                    localStorage.setItem("governed_guide_dismissed", "true");
                  }}
                  className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition-colors"
                >
                  Dismiss guide
                </button>
              </div>
            </div>
          )}
        </Card>
      )}

      <div className="mb-6 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Select
          label="Organization"
          value={selectedOrgId}
          onChange={(e) => setSelectedOrgId(e.target.value)}
          options={[
            { value: "", label: orgs.length === 0 ? "No organizations" : "Select organization" },
            ...orgs.map((org) => ({ value: org.id, label: org.name })),
          ]}
        />
        <Select
          label="Lane"
          value={laneFilter}
          onChange={(e) => setLaneFilter(e.target.value)}
          options={[
            { value: "all", label: "All lanes" },
            { value: "trading", label: "Trading" },
            { value: "sports", label: "Sports Betting" },
          ]}
        />
      </div>

      {loading ? (
        <Card padding="lg">
          <p className="text-sm text-[var(--text-tertiary)]">Loading overview...</p>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Stats Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card padding="md" className="border-l-4 border-l-blue-500">
              <p className="text-sm text-[var(--text-secondary)]">Trading Strategies</p>
              <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">
                {tradingCounts.strategies}
              </p>
              <p className="text-xs text-[var(--text-tertiary)] mt-2">
                {tradingCounts.portfolios} portfolio{tradingCounts.portfolios !== 1 ? "s" : ""}
              </p>
            </Card>
            <Card padding="md" className="border-l-4 border-l-emerald-500">
              <p className="text-sm text-[var(--text-secondary)]">Sports Strategies</p>
              <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">
                {sportsCounts.strategies}
              </p>
              <p className="text-xs text-[var(--text-tertiary)] mt-2">
                {sportsCounts.portfolios} portfolio{sportsCounts.portfolios !== 1 ? "s" : ""}
              </p>
            </Card>
            <Card padding="md" className="border-l-4 border-l-[var(--accent-secondary)]">
              <p className="text-sm text-[var(--text-secondary)]">Total Portfolios</p>
              <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">
                {filteredPortfolios.length}
              </p>
              <p className="text-xs text-[var(--text-tertiary)] mt-2">
                Across {laneFilter === "all" ? "all lanes" : laneFilter}
              </p>
            </Card>
            <Card padding="md" className="border-l-4 border-l-[var(--accent-tertiary)]">
              <p className="text-sm text-[var(--text-secondary)]">Organization</p>
              <p className="text-lg font-semibold text-[var(--text-primary)] mt-2 truncate">
                {orgs.find((org) => org.id === selectedOrgId)?.name || "Not selected"}
              </p>
              <p className="text-xs text-[var(--text-tertiary)] mt-2">
                {strategies.length} strategies total
              </p>
            </Card>
          </div>

          {/* Main Content */}
          <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
            {/* Recent Strategies */}
            <Card>
              <CardHeader
                title="Recent Strategies"
                description="Latest versions you can iterate on."
                action={
                  <Link href="/strategies">
                    <Button variant="ghost" size="sm">View all</Button>
                  </Link>
                }
              />
              <CardContent className="space-y-3">
                {filteredStrategies.length === 0 ? (
                  <EmptyState
                    title="No strategies yet"
                    description="A strategy is your trading algorithm or sports betting model — the rules that define when and how to act. Create one to start building, testing, and deploying."
                    action={
                      <Link href="/strategies?action=create">
                        <Button variant="primary">Create Your First Strategy</Button>
                      </Link>
                    }
                  />
                ) : (
                  filteredStrategies.slice(0, 5).map((strategy) => (
                    <Link
                      key={strategy.id}
                      href={`/strategies/${strategy.id}`}
                      className="flex items-center justify-between gap-4 rounded-lg border border-[var(--border-subtle)] p-3 bg-[var(--bg-tertiary)] hover:border-[var(--accent-primary)]/30 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                            {strategy.name}
                          </p>
                          <Badge
                            variant={strategy.lane === "trading" ? "info" : "success"}
                          >
                            {strategy.lane}
                          </Badge>
                        </div>
                        <p className="text-xs text-[var(--text-tertiary)] mt-1">
                          v{strategy.currentVersion}
                        </p>
                      </div>
                      <svg className="w-4 h-4 text-[var(--text-tertiary)] flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Portfolios */}
            <Card>
              <CardHeader
                title="Portfolios"
                description="Combined strategy portfolios."
                action={
                  <Link href="/portfolios">
                    <Button variant="ghost" size="sm">View all</Button>
                  </Link>
                }
              />
              <CardContent className="space-y-3">
                {filteredPortfolios.length === 0 ? (
                  <EmptyState
                    title="No portfolios yet"
                    description="Portfolios let you combine multiple promoted strategies with allocation weights — diversifying risk instead of relying on a single approach."
                    action={
                      <Link href="/portfolios?action=create">
                        <Button variant="primary">Create Portfolio</Button>
                      </Link>
                    }
                  />
                ) : (
                  filteredPortfolios.slice(0, 5).map((portfolio) => (
                    <Link
                      key={portfolio.id}
                      href={`/portfolios/${portfolio.id}`}
                      className="flex items-center justify-between gap-4 rounded-lg border border-[var(--border-subtle)] p-3 bg-[var(--bg-tertiary)] hover:border-[var(--accent-secondary)]/30 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                            {portfolio.name}
                          </p>
                          <Badge
                            variant={portfolio.lane === "trading" ? "info" : "success"}
                          >
                            {portfolio.lane}
                          </Badge>
                        </div>
                        <p className="text-xs text-[var(--text-tertiary)] mt-1">
                          {portfolio.items?.length ?? 0} strategies
                        </p>
                      </div>
                      <svg className="w-4 h-4 text-[var(--text-tertiary)] flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* Quick Actions */}
          <div className="grid gap-4 sm:grid-cols-3">
            <Link
              href="/strategies?action=create"
              className="p-4 rounded-xl border border-dashed border-[var(--border-default)] hover:border-[var(--accent-primary)] hover:bg-[var(--bg-tertiary)] transition-all group flex items-center gap-4"
            >
              <div className="w-10 h-10 rounded-lg bg-[var(--accent-primary)]/10 group-hover:bg-[var(--accent-primary)] flex items-center justify-center transition-colors">
                <svg className="w-5 h-5 text-[var(--accent-primary)] group-hover:text-white transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)]">New Strategy</p>
                <p className="text-xs text-[var(--text-tertiary)]">Create a trading or sports strategy</p>
              </div>
            </Link>
            <Link
              href="/portfolios?action=create"
              className="p-4 rounded-xl border border-dashed border-[var(--border-default)] hover:border-[var(--accent-secondary)] hover:bg-[var(--bg-tertiary)] transition-all group flex items-center gap-4"
            >
              <div className="w-10 h-10 rounded-lg bg-[var(--accent-secondary)]/10 group-hover:bg-[var(--accent-secondary)] flex items-center justify-center transition-colors">
                <svg className="w-5 h-5 text-[var(--accent-secondary)] group-hover:text-white transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)]">New Portfolio</p>
                <p className="text-xs text-[var(--text-tertiary)]">Combine strategies with allocation rules</p>
              </div>
            </Link>
            <Link
              href="/deployments"
              className="p-4 rounded-xl border border-dashed border-[var(--border-default)] hover:border-[var(--accent-tertiary)] hover:bg-[var(--bg-tertiary)] transition-all group flex items-center gap-4"
            >
              <div className="w-10 h-10 rounded-lg bg-[var(--accent-tertiary)]/10 group-hover:bg-[var(--accent-tertiary)] flex items-center justify-center transition-colors">
                <svg className="w-5 h-5 text-[var(--accent-tertiary)] group-hover:text-white transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)]">Deployments</p>
                <p className="text-xs text-[var(--text-tertiary)]">Monitor active paper and live deployments</p>
              </div>
            </Link>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
