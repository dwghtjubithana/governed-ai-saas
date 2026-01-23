"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { InteractionPanel } from "./InteractionPanel";
import { LivePreviewPanel } from "./LivePreviewPanel";

export interface WorkflowPhaseInfo {
  phase: string;
  status: "pending" | "in_progress" | "completed" | "failed";
  startedAt?: string;
  completedAt?: string;
}

export interface AgentActivity {
  id: string;
  agentName: string;
  activity: string;
  timestamp: string;
  phase: string;
  isStreaming?: boolean;
  streamContent?: string;
  // Reasoning trace support
  type?: "message" | "reasoning" | "summary" | "error" | "clarification";
  reasoningSteps?: string[];
  filesChanged?: string[];
  // Clarification support - clickable options for user to respond
  clarificationOptions?: string[];
}

export interface TaskInfo {
  id: string;
  title: string;
  status: "pending" | "in_progress" | "completed" | "failed";
  depth: number;
  parentId?: string;
  children?: TaskInfo[];
}

export interface AIStudioProps {
  workflowId: string;
  projectId: string;
  projectName: string;
  projectType?: string;
  initialPhase?: string;
  isCompleted?: boolean;
  // External state (optional - if provided, component uses these instead of internal state)
  externalPhases?: WorkflowPhaseInfo[];
  externalActivities?: AgentActivity[];
  externalTasks?: TaskInfo[];
  externalFiles?: Record<string, string>;
  externalIsComplex?: boolean;
  externalAwaitingApproval?: boolean;
  externalStreamingActivity?: AgentActivity | null;
  // Callbacks
  onPhaseApprove?: (phase: string) => Promise<void>;
  onUserMessage?: (message: string) => Promise<void>;
  onFilesChange?: (files: Record<string, string>) => void;
}

const PHASES = [
  { key: "classification", label: "Classify", icon: "🏷️" },
  { key: "research", label: "Research", icon: "🔍" },
  { key: "brainstorm", label: "Brainstorm", icon: "💡" },
  { key: "planning", label: "Plan", icon: "📋" },
  { key: "execution", label: "Build", icon: "🔨" },
  { key: "delivery", label: "Deliver", icon: "📦" },
];

