"use client";

import { useState, useCallback } from "react";
import { AdaptivePreview } from "../AdaptivePreview";

interface LivePreviewPanelProps {
  files: Record<string, string>;
  projectName: string;
  projectType?: string;
  currentPhase: string;
  isCompleted: boolean;
  onFilesChange?: (files: Record<string, string>) => void;
}

export function LivePreviewPanel({
  files,
  projectName,
  projectType,
  currentPhase,
  isCompleted,
  onFilesChange,
}: LivePreviewPanelProps) {
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "unsaved" | "error">("saved");
  const [recentlyModified, setRecentlyModified] = useState<string[]>([]);

  const fileCount = Object.keys(files).length;
  const hasFiles = fileCount > 0;

  // Handle file changes from the preview editor
  const handleFilesChange = useCallback(
    (newFiles: Record<string, string>) => {
      setSaveStatus("unsaved");
      onFilesChange?.(newFiles);
    },
    [onFilesChange]
  );

  // Track recently modified files (for visual indicator)
  const markFileModified = useCallback((path: string) => {
    setRecentlyModified((prev) => {
      if (prev.includes(path)) return prev;
      return [...prev, path].slice(-5); // Keep last 5
    });

    // Clear after 3 seconds
    setTimeout(() => {
      setRecentlyModified((prev) => prev.filter((p) => p !== path));
    }, 3000);
  }, []);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Live Preview
          </h3>
          {hasFiles && (
            <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-[var(--bg-tertiary)] text-[var(--text-tertiary)]">
              {fileCount} file{fileCount !== 1 ? "s" : ""}
            </span>
          )}
          {recentlyModified.length > 0 && (
            <span className="flex items-center gap-1 text-[10px] text-[var(--accent-primary)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)] animate-pulse" />
              Updating...
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Save Status */}
          {saveStatus === "saved" && isCompleted && (
            <span className="flex items-center gap-1 text-xs text-[var(--accent-success)]">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Saved
            </span>
          )}
          {saveStatus === "saving" && (
            <span className="flex items-center gap-1 text-xs text-[var(--accent-primary)]">
              <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              Saving...
            </span>
          )}
          {saveStatus === "unsaved" && (
            <span className="flex items-center gap-1 text-xs text-[var(--accent-warning)]">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01" />
              </svg>
              Unsaved
            </span>
          )}
          {saveStatus === "error" && (
            <span className="flex items-center gap-1 text-xs text-[var(--accent-error)]">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Error
            </span>
          )}

          {/* Editable Badge */}
          {isCompleted && (
            <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-[var(--accent-success)]/20 text-[var(--accent-success)]">
              Editable
            </span>
          )}
        </div>
      </div>

      {/* Preview Content */}
      <div className="flex-1 overflow-auto bg-[var(--bg-primary)]">
        {hasFiles ? (
          <div className="h-full">
            <AdaptivePreview
              files={files}
              projectName={projectName}
              projectType={projectType}
              onFilesChange={isCompleted ? handleFilesChange : undefined}
              readOnly={!isCompleted}
            />
          </div>
        ) : (
          <EmptyPreviewState currentPhase={currentPhase} />
        )}
      </div>
    </div>
  );
}

function EmptyPreviewState({ currentPhase }: { currentPhase: string }) {
  const phaseMessages: Record<string, { title: string; description: string }> = {
    classification: {
      title: "Analyzing your request...",
      description: "AI is understanding what you need",
    },
    research: {
      title: "Gathering information...",
      description: "AI is researching best practices and approaches",
    },
    brainstorm: {
      title: "Generating ideas...",
      description: "AI agents are brainstorming solutions",
    },
    planning: {
      title: "Creating the plan...",
      description: "AI is structuring the implementation",
    },
    execution: {
      title: "Building your project...",
      description: "Files will appear here as they're created",
    },
    delivery: {
      title: "Finalizing delivery...",
      description: "Preparing your files for download",
    },
  };

  const message = phaseMessages[currentPhase] || {
    title: "Working...",
    description: "AI is processing your request",
  };

  return (
    <div className="flex flex-col items-center justify-center h-full p-8 text-center">
      {/* Animated Icon */}
      <div className="relative w-20 h-20 mb-6">
        <div className="absolute inset-0 rounded-full border-2 border-[var(--accent-primary)]/30" />
        <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-[var(--accent-primary)] animate-spin" />
        <div className="absolute inset-3 rounded-full bg-[var(--bg-tertiary)] flex items-center justify-center">
          <svg
            className="w-8 h-8 text-[var(--accent-primary)]"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
            />
          </svg>
        </div>
      </div>

      <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-2">
        {message.title}
      </h3>
      <p className="text-sm text-[var(--text-secondary)] max-w-xs">
        {message.description}
      </p>

      {/* Progress dots */}
      <div className="flex items-center gap-1 mt-6">
        <span className="w-2 h-2 rounded-full bg-[var(--accent-primary)] animate-bounce" style={{ animationDelay: "0ms" }} />
        <span className="w-2 h-2 rounded-full bg-[var(--accent-primary)] animate-bounce" style={{ animationDelay: "150ms" }} />
        <span className="w-2 h-2 rounded-full bg-[var(--accent-primary)] animate-bounce" style={{ animationDelay: "300ms" }} />
      </div>
    </div>
  );
}
