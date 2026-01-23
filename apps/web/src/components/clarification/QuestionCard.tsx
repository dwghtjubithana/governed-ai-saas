"use client";

import React, { useState } from "react";
import { Card } from "@/components/ui/Card";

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

interface QuestionAnswer {
  optionId: string | null;
  customValue?: string;
}

interface QuestionCardProps {
  question: ClarificationQuestion;
  answer?: QuestionAnswer;
  onChange: (optionId: string | null, customValue?: string) => void;
  isActive: boolean;
  onFocus: () => void;
  questionNumber: number;
  totalQuestions: number;
}

export function QuestionCard({
  question,
  answer,
  onChange,
  isActive,
  onFocus,
  questionNumber,
  totalQuestions,
}: QuestionCardProps) {
  const [showOtherInput, setShowOtherInput] = useState(
    answer?.optionId === null && answer?.customValue !== undefined
  );
  const selectedOptionId = answer?.optionId;

  const handleOptionClick = (option: QuestionOption) => {
    if (option.isOther) {
      setShowOtherInput(true);
      onChange(null, answer?.customValue || "");
    } else {
      setShowOtherInput(false);
      onChange(option.id, undefined);
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case "scope":
        return (
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
          </svg>
        );
      case "technology":
        return (
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
          </svg>
        );
      case "audience":
        return (
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
          </svg>
        );
      case "timeline":
        return (
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        );
      case "budget":
        return (
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        );
      default:
        return (
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        );
    }
  };

  return (
    <Card
      padding="lg"
      className={`transition-all duration-200 cursor-pointer ${
        isActive
          ? "ring-2 ring-[var(--accent-primary)] shadow-lg shadow-[var(--accent-primary)]/10"
          : "hover:border-[var(--border-hover)]"
      }`}
      onClick={onFocus}
    >
      {/* Question Header */}
      <div className="flex items-start gap-3 mb-4">
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
          isActive ? "bg-[var(--accent-primary)]" : "bg-[var(--bg-tertiary)]"
        }`}>
          <span className={`text-sm font-semibold ${isActive ? "text-white" : "text-[var(--text-secondary)]"}`}>
            {questionNumber}
          </span>
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-medium text-[var(--text-primary)]">
            {question.question}
          </h3>
          <div className="flex items-center gap-2 mt-1">
            <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${
              isActive
                ? "bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                : "bg-[var(--bg-tertiary)] text-[var(--text-tertiary)]"
            }`}>
              {getCategoryIcon(question.category)}
              {question.category}
            </span>
            {question.isRequired && (
              <span className="text-xs text-[var(--accent-error)]">Required</span>
            )}
          </div>
        </div>
      </div>

      {/* Context */}
      <p className="text-sm text-[var(--text-tertiary)] mb-6 pl-11">
        {question.context}
      </p>

      {/* Options Grid */}
      <div className="grid gap-3 pl-11">
        {question.options.map((option) => {
          const isSelected = option.isOther
            ? showOtherInput
            : selectedOptionId === option.id;

          return (
            <button
              key={option.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleOptionClick(option);
              }}
              className={`w-full text-left p-4 rounded-xl border transition-all ${
                isSelected
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/5"
                  : "border-[var(--border-default)] hover:border-[var(--border-hover)] hover:bg-[var(--bg-tertiary)]"
              }`}
            >
              <div className="flex items-start gap-3">
                {/* Radio Circle */}
                <div
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5 ${
                    isSelected
                      ? "border-[var(--accent-primary)]"
                      : "border-[var(--border-default)]"
                  }`}
                >
                  {isSelected && (
                    <div className="w-2.5 h-2.5 rounded-full bg-[var(--accent-primary)]" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <span className="font-medium text-[var(--text-primary)]">
                    {option.label}
                  </span>
                  {option.description && (
                    <p className="text-sm text-[var(--text-secondary)] mt-0.5">
                      {option.description}
                    </p>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom Input for "Other" */}
      {showOtherInput && (
        <div className="mt-4 pl-11">
          <input
            type="text"
            placeholder="Please specify..."
            value={answer?.customValue || ""}
            onChange={(e) => onChange(null, e.target.value)}
            onClick={(e) => e.stopPropagation()}
            autoFocus
            className="w-full px-4 py-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]/20 transition-all"
          />
        </div>
      )}
    </Card>
  );
}
