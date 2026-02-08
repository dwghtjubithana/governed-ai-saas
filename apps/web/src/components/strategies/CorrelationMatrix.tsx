"use client";

import { Card, CardContent } from "@/components/ui/Card";

interface CorrelationMatrixProps {
  pairs: string[];
  matrix: number[][];
}

function getCorrelationColor(value: number): string {
  const abs = Math.abs(value);
  if (abs > 0.8) return value > 0 ? "bg-red-500/30 text-red-300" : "bg-blue-500/30 text-blue-300";
  if (abs > 0.6) return value > 0 ? "bg-red-500/20 text-red-200" : "bg-blue-500/20 text-blue-200";
  if (abs > 0.4) return value > 0 ? "bg-orange-500/15 text-orange-200" : "bg-cyan-500/15 text-cyan-200";
  if (abs > 0.2) return "bg-[var(--bg-tertiary)] text-[var(--text-secondary)]";
  return "bg-[var(--bg-secondary)] text-[var(--text-tertiary)]";
}

export function CorrelationMatrix({ pairs, matrix }: CorrelationMatrixProps) {
  if (pairs.length === 0 || matrix.length === 0) {
    return (
      <Card padding="lg">
        <p className="text-sm text-[var(--text-tertiary)]">No correlation data available.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <Card>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="text-xs">
              <thead>
                <tr>
                  <th className="px-2 py-1.5 text-left text-[var(--text-tertiary)] font-medium" />
                  {pairs.map((pair) => (
                    <th key={pair} className="px-2 py-1.5 text-center text-[var(--text-tertiary)] font-medium min-w-[60px]">
                      {pair}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pairs.map((rowPair, i) => (
                  <tr key={rowPair}>
                    <td className="px-2 py-1.5 font-medium text-[var(--text-secondary)] whitespace-nowrap">
                      {rowPair}
                    </td>
                    {matrix[i].map((val, j) => (
                      <td key={j} className="px-1 py-1">
                        <div className={`px-2 py-1.5 rounded text-center tabular-nums font-mono text-[11px] ${
                          i === j ? "bg-[var(--accent-primary)]/20 text-[var(--accent-primary)] font-semibold" : getCorrelationColor(val)
                        }`}>
                          {val.toFixed(2)}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[10px] text-[var(--text-tertiary)]">
        <span>Correlation strength:</span>
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded bg-red-500/30" />
          <span>Strong positive (&gt;0.8)</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded bg-blue-500/30" />
          <span>Strong negative (&lt;-0.8)</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded bg-orange-500/15" />
          <span>Moderate</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded bg-[var(--bg-secondary)]" />
          <span>Weak</span>
        </div>
      </div>

      {/* Dangerous correlations */}
      {(() => {
        const dangerous: { pairA: string; pairB: string; corr: number }[] = [];
        for (let i = 0; i < pairs.length; i++) {
          for (let j = i + 1; j < pairs.length; j++) {
            if (Math.abs(matrix[i][j]) > 0.8) {
              dangerous.push({ pairA: pairs[i], pairB: pairs[j], corr: matrix[i][j] });
            }
          }
        }
        if (dangerous.length === 0) return null;
        return (
          <Card>
            <CardContent>
              <p className="text-xs font-medium text-[var(--accent-warning)] mb-2">
                High Correlation Warning
              </p>
              <div className="space-y-1">
                {dangerous.map((d, i) => (
                  <p key={i} className="text-xs text-[var(--text-secondary)]">
                    <span className="font-medium">{d.pairA}</span> and{" "}
                    <span className="font-medium">{d.pairB}</span>: {d.corr.toFixed(2)}
                    {d.corr > 0
                      ? " — trading both increases concentration risk"
                      : " — natural hedge, but watch for inversions"}
                  </p>
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })()}
    </div>
  );
}
