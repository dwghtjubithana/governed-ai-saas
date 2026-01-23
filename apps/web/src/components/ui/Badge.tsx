"use client";

import React from "react";

export type BadgeVariant = "default" | "primary" | "secondary" | "success" | "warning" | "error" | "info";
type BadgeSize = "sm" | "md";

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  children: React.ReactNode;
}

const sizeClasses = {
  sm: "text-[10px] px-1.5 py-0.5",
  md: "text-xs px-2 py-1",
};

export function Badge({
  variant = "default",
  size = "md",
  className = "",
  children,
  ...props
}: BadgeProps) {
  const variantClass = variant !== "default" ? `tag-${variant}` : "";

  return (
    <span className={`tag ${variantClass} ${sizeClasses[size]} ${className}`} {...props}>
      {children}
    </span>
  );
}

interface StatusBadgeProps {
  status: "pending" | "running" | "completed" | "failed" | "paused" | "blocked" | "waiting";
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const config = {
    pending: { variant: "default" as const, label: "Pending", dot: "bg-[var(--text-tertiary)]" },
    running: { variant: "info" as const, label: "Running", dot: "status-dot-info status-dot-pulse" },
    completed: { variant: "success" as const, label: "Completed", dot: "status-dot-success" },
    failed: { variant: "error" as const, label: "Failed", dot: "status-dot-error" },
    paused: { variant: "warning" as const, label: "Paused", dot: "status-dot-warning" },
    blocked: { variant: "warning" as const, label: "Blocked", dot: "status-dot-warning status-dot-pulse" },
    waiting: { variant: "primary" as const, label: "Awaiting Input", dot: "status-dot-info status-dot-pulse" },
  };

  const { variant, label, dot } = config[status];

  return (
    <Badge variant={variant}>
      <span className={`status-dot ${dot}`} />
      {label}
    </Badge>
  );
}
