"use client";

import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { createAlertConfig, CreateAlertConfigInput } from "@/lib/alerts-api";

const ALERT_TYPES = [
  { value: "drawdown_breach", label: "Drawdown Breach", description: "Alert when drawdown exceeds threshold %" },
  { value: "daily_loss", label: "Daily Loss Limit", description: "Alert when daily P&L falls below threshold" },
  { value: "win_streak", label: "Win Streak", description: "Alert when consecutive wins reach threshold" },
  { value: "risk_halt", label: "Risk Halt", description: "Alert when risk exposure exceeds threshold" },
  { value: "signal_fired", label: "Signal Fired", description: "Alert on every new trading signal" },
];

interface AlertConfigModalProps {
  deploymentId?: string;
  strategyId?: string;
  onClose: () => void;
  onCreated: () => void;
}

export function AlertConfigModal({
  deploymentId,
  strategyId,
  onClose,
  onCreated,
}: AlertConfigModalProps) {
  const { token } = useAuth();
  const [alertType, setAlertType] = useState("drawdown_breach");
  const [threshold, setThreshold] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const selectedType = ALERT_TYPES.find((t) => t.value === alertType);
  const needsThreshold = alertType !== "signal_fired";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;

    if (needsThreshold && !threshold) {
      setError("Threshold is required for this alert type");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const config: CreateAlertConfigInput = {
        deploymentId,
        strategyId,
        alertType,
        ...(needsThreshold && threshold ? { threshold: parseFloat(threshold) } : {}),
        channel: "in_app",
      };
      await createAlertConfig(config, token);
      onCreated();
      onClose();
    } catch (err) {
      setError("Failed to create alert config");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-[var(--bg-primary)] border border-[var(--border-default)] rounded-xl shadow-2xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-[var(--text-primary)]">
            Create Alert
          </h3>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-[var(--bg-secondary)] text-[var(--text-tertiary)]"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Alert Type
            </label>
            <select
              value={alertType}
              onChange={(e) => setAlertType(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            >
              {ALERT_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
            {selectedType && (
              <p className="mt-1 text-xs text-[var(--text-tertiary)]">
                {selectedType.description}
              </p>
            )}
          </div>

          {needsThreshold && (
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Threshold
              </label>
              <input
                type="number"
                step="any"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                placeholder={
                  alertType === "drawdown_breach"
                    ? "e.g. 15 (percent)"
                    : alertType === "daily_loss"
                    ? "e.g. 500 (currency)"
                    : alertType === "win_streak"
                    ? "e.g. 5 (consecutive wins)"
                    : "e.g. 10000 (exposure limit)"
                }
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
          )}

          {error && (
            <p className="text-xs text-[var(--accent-error)]">{error}</p>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 rounded-lg border border-[var(--border-subtle)] text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {saving ? "Creating..." : "Create Alert"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
