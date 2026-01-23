"use client";

import { useState, useCallback, useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface DocumentEditorProps {
  files: Record<string, string>;
  projectName?: string;
  onFilesChange?: (files: Record<string, string>) => void;
  readOnly?: boolean;
}

type ViewMode = "split" | "edit" | "preview";

/**
 * Document Editor Component
 * A markdown editor with live preview for document-based projects
 * (legal, research, creative, education, consulting)
 */
export function DocumentEditor({
  files,
  projectName,
  onFilesChange,
  readOnly = false,
}: DocumentEditorProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [selectedFile, setSelectedFile] = useState<string | null>(null);

  // Get list of editable files (markdown, txt, etc.)
  const editableFiles = useMemo(() => {
    return Object.entries(files)
      .filter(([path]) => {
        const ext = path.split(".").pop()?.toLowerCase() || "";
        return ["md", "markdown", "txt", "text", "json", "yaml", "yml"].includes(ext);
      })
      .map(([path, content]) => ({ path, content }));
  }, [files]);

  // Select first file by default
  const activeFile = selectedFile || editableFiles[0]?.path || null;
  const activeContent = activeFile ? files[activeFile] || "" : "";

  // Calculate word and character count
  const stats = useMemo(() => {
    const words = activeContent.trim().split(/\s+/).filter(Boolean).length;
    const chars = activeContent.length;
    const lines = activeContent.split("\n").length;
    return { words, chars, lines };
  }, [activeContent]);

  // Handle content change
  const handleContentChange = useCallback(
    (newContent: string) => {
      if (!activeFile || !onFilesChange || readOnly) return;
      onFilesChange({
        ...files,
        [activeFile]: newContent,
      });
    },
    [activeFile, files, onFilesChange, readOnly]
  );

  // Insert formatting
  const insertFormatting = useCallback(
    (prefix: string, suffix: string = prefix) => {
      const textarea = document.querySelector("textarea") as HTMLTextAreaElement;
      if (!textarea) return;

      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const selectedText = activeContent.substring(start, end);
      const newContent =
        activeContent.substring(0, start) +
        prefix +
        selectedText +
        suffix +
        activeContent.substring(end);

      handleContentChange(newContent);

      // Restore cursor position
      setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(
          start + prefix.length,
          end + prefix.length
        );
      }, 0);
    },
    [activeContent, handleContentChange]
  );

  if (editableFiles.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-8 text-center">
        <div className="w-16 h-16 rounded-2xl bg-[var(--bg-tertiary)] flex items-center justify-center mx-auto mb-4">
          <svg className="w-8 h-8 text-[var(--text-tertiary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </div>
        <p className="text-sm text-[var(--text-secondary)]">No editable document files found</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] overflow-hidden">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2">
          {/* File selector */}
          {editableFiles.length > 1 && (
            <select
              value={activeFile || ""}
              onChange={(e) => setSelectedFile(e.target.value)}
              className="px-2 py-1 text-xs rounded-md bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
            >
              {editableFiles.map((file) => (
                <option key={file.path} value={file.path}>
                  {file.path}
                </option>
              ))}
            </select>
          )}

          <div className="w-px h-4 bg-[var(--border-subtle)]" />

          {/* View mode buttons */}
          <button
            onClick={() => setViewMode("split")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              viewMode === "split"
                ? "bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
            }`}
          >
            Split
          </button>
          <button
            onClick={() => setViewMode("edit")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              viewMode === "edit"
                ? "bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
            }`}
          >
            Edit
          </button>
          <button
            onClick={() => setViewMode("preview")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              viewMode === "preview"
                ? "bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
            }`}
          >
            Preview
          </button>

          {/* Formatting buttons (only in edit/split mode) */}
          {!readOnly && viewMode !== "preview" && (
            <>
              <div className="w-px h-4 bg-[var(--border-subtle)]" />
              <button
                onClick={() => insertFormatting("**")}
                className="p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded transition-colors"
                title="Bold (Ctrl+B)"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 4h8a4 4 0 014 4 4 4 0 01-4 4H6z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 12h9a4 4 0 014 4 4 4 0 01-4 4H6z" />
                </svg>
              </button>
              <button
                onClick={() => insertFormatting("*")}
                className="p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded transition-colors"
                title="Italic (Ctrl+I)"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10 4h4m-2 0v16m-4 0h8" />
                </svg>
              </button>
              <button
                onClick={() => insertFormatting("# ", "")}
                className="p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded transition-colors"
                title="Heading"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h8m-8 6h16" />
                </svg>
              </button>
              <button
                onClick={() => insertFormatting("- ", "")}
                className="p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded transition-colors"
                title="List item"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
                </svg>
              </button>
              <button
                onClick={() => insertFormatting("`")}
                className="p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded transition-colors"
                title="Inline code"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                </svg>
              </button>
            </>
          )}
        </div>

        {/* Stats */}
        <div className="flex items-center gap-4 text-xs text-[var(--text-tertiary)]">
          <span>{stats.words} words</span>
          <span>{stats.chars} characters</span>
          <span>{stats.lines} lines</span>
          {!readOnly && (
            <span className="text-[var(--accent-success)]">Editable</span>
          )}
        </div>
      </div>

      {/* Editor area */}
      <div className={`flex ${viewMode === "split" ? "divide-x divide-[var(--border-subtle)]" : ""}`} style={{ height: "500px" }}>
        {/* Edit pane */}
        {(viewMode === "edit" || viewMode === "split") && (
          <div className={`${viewMode === "split" ? "w-1/2" : "w-full"} h-full`}>
            <textarea
              value={activeContent}
              onChange={(e) => handleContentChange(e.target.value)}
              readOnly={readOnly}
              placeholder="Start writing..."
              className="w-full h-full p-4 bg-[var(--bg-primary)] text-[var(--text-primary)] font-mono text-sm resize-none focus:outline-none"
              style={{ lineHeight: 1.6 }}
            />
          </div>
        )}

        {/* Preview pane */}
        {(viewMode === "preview" || viewMode === "split") && (
          <div className={`${viewMode === "split" ? "w-1/2" : "w-full"} h-full overflow-y-auto p-4 bg-[var(--bg-primary)]`}>
            <div className="prose prose-invert prose-sm max-w-none">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {activeContent || "*No content yet*"}
              </ReactMarkdown>
            </div>
          </div>
        )}
      </div>

      {/* File name display */}
      {activeFile && (
        <div className="px-4 py-2 bg-[var(--bg-tertiary)] border-t border-[var(--border-subtle)] flex items-center justify-between">
          <span className="text-xs font-mono text-[var(--text-tertiary)]">{activeFile}</span>
          {projectName && (
            <span className="text-xs text-[var(--text-tertiary)]">{projectName}</span>
          )}
        </div>
      )}
    </div>
  );
}
