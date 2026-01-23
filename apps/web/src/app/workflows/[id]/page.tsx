"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { apiBaseUrl, apiFetch } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

// Minimum time between activity-triggered refreshes (5 minutes)
const ACTIVITY_REFRESH_INTERVAL = 5 * 60 * 1000;
import { io, Socket } from "socket.io-client";
import { ProjectLayout, RiskWarningBanner, ClarificationRequest } from "@/components/ProjectLayout";
import { Button } from "@/components/ui/Button";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { ConfirmModal } from "@/components/ui/Modal";
import { AgentActivity as AgentActivityComponent } from "@/components/AgentAvatar";
import { respondToClarification } from "@/lib/streaming-api";

type WorkflowPhase =
  | "classification"
  | "research"
  | "brainstorm"
  | "planning"
  | "execution"
  | "delivery";

type WorkflowStatus =
  | "running"
  | "paused"
  | "queued"
  | "failed"
  | "complete"
  | "quality_blocked"
  | "waiting_clarification";

type PhaseInfo = {
  phase: WorkflowPhase;
  status: "completed" | "in_progress" | "pending";
  result: PhaseResult | null;
};

type PhaseResult = {
  phase: WorkflowPhase;
  success: boolean;
  summary: string;
  artifacts: string[];
  tokensUsed: number;
  durationMs: number;
  keyDecisions?: string[];
  errors?: string[];
};

type DebateInfo = {
  id: string;
  topic: string;
  phase: WorkflowPhase;
  status: string;
  currentRound: number;
  messageCount: number;
  outcome: Record<string, unknown> | null;
};

type WorkflowProgress = {
  workflow: {
    id: string;
    projectId: string;
    type: string;
    status: WorkflowStatus;
    currentPhase: WorkflowPhase;
    tokensUsed: number;
    tokenBudget: number;
    startedAt: string;
    completedAt: string | null;
  };
  phases: PhaseInfo[];
  checkpoints: { id: string; phase: WorkflowPhase; createdAt: string }[];
  debates: DebateInfo[];
  artifacts: { id: string; path: string; latestVersion: number }[];
};

type AgentActivityEvent = {
  workflowId: string;
  agentName: string;
  activity: string;
};

const PHASE_CONFIG: Record<WorkflowPhase, { label: string; description: string; icon: React.ReactNode }> = {
  classification: {
    label: "Classification",
    description: "AI analyzes your intent and assembles specialists",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
      </svg>
    ),
  },
  research: {
    label: "Research",
    description: "Team researches best practices and approaches",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
      </svg>
    ),
  },
  brainstorm: {
    label: "Brainstorm",
    description: "AI personas debate and refine the approach",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
      </svg>
    ),
  },
  planning: {
    label: "Planning",
    description: "Creating detailed architecture and specifications",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
      </svg>
    ),
  },
  execution: {
    label: "Execution",
    description: "Generating code and implementation",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
      </svg>
    ),
  },
  delivery: {
    label: "Delivery",
    description: "Packaging deliverables and documentation",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
      </svg>
    ),
  },
};

// Map agent names to types for avatar colors
function getAgentType(name: string): "classifier" | "researcher" | "architect" | "developer" | "reviewer" | "orchestrator" {
  const lowerName = name.toLowerCase();
  if (lowerName.includes("class") || lowerName.includes("intent")) return "classifier";
  if (lowerName.includes("research")) return "researcher";
  if (lowerName.includes("architect") || lowerName.includes("plan")) return "architect";
  if (lowerName.includes("develop") || lowerName.includes("code") || lowerName.includes("execut")) return "developer";
  if (lowerName.includes("review") || lowerName.includes("quality")) return "reviewer";
  return "orchestrator";
}

