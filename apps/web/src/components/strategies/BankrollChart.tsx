"use client";

import type { BankrollPoint } from "@/lib/paper-betting-api";

interface BankrollChartProps {
  data: BankrollPoint[];
}

export function BankrollChart({ data }: BankrollChartProps) {
  if (data.length < 2) {
    return (
      <div className="rounded-lg border border-[var(--border-subtle)] p-4 bg-[var(--bg-tertiary)]">
        <p className="text-xs font-medium text-[var(--text-secondary)] mb-2 uppercase tracking-wider">
          Bankroll Curve
        </p>
        <div className="h-32 flex items-center justify-center">
          <p className="text-xs text-[var(--text-tertiary)]">
            Waiting for data points...
          </p>
        </div>
      </div>
    );
  }

  const width = 600;
  const height = 150;
  const padding = { top: 10, right: 10, bottom: 20, left: 50 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  const bankrollValues = data.map((d) => d.bankroll);
  const exposureValues = data.map((d) => d.exposure);
  const allValues = [...bankrollValues, 0];
  const minVal = Math.min(...allValues);
  const maxVal = Math.max(...allValues, ...exposureValues);
  const range = maxVal - minVal || 1;

  const scaleX = (i: number) =>
    padding.left + (i / (data.length - 1)) * chartWidth;
  const scaleY = (val: number) =>
    padding.top + chartHeight - ((val - minVal) / range) * chartHeight;

  // Bankroll line
  const bankrollPath = data
    .map((d, i) => `${i === 0 ? "M" : "L"}${scaleX(i)},${scaleY(d.bankroll)}`)
    .join(" ");

  // Exposure area fill
  const exposureAreaPath =
    `M${scaleX(0)},${scaleY(0)} ` +
    data.map((d, i) => `L${scaleX(i)},${scaleY(d.exposure)}`).join(" ") +
    ` L${scaleX(data.length - 1)},${scaleY(0)} Z`;

  // Peak bankroll reference
  const peakBankroll = Math.max(...bankrollValues);
  const peakY = scaleY(peakBankroll);

  // Initial bankroll reference
  const initialBankroll = data[0].bankroll;
  const refY = scaleY(initialBankroll);

  // Y-axis labels
  const yLabels = [minVal, (minVal + maxVal) / 2, maxVal];

  return (
    <div className="rounded-lg border border-[var(--border-subtle)] p-4 bg-[var(--bg-tertiary)]">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
          Bankroll Curve
        </p>
        <div className="flex items-center gap-3 text-[10px] text-[var(--text-tertiary)]">
          <span className="flex items-center gap-1">
            <span className="w-3 h-0.5 bg-[var(--accent-primary)] inline-block" />
            Bankroll
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-2 bg-[var(--accent-warning)] inline-block opacity-20 rounded-sm" />
            Exposure
          </span>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        preserveAspectRatio="none"
      >
        {/* Grid lines */}
        {yLabels.map((val) => (
          <g key={val}>
            <line
              x1={padding.left}
              y1={scaleY(val)}
              x2={width - padding.right}
              y2={scaleY(val)}
              stroke="var(--border-subtle)"
              strokeWidth={0.5}
              strokeDasharray="4 4"
            />
            <text
              x={padding.left - 4}
              y={scaleY(val) + 3}
              textAnchor="end"
              fill="var(--text-tertiary)"
              fontSize={8}
            >
              ${val.toFixed(0)}
            </text>
          </g>
        ))}

        {/* Initial bankroll reference */}
        <line
          x1={padding.left}
          y1={refY}
          x2={width - padding.right}
          y2={refY}
          stroke="var(--accent-warning)"
          strokeWidth={0.5}
          strokeDasharray="2 2"
          opacity={0.5}
        />

        {/* Peak bankroll reference */}
        <line
          x1={padding.left}
          y1={peakY}
          x2={width - padding.right}
          y2={peakY}
          stroke="var(--accent-success)"
          strokeWidth={0.5}
          strokeDasharray="2 2"
          opacity={0.3}
        />

        {/* Exposure area */}
        <path
          d={exposureAreaPath}
          fill="var(--accent-warning)"
          opacity={0.1}
        />

        {/* Bankroll line */}
        <path
          d={bankrollPath}
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth={1.5}
        />

        {/* Current value dot */}
        {data.length > 0 && (
          <circle
            cx={scaleX(data.length - 1)}
            cy={scaleY(data[data.length - 1].bankroll)}
            r={3}
            fill="var(--accent-primary)"
          />
        )}
      </svg>
    </div>
  );
}
