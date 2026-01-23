"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import { Card } from "./ui/Card";

// Dynamically import components that have browser-only dependencies
const SandpackPreview = dynamic(
  () => import("./SandpackPreview").then((mod) => mod.SandpackPreview),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-64 bg-[var(--bg-tertiary)] rounded-xl">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
          <span className="text-sm text-[var(--text-secondary)]">Loading code preview...</span>
        </div>
      </div>
    )
  }
);

const DocumentEditor = dynamic(
  () => import("./DocumentEditor").then((mod) => mod.DocumentEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-64 bg-[var(--bg-tertiary)] rounded-xl">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
          <span className="text-sm text-[var(--text-secondary)]">Loading document editor...</span>
        </div>
      </div>
    )
  }
);

const DataTableEditor = dynamic(
  () => import("./DataTableEditor").then((mod) => mod.DataTableEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-64 bg-[var(--bg-tertiary)] rounded-xl">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
          <span className="text-sm text-[var(--text-secondary)]">Loading data editor...</span>
        </div>
      </div>
    )
  }
);

interface AdaptivePreviewProps {
  files: Record<string, string>;
  template?: string;
  projectName?: string;
  projectType?: string;
  onFilesChange?: (files: Record<string, string>) => void;
  readOnly?: boolean;
}

type PreviewMode = "code" | "document" | "data" | "hybrid" | "raw";

/**
 * Adaptive Preview Component
 * Automatically selects the best preview/editor based on project type and file contents
 *
 * Preview modes:
 * - code: Sandpack live preview for software development projects
 * - document: Markdown editor for legal, research, creative, education, consulting
 * - data: Spreadsheet editor for finance_analysis, trading_analysis
 * - hybrid: Both data table and document editor for analysis projects with mixed content
 */
