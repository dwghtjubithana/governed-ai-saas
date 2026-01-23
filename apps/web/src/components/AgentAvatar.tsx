"use client";

import React from "react";

interface AgentAvatarProps {
  name: string;
  size?: "sm" | "md" | "lg";
  showLabel?: boolean;
}

// Agent type to avatar class mapping
const agentTypeMap: Record<string, string> = {
  orchestrator: "agent-orchestrator",
  researcher: "agent-researcher",
  architect: "agent-architect",
  frontend: "agent-frontend",
  backend: "agent-backend",
  reviewer: "agent-reviewer",
  tester: "agent-tester",
  visionary: "agent-orchestrator",
  realist: "agent-architect",
  synthesizer: "agent-researcher",
  designer: "agent-frontend",
  security: "agent-backend",
  devops: "agent-tester",
  qa: "agent-reviewer",
  writer: "agent-frontend",
  editor: "agent-reviewer",
  compliance: "agent-backend",
  drafter: "agent-architect",
};

const sizeClasses = {
  sm: "w-6 h-6 text-[10px]",
  md: "w-8 h-8 text-xs",
  lg: "w-10 h-10 text-sm",
};

export function AgentAvatar({ name, size = "md", showLabel = false }: AgentAvatarProps) {
  // Extract agent type from name (e.g., "Researcher Agent" -> "researcher")
  const agentType = name.toLowerCase().split(/[\s_-]/)[0];
  const avatarClass = agentTypeMap[agentType] || "agent-default";

  // Get initials from name
  const initials = name
    .split(/[\s_-]/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();

  return (
    <div className="flex items-center gap-2">
      <div
        className={`agent-avatar ${avatarClass} ${sizeClasses[size]} text-white`}
        title={name}
      >
        {initials}
      </div>
      {showLabel && (
        <span className="text-sm font-medium text-[var(--text-primary)]">{name}</span>
      )}
    </div>
  );
}

interface AgentActivityProps {
  agent?: string;
  name?: string;
  type?: string;
  activity: string;
  timestamp?: Date;
  isActive?: boolean;
}

export function AgentActivity({ agent, name, type, activity, timestamp, isActive = false }: AgentActivityProps) {
  // Support both 'agent' and 'name' props for backwards compatibility
  const agentName = name || agent || "Agent";

  return (
    <div className={`flex items-start gap-3 p-3 rounded-lg transition-colors ${isActive ? "bg-[var(--bg-tertiary)]" : ""}`}>
      <div className="relative">
        <AgentAvatar name={agentName} size="md" />
        {isActive && (
          <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-[var(--accent-success)] rounded-full border-2 border-[var(--bg-secondary)]" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-[var(--text-primary)] truncate">{agentName}</span>
          {isActive && (
            <div className="typing-indicator">
              <span></span>
              <span></span>
              <span></span>
            </div>
          )}
        </div>
        <p className="text-sm text-[var(--text-secondary)] mt-0.5 line-clamp-2">{activity}</p>
        {timestamp && (
          <p className="text-xs text-[var(--text-tertiary)] mt-1">
            {timestamp.toLocaleTimeString()}
          </p>
        )}
      </div>
    </div>
  );
}

interface AgentTeamProps {
  agents: string[];
  maxDisplay?: number;
}

export function AgentTeam({ agents, maxDisplay = 4 }: AgentTeamProps) {
  const displayed = agents.slice(0, maxDisplay);
  const remaining = agents.length - maxDisplay;

  return (
    <div className="flex items-center">
      {displayed.map((agent, index) => (
        <div
          key={agent}
          className="relative"
          style={{ marginLeft: index > 0 ? "-8px" : 0, zIndex: displayed.length - index }}
        >
          <AgentAvatar name={agent} size="sm" />
        </div>
      ))}
      {remaining > 0 && (
        <div
          className="agent-avatar agent-default w-6 h-6 text-[10px] text-white relative"
          style={{ marginLeft: "-8px" }}
        >
          +{remaining}
        </div>
      )}
    </div>
  );
}
