"use client";

import type { LiveEquityPoint } from "@/lib/live-trading-api";

interface LiveEquityChartProps {
  data: LiveEquityPoint[];
}

export function LiveEquityChart({ data }: LiveEquityChartProps) {
  if (data.length < 2) {
    return (
      <div className="rounded-lg border border-[var(--border-subtle)] p-4 bg-[var(--bg-tertiary)]">
        <p className="text-xs font-medium text-[var(--text-secondary)] mb-2 uppercase tracking-wider">
          Equity Curve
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
  const height = 180;
  const padding = { top: 10, right: 10, bottom: 20, left: 50 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  const equityValues = data.map((d) => d.equity);
  const balanceValues = data.map((d) => d.balance);
  const allValues = [...equityValues, ...balanceValues];
  const minVal = Math.min(...allValues);
  const maxVal = Math.max(...allValues);
  const range = maxVal - minVal || 1;

  const scaleX = (i: number) =>
    padding.left + (i / (data.length - 1)) * chartWidth;
  const scaleY = (val: number) =>
    padding.top + chartHeight - ((val - minVal) / range) * chartHeight;

  const equityPath = data
    .map((d, i) => `${i === 0 ? "M" : "L"}${scaleX(i)},${scaleY(d.equity)}`)
    .join(" ");

  const balancePath = data
    .map((d, i) => `${i === 0 ? "M" : "L"}${scaleX(i)},${scaleY(d.balance)}`)
    .join(" ");

  // Drawdown fill area (between peak equity and actual equity)
  const peakEquities: number[] = [];
  let peak = 0;
  for (const d of data) {
    peak = Math.max(peak, d.equity);
    peakEquities.push(peak);
  }

  const drawdownFillPath =
    data
      .map(
        (d, i) =>
          `${i === 0 ? "M" : "L"}${scaleX(i)},${scaleY(peakEquities[i])}`,
      )
      .join(" ") +
    " " +
    data
      .slice()
      .reverse()
      .map(
        (d, i) =>
          `L${scaleX(data.length - 1 - i)},${scaleY(d.equity)}`,
      )
      .join(" ") +
    " Z";

  // Initial balance reference line
  const initialBalance = data[0].balance;
  const refY = scaleY(initialBalance);

  // Y-axis labels
  const yLabels = [minVal, (minVal + maxVal) / 2, maxVal];

  return (
    <div className="rounded-lg border border-[var(--border-subtle)] p-4 bg-[var(--bg-tertiary)]">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
          Equity Curve
        </p>
        <div className="flex items-center gap-3 text-[10px] text-[var(--text-tertiary)]">
          <span className="flex items-center gap-1">
            <span className="w-3 h-0.5 bg-[var(--accent-primary)] inline-block" />
            Equity
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-0.5 bg-[var(--text-tertiary)] inline-block opacity-50" />
            Balance
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-1.5 bg-[var(--accent-error)] inline-block opacity-20 rounded-sm" />
            Drawdown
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

        {/* Initial balance reference */}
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

        {/* Drawdown fill */}
        <path d={drawdownFillPath} fill="var(--accent-error)" opacity={0.08} />

        {/* Balance line */}
        <path
          d={balancePath}
          fill="none"
          stroke="var(--text-tertiary)"
          strokeWidth={1}
          opacity={0.4}
        />

        {/* Equity line */}
        <path
          d={equityPath}
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth={1.5}
        />

        {/* Current value dot */}
        {data.length > 0 && (
          <circle
            cx={scaleX(data.length - 1)}
            cy={scaleY(data[data.length - 1].equity)}
            r={3}
            fill="var(--accent-primary)"
          />
        )}
      </svg>
    </div>
  );
}