export function AdaptivePreview({
  files,
  template,
  projectName,
  projectType,
  onFilesChange,
  readOnly = false,
}: AdaptivePreviewProps) {

  // Determine the best preview mode based on project type and files
  const { previewMode, codeFiles, documentFiles, dataFiles } = useMemo(() => {
    const fileEntries = Object.entries(files);

    // Categorize files by type
    const codeExts = ['.html', '.css', '.js', '.ts', '.tsx', '.jsx', '.vue', '.svelte', '.json'];
    const docExts = ['.md', '.markdown', '.txt', '.text'];
    const dataExts = ['.csv', '.json', '.xlsx', '.xls', '.tsv'];

    const codeFiles: Record<string, string> = {};
    const documentFiles: Record<string, string> = {};
    const dataFiles: Record<string, string> = {};

    for (const [path, content] of fileEntries) {
      const ext = path.substring(path.lastIndexOf('.')).toLowerCase();
      const fileName = path.split('/').pop()?.toLowerCase() || '';

      // Check for data files first (CSV, spreadsheets)
      if (['.csv', '.xlsx', '.xls', '.tsv'].includes(ext)) {
        dataFiles[path] = content;
      }
      // Check for document files (markdown, text)
      else if (docExts.includes(ext) || fileName === 'readme' || fileName === 'readme.md') {
        documentFiles[path] = content;
      }
      // Check for code files
      else if (codeExts.some(e => path.endsWith(e))) {
        codeFiles[path] = content;
      }
      // JSON can be data or code - check content
      else if (ext === '.json') {
        try {
          const parsed = JSON.parse(content);
          // If it's an array of objects, treat as data
          if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'object') {
            dataFiles[path] = content;
          } else {
            codeFiles[path] = content;
          }
        } catch {
          codeFiles[path] = content;
        }
      }
      // Default: try to categorize based on content
      else {
        // If content looks like markdown (has headers, lists, etc.)
        if (content.match(/^#+\s/m) || content.match(/^\s*[-*]\s/m)) {
          documentFiles[path] = content;
        } else {
          codeFiles[path] = content;
        }
      }
    }

    // Determine preview mode based on project type and file composition
    let mode: PreviewMode = "code";

    // Project type based detection
    if (projectType) {
      const docTypes = ['legal', 'research', 'creative', 'education', 'consulting'];
      const dataTypes = ['finance_analysis', 'trading_analysis'];
      const hybridTypes = ['data_engineering']; // Both code and docs
      const codeTypes = ['software_development'];

      if (docTypes.includes(projectType)) {
        mode = "document";
      } else if (dataTypes.includes(projectType)) {
        // Show hybrid if we have both data and document files
        if (Object.keys(dataFiles).length > 0 && Object.keys(documentFiles).length > 0) {
          mode = "hybrid";
        } else if (Object.keys(dataFiles).length > 0) {
          mode = "data";
        } else {
          mode = "document"; // Fallback to document for analysis commentary
        }
      } else if (hybridTypes.includes(projectType)) {
        // Data engineering can have both code and docs
        if (Object.keys(codeFiles).length > 0) {
          mode = "code";
        } else {
          mode = "document";
        }
      } else if (codeTypes.includes(projectType)) {
        mode = "code";
      }
    }

    // File-based fallback if no clear project type match
    if (!projectType) {
      const codeCount = Object.keys(codeFiles).length;
      const docCount = Object.keys(documentFiles).length;
      const dataCount = Object.keys(dataFiles).length;

      if (codeCount > 0 && (codeCount >= docCount || codeCount >= dataCount)) {
        mode = "code";
      } else if (dataCount > 0 && dataCount >= docCount) {
        mode = "data";
      } else if (docCount > 0) {
        mode = "document";
      }
    }

    return { previewMode: mode, codeFiles, documentFiles, dataFiles };
  }, [files, projectType]);

  // Render code preview with Sandpack
  if (previewMode === "code" && Object.keys(codeFiles).length > 0) {
    return (
      <SandpackPreview
        files={codeFiles}
        template={template}
        projectName={projectName}
        onFilesChange={onFilesChange}
        readOnly={readOnly}
      />
    );
  }

  // Render document editor for document projects
  if (previewMode === "document") {
    const filesToEdit = Object.keys(documentFiles).length > 0 ? documentFiles : files;
    return (
      <DocumentEditor
        files={filesToEdit}
        projectName={projectName}
        onFilesChange={onFilesChange}
        readOnly={readOnly}
      />
    );
  }

  // Render data table editor for data projects
  if (previewMode === "data" && Object.keys(dataFiles).length > 0) {
    return (
      <DataTableEditor
        files={dataFiles}
        projectName={projectName}
        onFilesChange={onFilesChange}
        readOnly={readOnly}
      />
    );
  }

  // Render hybrid view for analysis projects (both data and documents)
  if (previewMode === "hybrid") {
    return (
      <div className="space-y-4">
        {Object.keys(dataFiles).length > 0 && (
          <div>
            <h4 className="text-sm font-medium text-[var(--text-primary)] mb-2 flex items-center gap-2">
              <svg className="w-4 h-4 text-[var(--accent-success)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Data Files
            </h4>
            <DataTableEditor
              files={dataFiles}
              projectName={projectName}
              onFilesChange={(newDataFiles) => {
                if (onFilesChange) {
                  onFilesChange({ ...files, ...newDataFiles });
                }
              }}
              readOnly={readOnly}
            />
          </div>
        )}
        {Object.keys(documentFiles).length > 0 && (
          <div>
            <h4 className="text-sm font-medium text-[var(--text-primary)] mb-2 flex items-center gap-2">
              <svg className="w-4 h-4 text-[var(--accent-primary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              Analysis & Commentary
            </h4>
            <DocumentEditor
              files={documentFiles}
              projectName={projectName}
              onFilesChange={(newDocFiles) => {
                if (onFilesChange) {
                  onFilesChange({ ...files, ...newDocFiles });
                }
              }}
              readOnly={readOnly}
            />
          </div>
        )}
      </div>
    );
  }

  // Fallback: raw file display with expandable sections
  return (
    <Card padding="lg">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-[var(--text-primary)]">
            Generated Files
          </h3>
          <span className="text-xs text-[var(--text-tertiary)]">
            {Object.keys(files).length} files
          </span>
        </div>
        <div className="space-y-2">
          {Object.entries(files).map(([path, content]) => (
            <details key={path} className="group">
              <summary className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--bg-tertiary)] cursor-pointer hover:bg-[var(--bg-tertiary)]/80">
                <svg className="w-4 h-4 text-[var(--text-tertiary)] group-open:rotate-90 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
                <span className="text-sm font-mono text-[var(--text-secondary)]">{path}</span>
                <span className="text-xs text-[var(--text-tertiary)] ml-auto">
                  {(content.length / 1024).toFixed(1)} KB
                </span>
              </summary>
              <pre className="mt-2 p-4 rounded-lg bg-[var(--bg-primary)] text-sm text-[var(--text-secondary)] overflow-x-auto max-h-[300px] overflow-y-auto">
                <code>{content.slice(0, 5000)}{content.length > 5000 ? '\n\n... (truncated)' : ''}</code>
              </pre>
            </details>
          ))}
        </div>
      </div>
    </Card>
  );
}
