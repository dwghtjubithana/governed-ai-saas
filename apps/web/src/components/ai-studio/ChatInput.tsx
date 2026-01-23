"use client";

import { useState, useRef, useEffect, KeyboardEvent } from "react";

interface ChatInputProps {
  onSend: (message: string) => void;
  placeholder?: string;
  disabled?: boolean;
}

export function ChatInput({
  onSend,
  placeholder = "Send instruction to AI...",
  disabled = false,
}: ChatInputProps) {
  const [message, setMessage] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(
        textareaRef.current.scrollHeight,
        120
      )}px`;
    }
  }, [message]);

  const handleSend = () => {
    const trimmed = message.trim();
    if (!trimmed || disabled) return;

    onSend(trimmed);
    setMessage("");

    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Send on Enter (without Shift)
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div
      className={`
        p-3 transition-colors
        ${isFocused ? "bg-[var(--bg-tertiary)]" : "bg-[var(--bg-secondary)]"}
      `}
    >
      <div
        className={`
          flex items-end gap-2 rounded-xl border transition-colors
          ${
            isFocused
              ? "border-[var(--accent-primary)] bg-[var(--bg-primary)]"
              : "border-[var(--border-subtle)] bg-[var(--bg-primary)]"
          }
        `}
      >
        {/* Input */}
        <textarea
          ref={textareaRef}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          placeholder={placeholder}
          disabled={disabled}
          rows={1}
          className={`
            flex-1 px-3 py-2.5 text-sm bg-transparent resize-none outline-none
            placeholder:text-[var(--text-tertiary)]
            text-[var(--text-primary)]
            disabled:opacity-50 disabled:cursor-not-allowed
          `}
        />

        {/* Send Button */}
        <button
          onClick={handleSend}
          disabled={disabled || !message.trim()}
          className={`
            p-2.5 rounded-lg transition-colors mr-1 mb-1
            ${
              message.trim() && !disabled
                ? "bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-primary)]/90"
                : "bg-[var(--bg-tertiary)] text-[var(--text-tertiary)]"
            }
            disabled:cursor-not-allowed
          `}
          title="Send message (Enter)"
        >
          <svg
            className="w-4 h-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
            />
          </svg>
        </button>
      </div>

      {/* Helper text */}
      <p className="mt-1.5 text-[10px] text-[var(--text-tertiary)] text-center">
        Press Enter to send, Shift+Enter for new line
      </p>
    </div>
  );
}
