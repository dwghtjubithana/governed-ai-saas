"use client";

import React from "react";
import { Badge } from "@/components/ui/Badge";

interface ClassificationPreview {
  projectType: string;
  complexity: string;
  estimatedPhases: number;
}

interface ProjectPreview {
  suggestedFeatures: string[];
  suggestedTechnologies: string[];
  estimatedDeliverables: string[];
}

interface PreviewPanelProps {
  classification?: ClassificationPreview;
  preview?: ProjectPreview;
  confidence?: number;
  isLoading?: boolean;
}

export function PreviewPanel({
  classification,
  preview,
  confidence,
  isLoading,
}: PreviewPanelProps) {
  if (isLoading) {
    return (
      <div className="p-6 space-y-6">
        <div>
          <div className="h-6 w-32 bg-[var(--bg-tertiary)] rounded animate-pulse" />
          <div className="h-4 w-48 bg-[var(--bg-tertiary)] rounded animate-pulse mt-2" />
        </div>
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="space-y-2">
              <div className="h-4 w-24 bg-[var(--bg-tertiary)] rounded animate-pulse" />
              <div className="h-16 bg-[var(--bg-tertiary)] rounded animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!classification || !preview) {
    return (
      <div className="p-6 flex items-center justify-center h-full">
        <div className="text-center">
          <div className="w-16 h-16 rounded-2xl bg-[var(--bg-tertiary)] flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-[var(--text-tertiary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
          </div>
          <p className="text-[var(--text-tertiary)]">
            Preview will appear here
          </p>
        </div>
      </div>
    );
  }

  const complexityColors: Record<string, "success" | "warning" | "error" | "primary"> = {
    low: "success",
    medium: "warning",
    high: "error",
    very_high: "error",
  };

  const formatProjectType = (type: string) => {
    return type.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
  };

  const formatComplexity = (complexity: string) => {
    return complexity.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
  };

  const confidencePercentage = Math.round((confidence || 0) * 100);
  const confidenceColor =
    confidencePercentage >= 80
      ? "var(--accent-success)"
      : confidencePercentage >= 60
      ? "var(--accent-warning)"
      : "var(--accent-error)";

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">
          Project Preview
        </h2>
        <p className="text-sm text-[var(--text-tertiary)] mt-1">
          Based on your description
        </p>
      </div>

      {/* Confidence Meter */}
      <div className="p-4 rounded-xl bg-[var(--bg-tertiary)]">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-[var(--text-secondary)]">
            Understanding Confidence
          </span>
          <span
            className="text-sm font-semibold"
            style={{ color: confidenceColor }}
          >
            {confidencePercentage}%
          </span>
        </div>
        <div className="h-2 bg-[var(--bg-primary)] rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${confidencePercentage}%`,
              backgroundColor: confidenceColor,
            }}
          />
        </div>
        <p className="text-xs text-[var(--text-tertiary)] mt-2">
          {confidencePercentage >= 80
            ? "Great! We have a clear understanding of your project."
            : confidencePercentage >= 60
            ? "We have a good idea, but more details would help."
            : "Answering the questions will help us understand better."}
        </p>
      </div>

      {/* Classification */}
      <div>
        <h3 className="text-sm font-medium text-[var(--text-primary)] mb-3">
          Classification
        </h3>
        <div className="flex flex-wrap gap-2">
          <Badge variant="primary">
            {formatProjectType(classification.projectType)}
          </Badge>
          <Badge variant={complexityColors[classification.complexity] || "primary"}>
            {formatComplexity(classification.complexity)} complexity
          </Badge>
          <Badge variant="secondary">
            {classification.estimatedPhases} phases
          </Badge>
        </div>
      </div>

      {/* Features */}
      {preview.suggestedFeatures.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-[var(--text-primary)] mb-3">
            Suggested Features
          </h3>
          <ul className="space-y-2">
            {preview.suggestedFeatures.slice(0, 6).map((feature, i) => (
              <li
                key={i}
                className="flex items-start gap-2 text-sm text-[var(--text-secondary)]"
              >
                <svg
                  className="w-4 h-4 text-[var(--accent-success)] flex-shrink-0 mt-0.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Technologies */}
      {preview.suggestedTechnologies.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-[var(--text-primary)] mb-3">
            Technologies
          </h3>
          <div className="flex flex-wrap gap-2">
            {preview.suggestedTechnologies.slice(0, 8).map((tech, i) => (
              <span
                key={i}
                className="px-2 py-1 text-xs rounded-md bg-[var(--bg-tertiary)] text-[var(--text-secondary)]"
              >
                {tech}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Deliverables */}
      {preview.estimatedDeliverables.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-[var(--text-primary)] mb-3">
            Expected Deliverables
          </h3>
          <ul className="space-y-2">
            {preview.estimatedDeliverables.slice(0, 5).map((item, i) => (
              <li
                key={i}
                className="flex items-start gap-2 text-sm text-[var(--text-secondary)]"
              >
                <svg
                  className="w-4 h-4 text-[var(--accent-primary)] flex-shrink-0 mt-0.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                  />
                </svg>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Workflow Preview */}
      <div className="pt-4 border-t border-[var(--border-subtle)]">
        <h3 className="text-sm font-medium text-[var(--text-primary)] mb-3">
          Workflow Phases
        </h3>
        <div className="space-y-2">
          {["Classification", "Research", "Brainstorm", "Planning", "Execution", "Delivery"].map(
            (phase, i) => (
              <div key={phase} className="flex items-center gap-2">
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium ${
                    i === 0
                      ? "bg-[var(--accent-primary)] text-white"
                      : "bg-[var(--bg-tertiary)] text-[var(--text-tertiary)]"
                  }`}
                >
                  {i + 1}
                </div>
                <span
                  className={`text-sm ${
                    i === 0
                      ? "text-[var(--text-primary)] font-medium"
                      : "text-[var(--text-tertiary)]"
                  }`}
                >
                  {phase}
                </span>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
