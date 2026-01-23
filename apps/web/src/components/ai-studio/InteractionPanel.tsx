"use client";

import { useState, useRef, useEffect } from "react";
import { PhaseProgressBar } from "./PhaseProgressBar";
import { AgentActivityFeed } from "./AgentActivityFeed";
import { ChatInput } from "./ChatInput";
import type { WorkflowPhaseInfo, AgentActivity, TaskInfo } from "./AIStudioLayout";

interface InteractionPanelProps {
  projectName: string;
  currentPhase: string;
  phases: WorkflowPhaseInfo[];
  activities: AgentActivity[];
  streamingActivity: AgentActivity | null;
  tasks: TaskInfo[];
  isComplex: boolean;
  awaitingApproval: boolean;
  isCompleted: boolean;
  onApprovePhase: (phase: string) => void;
  onSendMessage: (message: string) => void;
}

export function InteractionPanel({
  projectName,
  currentPhase,
  phases,
  activities,
  streamingActivity,
  tasks,
  isComplex,
  awaitingApproval,
  isCompleted,
  onApprovePhase,
  onSendMessage,
}: InteractionPanelProps) {
  const [activeTab, setActiveTab] = useState<"activity" | "tasks">("activity");
  const activityRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom (newest at bottom, near chat input)
  useEffect(() => {
    if (activityRef.current) {
      activityRef.current.scrollTop = activityRef.current.scrollHeight;
    }
  }, [activities, streamingActivity]);

  const completedPhases = phases.filter((p) => p.status === "completed").length;
  const totalPhases = phases.length;

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-4 border-b border-[var(--border-subtle)]">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate">
          {projectName}
        </h2>
        <p className="text-xs text-[var(--text-tertiary)] mt-1">
          {isCompleted ? (
            <span className="text-[var(--accent-success)]">✓ Completed</span>
          ) : (
            <>Phase {completedPhases + 1} of {totalPhases}</>
          )}
        </p>
      </div>

      {/* Phase Progress */}
      <div className="px-4 py-3 border-b border-[var(--border-subtle)]">
        <PhaseProgressBar
          phases={phases}
          currentPhase={currentPhase}
          isComplex={isComplex}
          awaitingApproval={awaitingApproval}
          onApprove={onApprovePhase}
        />
      </div>

      {/* Tab Switcher (for complex projects with tasks) */}
      {isComplex && tasks.length > 0 && (
        <div className="flex border-b border-[var(--border-subtle)]">
          <button
            onClick={() => setActiveTab("activity")}
            className={`flex-1 px-4 py-2 text-xs font-medium transition-colors ${
              activeTab === "activity"
                ? "text-[var(--accent-primary)] border-b-2 border-[var(--accent-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Activity
          </button>
          <button
            onClick={() => setActiveTab("tasks")}
            className={`flex-1 px-4 py-2 text-xs font-medium transition-colors ${
              activeTab === "tasks"
                ? "text-[var(--accent-primary)] border-b-2 border-[var(--accent-primary)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Tasks
          </button>
        </div>
      )}

      {/* Activity Feed or Task Tree */}
      <div ref={activityRef} className="flex-1 overflow-y-auto">
        {activeTab === "activity" ? (
          <AgentActivityFeed
            activities={activities}
            streamingActivity={streamingActivity}
            onClarificationOptionClick={(option) => onSendMessage(option)}
          />
        ) : (
          <TaskTree tasks={tasks} />
        )}
      </div>

      {/* Approval Banner (for complex projects at phase end) */}
      {awaitingApproval && !isCompleted && (
        <div className="p-3 border-t border-[var(--border-subtle)] bg-[var(--accent-warning)]/10">
          <div className="flex items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-[var(--text-primary)]">
                Ready for review
              </p>
              <p className="text-xs text-[var(--text-secondary)] truncate">
                Review the work and approve to continue
              </p>
            </div>
            <button
              onClick={() => onApprovePhase(currentPhase)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-primary)]/90 transition-colors whitespace-nowrap"
            >
              Approve & Continue
            </button>
          </div>
        </div>
      )}

      {/* Chat Input */}
      <div className="border-t border-[var(--border-subtle)]">
        <ChatInput
          onSend={onSendMessage}
          placeholder={
            isCompleted
              ? "Request changes..."
              : awaitingApproval
              ? "Add feedback before approving..."
              : "Send instruction to AI..."
          }
          disabled={false}
        />
      </div>
    </div>
  );
}

// Simple Task Tree Component
function TaskTree({ tasks }: { tasks: TaskInfo[] }) {
  if (tasks.length === 0) {
    return (
      <div className="p-4 text-center text-sm text-[var(--text-tertiary)]">
        No tasks yet
      </div>
    );
  }

  const renderTask = (task: TaskInfo) => {
    const statusColors = {
      pending: "bg-[var(--text-tertiary)]",
      in_progress: "bg-[var(--accent-primary)] animate-pulse",
      completed: "bg-[var(--accent-success)]",
      failed: "bg-[var(--accent-error)]",
    };

    return (
      <div key={task.id} style={{ paddingLeft: task.depth * 16 }}>
        <div className="flex items-center gap-2 py-1.5 px-3">
          <div className={`w-2 h-2 rounded-full ${statusColors[task.status]}`} />
          <span
            className={`text-xs ${
              task.status === "in_progress"
                ? "text-[var(--text-primary)] font-medium"
                : task.status === "completed"
                ? "text-[var(--text-secondary)]"
                : "text-[var(--text-tertiary)]"
            }`}
          >
            {task.title}
          </span>
        </div>
        {task.children?.map(renderTask)}
      </div>
    );
  };

  return <div className="py-2">{tasks.map(renderTask)}</div>;
}