export function AIStudioLayout({
  workflowId,
  projectId,
  projectName,
  projectType,
  initialPhase = "classification",
  isCompleted = false,
  externalPhases,
  externalActivities,
  externalTasks,
  externalFiles,
  externalIsComplex,
  externalAwaitingApproval,
  externalStreamingActivity,
  onPhaseApprove,
  onUserMessage,
  onFilesChange,
}: AIStudioProps) {
  // Panel resize state
  const [leftPanelWidth, setLeftPanelWidth] = useState(400);
  const [isResizing, setIsResizing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Internal workflow state (used when external state is not provided)
  const [internalCurrentPhase, setInternalCurrentPhase] = useState(initialPhase);
  const [internalPhases, setInternalPhases] = useState<WorkflowPhaseInfo[]>(
    PHASES.map((p) => ({
      phase: p.key,
      status: p.key === initialPhase ? "in_progress" : "pending",
    }))
  );
  const [internalActivities, setInternalActivities] = useState<AgentActivity[]>([]);
  const [internalTasks, setInternalTasks] = useState<TaskInfo[]>([]);
  const [internalFiles, setInternalFiles] = useState<Record<string, string>>({});
  const [internalIsComplex, setInternalIsComplex] = useState(false);
  const [internalAwaitingApproval, setInternalAwaitingApproval] = useState(false);
  const [internalCompleted, setInternalCompleted] = useState(isCompleted);

  // Use external state if provided, otherwise use internal
  const phases = externalPhases ?? internalPhases;
  const activities = externalActivities ?? internalActivities;
  const tasks = externalTasks ?? internalTasks;
  const files = externalFiles ?? internalFiles;
  const isComplex = externalIsComplex ?? internalIsComplex;
  const awaitingApproval = externalAwaitingApproval ?? internalAwaitingApproval;
  const completed = isCompleted;

  // Derive current phase from phases array
  const currentPhase = phases.find(p => p.status === "in_progress")?.phase ??
                       phases.find(p => p.status === "completed")?.phase ??
                       initialPhase;

  // Streaming state (use external if provided)
  const [internalStreamingActivity, setInternalStreamingActivity] = useState<AgentActivity | null>(null);
  const streamingActivity = externalStreamingActivity !== undefined ? externalStreamingActivity : internalStreamingActivity;

  // Handle resize
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const containerRect = containerRef.current.getBoundingClientRect();
      const newWidth = e.clientX - containerRect.left;
      // Clamp between 300 and 600
      setLeftPanelWidth(Math.max(300, Math.min(600, newWidth)));
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isResizing]);

  // Update phase info when WebSocket events come in (only when using internal state)
  const handlePhaseUpdate = useCallback((phase: string, status: WorkflowPhaseInfo["status"]) => {
    if (externalPhases) return; // Don't update if using external state
    setInternalPhases((prev) =>
      prev.map((p) =>
        p.phase === phase
          ? { ...p, status, ...(status === "in_progress" ? { startedAt: new Date().toISOString() } : {}), ...(status === "completed" ? { completedAt: new Date().toISOString() } : {}) }
          : p
      )
    );
    if (status === "in_progress") {
      setInternalCurrentPhase(phase);
    }
  }, [externalPhases]);

  // Add new activity (only when using internal state)
  const addActivity = useCallback((activity: Omit<AgentActivity, "id" | "timestamp">) => {
    const newActivity: AgentActivity = {
      ...activity,
      id: `activity-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      timestamp: new Date().toISOString(),
    };
    if (!externalActivities) {
      setInternalActivities((prev) => [newActivity, ...prev].slice(0, 50)); // Keep last 50
    }
    return newActivity;
  }, [externalActivities]);

  // Handle streaming content update (only used for internal state)
  const updateStreamingContent = useCallback((content: string, done: boolean) => {
    if (externalStreamingActivity !== undefined) return; // Skip if using external state
    setInternalStreamingActivity((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        streamContent: (prev.streamContent || "") + content,
        isStreaming: !done,
      };
    });
    if (done) {
      setInternalStreamingActivity(null);
    }
  }, [externalStreamingActivity]);

  // Handle file updates from preview
  const handleFilesChange = useCallback(
    (newFiles: Record<string, string>) => {
      if (!externalFiles) {
        setInternalFiles(newFiles);
      }
      onFilesChange?.(newFiles);
    },
    [onFilesChange, externalFiles]
  );

  // Handle phase approval
  const handleApprovePhase = useCallback(
    async (phase: string) => {
      if (!externalAwaitingApproval) {
        setInternalAwaitingApproval(false);
      }
      await onPhaseApprove?.(phase);
    },
    [onPhaseApprove, externalAwaitingApproval]
  );

  // Handle user message
  const handleUserMessage = useCallback(
    async (message: string) => {
      // Add user message to activity feed
      addActivity({
        agentName: "You",
        activity: message,
        phase: currentPhase,
      });
      await onUserMessage?.(message);
    },
    [addActivity, currentPhase, onUserMessage]
  );

  // Expose methods for parent to call
  useEffect(() => {
    // This component will receive events from parent via props or context
    // The parent will connect to WebSocket and pass events down
  }, []);

  return (
    <div
      ref={containerRef}
      className="flex h-[calc(100vh-120px)] bg-[var(--bg-primary)] rounded-xl border border-[var(--border-subtle)] overflow-hidden"
    >
      {/* Left Panel - Interaction */}
      <div
        style={{ width: leftPanelWidth, minWidth: 300, maxWidth: 600 }}
        className="flex flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-secondary)]"
      >
        <InteractionPanel
          projectName={projectName}
          currentPhase={currentPhase}
          phases={phases}
          activities={activities}
          streamingActivity={streamingActivity}
          tasks={tasks}
          isComplex={isComplex}
          awaitingApproval={awaitingApproval}
          isCompleted={completed}
          onApprovePhase={handleApprovePhase}
          onSendMessage={handleUserMessage}
        />
      </div>

      {/* Resize Handle */}
      <div
        className={`w-1 cursor-col-resize hover:bg-[var(--accent-primary)]/50 transition-colors ${
          isResizing ? "bg-[var(--accent-primary)]" : "bg-transparent"
        }`}
        onMouseDown={handleMouseDown}
      />

      {/* Right Panel - Live Preview */}
      <div className="flex-1 min-w-0 flex flex-col">
        <LivePreviewPanel
          files={files}
          projectName={projectName}
          projectType={projectType}
          currentPhase={currentPhase}
          isCompleted={completed}
          onFilesChange={handleFilesChange}
        />
      </div>
    </div>
  );
}
