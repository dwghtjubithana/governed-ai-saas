"use client";

import { useMemo, useState, useEffect, useCallback, useRef } from "react";
import {
  SandpackProvider,
  SandpackLayout,
  SandpackCodeEditor,
  SandpackPreview as SandpackPreviewPane,
  SandpackFileExplorer,
  SandpackConsole,
  useSandpack,
} from "@codesandbox/sandpack-react";

interface SandpackPreviewProps {
  files: Record<string, string>;
  template?: string;
  projectName?: string;
  onFilesChange?: (files: Record<string, string>) => void;
  readOnly?: boolean;
}

type SandpackTemplate =
  | "vanilla"
  | "vanilla-ts"
  | "react"
  | "react-ts"
  | "vue"
  | "vue-ts"
  | "angular"
  | "svelte"
  | "solid"
  | "static";

type ViewMode = "split" | "preview" | "code" | "console";

/**
 * Inner component that has access to Sandpack context
 * Syncs file changes back to parent component
 */
function FileSyncHandler({
  onFilesChange,
  readOnly,
}: {
  onFilesChange?: (files: Record<string, string>) => void;
  readOnly: boolean;
}) {
  const { sandpack } = useSandpack();
  const lastFilesRef = useRef<string>("");

  useEffect(() => {
    if (readOnly || !onFilesChange) return;

    // Create a serialized version to compare
    const currentFiles: Record<string, string> = {};
    for (const [path, file] of Object.entries(sandpack.files)) {
      // Remove leading slash for consistency
      const normalizedPath = path.startsWith("/") ? path.slice(1) : path;
      currentFiles[normalizedPath] = file.code;
    }

    const serialized = JSON.stringify(currentFiles);
    if (serialized !== lastFilesRef.current) {
      lastFilesRef.current = serialized;
      onFilesChange(currentFiles);
    }
  }, [sandpack.files, onFilesChange, readOnly]);

  return null;
}

