"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { apiFetch, apiBaseUrl } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import {
  connectToWorkflowSocket,
  sendInstruction,
  applyFeedback,
  approvePhase,
  fetchActivityLog,
  respondToClarification,
  type ActivityStreamEvent,
} from "@/lib/streaming-api";
import { AIStudioLayout, type WorkflowPhaseInfo, type AgentActivity, type TaskInfo } from "@/components/ai-studio";
import { RiskWarningBanner, ClarificationRequest, Breadcrumbs } from "@/components/ProjectLayout";

interface WorkflowProgress {
  workflow: {
    id: string;
    projectId: string;
    type: string;
    status: string;
    currentPhase: string;
    tokensUsed: number;
    tokenBudget: number;
    budgetAcknowledged: boolean;
    qualityMode: boolean;
    startedAt: string;
    completedAt?: string;
    failedAt?: string;
    failureReason?: string;
  };
  phases: Array<{
    phase: string;
    status: string;
    startedAt?: string;
    completedAt?: string;
  }>;
  checkpoints: Array<{
    id: string;
    phase: string;
    summary: string;
    createdAt: string;
  }>;
  project: {
    id: string;
    name: string;
    intent: string;
    organizationId: string;
  };
}

interface PreviewData {
  files: Record<string, string>;
  template?: string;
  projectName: string;
  projectType?: string;
}

const PHASES = ["classification", "research", "brainstorm", "planning", "execution", "delivery"];

