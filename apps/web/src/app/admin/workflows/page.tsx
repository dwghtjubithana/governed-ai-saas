"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SkeletonCard } from "@/components/ui/Skeleton";
import {
  listWorkflows,
  getWorkflowDetails,
  cancelWorkflow,
  AdminWorkflow,
  AdminWorkflowDetail,
} from "@/lib/admin-api";

const PHASES = [
  { key: "classification", label: "Classify" },
  { key: "research", label: "Research" },
  { key: "brainstorm", label: "Brainstorm" },
  { key: "planning", label: "Plan" },
  { key: "execution", label: "Build" },
  { key: "delivery", label: "Deliver" },
];

export default function AdminWorkflowsPage() {
  const { token, isAdmin, isLoading: authLoading } = useAuth();
  const router = useRouter();

  const [workflows, setWorkflows] = useState<AdminWorkflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState<"active" | "completed" | "failed" | "">("");
  const [phaseFilter, setPhaseFilter] = useState("");

  // Modal state
  const [selectedWorkflow, setSelectedWorkflow] = useState<AdminWorkflowDetail | null>(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.push("/dashboard");
    }
  }, [authLoading, isAdmin, router]);

  const loadWorkflows = useCallback(async () => {
    if (!token || !isAdmin) return;

    setError(null);
    setLoading(true);
    try {
      const data = await listWorkflows(token, {
        page,
        limit: 20,
        status: statusFilter || undefined,
        phase: phaseFilter || undefined,
      });
      setWorkflows(data.workflows);
      setTotalPages(data.pagination.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workflows");
    } finally {
      setLoading(false);
    }
  }, [token, isAdmin, page, statusFilter, phaseFilter]);

  useEffect(() => {
    loadWorkflows();
  }, [loadWorkflows]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, phaseFilter]);

  const handleViewWorkflow = async (workflowId: string) => {
    if (!token) return;

    setModalLoading(true);
    try {
      const details = await getWorkflowDetails(token, workflowId);
      setSelectedWorkflow(details);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workflow details");
    } finally {
      setModalLoading(false);
    }
  };

  const handleCancelWorkflow = async () => {
    if (!token || !selectedWorkflow) return;

    try {
      await cancelWorkflow(token, selectedWorkflow.id, cancelReason || undefined);
      setSelectedWorkflow(null);
      setShowCancelConfirm(false);
      setCancelReason("");
      loadWorkflows();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel workflow");
    }
  };

  const getWorkflowStatus = (wf: AdminWorkflow) => {
    if (wf.completedAt) return { label: "Completed", variant: "success" as const };
    if (wf.failedAt) return { label: "Failed", variant: "error" as const };
    return { label: "Active", variant: "warning" as const };
  };

  const getPhaseIndex = (phase: string) => {
    return PHASES.findIndex((p) => p.key === phase);
  };

  if (authLoading || !isAdmin) {
    return null;
  }

  return (
    <AppLayout>
      <PageHeader
        title="Workflows"
        description="Monitor and manage all workflows across the system"
      />

      {error && (
        <div className="mb-6 p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {/* Filters */}
      <div className="mb-6 flex flex-col sm:flex-row gap-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
        </select>
        <select
          value={phaseFilter}
          onChange={(e) => setPhaseFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
        >
          <option value="">All Phases</option>
          {PHASES.map((phase) => (
            <option key={phase.key} value={phase.key}>
              {phase.label}
            </option>
          ))}
        </select>
        <div className="flex-1" />
        <Button variant="secondary" onClick={loadWorkflows}>
          Refresh
        </Button>
      </div>

      {/* Workflows List */}
      {loading ? (
        <div className="space-y-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : workflows.length === 0 ? (
        <Card padding="lg" className="text-center">
          <p className="text-[var(--text-secondary)]">No workflows found</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {workflows.map((workflow) => {
            const status = getWorkflowStatus(workflow);
            const phaseIndex = getPhaseIndex(workflow.currentPhase);

            return (
              <Card
                key={workflow.id}
                padding="md"
                hover
                className="cursor-pointer"
                onClick={() => handleViewWorkflow(workflow.id)}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Badge variant={status.variant}>{status.label}</Badge>
                      <h3 className="font-medium text-[var(--text-primary)] truncate">
                        {workflow.project.name}
                      </h3>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-[var(--text-tertiary)]">
                      <span>Org: {workflow.project.organization.name}</span>
                      <span>Started: {new Date(workflow.startedAt).toLocaleString()}</span>
                      <span>Turns: {workflow._count.turns}</span>
                    </div>
                  </div>

                  {/* Phase Progress */}
                  <div className="flex items-center gap-1">
                    {PHASES.map((phase, index) => (
                      <div
                        key={phase.key}
                        className={`h-2 w-8 rounded-full ${
                          index < phaseIndex
                            ? "bg-[var(--accent-success)]"
                            : index === phaseIndex
                            ? status.label === "Failed"
                              ? "bg-[var(--accent-error)]"
                              : "bg-[var(--accent-primary)]"
                            : "bg-[var(--bg-tertiary)]"
                        }`}
                        title={phase.label}
                      />
                    ))}
                  </div>

                  {/* Token Usage */}
                  <div className="text-right">
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {workflow.tokensUsed.toLocaleString()} / {workflow.tokenBudget.toLocaleString()}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">tokens</p>
                  </div>
                </div>
              </Card>
            );
          })}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <Button
                variant="secondary"
                size="sm"
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <span className="text-sm text-[var(--text-secondary)]">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page === totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Workflow Details Modal */}
      <Modal
        isOpen={!!selectedWorkflow || modalLoading}
        onClose={() => {
          setSelectedWorkflow(null);
          setShowCancelConfirm(false);
          setCancelReason("");
        }}
        title={selectedWorkflow?.project.name ?? "Loading..."}
        size="lg"
      >
        {modalLoading ? (
          <div className="space-y-4">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : selectedWorkflow ? (
          <div className="space-y-6">
            {/* Workflow Info */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">Status</p>
                <Badge variant={getWorkflowStatus(selectedWorkflow).variant}>
                  {getWorkflowStatus(selectedWorkflow).label}
                </Badge>
              </div>
              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">Current Phase</p>
                <Badge variant="info">{selectedWorkflow.currentPhase}</Badge>
              </div>
              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">Organization</p>
                <p className="text-sm text-[var(--text-primary)]">
                  {selectedWorkflow.project.organization.name}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">Created By</p>
                <p className="text-sm text-[var(--text-primary)]">
                  {selectedWorkflow.project.createdBy.name}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">Started</p>
                <p className="text-sm text-[var(--text-primary)]">
                  {new Date(selectedWorkflow.startedAt).toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">
                  {selectedWorkflow.completedAt
                    ? "Completed"
                    : selectedWorkflow.failedAt
                    ? "Failed"
                    : "Duration"}
                </p>
                <p className="text-sm text-[var(--text-primary)]">
                  {selectedWorkflow.completedAt
                    ? new Date(selectedWorkflow.completedAt).toLocaleString()
                    : selectedWorkflow.failedAt
                    ? new Date(selectedWorkflow.failedAt).toLocaleString()
                    : "In progress..."}
                </p>
              </div>
            </div>

            {/* Intent */}
            <div>
              <p className="text-xs text-[var(--text-tertiary)] mb-1">Intent</p>
              <p className="text-sm text-[var(--text-secondary)] bg-[var(--bg-tertiary)] p-3 rounded-lg">
                {selectedWorkflow.project.intent}
              </p>
            </div>

            {/* Token Usage */}
            <div>
              <p className="text-xs text-[var(--text-tertiary)] mb-2">Token Usage</p>
              <div className="h-3 bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    selectedWorkflow.tokensUsed > selectedWorkflow.tokenBudget * 0.9
                      ? "bg-[var(--accent-error)]"
                      : selectedWorkflow.tokensUsed > selectedWorkflow.tokenBudget * 0.7
                      ? "bg-[var(--accent-warning)]"
                      : "bg-[var(--accent-success)]"
                  }`}
                  style={{
                    width: `${Math.min(
                      (selectedWorkflow.tokensUsed / selectedWorkflow.tokenBudget) * 100,
                      100
                    )}%`,
                  }}
                />
              </div>
              <div className="flex justify-between text-xs text-[var(--text-tertiary)] mt-1">
                <span>{selectedWorkflow.tokensUsed.toLocaleString()} used</span>
                <span>{selectedWorkflow.tokenBudget.toLocaleString()} budget</span>
              </div>
            </div>

            {/* Recent Turns */}
            {selectedWorkflow.turns.length > 0 && (
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)] mb-2">
                  Recent Turns ({selectedWorkflow.turns.length})
                </p>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {selectedWorkflow.turns.map((turn) => (
                    <div
                      key={turn.id}
                      className="flex items-center justify-between p-2 bg-[var(--bg-tertiary)] rounded-lg text-sm"
                    >
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            turn.status === "completed"
                              ? "success"
                              : turn.status === "failed"
                              ? "error"
                              : turn.status === "executing"
                              ? "warning"
                              : "default"
                          }
                          className="text-xs"
                        >
                          {turn.status}
                        </Badge>
                        <span className="text-[var(--text-primary)]">{turn.agentName}</span>
                      </div>
                      <span className="text-[var(--text-tertiary)]">
                        {turn.durationMs ? `${turn.durationMs}ms` : "-"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Cancel Confirmation */}
            {showCancelConfirm && (
              <div className="p-4 bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20 rounded-lg">
                <p className="text-sm font-medium text-[var(--accent-error)] mb-2">
                  Are you sure you want to cancel this workflow?
                </p>
                <input
                  type="text"
                  placeholder="Reason for cancellation (optional)"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--text-primary)] mb-3"
                />
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => setShowCancelConfirm(false)}>
                    No, keep it
                  </Button>
                  <Button
                    variant="primary"
                    className="bg-[var(--accent-error)] hover:bg-[var(--accent-error)]/80"
                    onClick={handleCancelWorkflow}
                  >
                    Yes, cancel workflow
                  </Button>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex justify-between pt-4 border-t border-[var(--border-subtle)]">
              <div className="flex gap-2">
                {!selectedWorkflow.completedAt && !selectedWorkflow.failedAt && (
                  <Button
                    variant="secondary"
                    className="text-[var(--accent-error)] border-[var(--accent-error)]"
                    onClick={() => setShowCancelConfirm(true)}
                    disabled={showCancelConfirm}
                  >
                    Cancel Workflow
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                <Link href={`/workflows/${selectedWorkflow.id}/studio`}>
                  <Button variant="secondary">Open Studio</Button>
                </Link>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSelectedWorkflow(null);
                    setShowCancelConfirm(false);
                    setCancelReason("");
                  }}
                >
                  Close
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </AppLayout>
  );
}
