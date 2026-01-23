"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { getSystemStats, getSystemHealth, getUsageByProvider, getProviderKeys, SystemStats, SystemHealth, ProviderUsageSummary, ProviderKeyStatus } from "@/lib/admin-api";

export default function AdminDashboardPage() {
  const { token, isAdmin, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [providerUsage, setProviderUsage] = useState<ProviderUsageSummary[]>([]);
  const [providerKeys, setProviderKeys] = useState<ProviderKeyStatus[]>([]);
  const [usageDays, setUsageDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.push("/dashboard");
      return;
    }
  }, [authLoading, isAdmin, router]);

  useEffect(() => {
    if (!token || !isAdmin) return;

    const load = async () => {
      setError(null);
      setLoading(true);
      try {
        const [statsData, healthData, usageData, keysData] = await Promise.all([
          getSystemStats(token),
          getSystemHealth(token),
          getUsageByProvider(token, usageDays),
          getProviderKeys(token),
        ]);
        setStats(statsData);
        setHealth(healthData);
        setProviderUsage(usageData);
        setProviderKeys(keysData);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load admin data");
      } finally {
        setLoading(false);
      }
    };
    load();

    // Refresh health every 30 seconds
    const interval = setInterval(async () => {
      if (token) {
        try {
          const healthData = await getSystemHealth(token);
          setHealth(healthData);
        } catch {
          // Ignore refresh errors
        }
      }
    }, 30000);

    return () => clearInterval(interval);
  }, [token, isAdmin, usageDays]);

  if (authLoading || !isAdmin) {
    return null;
  }

  return (
    <AppLayout>
      <PageHeader
        title="Admin Dashboard"
        description="System overview and management"
        action={
          health && (
            <Badge
              variant={
                health.status === "healthy"
                  ? "success"
                  : health.status === "degraded"
                  ? "warning"
                  : "error"
              }
            >
              <span
                className={`status-dot ${
                  health.status === "healthy"
                    ? "status-dot-success"
                    : health.status === "degraded"
                    ? "status-dot-warning"
                    : "status-dot-error"
                }`}
              />
              System {health.status}
            </Badge>
          )
        }
      />

      {error && (
        <div className="mb-6 p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {/* Warning: enabled providers with no API key */}
      {providerKeys.filter((pk) => pk.enabled && !pk.isConfigured && !pk.hasEnvKey).length > 0 && (
        <div className="mb-6 p-4 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
          <svg className="w-5 h-5 text-amber-500 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
          <div>
            <p className="text-sm font-medium text-amber-600">Provider Configuration Issue</p>
            <p className="text-xs text-amber-600/80 mt-1">
              The following providers are enabled but have no API key configured:{" "}
              <strong>
                {providerKeys
                  .filter((pk) => pk.enabled && !pk.isConfigured && !pk.hasEnvKey)
                  .map((pk) => pk.provider)
                  .join(", ")}
              </strong>
              . They will fail when called. Go to{" "}
              <Link href="/admin/settings" className="underline hover:text-amber-700">
                Settings
              </Link>{" "}
              to configure keys or disable unused providers.
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : stats ? (
        <div className="space-y-8">
          {/* Quick Stats */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card padding="md" className="border-l-4 border-l-[var(--accent-primary)]">
              <p className="text-sm text-[var(--text-secondary)]">Total Users</p>
              <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">
                {stats.users.total}
              </p>
              <p className="text-xs text-[var(--text-tertiary)] mt-2">
                {stats.users.recentlyActive} active this week
              </p>
            </Card>
            <Card padding="md" className="border-l-4 border-l-[var(--accent-secondary)]">
              <p className="text-sm text-[var(--text-secondary)]">Organizations</p>
              <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">
                {stats.organizations.total}
              </p>
              <div className="flex gap-2 mt-2">
                {Object.entries(stats.organizations.byPlan).map(([plan, count]) => (
                  <Badge key={plan} variant="default" className="text-xs">
                    {plan}: {count}
                  </Badge>
                ))}
              </div>
            </Card>
            <Card padding="md" className="border-l-4 border-l-[var(--accent-success)]">
              <p className="text-sm text-[var(--text-secondary)]">Projects</p>
              <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">
                {stats.projects.total}
              </p>
              <p className="text-xs text-[var(--text-tertiary)] mt-2">
                {stats.projects.active} active
              </p>
            </Card>
            <Card padding="md" className="border-l-4 border-l-[var(--accent-tertiary)]">
              <p className="text-sm text-[var(--text-secondary)]">Workflows</p>
              <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">
                {stats.workflows.total}
              </p>
              <p className="text-xs text-[var(--text-tertiary)] mt-2">
                Avg {Math.round(stats.workflows.avgTokensUsed).toLocaleString()} tokens
              </p>
            </Card>
          </div>

          {/* Security Overview */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">Security Overview (24h)</h2>
              <Link href="/admin/logs" className="text-sm text-[var(--accent-primary)] hover:underline">
                View all logs
              </Link>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Card
                padding="md"
                className={
                  stats.security.recentSecurityEvents > 10
                    ? "border-l-4 border-l-[var(--accent-warning)]"
                    : "border-l-4 border-l-[var(--accent-success)]"
                }
              >
                <p className="text-sm text-[var(--text-secondary)]">Security Events</p>
                <p className="text-2xl font-semibold text-[var(--text-primary)] mt-1">
                  {stats.security.recentSecurityEvents}
                </p>
              </Card>
              <Card
                padding="md"
                className={
                  stats.security.failedLogins24h > 20
                    ? "border-l-4 border-l-[var(--accent-error)]"
                    : "border-l-4 border-l-[var(--accent-success)]"
                }
              >
                <p className="text-sm text-[var(--text-secondary)]">Failed Logins</p>
                <p className="text-2xl font-semibold text-[var(--text-primary)] mt-1">
                  {stats.security.failedLogins24h}
                </p>
              </Card>
              <Card
                padding="md"
                className={
                  stats.security.promptInjectionAttempts24h > 0
                    ? "border-l-4 border-l-[var(--accent-error)]"
                    : "border-l-4 border-l-[var(--accent-success)]"
                }
              >
                <p className="text-sm text-[var(--text-secondary)]">Injection Attempts Blocked</p>
                <p className="text-2xl font-semibold text-[var(--text-primary)] mt-1">
                  {stats.security.promptInjectionAttempts24h}
                </p>
              </Card>
            </div>
          </div>

          {/* System Health */}
          {health && (
            <div>
              <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-4">System Health</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Card padding="md">
                  <p className="text-sm text-[var(--text-secondary)]">Active Workflows</p>
                  <p className="text-2xl font-semibold text-[var(--text-primary)] mt-1">
                    {health.metrics.activeWorkflows}
                  </p>
                </Card>
                <Card padding="md">
                  <p className="text-sm text-[var(--text-secondary)]">Queued Turns</p>
                  <p className="text-2xl font-semibold text-[var(--text-primary)] mt-1">
                    {health.metrics.queuedTurns}
                  </p>
                </Card>
                <Card padding="md">
                  <p className="text-sm text-[var(--text-secondary)]">Executing Turns</p>
                  <p className="text-2xl font-semibold text-[var(--text-primary)] mt-1">
                    {health.metrics.executingTurns}
                  </p>
                </Card>
                <Card
                  padding="md"
                  className={
                    health.metrics.failedTurnsLastHour > 5
                      ? "border border-[var(--accent-error)]/30"
                      : ""
                  }
                >
                  <p className="text-sm text-[var(--text-secondary)]">Failed Turns (1h)</p>
                  <p
                    className={`text-2xl font-semibold mt-1 ${
                      health.metrics.failedTurnsLastHour > 5
                        ? "text-[var(--accent-error)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {health.metrics.failedTurnsLastHour}
                  </p>
                </Card>
                <Card padding="md">
                  <p className="text-sm text-[var(--text-secondary)]">Events (1h)</p>
                  <p className="text-2xl font-semibold text-[var(--text-primary)] mt-1">
                    {health.metrics.eventsLastHour}
                  </p>
                </Card>
                <Card padding="md">
                  <p className="text-sm text-[var(--text-secondary)]">Security Events (24h)</p>
                  <p className="text-2xl font-semibold text-[var(--text-primary)] mt-1">
                    {health.metrics.securityEventsLastDay}
                  </p>
                </Card>
              </div>
            </div>
          )}

          {/* Quick Links */}
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-4">Quick Actions</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Link href="/new">
                <Card padding="md" hover className="group cursor-pointer border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[var(--accent-primary)]/20 flex items-center justify-center group-hover:bg-[var(--accent-primary)]/30 transition-colors">
                      <svg className="w-5 h-5 text-[var(--accent-primary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-[var(--accent-primary)]">Create Project</p>
                      <p className="text-xs text-[var(--text-tertiary)]">Test user flow end-to-end</p>
                    </div>
                  </div>
                </Card>
              </Link>
              <Link href="/admin/users">
                <Card padding="md" hover className="group cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[var(--accent-primary)]/10 flex items-center justify-center group-hover:bg-[var(--accent-primary)]/20 transition-colors">
                      <svg className="w-5 h-5 text-[var(--accent-primary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">User Management</p>
                      <p className="text-xs text-[var(--text-tertiary)]">Manage users and roles</p>
                    </div>
                  </div>
                </Card>
              </Link>
              <Link href="/admin/logs">
                <Card padding="md" hover className="group cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[var(--accent-error)]/10 flex items-center justify-center group-hover:bg-[var(--accent-error)]/20 transition-colors">
                      <svg className="w-5 h-5 text-[var(--accent-error)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">Error Logs</p>
                      <p className="text-xs text-[var(--text-tertiary)]">View system errors</p>
                    </div>
                  </div>
                </Card>
              </Link>
              <Link href="/admin/logs?tab=security">
                <Card padding="md" hover className="group cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[var(--accent-warning)]/10 flex items-center justify-center group-hover:bg-[var(--accent-warning)]/20 transition-colors">
                      <svg className="w-5 h-5 text-[var(--accent-warning)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">Security Logs</p>
                      <p className="text-xs text-[var(--text-tertiary)]">View security events</p>
                    </div>
                  </div>
                </Card>
              </Link>
              <Link href="/admin/organizations">
                <Card padding="md" hover className="group cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[var(--accent-secondary)]/10 flex items-center justify-center group-hover:bg-[var(--accent-secondary)]/20 transition-colors">
                      <svg className="w-5 h-5 text-[var(--accent-secondary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">Organizations</p>
                      <p className="text-xs text-[var(--text-tertiary)]">Manage organizations</p>
                    </div>
                  </div>
                </Card>
              </Link>
              <Link href="/admin/projects">
                <Card padding="md" hover className="group cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[var(--accent-success)]/10 flex items-center justify-center group-hover:bg-[var(--accent-success)]/20 transition-colors">
                      <svg className="w-5 h-5 text-[var(--accent-success)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">Projects</p>
                      <p className="text-xs text-[var(--text-tertiary)]">View all projects</p>
                    </div>
                  </div>
                </Card>
              </Link>
              <Link href="/admin/workflows">
                <Card padding="md" hover className="group cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[var(--accent-tertiary)]/10 flex items-center justify-center group-hover:bg-[var(--accent-tertiary)]/20 transition-colors">
                      <svg className="w-5 h-5 text-[var(--accent-tertiary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">Workflows</p>
                      <p className="text-xs text-[var(--text-tertiary)]">Monitor active workflows</p>
                    </div>
                  </div>
                </Card>
              </Link>
              <Link href="/admin/agents">
                <Card padding="md" hover className="group cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center group-hover:bg-purple-500/20 transition-colors">
                      <svg className="w-5 h-5 text-purple-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">AI Agents</p>
                      <p className="text-xs text-[var(--text-tertiary)]">Manage AI configurations</p>
                    </div>
                  </div>
                </Card>
              </Link>
              <Link href="/admin/rate-limits">
                <Card padding="md" hover className="group cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-orange-500/10 flex items-center justify-center group-hover:bg-orange-500/20 transition-colors">
                      <svg className="w-5 h-5 text-orange-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">Rate Limits</p>
                      <p className="text-xs text-[var(--text-tertiary)]">Monitor LLM provider usage</p>
                    </div>
                  </div>
                </Card>
              </Link>
              <Link href="/admin/feature-flags">
                <Card padding="md" hover className="group cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[var(--accent-success)]/10 flex items-center justify-center group-hover:bg-[var(--accent-success)]/20 transition-colors">
                      <svg className="w-5 h-5 text-[var(--accent-success)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 1H21l-3 6 3 6h-8.5l-1-1H5a2 2 0 00-2 2zm9-13.5V9" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">Feature Flags</p>
                      <p className="text-xs text-[var(--text-tertiary)]">Manage rollouts & A/B tests</p>
                    </div>
                  </div>
                </Card>
              </Link>
              <Link href="/admin/settings">
                <Card padding="md" hover className="group cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-gray-500/10 flex items-center justify-center group-hover:bg-gray-500/20 transition-colors">
                      <svg className="w-5 h-5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">System Settings</p>
                      <p className="text-xs text-[var(--text-tertiary)]">Maintenance & configuration</p>
                    </div>
                  </div>
                </Card>
              </Link>
            </div>
          </div>

          {/* Provider Usage */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">Provider Usage</h2>
              <div className="flex gap-1">
                {[1, 7, 30].map((days) => (
                  <button
                    key={days}
                    onClick={() => setUsageDays(days)}
                    className={`px-3 py-1 text-xs rounded-md transition-colors ${
                      usageDays === days
                        ? "bg-[var(--accent-primary)] text-white"
                        : "bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
                    }`}
                  >
                    {days === 1 ? "24h" : `${days}d`}
                  </button>
                ))}
              </div>
            </div>
            {providerUsage.length > 0 ? (
              <Card padding="md">
                <div className="space-y-4">
                  {providerUsage.map((usage) => {
                    const maxTokens = Math.max(...providerUsage.map((u) => u.totalTokens));
                    const barWidth = maxTokens > 0 ? (usage.totalTokens / maxTokens) * 100 : 0;
                    const providerColors: Record<string, string> = {
                      anthropic: "bg-orange-500",
                      openai: "bg-green-500",
                      gemini: "bg-blue-500",
                    };
                    const barColor = providerColors[usage.provider] ?? "bg-gray-500";

                    return (
                      <div key={usage.provider} className="space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full ${barColor}`} />
                            <span className="text-sm font-medium text-[var(--text-primary)] capitalize">
                              {usage.provider}
                            </span>
                          </div>
                          <div className="flex items-center gap-4 text-xs text-[var(--text-secondary)]">
                            <span>{usage.requestCount.toLocaleString()} requests</span>
                            <span>{usage.totalTokens.toLocaleString()} tokens</span>
                            <span className="font-medium text-[var(--text-primary)]">
                              ${usage.estimatedCostUsd.toFixed(2)}
                            </span>
                          </div>
                        </div>
                        <div className="h-2 bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor} transition-all duration-300`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  <div className="pt-2 border-t border-[var(--border-primary)] flex justify-between text-sm">
                    <span className="text-[var(--text-secondary)]">Total estimated cost</span>
                    <span className="font-medium text-[var(--text-primary)]">
                      ${providerUsage.reduce((sum, u) => sum + u.estimatedCostUsd, 0).toFixed(2)}
                    </span>
                  </div>
                </div>
              </Card>
            ) : (
              <Card padding="md">
                <p className="text-sm text-[var(--text-tertiary)] text-center py-4">
                  No provider usage data for this period
                </p>
              </Card>
            )}
          </div>

          {/* User Distribution */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-4">Users by Role</h2>
              <Card padding="md">
                <div className="space-y-3">
                  {Object.entries(stats.users.byRole).map(([role, count]) => (
                    <div key={role} className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            role === "super_admin"
                              ? "error"
                              : role === "admin"
                              ? "warning"
                              : "default"
                          }
                        >
                          {role.replace("_", " ")}
                        </Badge>
                      </div>
                      <span className="text-[var(--text-primary)] font-medium">{count}</span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-4">Workflow Phases</h2>
              <Card padding="md">
                <div className="space-y-3">
                  {Object.entries(stats.workflows.byPhase).map(([phase, count]) => (
                    <div key={phase} className="flex items-center justify-between">
                      <span className="text-[var(--text-secondary)] capitalize">
                        {phase.replace("_", " ")}
                      </span>
                      <span className="text-[var(--text-primary)] font-medium">{count}</span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </div>
        </div>
      ) : null}
    </AppLayout>
  );
}
