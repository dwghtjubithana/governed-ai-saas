"use client";

interface WeightSegment {
  label: string;
  weight: number;
  isActive: boolean;
}

interface WeightChartProps {
  segments: WeightSegment[];
}

const COLORS = [
  "bg-blue-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-purple-500",
  "bg-rose-500",
  "bg-cyan-500",
  "bg-orange-500",
  "bg-indigo-500",
];

export function WeightChart({ segments }: WeightChartProps) {
  const totalWeight = segments.reduce((sum, s) => sum + s.weight, 0);

  if (segments.length === 0 || totalWeight === 0) {
    return (
      <div className="h-6 rounded-full bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]" />
    );
  }

  return (
    <div className="space-y-2">
      {/* Bar */}
      <div className="h-6 rounded-full overflow-hidden flex bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
        {segments.map((segment, i) => {
          const pct = (segment.weight / totalWeight) * 100;
          return (
            <div
              key={i}
              className={`h-full transition-all ${COLORS[i % COLORS.length]} ${
                !segment.isActive ? "opacity-30" : ""
              }`}
              style={{ width: `${pct}%`, minWidth: pct > 0 ? "4px" : "0" }}
              title={`${segment.label}: ${segment.weight} (${pct.toFixed(1)}%)`}
            />
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {segments.map((segment, i) => {
          const pct = (segment.weight / totalWeight) * 100;
          return (
            <div key={i} className="flex items-center gap-1.5 text-xs">
              <div
                className={`w-2.5 h-2.5 rounded-sm ${COLORS[i % COLORS.length]} ${
                  !segment.isActive ? "opacity-30" : ""
                }`}
              />
              <span className={`${segment.isActive ? "text-[var(--text-secondary)]" : "text-[var(--text-tertiary)] line-through"}`}>
                {segment.label}
              </span>
              <span className="text-[var(--text-tertiary)]">{pct.toFixed(0)}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