export function SandpackPreview({
  files,
  template,
  projectName,
  onFilesChange,
  readOnly = false,
}: SandpackPreviewProps) {
  // Default to split view for better editing experience
  const [activeView, setActiveView] = useState<ViewMode>("split");
  const [showExplorer, setShowExplorer] = useState(true);

  // Convert files to Sandpack format and determine template
  const { sandpackFiles, sandpackTemplate, customSetup } = useMemo(() => {
    const result: Record<string, { code: string; active?: boolean }> = {};
    let detectedTemplate: SandpackTemplate = "static";
    let hasPackageJson = false;
    let packageJsonContent: Record<string, unknown> = {};

    // Analyze files to detect project type
    const fileKeys = Object.keys(files);
    const hasHtml = fileKeys.some(f => f.endsWith('.html') || f === 'index.html');
    const hasReactTsx = fileKeys.some(f => f.endsWith('.tsx') || f.endsWith('.jsx'));
    const hasVue = fileKeys.some(f => f.endsWith('.vue'));
    const hasSvelte = fileKeys.some(f => f.endsWith('.svelte'));
    const hasTs = fileKeys.some(f => f.endsWith('.ts') && !f.endsWith('.d.ts'));

    // Check content for framework imports
    const allContent = Object.values(files).join('\n');
    const hasReactImport = allContent.includes("from 'react'") || allContent.includes('from "react"');
    const hasVueImport = allContent.includes("from 'vue'") || allContent.includes('from "vue"');

    // Detect template
    if (template === "react" || template === "nextjs" || hasReactTsx || hasReactImport) {
      detectedTemplate = hasTs ? "react-ts" : "react";
    } else if (template === "vue" || hasVue || hasVueImport) {
      detectedTemplate = hasTs ? "vue-ts" : "vue";
    } else if (template === "angular") {
      detectedTemplate = "angular";
    } else if (template === "svelte" || hasSvelte) {
      detectedTemplate = "svelte";
    } else if (template === "typescript" || hasTs) {
      detectedTemplate = "vanilla-ts";
    } else if (hasHtml || template === "html" || template === "javascript") {
      detectedTemplate = "static";
    } else {
      detectedTemplate = "vanilla";
    }

    // Process files
    for (const [path, content] of Object.entries(files)) {
      if (!path || typeof content !== "string") continue;

      // Normalize path - ensure it starts with /
      let normalizedPath = path.startsWith("/") ? path : `/${path}`;

      // Track package.json
      if (normalizedPath === "/package.json") {
        hasPackageJson = true;
        try {
          packageJsonContent = JSON.parse(content);
        } catch {
          // Invalid JSON, skip parsing
        }
      }

      result[normalizedPath] = {
        code: content,
        // Mark index files as active
        active: normalizedPath === "/index.html" ||
                normalizedPath === "/index.tsx" ||
                normalizedPath === "/App.tsx" ||
                normalizedPath === "/index.js" ||
                normalizedPath === "/App.js",
      };
    }

    // For static template with HTML/CSS/JS, ensure proper structure
    if (detectedTemplate === "static") {
      // Ensure index.html exists
      if (!result["/index.html"]) {
        // Create a basic HTML wrapper if we have other files
        const cssFilePath = Object.keys(result).find(f => f.endsWith('.css'));
        const jsFilePath = Object.keys(result).find(f => f.endsWith('.js'));
        // Remove leading slash for src/href references - Sandpack resolves relative to root
        const cssFileName = cssFilePath?.replace(/^\//, '') || '';
        const jsFileName = jsFilePath?.replace(/^\//, '') || '';

        result["/index.html"] = {
          code: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${projectName || "Preview"}</title>
  ${cssFileName ? `<link rel="stylesheet" href="${cssFileName}">` : ""}
</head>
<body>
  <div id="app"></div>
  ${jsFileName ? `<script src="${jsFileName}"></script>` : ""}
</body>
</html>`,
          active: true,
        };
      }
    }

    // Build custom setup for dependencies
    const customSetup: { dependencies?: Record<string, string> } = {};
    if (hasPackageJson && packageJsonContent.dependencies) {
      customSetup.dependencies = packageJsonContent.dependencies as Record<string, string>;
    }

    return {
      sandpackFiles: result,
      sandpackTemplate: detectedTemplate,
      customSetup,
    };
  }, [files, template, projectName]);

  // If no valid files, show message
  if (Object.keys(sandpackFiles).length === 0) {
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-8 text-center">
        <p className="text-sm text-[var(--text-secondary)]">No valid files available for preview</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] overflow-hidden">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowExplorer(!showExplorer)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              showExplorer
                ? "bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
            }`}
          >
            Files
          </button>
          <div className="w-px h-4 bg-[var(--border-subtle)]" />
          <button
            onClick={() => setActiveView("split")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              activeView === "split"
                ? "bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
            }`}
          >
            Split
          </button>
          <button
            onClick={() => setActiveView("code")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              activeView === "code"
                ? "bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
            }`}
          >
            Code
          </button>
          <button
            onClick={() => setActiveView("preview")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              activeView === "preview"
                ? "bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
            }`}
          >
            Preview
          </button>
          <button
            onClick={() => setActiveView("console")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              activeView === "console"
                ? "bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
            }`}
          >
            Console
          </button>
        </div>
        <div className="flex items-center gap-2 text-xs text-[var(--text-tertiary)]">
          <span className="px-2 py-1 rounded bg-[var(--bg-tertiary)]">
            {sandpackTemplate}
          </span>
          {!readOnly && (
            <span className="text-[var(--accent-success)]">Editable</span>
          )}
        </div>
      </div>

      {/* Sandpack */}
      <SandpackProvider
        template={sandpackTemplate}
        files={sandpackFiles}
        customSetup={Object.keys(customSetup).length > 0 ? customSetup : undefined}
        theme="dark"
        options={{
          recompileMode: "delayed",
          recompileDelay: 500,
        }}
      >
        {/* File sync handler - syncs changes back to parent */}
        <FileSyncHandler onFilesChange={onFilesChange} readOnly={readOnly} />

        <SandpackLayout style={{ border: "none", borderRadius: 0 }}>
          {showExplorer && (
            <SandpackFileExplorer
              style={{
                height: "500px",
                minWidth: "180px",
                maxWidth: "220px",
              }}
            />
          )}

          {/* Split view - code and preview side by side */}
          {activeView === "split" && (
            <>
              <SandpackCodeEditor
                showTabs
                showLineNumbers
                showInlineErrors
                readOnly={readOnly}
                style={{
                  height: "500px",
                  flex: 1,
                  minWidth: 0,
                }}
              />
              <SandpackPreviewPane
                showOpenInCodeSandbox={false}
                showRefreshButton
                style={{
                  height: "500px",
                  flex: 1,
                  minWidth: 0,
                }}
              />
            </>
          )}

          {activeView === "code" && (
            <SandpackCodeEditor
              showTabs
              showLineNumbers
              showInlineErrors
              readOnly={readOnly}
              style={{
                height: "500px",
                flex: 1,
              }}
            />
          )}

          {activeView === "preview" && (
            <SandpackPreviewPane
              showOpenInCodeSandbox={false}
              showRefreshButton
              style={{
                height: "500px",
                flex: 1,
              }}
            />
          )}

          {activeView === "console" && (
            <SandpackConsole
              style={{
                height: "500px",
                flex: 1,
              }}
            />
          )}
        </SandpackLayout>
      </SandpackProvider>
    </div>
  );
}
