"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import type { Strategy } from "@/lib/strategy-api";
import { setPromotionPolicy, evaluateStrategy } from "@/lib/strategy-api";

interface PromotionEngineProps {
  strategy: Strategy;
  token: string;
  onReload: () => Promise<void>;
}

export function PromotionEngine({ strategy, token, onReload }: PromotionEngineProps) {
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [policyFields, setPolicyFields] = useState({
    minSampleSize: "30",
    minWinRate: "0.52",
    maxDrawdown: "0.2",
    minRoi: "0.01",
  });
  const [policySaving, setPolicySaving] = useState(false);
  const [autoPromoting, setAutoPromoting] = useState(false);
  const [autoPromoteResult, setAutoPromoteResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!policyModalOpen) return;
    const policy = strategy.promotionPolicy as Record<string, unknown> | null;
    if (policy) {
      setPolicyFields({
        minSampleSize: String(policy.minSampleSize ?? "30"),
        minWinRate: String(policy.minWinRate ?? "0.52"),
        maxDrawdown: String(policy.maxDrawdown ?? "0.2"),
        minRoi: String(policy.minRoi ?? "0.01"),
      });
    } else {
      setPolicyFields({
        minSampleSize: "30",
        minWinRate: "0.52",
        maxDrawdown: "0.2",
        minRoi: "0.01",
      });
    }
  }, [policyModalOpen, strategy.promotionPolicy]);

  const savePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setPolicySaving(true);
    setError(null);

    const payload = {
      minSampleSize: Number(policyFields.minSampleSize),
      minWinRate: Number(policyFields.minWinRate),
      maxDrawdown: Number(policyFields.maxDrawdown),
      minRoi: Number(policyFields.minRoi),
    };
    if (
      !Number.isFinite(payload.minSampleSize) ||
      !Number.isFinite(payload.minWinRate) ||
      !Number.isFinite(payload.maxDrawdown) ||
      !Number.isFinite(payload.minRoi)
    ) {
      setError("All policy values must be valid numbers.");
      setPolicySaving(false);
      return;
    }

    try {
      await setPromotionPolicy(strategy.id, payload);
      setPolicyModalOpen(false);
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update policy");
    } finally {
      setPolicySaving(false);
    }
  };

  const autoPromote = async () => {
    setAutoPromoting(true);
    setAutoPromoteResult(null);
    setError(null);
    try {
      const result = await evaluateStrategy(strategy.id) as unknown as {
        promoted: boolean;
        version?: number;
        reason?: string;
      };
      await onReload();
      if (result.promoted) {
        setAutoPromoteResult(`Promoted version v${result.version}`);
      } else {
        setAutoPromoteResult(result.reason || "No version met the policy.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to auto-promote");
    } finally {
      setAutoPromoting(false);
    }
  };

  const currentPolicy = strategy.promotionPolicy;

  return (
    <>
      {error && (
        <div className="mb-4 p-3 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {/* Current Policy Display */}
      <div className="rounded-lg border border-[var(--border-subtle)] p-4 bg-[var(--bg-tertiary)] mb-6">
        <div className="flex items-center justify-between gap-4 mb-3">
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">Promotion Policy</p>
            <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
              Define thresholds for automatic version promotion
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setPolicyModalOpen(true)}>
            Edit Policy
          </Button>
        </div>

        {currentPolicy && Object.keys(currentPolicy).length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(currentPolicy).map(([key, value]) => (
              <div key={key} className="rounded-md bg-[var(--bg-secondary)] p-2.5">
                <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider">{key}</p>
                <p className="text-sm font-medium text-[var(--text-primary)] mt-0.5">
                  {typeof value === "number" ? value : String(value)}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div>
            <p className="text-xs text-[var(--text-secondary)]">No policy configured yet.</p>
            <p className="text-xs text-[var(--text-tertiary)] mt-1">
              A promotion policy defines minimum performance thresholds (win rate, max drawdown, ROI) a version must meet before automatic promotion. Set one to let the system evaluate versions for you.
            </p>
          </div>
        )}
      </div>

      {/* Auto-Promote Action */}
      <div className="rounded-lg border border-[var(--border-subtle)] p-4 bg-[var(--bg-tertiary)]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">Auto-Promote</p>
            <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
              Evaluate all versions against the current policy and promote the best qualifying one
            </p>
          </div>
          <Button
            variant="primary"
            onClick={autoPromote}
            loading={autoPromoting}
            disabled={!currentPolicy || Object.keys(currentPolicy).length === 0}
          >
            Evaluate & Promote
          </Button>
        </div>
        {autoPromoteResult && (
          <div className="mt-3 p-2 rounded-md bg-[var(--bg-secondary)]">
            <p className="text-xs text-[var(--text-secondary)]">{autoPromoteResult}</p>
          </div>
        )}
      </div>

      {/* Policy Edit Modal */}
      <Modal
        isOpen={policyModalOpen}
        onClose={() => setPolicyModalOpen(false)}
        title="Promotion Policy"
        description="Define thresholds used for auto-promotion."
      >
        <form onSubmit={savePolicy} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Min Sample Size"
              type="number"
              min={1}
              value={policyFields.minSampleSize}
              onChange={(e) =>
                setPolicyFields((prev) => ({ ...prev, minSampleSize: e.target.value }))
              }
            />
            <Input
              label="Min Win Rate"
              type="number"
              min={0}
              max={1}
              step={0.01}
              value={policyFields.minWinRate}
              onChange={(e) =>
                setPolicyFields((prev) => ({ ...prev, minWinRate: e.target.value }))
              }
            />
            <Input
              label="Max Drawdown"
              type="number"
              min={0}
              max={1}
              step={0.01}
              value={policyFields.maxDrawdown}
              onChange={(e) =>
                setPolicyFields((prev) => ({ ...prev, maxDrawdown: e.target.value }))
              }
            />
            <Input
              label="Min ROI"
              type="number"
              step={0.01}
              value={policyFields.minRoi}
              onChange={(e) =>
                setPolicyFields((prev) => ({ ...prev, minRoi: e.target.value }))
              }
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" type="button" onClick={() => setPolicyModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={policySaving}>
              Save Policy
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
