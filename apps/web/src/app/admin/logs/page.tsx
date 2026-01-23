"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { SkeletonCard } from "@/components/ui/Skeleton";
import {
  getErrorLogs,
  getSecurityLogs,
  ErrorLog,
  AuditEvent,
} from "@/lib/admin-api";

type TabType = "errors" | "security";

function AdminLogsContent() {
  const { token, isAdmin, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialTab = searchParams.get("tab") === "security" ? "security" : "errors";
  const [activeTab, setActiveTab] = useState<TabType>(initialTab);

  const [errorLogs, setErrorLogs] = useState<ErrorLog[]>([]);
  const [securityLogs, setSecurityLogs] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [errorLevel, setErrorLevel] = useState<string>("");
  const [securitySeverity, setSecuritySeverity] = useState<string>("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.push("/dashboard");
      return;
    }
  }, [authLoading, isAdmin, router]);

  const loadLogs = async () => {
    if (!token) return;
    setError(null);
    setLoading(true);
    try {
      if (activeTab === "errors") {
        const data = await getErrorLogs(token, {
          page,
          limit: 50,
          level: errorLevel || undefined,
        });
        setErrorLogs(data.logs);
        setTotalPages(data.pagination.totalPages);
      } else {
        const data = await getSecurityLogs(token, {
          page,
          limit: 50,
          severity: securitySeverity || undefined,
        });
        setSecurityLogs(data.logs);
        setTotalPages(data.pagination.totalPages);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load logs");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token && isAdmin) {
      setPage(1);
      loadLogs();
    }
  }, [token, isAdmin, activeTab, errorLevel, securitySeverity]);

  useEffect(() => {
    if (token && isAdmin) {
      loadLogs();
    }
  }, [page]);

  const getLogLevelBadge = (level: string) => {
    switch (level) {
      case "critical":
        return <Badge variant="error">Critical</Badge>;
      case "error":
        return <Badge variant="error">Error</Badge>;
      case "warn":
        return <Badge variant="warning">Warning</Badge>;
      default:
        return <Badge variant="default">{level}</Badge>;
    }
  };

  const getSeverityBadge = (severity: string) => {
    switch (severity) {
      case "critical":
        return <Badge variant="error">Critical</Badge>;
      case "high":
        return <Badge variant="error">High</Badge>;
      case "medium":
        return <Badge variant="warning">Medium</Badge>;
      case "low":
        return <Badge variant="default">Low</Badge>;
      default:
        return <Badge variant="default">{severity}</Badge>;
    }
  };

  if (authLoading || !isAdmin) {
    return null;
  }

  return (
    <AppLayout>
      <PageHeader
        title="System Logs"
        description="View error and security logs"
      />

      {error && (
        <div className="mb-6 p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 mb-6 p-1 bg-[var(--bg-tertiary)] rounded-lg w-fit">
        <button
          onClick={() => setActiveTab("errors")}
          className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
            activeTab === "errors"
              ? "bg-[var(--bg-primary)] text-[var(--text-primary)] shadow-sm"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          Error Logs
        </button>
        <button
          onClick={() => setActiveTab("security")}
          className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
            activeTab === "security"
              ? "bg-[var(--bg-primary)] text-[var(--text-primary)] shadow-sm"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          Security Logs
        </button>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-4 mb-6">
        {activeTab === "errors" ? (
          <Select
            value={errorLevel}
            onChange={(e) => setErrorLevel(e.target.value)}
            className="w-40"
            options={[
              { value: "", label: "All Levels" },
              { value: "critical", label: "Critical" },
              { value: "error", label: "Error" },
              { value: "warn", label: "Warning" },
            ]}
          />
        ) : (
          <Select
            value={securitySeverity}
            onChange={(e) => setSecuritySeverity(e.target.value)}
            className="w-40"
            options={[
              { value: "", label: "All Severity" },
              { value: "critical", label: "Critical" },
              { value: "high", label: "High" },
              { value: "medium", label: "Medium" },
              { value: "low", label: "Low" },
            ]}
          />
        )}
        <Button variant="ghost" size="sm" onClick={loadLogs}>
          <svg className="w-4 h-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          Refresh
        </Button>
      </div>

      {loading ? (
        <div className="space-y-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : activeTab === "errors" ? (
        /* Error Logs */
        <div className="space-y-3">
          {errorLogs.length === 0 ? (
            <Card padding="lg" className="text-center">
              <div className="mx-auto w-12 h-12 rounded-xl bg-[var(--accent-success)]/10 flex items-center justify-center mb-4">
                <svg className="w-6 h-6 text-[var(--accent-success)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <p className="text-[var(--text-secondary)]">No error logs found</p>
            </Card>
          ) : (
            errorLogs.map((log) => (
              <Card key={log.id} padding="md" className="hover:border-[var(--border-default)] transition-colors">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2">
                      {getLogLevelBadge(log.level)}
                      <Badge variant="default">{log.source}</Badge>
                      <span className="text-xs text-[var(--text-tertiary)]">
                        {new Date(log.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[var(--text-primary)] font-mono text-sm break-all">
                      {log.message}
                    </p>
                    {log.metadata && Object.keys(log.metadata).length > 0 && (
                      <details className="mt-2">
                        <summary className="text-xs text-[var(--text-tertiary)] cursor-pointer hover:text-[var(--text-secondary)]">
                          View metadata
                        </summary>
                        <pre className="mt-2 p-2 rounded bg-[var(--bg-tertiary)] text-xs overflow-x-auto">
                          {JSON.stringify(log.metadata, null, 2)}
                        </pre>
                      </details>
                    )}
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>
      ) : (
        /* Security Logs */
        <div className="space-y-3">
          {securityLogs.length === 0 ? (
            <Card padding="lg" className="text-center">
              <div className="mx-auto w-12 h-12 rounded-xl bg-[var(--accent-success)]/10 flex items-center justify-center mb-4">
                <svg className="w-6 h-6 text-[var(--accent-success)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
              </div>
              <p className="text-[var(--text-secondary)]">No security events found</p>
            </Card>
          ) : (
            securityLogs.map((log) => {
              const metadata = log.metadata as Record<string, unknown>;
              const severity = (metadata?.severity as string) || "unknown";

              return (
                <Card key={log.id} padding="md" className="hover:border-[var(--border-default)] transition-colors">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2">
                        {getSeverityBadge(severity)}
                        <span className="font-mono text-sm text-[var(--text-primary)]">
                          {log.action}
                        </span>
                        <span className="text-xs text-[var(--text-tertiary)]">
                          {new Date(log.timestamp).toLocaleString()}
                        </span>
                      </div>
                      {metadata?.reason ? (
                        <p className="text-[var(--text-secondary)] text-sm mb-2">
                          {String(metadata.reason)}
                        </p>
                      ) : null}
                      <div className="flex items-center gap-4 text-xs text-[var(--text-tertiary)]">
                        {log.actor && (
                          <span>
                            Actor: {log.actor.email}
                          </span>
                        )}
                        {metadata?.ip ? (
                          <span>IP: {String(metadata.ip)}</span>
                        ) : null}
                      </div>
                      {metadata && Object.keys(metadata).length > 0 && (
                        <details className="mt-2">
                          <summary className="text-xs text-[var(--text-tertiary)] cursor-pointer hover:text-[var(--text-secondary)]">
                            View full details
                          </summary>
                          <pre className="mt-2 p-2 rounded bg-[var(--bg-tertiary)] text-xs overflow-x-auto">
                            {JSON.stringify(metadata, null, 2)}
                          </pre>
                        </details>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-6">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
          >
            Previous
          </Button>
          <span className="text-sm text-[var(--text-secondary)]">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
          >
            Next
          </Button>
        </div>
      )}
    </AppLayout>
  );
}

export default function AdminLogsPage() {
  return (
    <Suspense
      fallback={
        <AppLayout>
          <PageHeader
            title="System Logs"
            description="View error and security logs"
          />
          <div className="space-y-4">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        </AppLayout>
      }
    >
      <AdminLogsContent />
    </Suspense>
  );
}
