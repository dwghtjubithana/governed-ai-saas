"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { ProjectLayout, SplitLayout } from "@/components/ProjectLayout";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Textarea, Select } from "@/components/ui/Input";

type Organization = { id: string; name: string; slug: string };

const phases = [
  {
    step: 1,
    name: "Classification",
    description: "AI analyzes your intent and assembles the right team",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
      </svg>
    ),
  },
  {
    step: 2,
    name: "Research",
    description: "The team researches best practices and approaches",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
      </svg>
    ),
  },
  {
    step: 3,
    name: "Brainstorm",
    description: "AI personas debate and refine the approach",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
      </svg>
    ),
  },
  {
    step: 4,
    name: "Planning & Execution",
    description: "Architecture created and implementation generated",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
      </svg>
    ),
  },
  {
    step: 5,
    name: "Delivery",
    description: "Complete deliverables with documentation",
    icon: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
      </svg>
    ),
  },
];

const ACCEPTED_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_FILES = 5;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(mimeType: string) {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType === "application/pdf") return "pdf";
  if (mimeType.includes("spreadsheet") || mimeType.includes("excel") || mimeType === "text/csv") return "spreadsheet";
  return "document";
}

export default function NewProjectPage() {
  const router = useRouter();
  const { token } = useAuth();
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState({
    organizationId: "",
    name: "",
    intent: "",
  });

  const addFiles = useCallback((newFiles: FileList | File[]) => {
    const fileArray = Array.from(newFiles);
    const validFiles: File[] = [];

    for (const file of fileArray) {
      if (!ACCEPTED_TYPES.includes(file.type)) {
        setError(`"${file.name}" is not a supported file type`);
        return;
      }
      if (file.size > MAX_FILE_SIZE) {
        setError(`"${file.name}" exceeds the 10MB size limit`);
        return;
      }
      validFiles.push(file);
    }

    setFiles((prev) => {
      const combined = [...prev, ...validFiles];
      if (combined.length > MAX_FILES) {
        setError(`Maximum ${MAX_FILES} files allowed`);
        return prev;
      }
      setError(null);
      return combined;
    });
  }, []);

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer.files.length > 0) {
        addFiles(e.dataTransfer.files);
      }
    },
    [addFiles]
  );

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
  };

  useEffect(() => {
    if (!token) return;
    const loadOrgs = async () => {
      try {
        const data = await apiFetch<Organization[]>("/api/v1/organizations", { token });
        setOrgs(data);
        if (data.length > 0) {
          setFormData((prev) => ({ ...prev, organizationId: data[0].id }));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load organizations");
      }
    };
    loadOrgs();
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !formData.organizationId || !formData.name || !formData.intent) {
      setError("Please fill in all required fields");
      return;
    }

    if (formData.intent.length < 10) {
      setError("Please provide more detail about what you want to build (at least 10 characters)");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // Create the project first
      const project = await apiFetch<{ id: string }>("/api/v1/projects", {
        token,
        method: "POST",
        body: JSON.stringify({
          organizationId: formData.organizationId,
          name: formData.name,
          intent: formData.intent,
        }),
      });

      // Upload attachments if any
      let attachmentIds: string[] = [];
      if (files.length > 0) {
        const formDataUpload = new FormData();
        files.forEach((file) => formDataUpload.append("files", file));

        const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
        const res = await fetch(`${apiBase}/api/v1/projects/${project.id}/attachments`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: formDataUpload,
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.message || "Failed to upload files");
        }

        const uploaded: { id: string }[] = await res.json();
        attachmentIds = uploaded.map((a) => a.id);
      }

      // Redirect to clarification page with params
      const params = new URLSearchParams({
        projectId: project.id,
        organizationId: formData.organizationId,
        intent: formData.intent,
      });
      if (attachmentIds.length > 0) {
        params.set("attachmentIds", attachmentIds.join(","));
      }

      router.push(`/new/clarify?${params.toString()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project");
      setLoading(false);
    }
  };

  return (
    <ProjectLayout showBackButton backHref="/dashboard">
      <SplitLayout
        left={
          <div className="p-8 max-w-2xl mx-auto">
            {/* Header */}
            <div className="mb-8">
              <h1 className="text-2xl font-semibold text-[var(--text-primary)]">
                Start New Project
              </h1>
              <p className="text-[var(--text-secondary)] mt-2">
                Describe what you want to build and let the AI team handle the rest
              </p>
            </div>

            {/* Error */}
            {error && (
              <div className="mb-6 p-4 rounded-xl bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
                <p className="text-sm text-[var(--accent-error)]">{error}</p>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit}>
              <Card padding="lg" className="space-y-6">
                <Select
                  label="Organization"
                  value={formData.organizationId}
                  onChange={(e) => setFormData((prev) => ({ ...prev, organizationId: e.target.value }))}
                  options={[
                    { value: "", label: "Select organization" },
                    ...orgs.map((org) => ({ value: org.id, label: org.name })),
                  ]}
                />

                <Input
                  label="Project Name"
                  placeholder="e.g., My Uber Clone"
                  value={formData.name}
                  onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                  required
                />

                <Textarea
                  label="What do you want to build?"
                  placeholder="Describe your project in detail. Be as specific as possible about features, technologies, and requirements.

Example: Build a ride-sharing app like Uber with real-time driver tracking, payment integration (Stripe), user authentication, and a rating system..."
                  value={formData.intent}
                  onChange={(e) => setFormData((prev) => ({ ...prev, intent: e.target.value }))}
                  className="min-h-[200px]"
                  required
                  hint="The more detail you provide, the better the AI team can understand your vision"
                />

                {/* File Upload Zone */}
                <div>
                  <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                    Reference Files <span className="text-[var(--text-tertiary)] font-normal">(optional)</span>
                  </label>
                  <div
                    onDrop={handleDrop}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onClick={() => fileInputRef.current?.click()}
                    className={`relative border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
                      dragOver
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/5"
                        : "border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-tertiary)]"
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept={ACCEPTED_TYPES.join(",")}
                      onChange={(e) => {
                        if (e.target.files) addFiles(e.target.files);
                        e.target.value = "";
                      }}
                      className="hidden"
                    />
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-10 h-10 rounded-lg bg-[var(--bg-tertiary)] flex items-center justify-center">
                        <svg className="w-5 h-5 text-[var(--text-tertiary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                        </svg>
                      </div>
                      <p className="text-sm text-[var(--text-secondary)]">
                        <span className="text-[var(--accent-primary)] font-medium">Click to upload</span> or drag and drop
                      </p>
                      <p className="text-xs text-[var(--text-tertiary)]">
                        Images, PDFs, Excel, CSV (max 10MB each, up to 5 files)
                      </p>
                    </div>
                  </div>

                  {/* Uploaded files list */}
                  {files.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {files.map((file, index) => (
                        <div
                          key={`${file.name}-${index}`}
                          className="flex items-center gap-3 p-2.5 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]"
                        >
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-medium ${
                            getFileIcon(file.type) === "image"
                              ? "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300"
                              : getFileIcon(file.type) === "pdf"
                              ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
                              : getFileIcon(file.type) === "spreadsheet"
                              ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300"
                              : "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300"
                          }`}>
                            {getFileIcon(file.type) === "image" ? "IMG" :
                             getFileIcon(file.type) === "pdf" ? "PDF" :
                             getFileIcon(file.type) === "spreadsheet" ? "XLS" : "DOC"}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-[var(--text-primary)] truncate">{file.name}</p>
                            <p className="text-xs text-[var(--text-tertiary)]">{formatFileSize(file.size)}</p>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); removeFile(index); }}
                            className="p-1 rounded-md hover:bg-[var(--bg-secondary)] text-[var(--text-tertiary)] hover:text-[var(--accent-error)] transition-colors"
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end pt-6 border-t border-[var(--border-subtle)]">
                  <Button type="submit" variant="primary" loading={loading} shimmer size="lg">
                    {loading ? (
                      "Creating..."
                    ) : (
                      <>
                        Continue
                        <svg className="w-5 h-5 ml-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                        </svg>
                      </>
                    )}
                  </Button>
                </div>
              </Card>
            </form>

            {/* Tips */}
            <div className="mt-6 p-4 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-[var(--accent-tertiary)]/10 flex items-center justify-center flex-shrink-0">
                  <svg className="w-4 h-4 text-[var(--accent-tertiary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">Pro tip</p>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">
                    Include specific tech stack preferences, integrations needed, and any constraints for best results.
                  </p>
                </div>
              </div>
            </div>
          </div>
        }
        right={
          <div className="p-6">
            {/* Header */}
            <div className="mb-6">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                How it works
              </h2>
              <p className="text-sm text-[var(--text-tertiary)] mt-1">
                Your project goes through 5 autonomous phases
              </p>
            </div>

            {/* Phases */}
            <div className="space-y-4">
              {phases.map((phase, index) => (
                <div key={phase.step} className="flex gap-4">
                  <div className="relative">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] flex items-center justify-center text-white">
                      {phase.icon}
                    </div>
                    {index < phases.length - 1 && (
                      <div className="absolute left-1/2 top-10 w-0.5 h-6 -translate-x-1/2 bg-[var(--border-default)]" />
                    )}
                  </div>
                  <div className="flex-1 pb-2">
                    <p className="font-medium text-[var(--text-primary)]">{phase.name}</p>
                    <p className="text-sm text-[var(--text-secondary)] mt-1">{phase.description}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Info Card */}
            <div className="mt-8 p-4 rounded-xl bg-[var(--bg-tertiary)]">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-8 h-8 rounded-lg bg-[var(--accent-success)]/10 flex items-center justify-center">
                  <svg className="w-4 h-4 text-[var(--accent-success)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <span className="text-sm font-medium text-[var(--text-primary)]">Fully Autonomous</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Once you start, the AI team works autonomously through all phases. You can monitor progress and intervene at any checkpoint.
              </p>
            </div>
          </div>
        }
      />
    </ProjectLayout>
  );
}
