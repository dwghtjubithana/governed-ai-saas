"use client";

import type { ConnectorInfo } from "@/lib/live-trading-api";

interface ConnectorComparisonCardProps {
  connectors: ConnectorInfo[];
  selectedType: string | null;
  onSelect: (type: string) => void;
}

export function ConnectorComparisonCard({
  connectors,
  selectedType,
  onSelect,
}: ConnectorComparisonCardProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {connectors.map((connector) => {
        const isSelected = selectedType === connector.type;
        return (
          <div
            key={connector.type}
            className={`rounded-lg border p-4 cursor-pointer transition-all ${
              isSelected
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/5"
                : "border-[var(--border-primary)] hover:border-[var(--border-secondary)]"
            }`}
            onClick={() => onSelect(connector.type)}
          >
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-semibold text-sm">{connector.name}</h3>
              {isSelected && (
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-primary)] bg-[var(--accent-primary)]/10 px-2 py-0.5 rounded">
                  Selected
                </span>
              )}
            </div>

            <p className="text-xs text-[var(--text-secondary)] mb-3">
              {connector.description}
            </p>

            {/* Features */}
            <div className="mb-3">
              <h4 className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-1">
                Features
              </h4>
              <ul className="space-y-0.5">
                {connector.features.map((feature, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-xs">
                    <span className="text-[var(--accent-success)] mt-0.5 shrink-0">
                      ✓
                    </span>
                    <span className="text-[var(--text-secondary)]">{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Limitations */}
            <div>
              <h4 className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-1">
                Limitations
              </h4>
              <ul className="space-y-0.5">
                {connector.limitations.map((limitation, i) => (
                  <li key={i} className="flex items-start gap-1.5 text-xs">
                    <span className="text-[var(--accent-warning)] mt-0.5 shrink-0">
                      !
                    </span>
                    <span className="text-[var(--text-tertiary)]">
                      {limitation}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        );
      })}
    </div>
  );
}
