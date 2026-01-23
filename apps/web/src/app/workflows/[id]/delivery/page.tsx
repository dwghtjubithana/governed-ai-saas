"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { apiFetch, apiBaseUrl } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { cleanTextForDisplay } from "@/lib/text-utils";
import { AdaptivePreview } from "@/components/AdaptivePreview";
import { DocumentPreview } from "@/components/DocumentPreview";
import { FeedbackModal } from "@/components/feedback/FeedbackModal";
import { ProjectLayout } from "@/components/ProjectLayout";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { CardSkeleton } from "@/components/ui/Skeleton";

type GeneratedFile = {
  path: string;
  language: string;
  size: number;
};

type PreviewData = {
  projectName: string;
  files: Record<string, string>;
  template: string;
};

type DocumentFormat = {
  format: 'pdf' | 'docx' | 'xlsx';
  name: string;
  description: string;
  recommended: boolean;
};

type TemplateSection = {
  id: string;
  title: string;
  required: boolean;
  description: string;
};

type DocumentTemplate = {
  id: string;
  name: string;
  description: string;
  recommendedFormats: ('pdf' | 'docx' | 'xlsx')[];
  primaryFormat: 'pdf' | 'docx' | 'xlsx';
  sections: TemplateSection[];
};

type DocumentFormatsResponse = {
  available: boolean;
  formats: DocumentFormat[];
  projectType: string;
  recommendedFormat: string;
  template?: {
    id: string;
    name: string;
    description: string;
  };
};

type TemplatesResponse = {
  templates: DocumentTemplate[];
};

type WorkflowPhase =
  | "classification"
  | "research"
  | "brainstorm"
  | "planning"
  | "execution"
  | "delivery";

type WorkflowStatus =
  | "running"
  | "paused"
  | "queued"
  | "failed"
  | "complete"
  | "quality_blocked"
  | "waiting_clarification";

type PhaseResult = {
  phase: WorkflowPhase;
  success: boolean;
  summary: string;
  artifacts: string[];
  tokensUsed: number;
  durationMs: number;
  keyDecisions?: string[];
  errors?: string[];
};

type WorkflowProgress = {
  workflow: {
    id: string;
    type: string;
    status: WorkflowStatus;
    currentPhase: WorkflowPhase;
    tokensUsed: number;
    tokenBudget: number;
    startedAt: string;
    completedAt: string | null;
  };
  phases: {
    phase: WorkflowPhase;
    status: "completed" | "in_progress" | "pending";
    result: PhaseResult | null;
  }[];
  checkpoints: { id: string; phase: WorkflowPhase; createdAt: string }[];
  debates: {
    id: string;
    topic: string;
    phase: WorkflowPhase;
    status: string;
    currentRound: number;
    messageCount: number;
    outcome: Record<string, unknown> | null;
  }[];
  artifacts: { id: string; path: string; latestVersion: number }[];
};

const PHASE_LABELS: Record<WorkflowPhase, string> = {
  classification: "Classification",
  research: "Research",
  brainstorm: "Brainstorm",
  planning: "Planning",
  execution: "Execution",
  delivery: "Delivery",
};

const PHASE_ICONS: Record<WorkflowPhase, React.ReactNode> = {
  classification: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
    </svg>
  ),
  research: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
    </svg>
  ),
  brainstorm: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
    </svg>
  ),
  planning: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
    </svg>
  ),
  execution: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
    </svg>
  ),
  delivery: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
    </svg>
  ),
};

type TabType = "summary" | "phases" | "files" | "preview";