export default function AIStudioPage() {
  const params = useParams();
  const router = useRouter();
  const workflowId = params.id as string;
  const { token } = useAuth();

  // Core state
  const [progress, setProgress] = useState<WorkflowProgress | null>(null);
  const [previewData, setPreviewData] = useState<PreviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // AI Studio state
  const [currentPhase, setCurrentPhase] = useState<string>("classification");
  const [phases, setPhases] = useState<WorkflowPhaseInfo[]>(
    PHASES.map((p) => ({ phase: p, status: "pending" as const }))
  );
  const [activities, setActivities] = useState<AgentActivity[]>([]);
  const [tasks, setTasks] = useState<TaskInfo[]>([]);
  const [files, setFiles] = useState<Record<string, string>>({});
  const [isComplex, setIsComplex] = useState(false);
  const [awaitingApproval, setAwaitingApproval] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [streamingActivity, setStreamingActivity] = useState<AgentActivity | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  // Risk assessment and root cause state
  const [riskAssessment, setRiskAssessment] = useState<{
    overallRisk: 'low' | 'medium' | 'high' | 'critical';
    riskScore: number;
    warnings: string[];
    recommendations: string[];
    requiresExpertReview: boolean;
    disclaimerRequired: boolean;
  } | null>(null);
  const [rootCauseAnalysis, setRootCauseAnalysis] = useState<{
    category: string;
    summary: string;
    rootCauses: string[];
    suggestions: string[];
    isRecoverable: boolean;
    suggestedAction: string;
  } | null>(null);
  const [pendingClarification, setPendingClarification] = useState<{
    question: string;
    options?: Array<{ id: string; label: string; description?: string }>;
    context?: string;
  } | null>(null);

  // Refs
  const socketCleanupRef = useRef<(() => void) | null>(null);
  const pollingRef = useRef<NodeJS.Timeout | null>(null);
  const currentPhaseRef = useRef(currentPhase);

  // Keep ref in sync with state
  useEffect(() => {
    currentPhaseRef.current = currentPhase;
  }, [currentPhase]);

  // Load initial data
  useEffect(() => {
    if (!token) return;

    const load = async () => {
      try {
        setLoading(true);

        // Load workflow progress
        const progressData = await apiFetch<WorkflowProgress>(
          `/api/v1/workflows/${workflowId}/progress`,
          { token }
        );
        setProgress(progressData);

        // Set phase states from progress
        const phaseStates: WorkflowPhaseInfo[] = PHASES.map((p) => {
          const phaseData = progressData.phases?.find((ph) => ph.phase === p);
          let status: WorkflowPhaseInfo["status"] = "pending";
          if (phaseData?.status === "completed") status = "completed";
          else if (phaseData?.status === "in_progress" || p === progressData.workflow.currentPhase) status = "in_progress";
          else if (phaseData?.status === "failed") status = "failed";
          return { phase: p, status, startedAt: phaseData?.startedAt, completedAt: phaseData?.completedAt };
        });
        setPhases(phaseStates);
        setCurrentPhase(progressData.workflow.currentPhase);
        setIsCompleted(!!progressData.workflow.completedAt);

        // Load preview data if available
        try {
          const preview = await apiFetch<PreviewData>(
            `/api/v1/workflows/${workflowId}/preview-data`,
            { token }
          );
          setPreviewData(preview);
          setFiles(preview.files || {});
        } catch {
          // Preview might not be available yet
        }

        // Load activity log
        try {
          const activityData = await fetchActivityLog(workflowId);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const mappedActivities: AgentActivity[] = activityData.activities.map((a: any) => ({
            id: a.id || `${Date.now()}-${Math.random()}`,
            agentName: a.agentName || "System",
            activity: a.activity || a.type,
            timestamp: a.timestamp,
            phase: a.phase || currentPhase,
            // Include type and data fields for reasoning/summary display
            type: a.type as AgentActivity["type"],
            reasoningSteps: a.data?.details || a.data?.reasoningSteps,
            filesChanged: a.data?.filesChanged,
          }));
          // Activities from backend are in chronological order (oldest first)
          // We need them in reverse order (newest first) to match how we add new activities
          setActivities(mappedActivities.reverse());
        } catch {
          // Activity log might not be available
        }

        // Check if complex project
        const taskData = await apiFetch<{ tasks: TaskInfo[] }>(
          `/api/v1/workflows/${workflowId}/tasks`,
          { token }
        ).catch(() => ({ tasks: [] }));
        if (taskData.tasks.length > 0) {
          setIsComplex(true);
          setTasks(taskData.tasks);
        }

        setLoading(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load workflow");
        setLoading(false);
      }
    };

    load();
  }, [token, workflowId]);

  // Connect to WebSocket for real-time updates
  // Keep connected even when completed to receive feedback events
  useEffect(() => {
    if (!progress?.workflow?.projectId) return;

    console.log("[Studio] Setting up WebSocket connection for workflow:", workflowId, "project:", progress.workflow.projectId);

    const cleanup = connectToWorkflowSocket(workflowId, progress.workflow.projectId, {
      onConnected: () => {
        console.log("[Studio] WebSocket connected and joined room successfully");
        setWsConnected(true);
        addActivity("System", "Connected to live updates", currentPhase);
      },
      onPhaseStarted: ({ phase }) => {
        setCurrentPhase(phase);
        setPhases((prev) =>
          prev.map((p) =>
            p.phase === phase
              ? { ...p, status: "in_progress", startedAt: new Date().toISOString() }
              : p
          )
        );
        addActivity("System", `Phase "${phase}" started`, phase);
      },
      onPhaseCompleted: ({ phase }) => {
        setPhases((prev) =>
          prev.map((p) =>
            p.phase === phase
              ? { ...p, status: "completed", completedAt: new Date().toISOString() }
              : p
          )
        );
        addActivity("System", `Phase "${phase}" completed`, phase);

        // Reload preview data when execution completes
        if (phase === "execution" && token) {
          apiFetch<PreviewData>(`/api/v1/workflows/${workflowId}/preview-data`, { token })
            .then((preview) => {
              setPreviewData(preview);
              setFiles(preview.files || {});
            })
            .catch(() => {});
        }
      },
      onAgentActivity: ({ agentName, activity, phase }) => {
        addActivity(agentName, activity, phase);
      },
      onTaskProgress: ({ taskId, status }) => {
        setTasks((prev) =>
          prev.map((t) =>
            t.id === taskId ? { ...t, status: status as TaskInfo["status"] } : t
          )
        );
      },
      // Handle real-time file updates from interactive feedback
      onFilesUpdated: ({ files: updatedFiles, updatedPaths, feedback }) => {
        addActivity("AI Assistant", `Updated ${updatedPaths.length} file(s): ${updatedPaths.join(", ")}`, currentPhase);
        setFiles(updatedFiles);
        setPreviewData((prev) => prev ? { ...prev, files: updatedFiles } : null);
      },
      onFeedbackProcessing: ({ feedback, status }) => {
        if (status === "analyzing") {
          addActivity("AI Assistant", `Analyzing feedback: "${feedback.slice(0, 50)}..."`, currentPhaseRef.current);
        }
      },
      onFeedbackFailed: ({ error: feedbackError }) => {
        const errorActivity: AgentActivity = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          agentName: "System",
          activity: `Failed to apply feedback: ${feedbackError}`,
          timestamp: new Date().toISOString(),
          phase: currentPhaseRef.current,
          type: "error",
        };
        setActivities((prev) => [errorActivity, ...prev].slice(0, 50));
      },
      // Handle reasoning steps (chain-of-thought display)
      // Update the streaming indicator with progressive content
      onReasoningStep: ({ step, message, details }) => {
        // Update streaming indicator to show current thinking
        setStreamingActivity({
          id: "streaming-indicator",
          agentName: "AI Assistant",
          activity: message,
          timestamp: new Date().toISOString(),
          phase: currentPhaseRef.current,
          isStreaming: true,
          streamContent: message,
          type: "reasoning",
          reasoningSteps: details,
        });

        // Also add to activity feed so user sees the progression
        const reasoningActivity: AgentActivity = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          agentName: "AI Assistant",
          activity: message,
          timestamp: new Date().toISOString(),
          phase: currentPhaseRef.current,
          type: "reasoning",
          reasoningSteps: details,
        };
        setActivities((prev) => [reasoningActivity, ...prev].slice(0, 50));
      },
      // Handle change summary (final result)
      onChangeSummary: ({ message, filesChanged }) => {
        // Clear streaming indicator - we're done
        setStreamingActivity(null);

        const summaryActivity: AgentActivity = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          agentName: "AI Assistant",
          activity: message,
          timestamp: new Date().toISOString(),
          phase: currentPhaseRef.current,
          type: "summary",
          filesChanged,
        };
        setActivities((prev) => [summaryActivity, ...prev].slice(0, 50));
      },
      // Handle clarification questions from AI
      onClarificationNeeded: ({ question, options, context }) => {
        // Clear streaming indicator
        setStreamingActivity(null);

        // Store pending clarification for modal/panel display
        // Options from WebSocket are simple strings
        setPendingClarification({
          question,
          options: options?.map((opt, i) => ({
            id: `opt-${i}`,
            label: opt,
          })),
          context,
        });

        // Create a clarification activity with options the user can click
        const clarificationActivity: AgentActivity = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          agentName: "AI Assistant",
          activity: question,
          timestamp: new Date().toISOString(),
          phase: currentPhaseRef.current,
          type: "clarification" as const,
          // Store options for rendering clickable buttons
          clarificationOptions: options,
        };
        setActivities((prev) => [clarificationActivity, ...prev].slice(0, 50));
      },
      // Handle risk warning events
      onRiskWarning: ({ riskAssessment: assessment }) => {
        setRiskAssessment(assessment);

        // Add to activity log if not low risk
        if (assessment.overallRisk !== 'low') {
          const riskActivity: AgentActivity = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            agentName: "Risk Assessment",
            activity: `${assessment.overallRisk.charAt(0).toUpperCase() + assessment.overallRisk.slice(1)} risk detected: ${assessment.warnings[0] || 'Review required'}`,
            timestamp: new Date().toISOString(),
            phase: currentPhaseRef.current,
            type: "warning" as AgentActivity["type"],
          };
          setActivities((prev) => [riskActivity, ...prev].slice(0, 50));
        }
      },
      // Handle root cause analysis on failures
      onRootCauseAnalysis: (analysis) => {
        setRootCauseAnalysis(analysis);

        // Add to activity log
        const analysisActivity: AgentActivity = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          agentName: "System Analysis",
          activity: `Root cause: ${analysis.summary}`,
          timestamp: new Date().toISOString(),
          phase: currentPhaseRef.current,
          type: "error" as AgentActivity["type"],
        };
        setActivities((prev) => [analysisActivity, ...prev].slice(0, 50));
      },
      onComplete: () => {
        setIsCompleted(true);
        addActivity("System", "Workflow completed successfully", "delivery");
        // Reload final preview
        if (token) {
          apiFetch<PreviewData>(`/api/v1/workflows/${workflowId}/preview-data`, { token })
            .then((preview) => {
              setPreviewData(preview);
              setFiles(preview.files || {});
            })
            .catch(() => {});
        }
      },
      onFailed: (reason) => {
        setError(reason);
        addActivity("System", `Workflow failed: ${reason}`, currentPhaseRef.current);
      },
      onError: (err) => {
        console.error("WebSocket error:", err);
        setWsConnected(false);
      },
    });

    socketCleanupRef.current = cleanup;

    return () => {
      cleanup();
      setWsConnected(false);
    };
    // Note: Keep socket connected even when completed for feedback events
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress?.workflow?.projectId, workflowId, token]);

  // Polling fallback for progress updates
  useEffect(() => {
    if (!token || isCompleted) return;

    pollingRef.current = setInterval(async () => {
      try {
        const progressData = await apiFetch<WorkflowProgress>(
          `/api/v1/workflows/${workflowId}/progress`,
          { token }
        );
        setProgress(progressData);

        if (progressData.workflow.completedAt) {
          setIsCompleted(true);
          if (pollingRef.current) clearInterval(pollingRef.current);
        }
      } catch {
        // Ignore polling errors
      }
    }, 5000);

    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [token, workflowId, isCompleted]);

  // Helper to add activity
  const addActivity = useCallback((agentName: string, activity: string, phase: string) => {
    const newActivity: AgentActivity = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      agentName,
      activity,
      timestamp: new Date().toISOString(),
      phase,
    };
    setActivities((prev) => [newActivity, ...prev].slice(0, 50));
  }, []);

  // Handle user sending a message - uses interactive feedback when files exist
  const handleSendMessage = useCallback(
    async (message: string) => {
      try {
        addActivity("You", message, currentPhase);

        // If we have generated files, use applyFeedback for instant changes
        // Otherwise, use sendInstruction to queue for the workflow
        const hasFiles = Object.keys(files).length > 0;

        if (hasFiles) {
          // Interactive mode - immediately regenerate affected files
          // Show typing/streaming indicator while processing
          setStreamingActivity({
            id: "streaming-indicator",
            agentName: "AI Assistant",
            activity: "Thinking...",
            timestamp: new Date().toISOString(),
            phase: currentPhase,
            isStreaming: true,
            streamContent: "Processing your request...",
          });

          const result = await applyFeedback(workflowId, message);

          // Note: Don't clear streaming here - let onChangeSummary do it
          // The WebSocket events should arrive before this point due to backend delays

          // Use HTTP response for immediate update (don't rely solely on WebSocket)
          // This ensures files are updated even if some WebSocket events were missed
          if (result.filesUpdated && result.filesUpdated.length > 0) {
            // Reload the updated files from the API to ensure we have the latest
            const preview = await apiFetch<PreviewData>(
              `/api/v1/workflows/${workflowId}/preview-data`,
              { token: token! }
            );
            setFiles(preview.files || {});
            setPreviewData(preview);

            // Clear streaming as fallback in case WebSocket summary was missed
            setStreamingActivity(null);
          } else {
            addActivity("AI Assistant", "No changes were needed based on your feedback.", currentPhase);
          }
        } else {
          // Queue mode - store instruction for workflow processing
          await sendInstruction(workflowId, message);
          addActivity("System", "Instruction queued for processing", currentPhase);
        }
      } catch (err) {
        console.error("Failed to process feedback:", err);
        setStreamingActivity(null); // Clear streaming on error
        addActivity("System", `Failed: ${err instanceof Error ? err.message : "Unknown error"}`, currentPhase);
      }
    },
    [workflowId, currentPhase, addActivity, files, token]
  );

  // Handle phase approval
  const handleApprovePhase = useCallback(
    async (phase: string) => {
      try {
        setAwaitingApproval(false);
        await approvePhase(workflowId, phase);
        addActivity("You", `Approved phase "${phase}"`, phase);
      } catch (err) {
        console.error("Failed to approve phase:", err);
        addActivity("System", "Failed to approve phase", phase);
      }
    },
    [workflowId, addActivity]
  );

  // Handle file changes
  const handleFilesChange = useCallback(
    async (newFiles: Record<string, string>) => {
      setFiles(newFiles);
      // Auto-save is handled by the delivery page component
      // For now, just update local state
    },
    []
  );

  // Handle clarification response
  const handleClarificationResponse = useCallback(
    async (response: { selectedOptionId?: string; customResponse?: string }) => {
      try {
        addActivity("You", response.customResponse || `Selected: ${response.selectedOptionId}`, currentPhase);
        await respondToClarification(workflowId, response);
        setPendingClarification(null);
      } catch (err) {
        console.error("Failed to respond to clarification:", err);
        addActivity("System", `Failed to send response: ${err instanceof Error ? err.message : "Unknown error"}`, currentPhase);
      }
    },
    [workflowId, currentPhase, addActivity]
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--bg-primary)] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-3 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
          <p className="text-[var(--text-secondary)]">Loading AI Studio...</p>
        </div>
      </div>
    );
  }

  if (error && !progress) {
    return (
      <div className="min-h-screen bg-[var(--bg-primary)] flex items-center justify-center p-4">
        <div className="max-w-md text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-[var(--accent-error)]/10 flex items-center justify-center">
            <svg className="w-8 h-8 text-[var(--accent-error)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-xl font-bold text-[var(--text-primary)] mb-2">Error Loading Workflow</h1>
          <p className="text-[var(--text-secondary)] mb-4">{error}</p>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-primary)]/90"
          >
            ← Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-primary)]">
      {/* Top Bar */}
      <header className="h-14 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            href={`/workflows/${workflowId}`}
            className="flex items-center gap-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            <span className="text-sm">Back</span>
          </Link>
          <div className="h-5 w-px bg-[var(--border-subtle)]" />
          <h1 className="text-sm font-semibold text-[var(--text-primary)] truncate max-w-[300px]">
            {progress?.project?.name || "AI Studio"}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          {/* Status Badge */}
          {isCompleted ? (
            <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-[var(--accent-success)]/10 text-[var(--accent-success)]">
              Completed
            </span>
          ) : (
            <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-[var(--accent-primary)]/10 text-[var(--accent-primary)] flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)] animate-pulse" />
              In Progress
            </span>
          )}

          {/* Download Button */}
          {isCompleted && (
            <Link
              href={`/workflows/${workflowId}/delivery`}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-primary)]/90 transition-colors flex items-center gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Download
            </Link>
          )}

          {/* Settings */}
          <button className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] transition-colors">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
        </div>
      </header>

      {/* Risk Warning Banner */}
      {riskAssessment && riskAssessment.overallRisk !== 'low' && (
        <div className="px-4 pt-4">
          <RiskWarningBanner
            riskAssessment={riskAssessment}
            onDismiss={() => setRiskAssessment(null)}
          />
        </div>
      )}

      {/* Pending Clarification - Shows in a banner when workflow is waiting */}
      {pendingClarification && (
        <div className="px-4 pt-4">
          <ClarificationRequest
            question={pendingClarification.question}
            options={pendingClarification.options}
            context={pendingClarification.context}
            onRespond={handleClarificationResponse}
          />
        </div>
      )}

      {/* Root Cause Analysis - Shows when workflow has failed */}
      {rootCauseAnalysis && error && (
        <div className="px-4 pt-4">
          <div className="p-4 rounded-xl bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
            <div className="flex items-start gap-3">
              <svg className="w-5 h-5 text-[var(--accent-error)] flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
              </svg>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  <p className="text-sm font-semibold text-[var(--accent-error)]">Root Cause Analysis</p>
                  <span className="px-2 py-0.5 text-xs rounded-full bg-[var(--accent-error)]/20 text-[var(--accent-error)]">
                    {rootCauseAnalysis.category}
                  </span>
                </div>
                <p className="text-sm text-[var(--text-secondary)]">{rootCauseAnalysis.summary}</p>
                {rootCauseAnalysis.suggestions.length > 0 && (
                  <div className="mt-2 p-2 rounded-lg bg-[var(--bg-tertiary)]/50">
                    <p className="text-xs font-medium text-[var(--text-primary)] mb-1">Suggestions:</p>
                    <ul className="text-xs text-[var(--text-secondary)] space-y-0.5">
                      {rootCauseAnalysis.suggestions.slice(0, 3).map((suggestion, i) => (
                        <li key={i}>• {suggestion}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content - AI Studio Layout */}
      <main className="p-4">
        <AIStudioLayout
          workflowId={workflowId}
          projectId={progress?.workflow?.projectId || ""}
          projectName={progress?.project?.name || "Project"}
          projectType={progress?.workflow?.type}
          initialPhase={currentPhase}
          isCompleted={isCompleted}
          // Pass external state for real-time updates
          externalPhases={phases}
          externalActivities={activities}
          externalTasks={tasks}
          externalFiles={files}
          externalIsComplex={isComplex}
          externalAwaitingApproval={awaitingApproval}
          externalStreamingActivity={streamingActivity}
          // Callbacks
          onPhaseApprove={handleApprovePhase}
          onUserMessage={handleSendMessage}
          onFilesChange={handleFilesChange}
        />
      </main>
    </div>
  );
}

// Type for activity events
interface AgentActivityEvent {
  type: string;
  agentName?: string;
  activity: string;
  phase: string;
}
