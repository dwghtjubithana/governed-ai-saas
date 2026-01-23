"use client";

import { useEffect, useRef } from "react";
import type { AgentActivity } from "./AIStudioLayout";

interface AgentActivityFeedProps {
  activities: AgentActivity[];
  streamingActivity: AgentActivity | null;
  onClarificationOptionClick?: (option: string) => void;
}

const AGENT_COLORS: Record<string, string> = {
  Orchestrator: "from-purple-500 to-purple-600",
  Researcher: "from-blue-500 to-blue-600",
  Analyst: "from-cyan-500 to-cyan-600",
  Developer: "from-green-500 to-green-600",
  Designer: "from-pink-500 to-pink-600",
  Writer: "from-orange-500 to-orange-600",
  Reviewer: "from-yellow-500 to-yellow-600",
  Planner: "from-indigo-500 to-indigo-600",
  Implementer: "from-emerald-500 to-emerald-600",
  "AI Assistant": "from-violet-500 to-violet-600",
  You: "from-[var(--accent-primary)] to-[var(--accent-secondary)]",
  System: "from-gray-500 to-gray-600",
};

const PHASE_LABELS: Record<string, string> = {
  classification: "Classifying",
  research: "Researching",
  brainstorm: "Brainstorming",
  planning: "Planning",
  execution: "Building",
  delivery: "Delivering",
};

export function AgentActivityFeed({
  activities,
  streamingActivity,
  onClarificationOptionClick,
}: AgentActivityFeedProps) {
  const feedRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new activity arrives (newest at bottom)
  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [activities.length, streamingActivity]);

  // Reverse activities so oldest is at top, newest at bottom (near chat input)
  const reversedActivities = [...activities].reverse();
  const allActivities = streamingActivity
    ? [...reversedActivities, streamingActivity]
    : reversedActivities;

  if (allActivities.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-6 text-center">
        <div className="w-12 h-12 rounded-full bg-[var(--bg-tertiary)] flex items-center justify-center mb-3">
          <svg
            className="w-6 h-6 text-[var(--text-tertiary)]"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M13 10V3L4 14h7v7l9-11h-7z"
            />
          </svg>
        </div>
        <p className="text-sm text-[var(--text-secondary)]">AI is getting ready...</p>
        <p className="text-xs text-[var(--text-tertiary)] mt-1">
          Activity will appear here as agents work
        </p>
      </div>
    );
  }

  return (
    <div ref={feedRef} className="divide-y divide-[var(--border-subtle)]">
      {allActivities.map((activity) => (
        <ActivityItem
          key={activity.id}
          activity={activity}
          isStreaming={activity.isStreaming}
          onOptionClick={onClarificationOptionClick}
        />
      ))}
    </div>
  );
}

function ActivityItem({
  activity,
  isStreaming,
  onOptionClick,
}: {
  activity: AgentActivity;
  isStreaming?: boolean;
  onOptionClick?: (option: string) => void;
}) {
  const colorGradient = AGENT_COLORS[activity.agentName] || AGENT_COLORS.System;
  const isUser = activity.agentName === "You";
  const isReasoning = activity.type === "reasoning";
  const isSummary = activity.type === "summary";
  const isError = activity.type === "error";
  const isClarification = activity.type === "clarification";

  return (
    <div
      className={`p-3 ${
        isStreaming ? "bg-[var(--accent-primary)]/5" : ""
      } ${isReasoning ? "bg-[var(--bg-tertiary)]/30" : ""} ${
        isSummary ? "bg-[var(--accent-success)]/5 border-l-2 border-[var(--accent-success)]" : ""
      } ${isError ? "bg-[var(--accent-error)]/5 border-l-2 border-[var(--accent-error)]" : ""} ${
        isClarification ? "bg-[var(--accent-warning)]/5 border-l-2 border-[var(--accent-warning)]" : ""
      }
      hover:bg-[var(--bg-tertiary)]/50 transition-colors`}
    >
      <div className="flex items-start gap-3">
        {/* Avatar */}
        <div
          className={`
            w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold
            bg-gradient-to-br ${colorGradient}
            ${isStreaming ? "animate-pulse" : ""}
            ${isReasoning ? "opacity-60" : ""}
          `}
        >
          {isReasoning ? (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
            </svg>
          ) : isSummary ? (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          ) : isClarification ? (
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          ) : (
            activity.agentName.slice(0, 2).toUpperCase()
          )}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className={`text-xs font-semibold ${isReasoning ? "text-[var(--text-secondary)]" : "text-[var(--text-primary)]"}`}>
              {isReasoning ? "Thinking" : isSummary ? "Changes Applied" : isClarification ? "Question" : activity.agentName}
            </span>
            {!isReasoning && !isSummary && (
              <span className="text-[10px] text-[var(--text-tertiary)]">
                {PHASE_LABELS[activity.phase] || activity.phase}
              </span>
            )}
            {isStreaming && (
              <span className="flex items-center gap-1 text-[10px] text-[var(--accent-primary)]">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)] animate-pulse" />
                processing
              </span>
            )}
          </div>

          {/* Activity Text - condensed for reasoning */}
          <div
            className={`mt-1 text-sm ${
              isUser
                ? "text-[var(--accent-primary)]"
                : isReasoning
                ? "text-[var(--text-tertiary)] italic text-xs"
                : isSummary
                ? "text-[var(--accent-success)]"
                : isError
                ? "text-[var(--accent-error)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            {isStreaming && activity.streamContent ? (
              <StreamingText text={activity.streamContent} />
            ) : (
              <p className="whitespace-pre-wrap break-words">{activity.activity}</p>
            )}
          </div>

          {/* Reasoning Steps (collapsed, condensed display) */}
          {activity.reasoningSteps && activity.reasoningSteps.length > 0 && (
            <div className="mt-2 space-y-0.5">
              {activity.reasoningSteps.map((step, i) => (
                <div key={i} className="flex items-center gap-1.5 text-[10px] text-[var(--text-tertiary)]">
                  <span className="w-1 h-1 rounded-full bg-[var(--text-tertiary)]" />
                  <span>{step}</span>
                </div>
              ))}
            </div>
          )}

          {/* Files Changed (for summaries) */}
          {activity.filesChanged && activity.filesChanged.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {activity.filesChanged.map((file, i) => (
                <span
                  key={i}
                  className="px-1.5 py-0.5 text-[10px] rounded bg-[var(--accent-success)]/10 text-[var(--accent-success)]"
                >
                  {file.split("/").pop()}
                </span>
              ))}
            </div>
          )}

          {/* Clarification Options - clickable buttons for user to respond */}
          {isClarification && activity.clarificationOptions && activity.clarificationOptions.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {activity.clarificationOptions.map((option, i) => (
                <button
                  key={i}
                  onClick={() => onOptionClick?.(option)}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg
                    bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]
                    hover:bg-[var(--accent-primary)]/20
                    border border-[var(--accent-primary)]/30
                    transition-colors cursor-pointer"
                >
                  {option}
                </button>
              ))}
            </div>
          )}

          {/* Timestamp */}
          <p className="mt-1 text-[10px] text-[var(--text-tertiary)]">
            {formatTimestamp(activity.timestamp)}
          </p>
        </div>
      </div>
    </div>
  );
}

function StreamingText({ text }: { text: string }) {
  return (
    <p className="whitespace-pre-wrap break-words">
      {text}
      <span className="inline-block w-2 h-4 ml-0.5 bg-[var(--accent-primary)] animate-pulse" />
    </p>
  );
}

function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}
