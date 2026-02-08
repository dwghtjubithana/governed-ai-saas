"use client";

interface RiskStatusBadgeProps {
  status: "ok" | "warning" | "halted";
  dailyLossPct?: number;
  drawdownPct?: number;
  haltReason?: string;
}

export function RiskStatusBadge({
  status,
  dailyLossPct,
  drawdownPct,
  haltReason,
}: RiskStatusBadgeProps) {
  const config = {
    ok: {
      bg: "bg-[var(--accent-success)]/10",
      border: "border-[var(--accent-success)]/30",
      text: "text-[var(--accent-success)]",
      label: "Risk OK",
    },
    warning: {
      bg: "bg-[var(--accent-warning)]/10",
      border: "border-[var(--accent-warning)]/30",
      text: "text-[var(--accent-warning)]",
      label: "Risk Warning",
    },
    halted: {
      bg: "bg-[var(--accent-error)]/10",
      border: "border-[var(--accent-error)]/30",
      text: "text-[var(--accent-error)]",
      label: "HALTED",
    },
  };

  const { bg, border, text, label } = config[status];

  const tooltip = [
    dailyLossPct !== undefined ? `Daily loss: ${dailyLossPct.toFixed(2)}%` : "",
    drawdownPct !== undefined ? `Drawdown: ${drawdownPct.toFixed(2)}%` : "",
    haltReason ? `Reason: ${haltReason.replace(/_/g, " ")}` : "",
  ]
    .filter(Boolean)
    .join(" | ");

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded border ${bg} ${border} ${text}`}
      title={tooltip}
    >
      {status === "halted" && (
        <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
          <polygon points="5,0 10,10 0,10" />
        </svg>
      )}
      {label}
    </span>
  );
}
