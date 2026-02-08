"use client";

interface BookmakerStatusBadgeProps {
  status: "connected" | "disconnected" | "connecting" | "error";
  detail?: string;
}

export function BookmakerStatusBadge({
  status,
  detail,
}: BookmakerStatusBadgeProps) {
  const config = {
    connected: {
      dot: "bg-[var(--accent-success)]",
      text: "text-[var(--accent-success)]",
      label: "Connected",
    },
    disconnected: {
      dot: "bg-[var(--accent-error)]",
      text: "text-[var(--accent-error)]",
      label: "Disconnected",
    },
    connecting: {
      dot: "bg-[var(--accent-warning)] animate-pulse",
      text: "text-[var(--accent-warning)]",
      label: "Connecting",
    },
    error: {
      dot: "bg-[var(--accent-error)]",
      text: "text-[var(--accent-error)]",
      label: "Error",
    },
  };

  const { dot, text, label } = config[status];

  return (
    <div className="flex items-center gap-1.5" title={detail}>
      <div className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      <span className={`text-[10px] font-medium uppercase tracking-wider ${text}`}>
        {label}
      </span>
    </div>
  );
}
