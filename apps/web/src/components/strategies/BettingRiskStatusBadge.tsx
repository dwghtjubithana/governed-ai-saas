"use client";

interface BettingRiskStatusBadgeProps {
  riskStatus: "ok" | "warning" | "halted";
  dailyLossPct?: number;
  drawdownPct?: number;
}

export function BettingRiskStatusBadge({
  riskStatus,
  dailyLossPct,
  drawdownPct,
}: BettingRiskStatusBadgeProps) {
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
      label: "Halted",
    },
  };

  const { bg, border, text, label } = config[riskStatus];

  const tooltip = [
    dailyLossPct !== undefined ? `Daily Loss: ${dailyLossPct.toFixed(1)}%` : null,
    drawdownPct !== undefined ? `Drawdown: ${drawdownPct.toFixed(1)}%` : null,
  ]
    .filter(Boolean)
    .join(" | ");

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border ${bg} ${border}`}
      title={tooltip}
    >
      <div
        className={`w-1.5 h-1.5 rounded-full ${
          riskStatus === "ok"
            ? "bg-[var(--accent-success)]"
            : riskStatus === "warning"
              ? "bg-[var(--accent-warning)] animate-pulse"
              : "bg-[var(--accent-error)] animate-pulse"
        }`}
      />
      <span className={`text-[10px] font-semibold uppercase tracking-wider ${text}`}>
        {label}
      </span>
    </div>
  );
}
