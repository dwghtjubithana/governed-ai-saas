"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input, Textarea } from "@/components/ui/Input";
import { ConfirmModal, Modal } from "@/components/ui/Modal";
import type { Strategy, StrategyVersion } from "@/lib/strategy-api";
import {
  promoteVersion,
  cloneVersion,
  rollbackVersion,
} from "@/lib/strategy-api";

interface VersionListProps {
  strategy: Strategy;
  token: string;
  onReload: () => Promise<void>;
  onLogRun: (version: StrategyVersion) => void;
}

export function VersionList({ strategy, token, onReload, onLogRun }: VersionListProps) {
  const [promoteTarget, setPromoteTarget] = useState<StrategyVersion | null>(null);
  const [promoting, setPromoting] = useState(false);
  const [rollbackTarget, setRollbackTarget] = useState<StrategyVersion | null>(null);

  const [showClone, setShowClone] = useState(false);
  const [cloneSource, setCloneSource] = useState<StrategyVersion | null>(null);
  const [cloneLabel, setCloneLabel] = useState("");
  const [cloneSummary, setCloneSummary] = useState("");
  const [cloning, setCloning] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [justPromoted, setJustPromoted] = useState(false);

  const versions = strategy.versions ?? [];

  const handlePromote = async () => {
    if (!promoteTarget) return;
    setPromoting(true);
    setError(null);
    try {
      await promoteVersion(strategy.id, promoteTarget.id);
      await onReload();
      setPromoteTarget(null);
      setJustPromoted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to promote version");
    } finally {
      setPromoting(false);
    }
  };

  const handleRollback = async () => {
    if (!rollbackTarget) return;
    setPromoting(true);
    setError(null);
    try {
      await rollbackVersion(strategy.id, rollbackTarget.id);
      await onReload();
      setRollbackTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rollback version");
    } finally {
      setPromoting(false);
    }
  };

  const handleClone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloneSource) return;
    setCloning(true);
    setError(null);
    try {
      await cloneVersion(strategy.id, cloneSource.id, {
        label: cloneLabel || undefined,
        summary: cloneSummary || undefined,
      });
      await onReload();
      setShowClone(false);
      setCloneSource(null);
      setCloneLabel("");
      setCloneSummary("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clone version");
    } finally {
      setCloning(false);
    }
  };

  return (
    <>
      {error && (
        <div className="mb-4 p-3 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {justPromoted && (
        <div className="mb-4 p-3 rounded-lg bg-[var(--accent-success)]/5 border border-[var(--accent-success)]/20 flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[var(--accent-success)]">Version promoted!</p>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              This version is now active. Next step: deploy it in paper mode to validate performance with live market data before going live.
            </p>
          </div>
          <button
            onClick={() => setJustPromoted(false)}
            className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] flex-shrink-0 mt-0.5"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {versions.length === 0 ? (
        <div className="py-6 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">No versions yet</p>
          <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-md mx-auto">
            Every strategy starts with version 1 (created automatically). Clone it to create v2 with tweaked parameters, then test both to find the winner.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {versions.map((version) => (
            <div
              key={version.id}
              className="rounded-lg border border-[var(--border-subtle)] p-4 bg-[var(--bg-tertiary)] hover:border-[var(--border-default)] transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {version.label || `v${version.version}`}
                    </p>
                    <Badge variant="default" size="sm">v{version.version}</Badge>
                    {version.isPromoted && (
                      <Badge variant="success" size="sm">Active</Badge>
                    )}
                  </div>
                  {version.summary && (
                    <p className="text-xs text-[var(--text-secondary)] mt-1 line-clamp-2">
                      {version.summary}
                    </p>
                  )}
                  <div className="flex items-center gap-3 mt-2 text-xs text-[var(--text-tertiary)]">
                    <span>{new Date(version.createdAt).toLocaleString()}</span>
                    {version.promotedAt && (
                      <span>Promoted {new Date(version.promotedAt).toLocaleDateString()}</span>
                    )}
                    {version.config && Object.keys(version.config).length > 0 && (
                      <span>{Object.keys(version.config).length} config keys</span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 flex-shrink-0">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setCloneSource(version);
                      setCloneLabel("");
                      setCloneSummary("");
                      setShowClone(true);
                    }}
                  >
                    Clone
                  </Button>
                  {!version.isPromoted && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => setPromoteTarget(version)}
                    >
                      Promote
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onLogRun(version)}
                  >
                    Log Run
                  </Button>
                  {!version.isPromoted && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setRollbackTarget(version)}
                    >
                      Rollback
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Promote Confirm */}
      <ConfirmModal
        isOpen={!!promoteTarget}
        onClose={() => setPromoteTarget(null)}
        onConfirm={handlePromote}
        title="Promote version"
        message={
          promoteTarget ? (
            <span>
              Promote <strong>{promoteTarget.label || `v${promoteTarget.version}`}</strong> as the active version?
            </span>
          ) : ""
        }
        confirmLabel="Promote"
        loading={promoting}
      />

      {/* Clone Modal */}
      <Modal
        isOpen={showClone}
        onClose={() => setShowClone(false)}
        title="Clone version"
        description={
          cloneSource
            ? `Create a new version based on ${cloneSource.label || `v${cloneSource.version}`}. The new version inherits all config — tweak parameters, then backtest to compare.`
            : ""
        }
      >
        <form onSubmit={handleClone} className="space-y-4">
          <Input
            label="Label"
            value={cloneLabel}
            onChange={(e) => setCloneLabel(e.target.value)}
            placeholder="v1.2"
          />
          <Textarea
            label="Summary"
            value={cloneSummary}
            onChange={(e) => setCloneSummary(e.target.value)}
            placeholder="Describe what changed in this variant"
          />
          <div className="flex justify-end gap-3">
            <Button variant="ghost" type="button" onClick={() => setShowClone(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={cloning}>
              Create Variant
            </Button>
          </div>
        </form>
      </Modal>

      {/* Rollback Confirm */}
      <ConfirmModal
        isOpen={!!rollbackTarget}
        onClose={() => setRollbackTarget(null)}
        onConfirm={handleRollback}
        title="Rollback to version"
        message={
          rollbackTarget ? (
            <span>
              Roll back to <strong>{rollbackTarget.label || `v${rollbackTarget.version}`}</strong>?
            </span>
          ) : ""
        }
        confirmLabel="Rollback"
        variant="warning"
        loading={promoting}
      />
    </>
  );
}
