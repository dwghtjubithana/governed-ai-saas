"use client";

import React, { useState } from "react";
import { RatingStars } from "./RatingStars";

const CATEGORIES = [
  { value: "general", label: "General" },
  { value: "quality", label: "Code Quality" },
  { value: "speed", label: "Speed" },
  { value: "accuracy", label: "Accuracy" },
  { value: "relevance", label: "Relevance" },
  { value: "documentation", label: "Documentation" },
  { value: "code_quality", label: "Code Quality" },
];

interface FeedbackModalProps {
  workflowId: string;
  onClose: () => void;
  onSubmit: (feedback: {
    rating: number;
    category: string;
    comment?: string;
  }) => Promise<void>;
}

export function FeedbackModal({ workflowId: _workflowId, onClose, onSubmit }: FeedbackModalProps) {
  // workflowId is passed for potential future use (e.g., analytics)
  void _workflowId;
  const [rating, setRating] = useState(0);
  const [category, setCategory] = useState("general");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating === 0) {
      setError("Please select a rating");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await onSubmit({ rating, category, comment: comment || undefined });
      setSuccess(true);
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit feedback");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-md rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-default)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)]">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            Rate This Output
          </h2>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] transition-colors"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Success State */}
        {success ? (
          <div className="p-8 text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-[var(--accent-success)]/10 flex items-center justify-center">
              <svg className="w-8 h-8 text-[var(--accent-success)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-[var(--text-primary)]">
              Thank you for your feedback!
            </h3>
            <p className="text-sm text-[var(--text-secondary)] mt-2">
              Your feedback helps us improve our AI agents.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            {/* Content */}
            <div className="px-6 py-6 space-y-6">
              {/* Rating */}
              <div>
                <label className="block text-sm font-medium text-[var(--text-primary)] mb-3">
                  How would you rate this output?
                </label>
                <div className="flex justify-center">
                  <RatingStars value={rating} onChange={setRating} size="lg" />
                </div>
                {rating > 0 && (
                  <p className="text-center text-sm text-[var(--text-secondary)] mt-2">
                    {rating === 1 && "Poor"}
                    {rating === 2 && "Below Average"}
                    {rating === 3 && "Average"}
                    {rating === 4 && "Good"}
                    {rating === 5 && "Excellent"}
                  </p>
                )}
              </div>

              {/* Category */}
              <div>
                <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                  What aspect are you rating?
                </label>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat.value}
                      type="button"
                      onClick={() => setCategory(cat.value)}
                      className={`px-3 py-1.5 rounded-lg text-sm transition-all ${
                        category === cat.value
                          ? "bg-[var(--accent-primary)] text-white"
                          : "bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]/80"
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Comment */}
              <div>
                <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                  Additional comments (optional)
                </label>
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Share your thoughts..."
                  rows={3}
                  className="w-full px-4 py-3 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-default)] text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] resize-none"
                />
              </div>

              {/* Error */}
              {error && (
                <div className="p-3 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20 text-sm text-[var(--accent-error)]">
                  {error}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || rating === 0}
                className="px-6 py-2 rounded-lg bg-[var(--accent-primary)] text-white font-medium hover:bg-[var(--accent-primary)]/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                {submitting ? "Submitting..." : "Submit Feedback"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