export default function WorkflowDeliveryPage() {
  const params = useParams();
  const { token } = useAuth();
  const workflowId = params.id as string;

  const [progress, setProgress] = useState<WorkflowProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabType>("summary");
  const [copiedSection, setCopiedSection] = useState<string | null>(null);
  const [generatedFiles, setGeneratedFiles] = useState<GeneratedFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [previewData, setPreviewData] = useState<PreviewData | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [documentFormats, setDocumentFormats] = useState<DocumentFormatsResponse | null>(null);
  const [downloadingDoc, setDownloadingDoc] = useState<string | null>(null);
  const [showDocDropdown, setShowDocDropdown] = useState(false);
  const [templates, setTemplates] = useState<DocumentTemplate[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null);
  const [showTemplateDropdown, setShowTemplateDropdown] = useState(false);
  const [previewingDoc, setPreviewingDoc] = useState<{ url: string; format: 'pdf' | 'docx' | 'xlsx'; filename: string } | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [hasFeedback, setHasFeedback] = useState(false);

  // Save status for live preview editing
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved' | 'error'>('saved');
  const [pendingFiles, setPendingFiles] = useState<Record<string, string> | null>(null);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!token) return;
    const load = async () => {
      try {
        const data = await apiFetch<WorkflowProgress>(
          `/api/v1/workflows/${workflowId}/progress`,
          { token }
        );
        setProgress(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load workflow");
      }
    };
    load();
  }, [token, workflowId]);

  // Clean text before copying to clipboard for better copy-paste experience
  const copyToClipboard = useCallback(async (text: string, section: string) => {
    const cleanedText = cleanTextForDisplay(text);
    await navigator.clipboard.writeText(cleanedText);
    setCopiedSection(section);
    setTimeout(() => setCopiedSection(null), 2000);
  }, []);

  // Load generated files list
  useEffect(() => {
    if (!token || !progress) return;
    const loadFiles = async () => {
      setLoadingFiles(true);
      try {
        const data = await apiFetch<{ files: GeneratedFile[] }>(
          `/api/v1/workflows/${workflowId}/files`,
          { token }
        );
        setGeneratedFiles(data.files || []);
      } catch {
        setGeneratedFiles([]);
      } finally {
        setLoadingFiles(false);
      }
    };
    loadFiles();
  }, [token, workflowId, progress]);

  // Load preview data when switching to preview tab
  useEffect(() => {
    if (activeTab !== "preview" || !token || previewData) return;
    const loadPreviewData = async () => {
      setLoadingPreview(true);
      try {
        const data = await apiFetch<PreviewData>(
          `/api/v1/workflows/${workflowId}/preview-data`,
          { token }
        );
        setPreviewData(data);
      } catch {
        // Preview data might not be available
      } finally {
        setLoadingPreview(false);
      }
    };
    loadPreviewData();
  }, [activeTab, token, workflowId, previewData]);

  // Load document formats
  useEffect(() => {
    if (!token || !progress) return;
    const loadFormats = async () => {
      try {
        const data = await apiFetch<DocumentFormatsResponse>(
          `/api/v1/workflows/${workflowId}/document-formats`,
          { token }
        );
        setDocumentFormats(data);
        // Set default template from response
        if (data.template) {
          setSelectedTemplate(data.template.id);
        }
      } catch {
        // Document formats might not be available
      }
    };
    loadFormats();
  }, [token, workflowId, progress]);

  // Load available templates
  useEffect(() => {
    if (!token) return;
    const loadTemplates = async () => {
      try {
        const data = await apiFetch<TemplatesResponse>(
          `/api/v1/workflows/templates`,
          { token }
        );
        setTemplates(data.templates);
      } catch {
        // Templates might not be available
      }
    };
    loadTemplates();
  }, [token]);

  // Debounced auto-save for preview file changes
  useEffect(() => {
    if (!pendingFiles || !token) return;

    // Clear any existing timeout
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    // Set a new timeout for debounced save (800ms)
    saveTimeoutRef.current = setTimeout(async () => {
      setSaveStatus('saving');
      try {
        await apiFetch(`/api/v1/workflows/${workflowId}/files`, {
          method: 'PATCH',
          token,
          body: JSON.stringify({ files: pendingFiles }),
        });
        setSaveStatus('saved');
        // Update local preview data with saved files
        if (previewData) {
          setPreviewData({ ...previewData, files: pendingFiles });
        }
      } catch (err) {
        console.error('Failed to save files:', err);
        setSaveStatus('error');
      }
    }, 800);

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [pendingFiles, token, workflowId, previewData]);

  // Handler for file changes from AdaptivePreview
  const handleFilesChange = useCallback((files: Record<string, string>) => {
    setSaveStatus('unsaved');
    setPendingFiles(files);
  }, []);

  const handleDownloadZip = async () => {
    if (!token) return;
    setDownloading(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/v1/workflows/${workflowId}/download`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error("Download failed");
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `project-${workflowId.slice(0, 8)}.zip`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed");
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadDocument = async (format: 'pdf' | 'docx' | 'xlsx', preview = false) => {
    if (!token) return;
    setDownloadingDoc(format);
    setShowDocDropdown(false);
    try {
      // Use template endpoint if template is selected
      const templateParam = selectedTemplate ? `&template=${selectedTemplate}` : '';
      const endpoint = selectedTemplate
        ? `${apiBaseUrl}/api/v1/workflows/${workflowId}/document-with-template?format=${format}${templateParam}`
        : `${apiBaseUrl}/api/v1/workflows/${workflowId}/document?format=${format}`;

      const response = await fetch(endpoint, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error("Document generation failed");
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);

      if (preview && format !== 'docx') {
        // Open preview for PDF and Excel
        const extensions: Record<string, string> = {
          pdf: '.pdf',
          docx: '.docx',
          xlsx: '.xlsx',
        };
        setPreviewingDoc({
          url,
          format,
          filename: `project-${workflowId.slice(0, 8)}${extensions[format]}`,
        });
      } else {
        // Direct download
        const a = document.createElement("a");
        a.href = url;
        const extensions: Record<string, string> = {
          pdf: '.pdf',
          docx: '.docx',
          xlsx: '.xlsx',
        };
        a.download = `project-${workflowId.slice(0, 8)}${extensions[format]}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Document generation failed");
    } finally {
      setDownloadingDoc(null);
    }
  };

  const handlePreviewDocument = (format: 'pdf' | 'docx' | 'xlsx') => {
    handleDownloadDocument(format, true);
  };

  const closePreview = () => {
    if (previewingDoc) {
      window.URL.revokeObjectURL(previewingDoc.url);
    }
    setPreviewingDoc(null);
  };

  const handleFeedbackSubmit = async (feedback: {
    rating: number;
    category: string;
    comment?: string;
  }) => {
    const response = await fetch(`${apiBaseUrl}/api/v1/feedback`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        workflowId,
        rating: feedback.rating,
        category: feedback.category,
        comment: feedback.comment,
        metadata: {},
      }),
    });

    if (!response.ok) {
      throw new Error("Failed to submit feedback");
    }

    setHasFeedback(true);
  };

  if (!progress) {
    return (
      <ProjectLayout showBackButton={false}>
        <div className="h-[calc(100vh-64px)] flex items-center justify-center">
          <div className="text-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] animate-pulse mx-auto mb-4" />
            <p className="text-[var(--text-secondary)]">Loading deliverables...</p>
          </div>
        </div>
      </ProjectLayout>
    );
  }

  const deliveryPhase = progress.phases.find((p) => p.phase === "delivery");
  const executionPhase = progress.phases.find((p) => p.phase === "execution");
  const planningPhase = progress.phases.find((p) => p.phase === "planning");
  const researchPhase = progress.phases.find((p) => p.phase === "research");
  const brainstormPhase = progress.phases.find((p) => p.phase === "brainstorm");

  const totalDuration = progress.phases.reduce(
    (sum, p) => sum + (p.result?.durationMs || 0),
    0
  );

  const isComplete = progress.workflow.status === "complete";
  const isFailed = progress.workflow.status === "failed";

  const tabs: { id: TabType; label: string; count?: number }[] = [
    { id: "summary", label: "Summary" },
    { id: "files", label: "Files", count: generatedFiles.length || undefined },
    { id: "preview", label: "Live Preview" },
    { id: "phases", label: "All Phases" },
  ];

  return (
    <ProjectLayout showBackButton backHref="/dashboard">
      <div className="p-8 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <h1 className="text-2xl font-semibold text-[var(--text-primary)]">
                {isComplete ? "Project Complete" : isFailed ? "Project Failed" : "Deliverables"}
              </h1>
              <StatusBadge status={isComplete ? "completed" : isFailed ? "failed" : "running"} />
            </div>
            <p className="text-[var(--text-secondary)]">Workflow ID: {workflowId.slice(0, 8)}...</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {generatedFiles.length > 0 && (
              <Button
                variant="primary"
                onClick={handleDownloadZip}
                loading={downloading}
                shimmer
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Download ZIP
              </Button>
            )}
            {documentFormats?.available && (
              <>
              {/* Template Selector */}
              {templates.length > 0 && (
                <div className="relative">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowTemplateDropdown(!showTemplateDropdown)}
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
                    </svg>
                    {templates.find(t => t.id === selectedTemplate)?.name || 'Template'}
                    <svg className={`w-4 h-4 transition-transform ${showTemplateDropdown ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </Button>
                  {showTemplateDropdown && (
                    <div className="absolute right-0 mt-2 w-72 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-default)] shadow-xl z-50">
                      <div className="p-2 max-h-80 overflow-y-auto">
                        {templates.map((template) => (
                          <button
                            key={template.id}
                            onClick={() => {
                              setSelectedTemplate(template.id);
                              setShowTemplateDropdown(false);
                            }}
                            className={`w-full flex items-start gap-3 px-3 py-2 rounded-lg transition-colors text-left ${
                              selectedTemplate === template.id
                                ? 'bg-[var(--accent-primary)]/10 border border-[var(--accent-primary)]/30'
                                : 'hover:bg-[var(--bg-tertiary)]'
                            }`}
                          >
                            <div className="w-8 h-8 rounded-lg bg-[var(--bg-tertiary)] flex items-center justify-center flex-shrink-0">
                              <span className="text-xs font-bold text-[var(--text-secondary)]">
                                {template.id.slice(0, 2).toUpperCase()}
                              </span>
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-[var(--text-primary)]">{template.name}</p>
                              <p className="text-xs text-[var(--text-tertiary)] truncate">{template.description}</p>
                              <div className="flex gap-1 mt-1">
                                {template.recommendedFormats.map((fmt) => (
                                  <span
                                    key={fmt}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                      fmt === 'pdf' ? 'bg-red-500/10 text-red-500' :
                                      fmt === 'docx' ? 'bg-blue-500/10 text-blue-500' :
                                      'bg-green-500/10 text-green-500'
                                    }`}
                                  >
                                    {fmt.toUpperCase()}
                                  </span>
                                ))}
                              </div>
                            </div>
                            {selectedTemplate === template.id && (
                              <svg className="w-5 h-5 text-[var(--accent-primary)] flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
              {/* Export Document Dropdown */}
              <div className="relative">
                <Button
                  variant="secondary"
                  onClick={() => setShowDocDropdown(!showDocDropdown)}
                  loading={!!downloadingDoc}
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  {downloadingDoc ? `Generating ${downloadingDoc.toUpperCase()}...` : 'Export Document'}
                  <svg className={`w-4 h-4 transition-transform ${showDocDropdown ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </Button>
                {showDocDropdown && (
                  <div className="absolute right-0 mt-2 w-72 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-default)] shadow-xl z-50">
                    <div className="p-2">
                      {documentFormats.formats.map((format) => (
                        <div
                          key={format.format}
                          className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-[var(--bg-tertiary)] transition-colors"
                        >
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                            format.format === 'pdf' ? 'bg-red-500/10 text-red-500' :
                            format.format === 'docx' ? 'bg-blue-500/10 text-blue-500' :
                            'bg-green-500/10 text-green-500'
                          }`}>
                            <span className="text-xs font-bold">{format.format.toUpperCase()}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-[var(--text-primary)]">
                              {format.name}
                              {format.recommended && (
                                <span className="ml-2 text-xs text-[var(--accent-success)]">Recommended</span>
                              )}
                            </p>
                            <p className="text-xs text-[var(--text-tertiary)]">{format.description}</p>
                          </div>
                          <div className="flex items-center gap-1">
                            {format.format !== 'docx' && (
                              <button
                                onClick={() => handlePreviewDocument(format.format)}
                                className="p-1.5 rounded-lg hover:bg-[var(--bg-secondary)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                                title="Preview"
                              >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                                </svg>
                              </button>
                            )}
                            <button
                              onClick={() => handleDownloadDocument(format.format)}
                              className="p-1.5 rounded-lg hover:bg-[var(--bg-secondary)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                              title="Download"
                            >
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              </>
            )}
            {isComplete && !hasFeedback && (
              <Button
                variant="ghost"
                onClick={() => setShowFeedback(true)}
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                </svg>
                Rate Output
              </Button>
            )}
            <Link href="/new">
              <Button variant="secondary">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                New Project
              </Button>
            </Link>
          </div>
        </div>

        {/* Error Alert */}
      {error && (
        <div className="mb-6 p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20 flex items-start gap-3">
          <svg className="w-5 h-5 text-[var(--accent-error)] flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <div className="flex-1">
            <p className="text-sm text-[var(--accent-error)]">{error}</p>
          </div>
          <button onClick={() => setError(null)} className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)]">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-8">
        <Card padding="md" className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] flex items-center justify-center">
            <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
          </div>
          <div>
            <p className="text-xs text-[var(--text-tertiary)]">Total Tokens</p>
            <p className="text-xl font-semibold text-[var(--text-primary)]">
              {progress.workflow.tokensUsed.toLocaleString()}
            </p>
          </div>
        </Card>

        <Card padding="md" className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[var(--bg-tertiary)] flex items-center justify-center">
            <svg className="w-6 h-6 text-[var(--accent-tertiary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div>
            <p className="text-xs text-[var(--text-tertiary)]">Total Duration</p>
            <p className="text-xl font-semibold text-[var(--text-primary)]">
              {(totalDuration / 1000 / 60).toFixed(1)} min
            </p>
          </div>
        </Card>

        <Card padding="md" className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[var(--bg-tertiary)] flex items-center justify-center">
            <svg className="w-6 h-6 text-[var(--accent-success)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div>
            <p className="text-xs text-[var(--text-tertiary)]">Phases Completed</p>
            <p className="text-xl font-semibold text-[var(--text-primary)]">
              {progress.phases.filter((p) => p.status === "completed").length}
            </p>
          </div>
        </Card>

        <Card padding="md" className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-[var(--bg-tertiary)] flex items-center justify-center">
            <svg className="w-6 h-6 text-[var(--accent-secondary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
          </div>
          <div>
            <p className="text-xs text-[var(--text-tertiary)]">Debates Held</p>
            <p className="text-xl font-semibold text-[var(--text-primary)]">
              {progress.debates.length}
            </p>
          </div>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
              activeTab === tab.id
                ? "bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-white shadow-lg shadow-[var(--accent-primary)]/20"
                : "bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {tab.label}
            {tab.count && (
              <span className={`ml-2 px-1.5 py-0.5 rounded text-xs ${
                activeTab === tab.id
                  ? "bg-white/20"
                  : "bg-[var(--bg-tertiary)]"
              }`}>
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Summary Tab */}
      {activeTab === "summary" && (
        <div className="space-y-6">
          {/* Status Banner */}
          <Card padding="lg" className={`border-l-4 ${isComplete ? "border-l-[var(--accent-success)]" : isFailed ? "border-l-[var(--accent-error)]" : "border-l-[var(--accent-primary)]"}`}>
            <div className="flex items-center gap-4">
              <div className={`w-14 h-14 rounded-xl flex items-center justify-center ${
                isComplete ? "bg-[var(--accent-success)]/10" : isFailed ? "bg-[var(--accent-error)]/10" : "bg-[var(--accent-primary)]/10"
              }`}>
                {isComplete ? (
                  <svg className="w-8 h-8 text-[var(--accent-success)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                ) : isFailed ? (
                  <svg className="w-8 h-8 text-[var(--accent-error)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                ) : (
                  <svg className="w-8 h-8 text-[var(--accent-primary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                  </svg>
                )}
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                  {isComplete ? "Your project has been successfully generated!" : isFailed ? "Something went wrong" : "Deliverables Ready"}
                </h2>
                <p className="text-sm text-[var(--text-secondary)] mt-1">
                  {isComplete
                    ? "Download the ZIP file or explore the live preview below."
                    : isFailed
                    ? "Check the phases tab for error details."
                    : "Review the generated artifacts and documentation."}
                </p>
              </div>
              <StatusBadge status={isComplete ? "completed" : isFailed ? "failed" : "running"} />
            </div>
          </Card>

          {/* Delivery Package */}
          {deliveryPhase?.result && (
            <Card padding="lg">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] flex items-center justify-center">
                    <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                    </svg>
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--text-primary)]">Delivery Package</h2>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => copyToClipboard(deliveryPhase.result?.summary || "", "delivery")}
                >
                  {copiedSection === "delivery" ? (
                    <>
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      Copied!
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                      </svg>
                      Copy
                    </>
                  )}
                </Button>
              </div>
              <div className="p-4 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] whitespace-pre-wrap max-h-[400px] overflow-y-auto leading-relaxed">
                {cleanTextForDisplay(deliveryPhase.result.summary)}
              </div>
            </Card>
          )}

          {/* Implementation */}
          {executionPhase?.result && (
            <Card padding="lg">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[var(--bg-tertiary)] flex items-center justify-center">
                    <svg className="w-5 h-5 text-[var(--accent-tertiary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                    </svg>
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--text-primary)]">Implementation</h2>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => copyToClipboard(executionPhase.result?.summary || "", "execution")}
                >
                  {copiedSection === "execution" ? "Copied!" : "Copy"}
                </Button>
              </div>
              <div className="p-4 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] whitespace-pre-wrap max-h-[600px] overflow-y-auto leading-relaxed">
                {cleanTextForDisplay(executionPhase.result.summary)}
              </div>
            </Card>
          )}

          {/* Architecture Plan */}
          {planningPhase?.result && (
            <Card padding="lg">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[var(--bg-tertiary)] flex items-center justify-center">
                    <svg className="w-5 h-5 text-[var(--accent-secondary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
                    </svg>
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--text-primary)]">Architecture Plan</h2>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => copyToClipboard(planningPhase.result?.summary || "", "planning")}
                >
                  {copiedSection === "planning" ? "Copied!" : "Copy"}
                </Button>
              </div>
              <div className="p-4 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] whitespace-pre-wrap max-h-[400px] overflow-y-auto leading-relaxed">
                {cleanTextForDisplay(planningPhase.result.summary)}
              </div>
            </Card>
          )}

          {/* Research & Brainstorm */}
          <div className="grid gap-6 md:grid-cols-2">
            {researchPhase?.result && (
              <Card padding="lg">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-[var(--bg-tertiary)] flex items-center justify-center">
                    <svg className="w-5 h-5 text-[var(--accent-primary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--text-primary)]">Research Findings</h2>
                </div>
                <div className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap max-h-[300px] overflow-y-auto leading-relaxed">
                  {cleanTextForDisplay(researchPhase.result.summary)}
                </div>
              </Card>
            )}
            {brainstormPhase?.result && (
              <Card padding="lg">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-[var(--bg-tertiary)] flex items-center justify-center">
                    <svg className="w-5 h-5 text-[var(--accent-secondary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                    </svg>
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--text-primary)]">Brainstorm Outcome</h2>
                </div>
                <div className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap max-h-[300px] overflow-y-auto leading-relaxed">
                  {cleanTextForDisplay(brainstormPhase.result.summary)}
                </div>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* All Phases Tab */}
      {activeTab === "phases" && (
        <div className="space-y-4">
          {progress.phases.map((phase) => (
            <Card key={phase.phase} padding="lg">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    phase.status === "completed"
                      ? "bg-[var(--accent-success)]/10 text-[var(--accent-success)]"
                      : phase.status === "in_progress"
                      ? "bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                      : "bg-[var(--bg-tertiary)] text-[var(--text-tertiary)]"
                  }`}>
                    {PHASE_ICONS[phase.phase]}
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                    {PHASE_LABELS[phase.phase]}
                  </h2>
                </div>
                <div className="flex items-center gap-3">
                  {phase.result && (
                    <span className="text-xs text-[var(--text-tertiary)]">
                      {phase.result.tokensUsed.toLocaleString()} tokens • {(phase.result.durationMs / 1000).toFixed(1)}s
                    </span>
                  )}
                  <StatusBadge status={phase.status === "completed" ? "completed" : phase.status === "in_progress" ? "running" : "pending"} />
                </div>
              </div>
              {phase.result ? (
                <>
                  <div className="p-4 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] whitespace-pre-wrap max-h-[300px] overflow-y-auto leading-relaxed">
                    {cleanTextForDisplay(phase.result.summary)}
                  </div>
                  {phase.result.keyDecisions && phase.result.keyDecisions.length > 0 && (
                    <div className="mt-4">
                      <p className="text-xs font-medium text-[var(--text-primary)] mb-2">Key Decisions</p>
                      <ul className="space-y-1">
                        {phase.result.keyDecisions.map((decision, i) => (
                          <li key={i} className="text-sm text-[var(--text-secondary)] flex items-start gap-2">
                            <svg className="w-4 h-4 text-[var(--accent-success)] flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                            {decision}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {phase.result.errors && phase.result.errors.length > 0 && (
                    <div className="mt-4 p-3 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
                      <p className="text-xs font-medium text-[var(--accent-error)] mb-2">Errors</p>
                      {phase.result.errors.map((err, i) => (
                        <p key={i} className="text-sm text-[var(--accent-error)]">{err}</p>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-[var(--text-tertiary)]">
                  {phase.status === "pending" ? "This phase has not started yet." : "No results available."}
                </p>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Files Tab */}
      {activeTab === "files" && (
        <Card padding="lg">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">Generated Files</h2>
            {generatedFiles.length > 0 && (
              <Button variant="primary" onClick={handleDownloadZip} loading={downloading}>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Download All as ZIP
              </Button>
            )}
          </div>

          {loadingFiles ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-8 h-8 border-2 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
            </div>
          ) : generatedFiles.length === 0 ? (
            <div className="p-6 rounded-xl bg-[var(--accent-warning)]/10 border border-[var(--accent-warning)]/20 text-center">
              <svg className="w-12 h-12 mx-auto text-[var(--accent-warning)] mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <p className="text-sm font-medium text-[var(--accent-warning)]">No extractable files found</p>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                The execution output doesn&apos;t contain properly formatted code blocks.
                Check the Summary tab for the raw implementation output.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {generatedFiles.map((file) => {
                const ext = file.path.split(".").pop()?.toUpperCase() || "FILE";
                return (
                  <div
                    key={file.path}
                    className="flex items-center justify-between p-4 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/30 transition-colors"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-lg bg-[var(--bg-secondary)] flex items-center justify-center">
                        <span className="text-xs font-mono text-[var(--text-tertiary)]">{ext}</span>
                      </div>
                      <div>
                        <p className="font-mono text-sm text-[var(--text-primary)]">{file.path}</p>
                        <p className="text-xs text-[var(--text-tertiary)]">
                          {file.language} • {(file.size / 1024).toFixed(1)} KB
                        </p>
                      </div>
                    </div>
                    <Badge variant="default">{file.language}</Badge>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Preview Tab */}
      {activeTab === "preview" && (
        <div className="space-y-4">
          {loadingPreview ? (
            <Card padding="lg" className="flex items-center justify-center py-16">
              <div className="flex flex-col items-center gap-4">
                <div className="w-10 h-10 border-2 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-[var(--text-secondary)]">Loading preview environment...</p>
              </div>
            </Card>
          ) : generatedFiles.length === 0 ? (
            <Card padding="lg" className="text-center py-12">
              <svg className="w-16 h-16 mx-auto text-[var(--text-tertiary)] mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              <p className="text-sm text-[var(--text-secondary)]">No files available for preview</p>
              <p className="text-xs text-[var(--text-tertiary)] mt-1">
                Generate a project with extractable code blocks to enable live preview
              </p>
            </Card>
          ) : previewData && Object.keys(previewData.files).length > 0 ? (
            <div className="flex gap-6">
              {/* File Explorer Sidebar */}
              <div className="w-72 shrink-0">
                <Card padding="md" className="sticky top-4">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">Files</h3>
                    <Badge variant="info">{Object.keys(previewData.files).length} files</Badge>
                  </div>
                  <div className="space-y-1 max-h-[400px] overflow-y-auto">
                    {Object.keys(previewData.files).sort().map((filePath) => {
                      const ext = filePath.split(".").pop()?.toLowerCase() || "";
                      const isConfig = ["json", "yaml", "yml", "toml", "env"].includes(ext);
                      const isScript = ["ts", "tsx", "js", "jsx"].includes(ext);
                      const isStyle = ["css", "scss", "sass", "less"].includes(ext);

                      return (
                        <div
                          key={filePath}
                          className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-[var(--bg-tertiary)] transition-colors"
                          title={filePath}
                        >
                          <svg className={`w-4 h-4 flex-shrink-0 ${
                            isConfig ? "text-[var(--accent-warning)]" :
                            isScript ? "text-[var(--accent-primary)]" :
                            isStyle ? "text-[var(--accent-secondary)]" :
                            "text-[var(--text-tertiary)]"
                          }`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                          <span className="text-xs text-[var(--text-secondary)] truncate">{filePath}</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-4 pt-4 border-t border-[var(--border-subtle)]">
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between text-[var(--text-tertiary)]">
                        <span>Template:</span>
                        <span className="text-[var(--text-primary)]">{previewData.template}</span>
                      </div>
                      <div className="flex justify-between text-[var(--text-tertiary)]">
                        <span>Project:</span>
                        <span className="text-[var(--text-primary)] truncate max-w-[120px]">{previewData.projectName}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-4 border-t border-[var(--border-subtle)]">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleDownloadZip}
                      loading={downloading}
                      className="w-full"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      Download ZIP
                    </Button>
                  </div>
                </Card>
              </div>

              {/* Live Preview */}
              <div className="flex-1 min-w-0">
                <Card padding="md">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">Live Preview</h3>
                    <div className="flex items-center gap-2">
                      {/* Save Status Indicator */}
                      {saveStatus === 'saved' && (
                        <span className="flex items-center gap-1 text-xs text-[var(--accent-success)]">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                          Saved
                        </span>
                      )}
                      {saveStatus === 'saving' && (
                        <span className="flex items-center gap-1 text-xs text-[var(--accent-primary)]">
                          <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                          </svg>
                          Saving...
                        </span>
                      )}
                      {saveStatus === 'unsaved' && (
                        <span className="flex items-center gap-1 text-xs text-[var(--accent-warning)]">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01" />
                          </svg>
                          Unsaved
                        </span>
                      )}
                      {saveStatus === 'error' && (
                        <span className="flex items-center gap-1 text-xs text-[var(--accent-error)]">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          Save failed
                        </span>
                      )}
                      <Badge variant="success">Editable</Badge>
                    </div>
                  </div>
                  <AdaptivePreview
                    files={previewData.files}
                    template={previewData.template}
                    projectName={previewData.projectName}
                    projectType={progress?.workflow?.type}
                    onFilesChange={handleFilesChange}
                  />
                </Card>
              </div>
            </div>
          ) : (
            <Card padding="lg" className="space-y-6">
              <div className="p-4 rounded-xl bg-[var(--accent-warning)]/10 border border-[var(--accent-warning)]/20">
                <div className="flex items-start gap-3">
                  <svg className="w-5 h-5 text-[var(--accent-warning)] flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  <div>
                    <p className="text-sm font-medium text-[var(--accent-warning)]">Preview Not Available</p>
                    <p className="text-xs text-[var(--text-secondary)] mt-1">
                      The generated code couldn&apos;t be parsed into individual files.
                      Download the ZIP and run it locally instead.
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
                <p className="text-sm font-medium text-[var(--text-primary)] mb-3">Quick Start</p>
                <div className="rounded-lg bg-[#0d1117] p-4 font-mono text-sm">
                  <p className="text-[var(--text-tertiary)]"># 1. Download and extract the ZIP</p>
                  <p className="mt-3 text-[var(--text-tertiary)]"># 2. Navigate to the project folder</p>
                  <p className="text-[var(--accent-success)]">cd project-{workflowId.slice(0, 8)}</p>
                  <p className="mt-3 text-[var(--text-tertiary)]"># 3. Install dependencies</p>
                  <p className="text-[var(--accent-success)]">npm install</p>
                  <p className="mt-3 text-[var(--text-tertiary)]"># 4. Start the development server</p>
                  <p className="text-[var(--accent-success)]">npm run dev</p>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Timeline */}
      <Card padding="lg" className="mt-8">
        <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-6">Timeline</h2>
        <div className="relative">
          <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-[var(--border-default)]" />
          <div className="space-y-6">
            {progress.checkpoints.map((checkpoint, index) => (
              <div key={checkpoint.id} className="relative flex gap-4 pl-10">
                <div
                  className={`absolute left-2 w-5 h-5 rounded-full border-2 ${
                    index === 0
                      ? "border-[var(--accent-success)] bg-[var(--accent-success)]/20"
                      : "border-[var(--border-default)] bg-[var(--bg-secondary)]"
                  }`}
                />
                <div>
                  <p className="font-medium text-[var(--text-primary)]">{PHASE_LABELS[checkpoint.phase]}</p>
                  <p className="text-xs text-[var(--text-tertiary)]">
                    {new Date(checkpoint.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* Document Preview Modal */}
      {previewingDoc && (
        <DocumentPreview
          url={previewingDoc.url}
          format={previewingDoc.format}
          filename={previewingDoc.filename}
          onClose={closePreview}
          onDownload={() => {
            handleDownloadDocument(previewingDoc.format);
            closePreview();
          }}
        />
      )}

      {/* Feedback Modal */}
      {showFeedback && (
        <FeedbackModal
          workflowId={workflowId}
          onClose={() => setShowFeedback(false)}
          onSubmit={handleFeedbackSubmit}
        />
      )}
      </div>
    </ProjectLayout>
  );
}