export default function WorkflowProgressPage() {
  const params = useParams();
  const router = useRouter();
  const { token, refreshAuth } = useAuth();
  const workflowId = params.id as string;
  const lastActivityRefreshRef = useRef<number>(0);

  // Refresh auth when workflow activity is detected (prevents logout during active monitoring)
  const handleWorkflowActivity = useCallback(() => {
    const now = Date.now();
    // Only refresh if enough time has passed since last activity-triggered refresh
    if (now - lastActivityRefreshRef.current > ACTIVITY_REFRESH_INTERVAL) {
      lastActivityRefreshRef.current = now;
      refreshAuth();
    }
  }, [refreshAuth]);

  const [progress, setProgress] = useState<WorkflowProgress | null>(null);
  const [activities, setActivities] = useState<AgentActivityEvent[]>([]);
  const [wsStatus, setWsStatus] = useState<"connected" | "connecting" | "offline">("offline");
  const [error, setError] = useState<string | null>(null);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Budget warning/exceeded state
  const [budgetWarning, setBudgetWarning] = useState<string | null>(null);
  const [showBudgetExceededModal, setShowBudgetExceededModal] = useState(false);
  const [budgetExceededInfo, setBudgetExceededInfo] = useState<{
    tokensUsed: number;
    tokenBudget: number;
    budgetRatio: number;
  } | null>(null);

  // Phase 7.7: Quality blocked state
  const [showQualityBlockedModal, setShowQualityBlockedModal] = useState(false);
  const [qualityBlockedInfo, setQualityBlockedInfo] = useState<{
    errors: string[];
    message: string;
  } | null>(null);

  // Phase 7.7: Task hierarchy state for complex projects
  const [taskHierarchy, setTaskHierarchy] = useState<{
    totalTasks: number;
    maxDepth: number;
    estimatedTokens: number;
    canParallelize: boolean;
    parallelBranches: number;
  } | null>(null);
  const [taskProgress, setTaskProgress] = useState<{
    total: number;
    pending: number;
    inProgress: number;
    completed: number;
    failed: number;
    percentComplete: number;
  } | null>(null);

  // Risk assessment and clarification state
  const [riskAssessment, setRiskAssessment] = useState<{
    overallRisk: 'low' | 'medium' | 'high' | 'critical';
    riskScore: number;
    warnings: string[];
    recommendations: string[];
    requiresExpertReview: boolean;
    disclaimerRequired: boolean;
  } | null>(null);
  const [pendingClarification, setPendingClarification] = useState<{
    question: string;
    options?: Array<{ id: string; label: string; description?: string }>;
    context?: string;
  } | null>(null);
  const [clarificationLoading, setClarificationLoading] = useState(false);

  // Root cause analysis for failures
  const [rootCauseAnalysis, setRootCauseAnalysis] = useState<{
    category: string;
    summary: string;
    rootCauses: string[];
    suggestions: string[];
    isRecoverable: boolean;
    suggestedAction: string;
  } | null>(null);

  const loadProgress = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiFetch<WorkflowProgress>(
        `/api/v1/workflows/${workflowId}/progress`,
        { token }
      );
      setProgress(data);

      // Navigate to delivery page when complete
      if (data.workflow.status === "complete") {
        router.push(`/workflows/${workflowId}/delivery`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workflow");
    }
  }, [token, workflowId, router]);

  useEffect(() => {
    loadProgress();

    // Polling fallback: refresh every 5 seconds if workflow is still running
    const interval = setInterval(() => {
      if (progress?.workflow.status !== "complete" &&
          progress?.workflow.status !== "failed") {
        loadProgress();
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [loadProgress, progress?.workflow.status]);

  useEffect(() => {
    if (!token || !progress) return;

    setWsStatus("connecting");
    const socketUrl = `${apiBaseUrl}/ws`;
    const socket: Socket = io(socketUrl, {
      transports: ["websocket", "polling"], // Allow fallback to polling
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
    });

    socket.on("connect", () => {
      console.log("[WS Workflow] Connected with socket ID:", socket.id);
      setWsStatus("connected");
      // Use projectId from workflow for room join (the room is project-based)
      socket.emit("join:project", { projectId: progress.workflow.projectId }, (response: { success?: boolean; room?: string }) => {
        if (response?.success) {
          console.log("[WS Workflow] Successfully joined room:", response.room);
        } else {
          console.warn("[WS Workflow] Room join did not return success confirmation");
        }
      });
    });

    socket.on("connect_error", (err) => {
      console.error("[WS Workflow] Connection error:", err.message);
      setWsStatus("offline");
    });

    socket.on("disconnect", (reason) => {
      console.log("[WS Workflow] Disconnected:", reason);
      setWsStatus("offline");
    });

    socket.on("workflow:phase_started", (event: { workflowId: string; phase: WorkflowPhase }) => {
      if (event.workflowId !== workflowId) return;
      handleWorkflowActivity(); // Keep session alive on workflow activity
      setProgress((prev) =>
        prev
          ? {
              ...prev,
              workflow: { ...prev.workflow, currentPhase: event.phase },
            }
          : prev
      );
    });

    socket.on("workflow:phase_completed", (event: { workflowId: string; phase: WorkflowPhase; result: PhaseResult }) => {
      if (event.workflowId !== workflowId) return;
      handleWorkflowActivity(); // Keep session alive on workflow activity
      loadProgress();
    });

    socket.on("workflow:agent_activity", (event: AgentActivityEvent) => {
      if (event.workflowId !== workflowId) return;
      handleWorkflowActivity(); // Keep session alive on workflow activity
      setActivities((prev) => [event, ...prev].slice(0, 15));
    });

    socket.on("workflow:completed", (event: { workflowId: string }) => {
      if (event.workflowId !== workflowId) return;
      router.push(`/workflows/${workflowId}/delivery`);
    });

    socket.on("workflow:failed", (event: { workflowId: string; reason: string }) => {
      if (event.workflowId !== workflowId) return;
      setError(`Workflow failed: ${event.reason}`);
      loadProgress();
    });

    // Budget warning (approaching limit)
    socket.on("workflow:budget_warning", (event: {
      workflowId: string;
      tokensUsed: number;
      tokenBudget: number;
      budgetRatio: number;
      message: string;
    }) => {
      if (event.workflowId !== workflowId) return;
      setBudgetWarning(event.message);
      // Auto-dismiss after 10 seconds
      setTimeout(() => setBudgetWarning(null), 10000);
    });

    // Budget exceeded (paused, needs acknowledgment)
    socket.on("workflow:budget_exceeded", (event: {
      workflowId: string;
      tokensUsed: number;
      tokenBudget: number;
      budgetRatio: number;
      message: string;
    }) => {
      if (event.workflowId !== workflowId) return;
      setBudgetExceededInfo({
        tokensUsed: event.tokensUsed,
        tokenBudget: event.tokenBudget,
        budgetRatio: event.budgetRatio,
      });
      setShowBudgetExceededModal(true);
      loadProgress();
    });

    // Budget acknowledged (workflow continuing)
    socket.on("workflow:budget_acknowledged", (event: { workflowId: string }) => {
      if (event.workflowId !== workflowId) return;
      setShowBudgetExceededModal(false);
      setBudgetExceededInfo(null);
    });

    // Phase 7.7: Quality blocked (needs user action to retry)
    socket.on("workflow:quality_blocked", (event: {
      workflowId: string;
      errors: string[];
      message: string;
      canRetry: boolean;
    }) => {
      if (event.workflowId !== workflowId) return;
      setQualityBlockedInfo({
        errors: event.errors || [],
        message: event.message,
      });
      setShowQualityBlockedModal(true);
      loadProgress();
    });

    // Quality retry started
    socket.on("workflow:quality_retry", (event: { workflowId: string }) => {
      if (event.workflowId !== workflowId) return;
      setShowQualityBlockedModal(false);
      setQualityBlockedInfo(null);
    });

    // Phase 7.7: Task hierarchy for complex projects
    socket.on("workflow:task_hierarchy", (event: {
      workflowId: string;
      totalTasks: number;
      maxDepth: number;
      estimatedTokens: number;
      canParallelize: boolean;
      parallelBranches: number;
    }) => {
      if (event.workflowId !== workflowId) return;
      setTaskHierarchy({
        totalTasks: event.totalTasks,
        maxDepth: event.maxDepth,
        estimatedTokens: event.estimatedTokens,
        canParallelize: event.canParallelize,
        parallelBranches: event.parallelBranches,
      });
    });

    // Task progress updates
    socket.on("workflow:task_progress", (event: {
      workflowId: string;
      total: number;
      pending: number;
      inProgress: number;
      completed: number;
      failed: number;
      percentComplete: number;
    }) => {
      if (event.workflowId !== workflowId) return;
      setTaskProgress({
        total: event.total,
        pending: event.pending,
        inProgress: event.inProgress,
        completed: event.completed,
        failed: event.failed,
        percentComplete: event.percentComplete,
      });
    });

    // Risk warning events
    socket.on("workflow:risk_warning", (event: {
      workflowId: string;
      riskAssessment: {
        overallRisk: 'low' | 'medium' | 'high' | 'critical';
        riskScore: number;
        warnings: string[];
        recommendations: string[];
        requiresExpertReview: boolean;
        disclaimerRequired: boolean;
      };
    }) => {
      if (event.workflowId !== workflowId) return;
      setRiskAssessment(event.riskAssessment);
    });

    // Clarification needed events
    socket.on("workflow:clarification_needed", (event: {
      workflowId: string;
      question: string;
      options?: Array<{ id: string; label: string; description?: string }>;
      context?: string;
    }) => {
      if (event.workflowId !== workflowId) return;
      setPendingClarification({
        question: event.question,
        options: event.options,
        context: event.context,
      });
      loadProgress(); // Refresh to get waiting_clarification state
    });

    // Clarification resolved - clear the pending clarification
    socket.on("workflow:clarification_resolved", (event: { workflowId: string }) => {
      if (event.workflowId !== workflowId) return;
      setPendingClarification(null);
      setClarificationLoading(false);
      loadProgress();
    });

    // Root cause analysis on failures
    socket.on("workflow:root_cause_analysis", (event: {
      workflowId: string;
      category: string;
      summary: string;
      rootCauses: string[];
      suggestions: string[];
      isRecoverable: boolean;
      suggestedAction: string;
    }) => {
      if (event.workflowId !== workflowId) return;
      setRootCauseAnalysis({
        category: event.category,
        summary: event.summary,
        rootCauses: event.rootCauses,
        suggestions: event.suggestions,
        isRecoverable: event.isRecoverable,
        suggestedAction: event.suggestedAction,
      });
    });

    return () => {
      socket.emit("leave:project", { projectId: progress.workflow.id });
      socket.disconnect();
    };
  }, [token, progress?.workflow.id, workflowId, loadProgress, router, handleWorkflowActivity]);

  const handlePause = async () => {
    if (!token) return;
    setActionLoading("pause");
    try {
      await apiFetch(`/api/v1/workflows/${workflowId}/pause`, {
        token,
        method: "POST",
      });
      loadProgress();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to pause workflow");
    } finally {
      setActionLoading(null);
    }
  };

  const handleResume = async () => {
    if (!token) return;
    setActionLoading("resume");
    try {
      await apiFetch(`/api/v1/workflows/${workflowId}/resume`, {
        token,
        method: "POST",
      });
      loadProgress();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resume workflow");
    } finally {
      setActionLoading(null);
    }
  };

  const handleCancel = async () => {
    if (!token) return;
    setActionLoading("cancel");
    try {
      await apiFetch(`/api/v1/workflows/${workflowId}/cancel`, {
        token,
        method: "POST",
      });
      setShowCancelModal(false);
      loadProgress();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel workflow");
    } finally {
      setActionLoading(null);
    }
  };

  const handleAcknowledgeBudget = async () => {
    if (!token) return;
    setActionLoading("acknowledge-budget");
    try {
      await apiFetch(`/api/v1/workflows/${workflowId}/acknowledge-budget`, {
        token,
        method: "POST",
      });
      setShowBudgetExceededModal(false);
      setBudgetExceededInfo(null);
      loadProgress();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to continue workflow");
    } finally {
      setActionLoading(null);
    }
  };

  // Phase 7.7: Retry after quality block
  const handleRetryQuality = async () => {
    if (!token) return;
    setActionLoading("retry-quality");
    try {
      await apiFetch(`/api/v1/workflows/${workflowId}/resume`, {
        token,
        method: "POST",
      });
      setShowQualityBlockedModal(false);
      setQualityBlockedInfo(null);
      loadProgress();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to retry workflow");
    } finally {
      setActionLoading(null);
    }
  };

  // Handle clarification response
  const handleClarificationResponse = async (response: { selectedOptionId?: string; customResponse?: string }) => {
    setClarificationLoading(true);
    try {
      await respondToClarification(workflowId, response);
      // The socket event will clear the pending clarification
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send clarification response");
      setClarificationLoading(false);
    }
  };

  if (!progress) {
    return (
      <ProjectLayout showBackButton={false}>
        <div className="h-[calc(100vh-64px)] flex items-center justify-center">
          <div className="text-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] animate-pulse mx-auto mb-4" />
            <p className="text-[var(--text-secondary)]">Loading workflow...</p>
          </div>
        </div>
      </ProjectLayout>
    );
  }

  const currentPhaseIndex = progress.phases.findIndex(
    (p) => p.status === "in_progress"
  );
  const completedPhases = progress.phases.filter(p => p.status === "completed").length;
  const progressPercent =
    currentPhaseIndex >= 0
      ? Math.round(((currentPhaseIndex + 0.5) / progress.phases.length) * 100)
      : progress.workflow.status === "complete"
      ? 100
      : Math.round((completedPhases / progress.phases.length) * 100);

  const isRunning = progress.workflow.status === "running";
  const isPaused = progress.workflow.status === "paused" || progress.workflow.status === "queued";
  const isFailed = progress.workflow.status === "failed";
  const isQualityBlocked = progress.workflow.status === "quality_blocked";
  const isWaitingClarification =
    progress.workflow.status === "waiting_clarification" || pendingClarification !== null;

  // Get the active phase info for display
  const activePhase = progress.phases.find(p => p.status === "in_progress");
  const activePhaseConfig = PHASE_CONFIG[progress.workflow.currentPhase];

  return (
    <ProjectLayout showBackButton backHref="/dashboard">
      <div className="h-[calc(100vh-64px)] flex flex-col overflow-hidden">
        {/* Top Bar: Phase Steps + Controls */}
        <div className="flex-shrink-0 px-4 sm:px-6 pt-4 pb-3 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]">
          <div className="flex items-center justify-between mb-3">
            {/* Phase Stepper - Compact dots */}
            <div className="flex items-center gap-1.5" role="progressbar" aria-valuenow={progressPercent} aria-valuemin={0} aria-valuemax={100}>
              {progress.phases.map((phase, index) => {
                const isPhaseCompleted = phase.status === "completed";
                const isPhaseActive = phase.status === "in_progress";
                return (
                  <div key={phase.phase} className="flex items-center gap-1.5">
                    <div
                      className={`relative flex items-center justify-center transition-all ${
                        isPhaseActive
                          ? "w-7 h-7 rounded-lg bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] shadow-md shadow-[var(--accent-primary)]/20"
                          : isPhaseCompleted
                          ? "w-5 h-5 rounded-md bg-[var(--accent-success)]"
                          : "w-5 h-5 rounded-md bg-[var(--bg-tertiary)]"
                      }`}
                      title={PHASE_CONFIG[phase.phase]?.label}
                    >
                      {isPhaseCompleted ? (
                        <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                      ) : isPhaseActive ? (
                        <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <span className="text-[9px] font-bold text-[var(--text-tertiary)]">{index + 1}</span>
                      )}
                    </div>
                    {index < progress.phases.length - 1 && (
                      <div className={`w-4 sm:w-6 h-0.5 rounded-full ${isPhaseCompleted ? "bg-[var(--accent-success)]" : "bg-[var(--border-default)]"}`} />
                    )}
                  </div>
                );
              })}
            </div>

            {/* Right side: Status + Actions */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2 px-2 py-1 rounded-md bg-[var(--bg-tertiary)]">
                <div className={`w-1.5 h-1.5 rounded-full ${wsStatus === "connected" ? "bg-[var(--accent-success)]" : wsStatus === "connecting" ? "bg-[var(--accent-warning)] animate-pulse" : "bg-[var(--accent-error)]"}`} />
                <span className="text-[10px] text-[var(--text-tertiary)] capitalize hidden sm:inline">{wsStatus}</span>
              </div>
              {isRunning && (
                <button
                  onClick={handlePause}
                  className="p-1.5 rounded-md hover:bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                  title="Pause workflow"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 9v6m4-6v6" />
                  </svg>
                </button>
              )}
              <button
                onClick={() => router.push(`/workflows/${workflowId}/studio`)}
                className="px-3 py-1.5 rounded-md bg-[var(--accent-primary)] text-white text-xs font-medium hover:opacity-90 transition-opacity flex items-center gap-1.5"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                <span className="hidden sm:inline">Studio</span>
              </button>
            </div>
          </div>

          {/* Current Phase Info - Compact */}
          <div className="flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
              isFailed ? "bg-[var(--accent-error)] text-white" :
              isQualityBlocked ? "bg-[var(--accent-warning)] text-white" :
              isPaused ? "bg-[var(--bg-tertiary)] text-[var(--text-secondary)]" :
              isRunning ? "bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] text-white" :
              "bg-[var(--accent-success)] text-white"
            }`}>
              {isRunning ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                activePhaseConfig?.icon || PHASE_CONFIG.classification.icon
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold text-[var(--text-primary)] truncate">
                  {activePhaseConfig?.label || progress.workflow.currentPhase}
                </h1>
                <StatusBadge status={isFailed ? "failed" : isQualityBlocked ? "blocked" : isPaused ? "paused" : isWaitingClarification ? "waiting" : isRunning ? "running" : "completed"} />
              </div>
              <p className="text-xs text-[var(--text-tertiary)] truncate">
                {activePhaseConfig?.description || "Processing..."} &middot; {progress.workflow.tokensUsed.toLocaleString()} tokens used
              </p>
            </div>
          </div>
        </div>

        {/* Alerts Area - Only shown when needed */}
        {(error || riskAssessment || (isWaitingClarification && pendingClarification) || isQualityBlocked || (isFailed && rootCauseAnalysis)) && (
          <div className="flex-shrink-0 px-4 sm:px-6 py-3 space-y-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/50 max-h-[30vh] overflow-y-auto">
            {error && (
              <div className="p-3 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20 flex items-center gap-3">
                <svg className="w-4 h-4 text-[var(--accent-error)] flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <p className="text-sm text-[var(--accent-error)] flex-1">{error}</p>
                <button onClick={() => setError(null)} className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)]" aria-label="Dismiss">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
            )}
            {riskAssessment && (
              <RiskWarningBanner riskAssessment={riskAssessment} onDismiss={() => setRiskAssessment(null)} />
            )}
            {isWaitingClarification && pendingClarification && (
              <ClarificationRequest
                question={pendingClarification.question}
                options={pendingClarification.options}
                context={pendingClarification.context}
                onRespond={handleClarificationResponse}
                isLoading={clarificationLoading}
              />
            )}
            {isQualityBlocked && (
              <div className="p-3 rounded-lg bg-[var(--accent-warning)]/10 border border-[var(--accent-warning)]/20">
                <div className="flex items-center gap-2 mb-2">
                  <svg className="w-4 h-4 text-[var(--accent-warning)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  <p className="text-sm font-medium text-[var(--accent-warning)]">Quality Validation Failed</p>
                </div>
                <div className="flex gap-2 mt-2">
                  <Button variant="primary" size="sm" onClick={handleRetryQuality} loading={actionLoading === "retry-quality"}>
                    Retry Execution
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setShowCancelModal(true)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
            {isFailed && rootCauseAnalysis && (
              <div className="p-3 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-sm font-semibold text-[var(--accent-error)]">Root Cause</p>
                  <Badge variant="secondary" size="sm">{rootCauseAnalysis.category}</Badge>
                </div>
                <p className="text-sm text-[var(--text-secondary)]">{rootCauseAnalysis.summary}</p>
                {rootCauseAnalysis.suggestions.length > 0 && (
                  <ul className="mt-2 text-xs text-[var(--text-secondary)] space-y-0.5">
                    {rootCauseAnalysis.suggestions.slice(0, 2).map((s, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <span className="text-[var(--accent-success)]">-</span> {s}
                      </li>
                    ))}
                  </ul>
                )}
                {rootCauseAnalysis.isRecoverable && (
                  <div className="mt-2 flex items-center gap-2">
                    <Badge variant="success" size="sm">Recoverable</Badge>
                    <Button variant="primary" size="sm" onClick={handleResume} loading={actionLoading === "resume"}>
                      Retry
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Main Content: Live Activity Feed */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
          <div className="max-w-2xl mx-auto space-y-3">
            {/* Task Progress - If available */}
            {taskProgress && (
              <div className="p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
                <div className="flex justify-between text-xs text-[var(--text-secondary)] mb-2">
                  <span>{taskProgress.completed} of {taskProgress.total} tasks</span>
                  <span>{taskProgress.percentComplete}%</span>
                </div>
                <div className="h-1.5 bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] transition-all duration-500"
                    style={{ width: `${taskProgress.percentComplete}%` }}
                  />
                </div>
              </div>
            )}

            {/* Active Debates - Compact */}
            {progress.debates.filter(d => d.status === "active").length > 0 && (
              <div className="p-3 rounded-xl bg-[var(--accent-primary)]/5 border border-[var(--accent-primary)]/20">
                <div className="flex items-center gap-2 mb-1">
                  <svg className="w-4 h-4 text-[var(--accent-primary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                  </svg>
                  <span className="text-xs font-medium text-[var(--accent-primary)]">Agents Debating</span>
                </div>
                {progress.debates.filter(d => d.status === "active").map(debate => (
                  <p key={debate.id} className="text-sm text-[var(--text-secondary)]">{debate.topic}</p>
                ))}
              </div>
            )}

            {/* Activity Feed */}
            {activities.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[var(--accent-primary)]/10 to-[var(--accent-secondary)]/10 flex items-center justify-center mb-4">
                  {isRunning ? (
                    <div className="w-8 h-8 border-3 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <svg className="w-8 h-8 text-[var(--text-tertiary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                    </svg>
                  )}
                </div>
                <p className="text-sm text-[var(--text-secondary)]">
                  {isRunning ? "Starting up agents..." : "Waiting for activity..."}
                </p>
              </div>
            ) : (
              activities.map((activity, i) => (
                <AgentActivityComponent
                  key={i}
                  name={activity.agentName}
                  type={getAgentType(activity.agentName)}
                  activity={activity.activity}
                  isActive={i === 0 && isRunning}
                />
              ))
            )}
          </div>
        </div>

        {/* Bottom Bar: Controls + Stats */}
        <div className="flex-shrink-0 px-4 sm:px-6 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-primary)]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4 text-xs text-[var(--text-tertiary)]">
              <span>{completedPhases}/{progress.phases.length} phases</span>
              <span className="hidden sm:inline">{progress.workflow.tokensUsed.toLocaleString()} / {progress.workflow.tokenBudget.toLocaleString()} tokens</span>
              {progress.artifacts.length > 0 && (
                <span>{progress.artifacts.length} artifacts</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {isPaused && (
                <Button variant="primary" size="sm" onClick={handleResume} loading={actionLoading === "resume"}>
                  Resume
                </Button>
              )}
              {(isRunning || isPaused) && (
                <button
                  onClick={() => setShowCancelModal(true)}
                  className="text-xs text-[var(--text-tertiary)] hover:text-[var(--accent-error)] transition-colors"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Cancel Confirmation Modal */}
      <ConfirmModal
        isOpen={showCancelModal}
        onClose={() => setShowCancelModal(false)}
        onConfirm={handleCancel}
        title="Cancel Workflow"
        message="Are you sure you want to cancel this workflow? This action cannot be undone and all progress will be lost."
        confirmLabel="Cancel Workflow"
        variant="danger"
        loading={actionLoading === "cancel"}
      />

      {/* Budget Exceeded Modal */}
      <ConfirmModal
        isOpen={showBudgetExceededModal}
        onClose={() => setShowBudgetExceededModal(false)}
        onConfirm={handleAcknowledgeBudget}
        title="Token Budget Exceeded"
        message={budgetExceededInfo ? (
          <div className="space-y-4">
            <p>
              Your workflow has used <strong>{budgetExceededInfo.tokensUsed.toLocaleString()}</strong> tokens,
              exceeding your budget of <strong>{budgetExceededInfo.tokenBudget.toLocaleString()}</strong> tokens
              ({budgetExceededInfo.budgetRatio}% used).
            </p>
            <p className="text-[var(--text-secondary)]">
              Would you like to continue the workflow? Additional tokens will be used to complete the remaining phases.
            </p>
            <div className="p-3 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
              <p className="text-xs text-[var(--text-tertiary)]">
                In the future, this will allow you to upgrade your plan or pay for additional tokens.
              </p>
            </div>
          </div>
        ) : "Your workflow has exceeded its token budget."}
        confirmLabel="Continue Workflow"
        cancelLabel="Stop Here"
        variant="warning"
        loading={actionLoading === "acknowledge-budget"}
      />

      {/* Quality Blocked Modal */}
      <ConfirmModal
        isOpen={showQualityBlockedModal}
        onClose={() => setShowQualityBlockedModal(false)}
        onConfirm={handleRetryQuality}
        title="Quality Validation Failed"
        message={qualityBlockedInfo ? (
          <div className="space-y-4">
            <p className="text-[var(--text-secondary)]">
              {qualityBlockedInfo.message}
            </p>
            {qualityBlockedInfo.errors.length > 0 && (
              <div className="max-h-48 overflow-y-auto">
                <p className="text-sm font-medium text-[var(--text-primary)] mb-2">Issues Found:</p>
                <ul className="space-y-1">
                  {qualityBlockedInfo.errors.slice(0, 10).map((err, i) => (
                    <li key={i} className="text-sm text-[var(--accent-error)] flex items-start gap-2">
                      <span className="text-[var(--accent-error)]">•</span>
                      <span>{err}</span>
                    </li>
                  ))}
                  {qualityBlockedInfo.errors.length > 10 && (
                    <li className="text-sm text-[var(--text-tertiary)]">
                      ...and {qualityBlockedInfo.errors.length - 10} more issues
                    </li>
                  )}
                </ul>
              </div>
            )}
            <div className="p-3 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
              <p className="text-xs text-[var(--text-tertiary)]">
                Retrying will attempt to regenerate the content with improved prompts. This may use additional tokens.
              </p>
            </div>
          </div>
        ) : "The workflow failed quality validation."}
        confirmLabel="Retry Execution"
        cancelLabel="Cancel"
        variant="warning"
        loading={actionLoading === "retry-quality"}
      />

      {/* Budget Warning Toast */}
      {budgetWarning && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm animate-in slide-in-from-bottom-4 fade-in duration-300">
          <div className="p-4 rounded-xl bg-[var(--accent-warning)]/10 border border-[var(--accent-warning)]/30 shadow-lg backdrop-blur-sm">
            <div className="flex items-start gap-3">
              <svg className="w-5 h-5 text-[var(--accent-warning)] flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <div className="flex-1">
                <p className="text-sm font-medium text-[var(--accent-warning)]">Budget Warning</p>
                <p className="text-sm text-[var(--text-secondary)] mt-1">{budgetWarning}</p>
              </div>
              <button
                onClick={() => setBudgetWarning(null)}
                className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}
    </ProjectLayout>
  );
}
