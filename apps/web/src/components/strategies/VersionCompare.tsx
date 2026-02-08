"use client";

import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Input";
import type { StrategyVersion } from "@/lib/strategy-api";

function KeyValueCard({ label, data }: { label?: string; data: Record<string, unknown> }) {
  const entries = Object.entries(data);
  return (
    <div>
      {label && (
        <p className="text-[10px] text-[var(--text-tertiary)] mb-1">{label}</p>
      )}
      <div className="bg-[var(--bg-tertiary)] rounded-lg border border-[var(--border-subtle)] overflow-hidden">
        {entries.length === 0 ? (
          <p className="p-3 text-xs text-[var(--text-tertiary)]">No data</p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {entries.map(([key, value]) => (
              <div key={key} className="flex items-center justify-between px-3 py-2">
                <span className="text-xs text-[var(--text-tertiary)]">{key}</span>
                <span className="text-xs font-medium text-[var(--text-primary)]">
                  {typeof value === "number" ? value.toLocaleString(undefined, { maximumFractionDigits: 4 }) : String(value ?? "—")}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface VersionCompareProps {
  versions: StrategyVersion[];
}

export function VersionCompare({ versions }: VersionCompareProps) {
  const [compareA, setCompareA] = useState<string>(versions[0]?.id ?? "");
  const [compareB, setCompareB] = useState<string>(versions[1]?.id ?? versions[0]?.id ?? "");

  const compareOptions = useMemo(
    () =>
      versions.map((v) => ({
        value: v.id,
        label: `${v.label || `v${v.version}`}${v.isPromoted ? " (active)" : ""}`,
      })),
    [versions],
  );

  const versionA = versions.find((v) => v.id === compareA) ?? null;
  const versionB = versions.find((v) => v.id === compareB) ?? null;

  if (versions.length < 2) {
    return (
      <p className="text-sm text-[var(--text-tertiary)] py-4">
        Need at least 2 versions to compare.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="Version A"
          value={compareA}
          onChange={(e) => setCompareA(e.target.value)}
          options={compareOptions}
        />
        <Select
          label="Version B"
          value={compareB}
          onChange={(e) => setCompareB(e.target.value)}
          options={compareOptions}
        />
      </div>

      {/* Config Comparison */}
      <div>
        <p className="text-xs font-medium text-[var(--text-secondary)] mb-2 uppercase tracking-wider">
          Config
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <KeyValueCard
            label={versionA?.label || `v${versionA?.version}`}
            data={versionA?.config ?? {}}
          />
          <KeyValueCard
            label={versionB?.label || `v${versionB?.version}`}
            data={versionB?.config ?? {}}
          />
        </div>
      </div>

      {/* Metrics Comparison */}
      <div>
        <p className="text-xs font-medium text-[var(--text-secondary)] mb-2 uppercase tracking-wider">
          Metrics
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <KeyValueCard
            label={versionA?.label || `v${versionA?.version}`}
            data={versionA?.metrics ?? {}}
          />
          <KeyValueCard
            label={versionB?.label || `v${versionB?.version}`}
            data={versionB?.metrics ?? {}}
          />
        </div>
      </div>
    </div>
  );
}
