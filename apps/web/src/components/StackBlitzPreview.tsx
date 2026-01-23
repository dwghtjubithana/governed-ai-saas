"use client";

import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import sdk from "@stackblitz/sdk";

interface StackBlitzPreviewProps {
  files: Record<string, string>;
  template: string;
  projectName: string;
}

export function StackBlitzPreview({ files, template, projectName }: StackBlitzPreviewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const embedAttempted = useRef(false);
  const containerId = useRef(`stackblitz-${Math.random().toString(36).slice(2, 11)}`);

  // Track when component is mounted
  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  // Sanitize files - ensure all values are valid strings and paths are clean
  const sanitizedFiles = useMemo(() => {
    const result: Record<string, string> = {};
    const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB per file
    const MAX_TOTAL_SIZE = 50 * 1024 * 1024; // 50MB total
    const MAX_PATH_LENGTH = 255;
    const INVALID_PATH_CHARS = /[<>:"|?*\x00-\x1f]/g;

    let totalSize = 0;

    for (const [path, content] of Object.entries(files)) {
      // Skip invalid entries
      if (!path || typeof path !== "string") continue;

      // Normalize path: remove leading slashes, convert backslashes, remove duplicates
      let normalizedPath = path
        .replace(/\\/g, "/")
        .replace(/^\/+/, "")
        .replace(/\/+/g, "/")
        .trim();

      // Validate path
      if (!normalizedPath) continue;
      if (normalizedPath.length > MAX_PATH_LENGTH) continue;
      if (normalizedPath.includes("..")) continue; // Prevent path traversal

      // Remove invalid characters
      normalizedPath = normalizedPath.replace(INVALID_PATH_CHARS, "_");

      // Ensure content is a string
      let normalizedContent = "";
      if (typeof content === "string") {
        normalizedContent = content;
      } else if (content === null || content === undefined) {
        normalizedContent = "";
      } else {
        try {
          normalizedContent = String(content);
        } catch {
          normalizedContent = "";
        }
      }

      // Check file size
      const fileSize = new Blob([normalizedContent]).size;
      if (fileSize > MAX_FILE_SIZE) {
        console.warn(`Skipping ${normalizedPath}: file too large (${(fileSize / 1024 / 1024).toFixed(2)}MB)`);
        continue;
      }

      // Check total size
      totalSize += fileSize;
      if (totalSize > MAX_TOTAL_SIZE) {
        console.warn("Total file size limit exceeded, skipping remaining files");
        break;
      }

      result[normalizedPath] = normalizedContent;
    }

    return result;
  }, [files]);

  // Determine the best StackBlitz template
  const sbTemplate = useMemo(() => {
    // Valid templates: "html" | "node" | "vue" | "angular-cli" | "create-react-app" | "javascript" | "polymer" | "typescript"
    type SBTemplate = "html" | "node" | "vue" | "angular-cli" | "create-react-app" | "javascript" | "typescript";

    // Explicit template mapping
    if (template === "react" || template === "nextjs") return "create-react-app" as SBTemplate;
    if (template === "vue") return "vue" as SBTemplate;
    if (template === "angular") return "angular-cli" as SBTemplate;
    if (template === "typescript") return "typescript" as SBTemplate;
    if (template === "javascript") return "javascript" as SBTemplate;
    if (template === "html") return "html" as SBTemplate;
    if (template === "svelte") return "node" as SBTemplate; // Svelte uses Vite via node

    // Auto-detect from files
    const fileKeys = Object.keys(sanitizedFiles);
    const hasHtml = fileKeys.some(f => f.endsWith('.html'));
    const hasReact = fileKeys.some(f => f.endsWith('.tsx') || f.endsWith('.jsx'));
    const hasVue = fileKeys.some(f => f.endsWith('.vue'));
    const hasSvelte = fileKeys.some(f => f.endsWith('.svelte'));
    const hasTs = fileKeys.some(f => f.endsWith('.ts') && !f.endsWith('.d.ts'));
    const hasJs = fileKeys.some(f => f.endsWith('.js'));
    const hasPackageJson = fileKeys.includes('package.json');

    // Check file contents for framework imports
    const allContent = Object.values(sanitizedFiles).join('\n');
    const hasReactImport = allContent.includes("from 'react'") || allContent.includes('from "react"');
    const hasVueImport = allContent.includes("from 'vue'") || allContent.includes('from "vue"');

    // Priority-based detection
    if (hasReact || hasReactImport) return "create-react-app" as SBTemplate;
    if (hasVue || hasVueImport) return "vue" as SBTemplate;
    if (hasSvelte) return "node" as SBTemplate;

    // For pure HTML/CSS/JS without package.json, use html template
    if (hasHtml && !hasPackageJson && !hasTs) return "html" as SBTemplate;

    // TypeScript projects
    if (hasTs) return "typescript" as SBTemplate;

    // Plain JavaScript
    if (hasJs && !hasPackageJson) return "javascript" as SBTemplate;

    return "node" as SBTemplate;
  }, [template, sanitizedFiles]);

  // For HTML template, we need to inline CSS/JS because StackBlitz's html template
  // doesn't reliably serve external files. This is a StackBlitz limitation.
  const processedFiles = useMemo(() => {
    if (sbTemplate !== "html") return sanitizedFiles;

    const result = { ...sanitizedFiles };
    let htmlContent = result["index.html"] || "";

    if (!htmlContent) return result;

    // Find CSS and JS files
    const cssFile = Object.keys(result).find(f => f.endsWith('.css'));
    const jsFile = Object.keys(result).find(f => f.endsWith('.js'));

    // Inline CSS into HTML for StackBlitz compatibility
    if (cssFile && result[cssFile]) {
      const cssContent = result[cssFile];
      // Remove external link reference
      htmlContent = htmlContent.replace(/<link[^>]*href=["'][^"']*\.css["'][^>]*\/?>/gi, '');
      // Add inline style before </head>
      if (htmlContent.includes('</head>')) {
        htmlContent = htmlContent.replace(
          '</head>',
          `<style>\n${cssContent}\n</style>\n</head>`
        );
      }
      // Remove the separate CSS file - StackBlitz html template doesn't serve it properly
      delete result[cssFile];
    }

    // Inline JS into HTML for StackBlitz compatibility
    if (jsFile && result[jsFile]) {
      const jsContent = result[jsFile];
      // Remove external script reference
      htmlContent = htmlContent.replace(/<script[^>]*src=["'][^"']*\.js["'][^>]*>\s*<\/script>/gi, '');
      // Add inline script before </body>
      if (htmlContent.includes('</body>')) {
        htmlContent = htmlContent.replace(
          '</body>',
          `<script>\n${jsContent}\n</script>\n</body>`
        );
      }
      // Remove the separate JS file - StackBlitz html template doesn't serve it properly
      delete result[jsFile];
    }

    result["index.html"] = htmlContent;
    return result;
  }, [sanitizedFiles, sbTemplate]);

  const embedProject = useCallback(async () => {
    // Guard against multiple attempts and ensure DOM is ready
    if (!mounted || embedAttempted.current) return;
    if (Object.keys(processedFiles).length === 0) return;

    // Get container by ID
    const container = document.getElementById(containerId.current);
    if (!container) return;

    embedAttempted.current = true;
    setLoading(true);
    setError(null);

    try {
      // Clear previous embed content
      container.innerHTML = "";

      const fileKeys = Object.keys(processedFiles);
      const openFile = fileKeys.find(
        (f) => f.endsWith("index.html") || f.endsWith("index.tsx") || f.endsWith("App.tsx") ||
               f.endsWith("index.js") || f.endsWith("main.ts") || f.endsWith("app.js")
      ) || fileKeys[0];

      // Small delay to ensure DOM is fully ready
      await new Promise(resolve => setTimeout(resolve, 150));

      // Double-check container is still valid and component is still mounted
      const currentContainer = document.getElementById(containerId.current);
      if (!currentContainer || !mounted) {
        throw new Error("Component unmounted");
      }

      // Use element ID string directly - StackBlitz SDK prefers this
      // For HTML template, use 'preview' view to show rendered output immediately
      const isHtmlTemplate = sbTemplate === "html";
      const isNodeTemplate = sbTemplate === "node" || sbTemplate === "create-react-app" || sbTemplate === "vue" || sbTemplate === "angular-cli";

      // Determine the start script from package.json
      let startScript = "dev"; // Default to 'dev' which is common
      if (processedFiles["package.json"]) {
        try {
          const pkg = JSON.parse(processedFiles["package.json"]);
          if (pkg.scripts) {
            // Prefer 'dev' for development, then 'start'
            if (pkg.scripts.dev) startScript = "dev";
            else if (pkg.scripts.start) startScript = "start";
            else if (pkg.scripts.serve) startScript = "serve";
          }
        } catch {
          // Invalid package.json, use default
        }
      }

      // Log files being sent to StackBlitz for debugging
      console.log("StackBlitz files:", Object.keys(processedFiles));

      await sdk.embedProject(
        containerId.current,
        {
          title: projectName || "Governed AI Project",
          description: "Generated by Governed AI",
          template: sbTemplate,
          files: processedFiles,
        },
        {
          height: 600,
          openFile,
          terminalHeight: isHtmlTemplate ? 0 : 50,
          devToolsHeight: isHtmlTemplate ? 0 : 33,
          hideExplorer: false,
          hideNavigation: false,
          // For HTML templates, show preview directly; for others, show editor with preview
          view: isHtmlTemplate ? "preview" : "editor",
          // For Node-based projects, automatically run the start script
          ...(isNodeTemplate && { startScript: `npm run ${startScript}` }),
        }
      );

      setLoading(false);
    } catch (err) {
      console.error("StackBlitz embed error:", err);
      setError(err instanceof Error ? err.message : "Failed to load preview");
      setLoading(false);
      embedAttempted.current = false; // Allow retry on error
    }
  }, [mounted, processedFiles, projectName, sbTemplate]);

  useEffect(() => {
    if (mounted && Object.keys(processedFiles).length > 0) {
      embedAttempted.current = false; // Reset when files change
      embedProject();
    }
  }, [mounted, processedFiles, embedProject]);

  if (Object.keys(processedFiles).length === 0) {
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-8 text-center">
        <p className="text-sm text-[var(--text-secondary)]">No valid files available for preview</p>
        <p className="text-xs text-[var(--text-tertiary)] mt-1">Files may contain invalid content or paths</p>
      </div>
    );
  }

  return (
    <div className="relative">
      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-[var(--bg-primary)]/80">
          <div className="flex flex-col items-center gap-3">
            <svg className="h-8 w-8 animate-spin text-[var(--text-secondary)]" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            <p className="text-sm text-[var(--text-secondary)]">Loading preview environment...</p>
          </div>
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-xl border border-[var(--accent-error)]/30 bg-[var(--accent-error)]/10 p-4 text-sm text-[var(--accent-error)]">
          <p className="font-medium">Preview failed to load</p>
          <p className="mt-1 text-xs opacity-80">{error}</p>
        </div>
      )}

      <div
        id={containerId.current}
        className="min-h-[600px] overflow-hidden rounded-xl border border-[var(--border-subtle)]"
      />
    </div>
  );
}
