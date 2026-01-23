"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { ProjectLayout, SplitLayout } from "@/components/ProjectLayout";
import { QuestionCard } from "@/components/clarification/QuestionCard";
import { PreviewPanel } from "@/components/clarification/PreviewPanel";
import { Button } from "@/components/ui/Button";

// Types
interface QuestionOption {
  id: string;
  label: string;
  description?: string;
  isOther?: boolean;
}

interface ClarificationQuestion {
  id: string;
  question: string;
  context: string;
  options: QuestionOption[];
  isRequired: boolean;
  category: string;
}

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

interface AnalyzeResponse {
  needsClarification: boolean;
  confidence: number;
  questions?: ClarificationQuestion[];
  classification: ClassificationPreview;
  preview: ProjectPreview;
}

interface QuestionAnswer {
  optionId: string | null;
  customValue?: string;
}

function ClarifyPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { token } = useAuth();

  // Get data from URL params (passed from /new page)
  const projectId = searchParams.get("projectId");
  const organizationId = searchParams.get("organizationId");
  const intent = searchParams.get("intent");
  const attachmentIdsParam = searchParams.get("attachmentIds");
  const attachmentIds = attachmentIdsParam ? attachmentIdsParam.split(",") : [];

  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [answers, setAnswers] = useState<Record<string, QuestionAnswer>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [qualityMode, setQualityMode] = useState(false);

  // Analyze intent on mount
  useEffect(() => {
    if (!token || !projectId || !organizationId || !intent) {
      if (!loading) {
        setError("Missing required parameters. Please start from the new project page.");
      }
      return;
    }

    const analyze = async () => {
      try {
        const data = await apiFetch<AnalyzeResponse>("/api/v1/workflows/analyze", {
          token,
          method: "POST",
          body: JSON.stringify({ projectId, organizationId, intent }),
        });
        setAnalysis(data);

        // If no clarification needed, start workflow immediately
        if (!data.needsClarification) {
          await startWorkflow(true);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to analyze intent");
      } finally {
        setLoading(false);
      }
    };

    analyze();
  }, [token, projectId, organizationId, intent]);

  const handleAnswerChange = (
    questionId: string,
    optionId: string | null,
    customValue?: string
  ) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: { optionId, customValue },
    }));
  };

  const startWorkflow = async (skipped: boolean = false) => {
    if (!token || !projectId || !organizationId || !intent) return;

    setSubmitting(true);
    setError(null);

    try {
      const answersArray = Object.entries(answers).map(([questionId, answer]) => ({
        questionId,
        selectedOptionId: answer.optionId,
        customValue: answer.customValue,
      }));

      const workflow = await apiFetch<{ id: string }>(
        "/api/v1/workflows/start-with-context",
        {
          token,
          method: "POST",
          body: JSON.stringify({
            projectId,
            organizationId,
            intent,
            answers: skipped ? [] : answersArray,
            skipped,
            qualityMode,
            ...(attachmentIds.length > 0 && { attachmentIds }),
          }),
        }
      );

      router.push(`/workflows/${workflow.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start workflow");
      setSubmitting(false);
    }
  };

  // Loading state
  if (loading) {
    return (
      <ProjectLayout showBackButton={false}>
        <div className="h-[calc(100vh-64px)] flex items-center justify-center">
          <div className="text-center">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] flex items-center justify-center mx-auto mb-6">
              <svg className="w-10 h-10 text-white animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
              Analyzing your project...
            </h2>
            <p className="text-[var(--text-secondary)]">
              Our AI is understanding your requirements
            </p>
          </div>
        </div>
      </ProjectLayout>
    );
  }

  // Error state
  if (error && !analysis) {
    return (
      <ProjectLayout>
        <div className="h-[calc(100vh-64px)] flex items-center justify-center">
          <div className="text-center max-w-md">
            <div className="w-16 h-16 rounded-2xl bg-[var(--accent-error)]/10 flex items-center justify-center mx-auto mb-6">
              <svg className="w-8 h-8 text-[var(--accent-error)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
              Something went wrong
            </h2>
            <p className="text-[var(--text-secondary)] mb-6">{error}</p>
            <Button variant="primary" onClick={() => router.push("/new")}>
              Start Over
            </Button>
          </div>
        </div>
      </ProjectLayout>
    );
  }

  const questions = analysis?.questions || [];
  const progress = questions.length > 0
    ? ((Object.keys(answers).length / questions.length) * 100)
    : 100;

  return (
    <ProjectLayout showBackButton backHref="/new">
      <SplitLayout
        left={
          <div className="p-8 max-w-2xl mx-auto">
            {/* Header */}
            <div className="mb-8">
              <h1 className="text-2xl font-semibold text-[var(--text-primary)]">
                A few quick questions
              </h1>
              <p className="text-[var(--text-secondary)] mt-2">
                Help us understand your project better. You can skip if you prefer to proceed with defaults.
              </p>
            </div>

            {/* Attached Files Indicator */}
            {attachmentIds.length > 0 && (
              <div className="mb-6 flex items-center gap-2 p-3 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
                <svg className="w-4 h-4 text-[var(--accent-primary)] flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                </svg>
                <span className="text-sm text-[var(--text-secondary)]">
                  {attachmentIds.length} file{attachmentIds.length > 1 ? "s" : ""} attached — will be analyzed during processing
                </span>
              </div>
            )}

            {/* Progress Indicator */}
            {questions.length > 0 && (
              <div className="mb-8">
                <div className="flex items-center justify-between text-sm text-[var(--text-tertiary)] mb-2">
                  <span>
                    {Object.keys(answers).length} of {questions.length} answered
                  </span>
                  <span>{Math.round(progress)}% complete</span>
                </div>
                <div className="h-2 bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] transition-all duration-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Questions */}
            {questions.length > 0 ? (
              <div className="space-y-6">
                {questions.map((question, index) => (
                  <QuestionCard
                    key={question.id}
                    question={question}
                    answer={answers[question.id]}
                    onChange={(optionId, customValue) =>
                      handleAnswerChange(question.id, optionId, customValue)
                    }
                    isActive={index === currentQuestionIndex}
                    onFocus={() => setCurrentQuestionIndex(index)}
                    questionNumber={index + 1}
                    totalQuestions={questions.length}
                  />
                ))}
              </div>
            ) : (
              <div className="text-center py-12">
                <div className="w-16 h-16 rounded-2xl bg-[var(--accent-success)]/10 flex items-center justify-center mx-auto mb-4">
                  <svg className="w-8 h-8 text-[var(--accent-success)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-2">
                  Your request is clear!
                </h3>
                <p className="text-[var(--text-secondary)]">
                  We have a good understanding of what you need. Ready to start?
                </p>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div className="mt-6 p-4 rounded-xl bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
                <p className="text-sm text-[var(--accent-error)]">{error}</p>
              </div>
            )}

            {/* Quality Mode Toggle */}
            <div className="mt-8 p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
              <div className="flex items-start gap-4">
                <button
                  type="button"
                  onClick={() => setQualityMode(!qualityMode)}
                  className={`relative flex-shrink-0 inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] focus:ring-offset-2 focus:ring-offset-[var(--bg-primary)] ${
                    qualityMode
                      ? "bg-[var(--accent-primary)]"
                      : "bg-[var(--bg-tertiary)]"
                  }`}
                  role="switch"
                  aria-checked={qualityMode}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                      qualityMode ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-[var(--text-primary)]">
                      Quality Mode
                    </span>
                    {qualityMode && (
                      <span className="px-2 py-0.5 text-xs font-medium bg-[var(--accent-primary)]/10 text-[var(--accent-primary)] rounded-full">
                        Enabled
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    Use more AI agents and brainstorming rounds for more thorough results.
                    {qualityMode && (
                      <span className="text-[var(--accent-warning)]">
                        {" "}This will use significantly more tokens.
                      </span>
                    )}
                  </p>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between mt-6 pt-6 border-t border-[var(--border-subtle)]">
              <Button
                variant="ghost"
                onClick={() => startWorkflow(true)}
                disabled={submitting}
              >
                {questions.length > 0 ? "Skip and use defaults" : "Go back"}
              </Button>
              <Button
                variant="primary"
                shimmer
                onClick={() => startWorkflow(false)}
                loading={submitting}
              >
                {submitting ? "Starting..." : "Start Building"}
                {!submitting && (
                  <svg
                    className="w-5 h-5 ml-2"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M13 7l5 5m0 0l-5 5m5-5H6"
                    />
                  </svg>
                )}
              </Button>
            </div>
          </div>
        }
        right={
          <PreviewPanel
            classification={analysis?.classification}
            preview={analysis?.preview}
            confidence={analysis?.confidence}
            isLoading={loading}
          />
        }
      />
    </ProjectLayout>
  );
}

export default function ClarifyPage() {
  return (
    <Suspense fallback={
      <ProjectLayout showBackButton={false}>
        <div className="h-[calc(100vh-64px)] flex items-center justify-center">
          <div className="text-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] animate-pulse mx-auto mb-4" />
            <p className="text-[var(--text-secondary)]">Loading...</p>
          </div>
        </div>
      </ProjectLayout>
    }>
      <ClarifyPageContent />
    </Suspense>
  );
}
