"use client";

import { useState } from "react";
import type { WorkflowPhaseInfo } from "./AIStudioLayout";

interface PhaseProgressBarProps {
  phases: WorkflowPhaseInfo[];
  currentPhase: string;
  isComplex: boolean;
  awaitingApproval: boolean;
  onApprove: (phase: string) => void;
}

const PHASE_CONFIG: Record<string, { label: string; icon: string }> = {
  classification: { label: "Classify", icon: "🏷️" },
  research: { label: "Research", icon: "🔍" },
  brainstorm: { label: "Brainstorm", icon: "💡" },
  planning: { label: "Plan", icon: "📋" },
  execution: { label: "Build", icon: "🔨" },
  delivery: { label: "Deliver", icon: "📦" },
};

export function PhaseProgressBar({
  phases,
  currentPhase,
  isComplex,
  awaitingApproval,
  onApprove,
}: PhaseProgressBarProps) {
  const [expandedPhase, setExpandedPhase] = useState<string | null>(null);

  const currentIndex = phases.findIndex((p) => p.phase === currentPhase);
  const progressPercent = ((currentIndex + 1) / phases.length) * 100;

  return (
    <div className="space-y-3">
      {/* Progress Bar */}
      <div className="relative">
        <div className="h-1.5 bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] rounded-full transition-all duration-500"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Phase Steps */}
      <div className="flex items-center justify-between gap-1">
        {phases.map((phase, index) => {
          const config = PHASE_CONFIG[phase.phase] || { label: phase.phase, icon: "⚡" };
          const isActive = phase.phase === currentPhase;
          const isCompleted = phase.status === "completed";
          const isPending = phase.status === "pending";
          const isFailed = phase.status === "failed";

          return (
            <div
              key={phase.phase}
              className="relative group"
              onMouseEnter={() => setExpandedPhase(phase.phase)}
              onMouseLeave={() => setExpandedPhase(null)}
            >
              {/* Phase Indicator */}
              <button
                className={`
                  flex items-center justify-center w-8 h-8 rounded-full text-sm transition-all
                  ${
                    isActive
                      ? "bg-[var(--accent-primary)] text-white ring-2 ring-[var(--accent-primary)]/30"
                      : isCompleted
                      ? "bg-[var(--accent-success)] text-white"
                      : isFailed
                      ? "bg-[var(--accent-error)] text-white"
                      : "bg-[var(--bg-tertiary)] text-[var(--text-tertiary)]"
                  }
                `}
                title={config.label}
              >
                {isCompleted ? (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                ) : isFailed ? (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : isActive ? (
                  <div className="w-2 h-2 bg-white rounded-full animate-pulse" />
                ) : (
                  <span className="text-xs">{index + 1}</span>
                )}
              </button>

              {/* Tooltip */}
              {expandedPhase === phase.phase && (
                <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 z-10">
                  <div className="bg-[var(--bg-primary)] border border-[var(--border-subtle)] rounded-lg shadow-lg p-2 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span>{config.icon}</span>
                      <span className="text-xs font-medium text-[var(--text-primary)]">
                        {config.label}
                      </span>
                    </div>
                    {phase.startedAt && (
                      <p className="text-[10px] text-[var(--text-tertiary)] mt-1">
                        {isCompleted ? "Completed" : "Started"}{" "}
                        {formatTime(phase.startedAt)}
                      </p>
                    )}
                    {isComplex && awaitingApproval && isActive && (
                      <button
                        onClick={() => onApprove(phase.phase)}
                        className="mt-2 w-full px-2 py-1 text-[10px] font-medium rounded bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-primary)]/90"
                      >
                        Approve
                      </button>
                    )}
                  </div>
                  {/* Arrow */}
                  <div className="absolute left-1/2 -translate-x-1/2 top-full w-2 h-2 bg-[var(--bg-primary)] border-r border-b border-[var(--border-subtle)] transform rotate-45 -mt-1" />
                </div>
              )}

              {/* Connector Line */}
              {index < phases.length - 1 && (
                <div
                  className={`absolute top-1/2 left-full w-full h-0.5 -translate-y-1/2 ${
                    index < currentIndex
                      ? "bg-[var(--accent-success)]"
                      : "bg-[var(--bg-tertiary)]"
                  }`}
                  style={{ width: "calc(100% - 8px)", marginLeft: 4 }}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Current Phase Label */}
      <div className="flex items-center justify-center gap-2">
        <span className="text-lg">{PHASE_CONFIG[currentPhase]?.icon || "⚡"}</span>
        <span className="text-xs font-medium text-[var(--text-primary)]">
          {PHASE_CONFIG[currentPhase]?.label || currentPhase}
        </span>
        {awaitingApproval && (
          <span className="px-1.5 py-0.5 text-[10px] font-medium rounded-full bg-[var(--accent-warning)]/20 text-[var(--accent-warning)]">
            Awaiting Approval
          </span>
        )}
      </div>
    </div>
  );
}

function formatTime(isoString: string): string {
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);

  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
