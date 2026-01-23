import { apiFetch } from "./api";

// Types
export interface SystemStats {
  users: {
    total: number;
    byRole: Record<string, number>;
    recentlyActive: number;
  };
  organizations: {
    total: number;
    byPlan: Record<string, number>;
  };
  projects: {
    total: number;
    active: number;
    byStatus: Record<string, number>;
  };
  workflows: {
    total: number;
    byPhase: Record<string, number>;
    avgTokensUsed: number;
  };
  security: {
    recentSecurityEvents: number;
    failedLogins24h: number;
    promptInjectionAttempts24h: number;
  };
}

export interface SystemHealth {
  status: "healthy" | "degraded" | "unhealthy";
  timestamp: string;
  metrics: {
    activeWorkflows: number;
    queuedTurns: number;
    executingTurns: number;
    failedTurnsLastHour: number;
    eventsLastHour: number;
    securityEventsLastDay: number;
  };
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin" | "super_admin";
  createdAt: string;
  updatedAt: string;
  _count: {
    memberships: number;
    createdProjects: number;
  };
}

export interface AdminUserDetail extends AdminUser {
  memberships: {
    organization: {
      id: string;
      name: string;
      slug: string;
      plan: string;
    };
  }[];
  preferences: Record<string, unknown> | null;
  recentActivity: AuditEvent[];
}

export interface AuditEvent {
  id: string;
  organizationId: string;
  projectId: string | null;
  action: string;
  actorId: string | null;
  actorType: string;
  resourceType: string | null;
  resourceId: string | null;
  metadata: Record<string, unknown>;
  timestamp: string;
  actor?: {
    id: string;
    email: string;
    name: string;
  };
}

export interface ErrorLog {
  id: string;
  timestamp: string;
  level: "error" | "warn" | "critical";
  source: string;
  message: string;
  metadata?: Record<string, unknown>;
  userId?: string;
  organizationId?: string;
}

export interface AdminOrganization {
  id: string;
  name: string;
  slug: string;
  plan: string;
  createdAt: string;
  updatedAt: string;
  _count: {
    members: number;
    projects: number;
    auditEvents: number;
  };
}

export interface PaginatedResponse<T> {
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// API Functions
export async function getSystemStats(token: string): Promise<SystemStats> {
  return apiFetch<SystemStats>("/api/v1/admin/stats", { token });
}

export async function getSystemHealth(token: string): Promise<SystemHealth> {
  return apiFetch<SystemHealth>("/api/v1/admin/health", { token });
}

export async function listUsers(
  token: string,
  options: { page?: number; limit?: number; search?: string } = {}
): Promise<{ users: AdminUser[] } & PaginatedResponse<AdminUser>> {
  const params = new URLSearchParams();
  if (options.page) params.set("page", String(options.page));
  if (options.limit) params.set("limit", String(options.limit));
  if (options.search) params.set("search", options.search);

  const query = params.toString();
  return apiFetch(`/api/v1/admin/users${query ? `?${query}` : ""}`, { token });
}

export async function getUser(
  token: string,
  userId: string
): Promise<AdminUserDetail> {
  return apiFetch<AdminUserDetail>(`/api/v1/admin/users/${userId}`, { token });
}

export async function updateUserRole(
  token: string,
  userId: string,
  role: "user" | "admin" | "super_admin"
): Promise<AdminUser> {
  return apiFetch<AdminUser>(`/api/v1/admin/users/${userId}/role`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ role }),
  });
}

export async function toggleUserStatus(
  token: string,
  userId: string,
  disabled: boolean
): Promise<{ success: boolean; disabled: boolean }> {
  return apiFetch(`/api/v1/admin/users/${userId}/toggle-status`, {
    token,
    method: "POST",
    body: JSON.stringify({ disabled }),
  });
}

export async function listOrganizations(
  token: string,
  options: { page?: number; limit?: number; search?: string } = {}
): Promise<{ organizations: AdminOrganization[] } & PaginatedResponse<AdminOrganization>> {
  const params = new URLSearchParams();
  if (options.page) params.set("page", String(options.page));
  if (options.limit) params.set("limit", String(options.limit));
  if (options.search) params.set("search", options.search);

  const query = params.toString();
  return apiFetch(`/api/v1/admin/organizations${query ? `?${query}` : ""}`, { token });
}

export async function getSecurityLogs(
  token: string,
  options: { page?: number; limit?: number; severity?: string } = {}
): Promise<{ logs: AuditEvent[] } & PaginatedResponse<AuditEvent>> {
  const params = new URLSearchParams();
  if (options.page) params.set("page", String(options.page));
  if (options.limit) params.set("limit", String(options.limit));
  if (options.severity) params.set("severity", options.severity);

  const query = params.toString();
  return apiFetch(`/api/v1/admin/logs/security${query ? `?${query}` : ""}`, { token });
}

export async function getErrorLogs(
  token: string,
  options: { page?: number; limit?: number; level?: string } = {}
): Promise<{ logs: ErrorLog[] } & PaginatedResponse<ErrorLog>> {
  const params = new URLSearchParams();
  if (options.page) params.set("page", String(options.page));
  if (options.limit) params.set("limit", String(options.limit));
  if (options.level) params.set("level", options.level);

  const query = params.toString();
  return apiFetch(`/api/v1/admin/logs/errors${query ? `?${query}` : ""}`, { token });
}

// ============================================================================
// Agent Management Types & Functions
// ============================================================================

export interface AgentConfidenceInfo {
  agentName: string;
  domain: string;
  confidence: number;
  successCount: number;
  failureCount: number;
}

export interface AgentStats {
  name: string;
  role: string;
  description: string;
  provider: string;
  model: string;
  temperature: number;
  totalTurns: number;
  successfulTurns: number;
  failedTurns: number;
  avgResponseTimeMs: number;
  totalTokensUsed: number;
  confidenceStats: AgentConfidenceInfo[];
}

export interface AgentDetails extends AgentStats {
  recentTurns: {
    id: string;
    status: string;
    durationMs: number | null;
    createdAt: string;
    project: {
      id: string;
      name: string;
    };
  }[];
}

export interface AgentPerformanceSummary {
  totalTurns: number;
  statusSummary: Record<string, number>;
  agentSummary: {
    agentName: string;
    turnCount: number;
  }[];
  averages: {
    durationMs: number;
    tokensPerTurn: number;
  };
  totalTokensUsed: number;
}

export interface LLMProviderConfig {
  provider: string;
  enabled: boolean;
  models: string[];
  defaultModel: string;
  maxTokensPerRequest: number;
  rateLimit: number;
}

export async function getAgents(token: string): Promise<AgentStats[]> {
  return apiFetch<AgentStats[]>("/api/v1/admin/agents", { token });
}

export async function getAgentSummary(token: string): Promise<AgentPerformanceSummary> {
  return apiFetch<AgentPerformanceSummary>("/api/v1/admin/agents/summary", { token });
}

export async function getAgentDetails(
  token: string,
  agentName: string
): Promise<AgentDetails> {
  return apiFetch<AgentDetails>(`/api/v1/admin/agents/${encodeURIComponent(agentName)}`, { token });
}

export async function updateAgentConfidence(
  token: string,
  agentName: string,
  domain: string,
  confidence: number
): Promise<AgentConfidenceInfo> {
  return apiFetch<AgentConfidenceInfo>(`/api/v1/admin/agents/${encodeURIComponent(agentName)}/confidence`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ domain, confidence }),
  });
}

export async function getLLMSettings(token: string): Promise<LLMProviderConfig[]> {
  return apiFetch<LLMProviderConfig[]>("/api/v1/admin/llm/settings", { token });
}

// ============================================================================
// Impersonation Types & Functions
// ============================================================================

export interface ImpersonationSession {
  id: string;
  adminId: string;
  targetUserId: string;
  targetOrgId: string | null;
  reason: string;
  startedAt: string;
  endedAt: string | null;
  admin: { id: string; email: string; name: string };
  targetUser: { id: string; email: string; name: string };
}

export async function startImpersonation(
  token: string,
  targetUserId: string,
  reason: string,
  targetOrgId?: string
): Promise<{ accessToken: string; session: ImpersonationSession }> {
  return apiFetch("/api/v1/admin/impersonation/start", {
    token,
    method: "POST",
    body: JSON.stringify({ targetUserId, reason, targetOrgId }),
  });
}

export async function endImpersonation(
  token: string,
  sessionId: string
): Promise<ImpersonationSession> {
  return apiFetch(`/api/v1/admin/impersonation/${sessionId}/end`, {
    token,
    method: "POST",
  });
}

export async function getImpersonationSessions(
  token: string,
  options: { active?: boolean; page?: number; limit?: number } = {}
): Promise<{ sessions: ImpersonationSession[] } & PaginatedResponse<ImpersonationSession>> {
  const params = new URLSearchParams();
  if (options.active !== undefined) params.set("active", String(options.active));
  if (options.page) params.set("page", String(options.page));
  if (options.limit) params.set("limit", String(options.limit));

  const query = params.toString();
  return apiFetch(`/api/v1/admin/impersonation/sessions${query ? `?${query}` : ""}`, { token });
}

// ============================================================================
// Organization Management (Enhanced) Types & Functions
// ============================================================================

export type OrganizationStatus = "active" | "suspended" | "banned";

export interface AdminOrganizationDetail extends AdminOrganization {
  status: OrganizationStatus;
  suspendedAt: string | null;
  suspendedBy: string | null;
  suspensionReason: string | null;
  members: {
    user: { id: string; email: string; name: string; role: string };
  }[];
}

export async function getOrganizationDetails(
  token: string,
  organizationId: string
): Promise<AdminOrganizationDetail> {
  return apiFetch(`/api/v1/admin/organizations/${organizationId}`, { token });
}

export async function suspendOrganization(
  token: string,
  organizationId: string,
  reason: string
): Promise<AdminOrganizationDetail> {
  return apiFetch(`/api/v1/admin/organizations/${organizationId}/suspend`, {
    token,
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function banOrganization(
  token: string,
  organizationId: string,
  reason: string
): Promise<AdminOrganizationDetail> {
  return apiFetch(`/api/v1/admin/organizations/${organizationId}/ban`, {
    token,
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function reactivateOrganization(
  token: string,
  organizationId: string
): Promise<AdminOrganizationDetail> {
  return apiFetch(`/api/v1/admin/organizations/${organizationId}/reactivate`, {
    token,
    method: "POST",
  });
}

// ============================================================================
// System Settings & Maintenance Mode Types & Functions
// ============================================================================

export interface SystemSettings {
  id: string;
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
  maintenanceEndTime: string | null;
  allowNewRegistrations: boolean;
  allowNewOrganizations: boolean;
}

export async function getSystemSettings(token: string): Promise<SystemSettings> {
  return apiFetch<SystemSettings>("/api/v1/admin/settings", { token });
}

export async function updateSystemSettings(
  token: string,
  updates: {
    allowNewRegistrations?: boolean;
    allowNewOrganizations?: boolean;
  }
): Promise<SystemSettings> {
  return apiFetch<SystemSettings>("/api/v1/admin/settings", {
    token,
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export async function enableMaintenanceMode(
  token: string,
  message?: string,
  endTime?: string
): Promise<SystemSettings> {
  return apiFetch<SystemSettings>("/api/v1/admin/maintenance/enable", {
    token,
    method: "POST",
    body: JSON.stringify({ message, endTime }),
  });
}

export async function disableMaintenanceMode(token: string): Promise<SystemSettings> {
  return apiFetch<SystemSettings>("/api/v1/admin/maintenance/disable", {
    token,
    method: "POST",
  });
}

// ============================================================================
// Feature Flags Types & Functions
// ============================================================================

export type FeatureFlagStatus = "enabled" | "disabled" | "percentage";
export type Plan = "free" | "starter" | "pro" | "enterprise";

export interface FeatureFlag {
  id: string;
  key: string;
  name: string;
  description: string | null;
  status: FeatureFlagStatus;
  percentage: number | null;
  enabledForPlans: Plan[];
  enabledForOrgs: string[];
  enabledForUsers: string[];
  createdAt: string;
  updatedAt: string;
}

export async function getFeatureFlags(token: string): Promise<FeatureFlag[]> {
  return apiFetch<FeatureFlag[]>("/api/v1/admin/feature-flags", { token });
}

export async function createFeatureFlag(
  token: string,
  data: {
    key: string;
    name: string;
    description?: string;
    status?: FeatureFlagStatus;
    percentage?: number;
    enabledForPlans?: Plan[];
    enabledForOrgs?: string[];
    enabledForUsers?: string[];
  }
): Promise<FeatureFlag> {
  return apiFetch<FeatureFlag>("/api/v1/admin/feature-flags", {
    token,
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateFeatureFlag(
  token: string,
  flagId: string,
  updates: {
    name?: string;
    description?: string;
    status?: FeatureFlagStatus;
    percentage?: number;
    enabledForPlans?: Plan[];
    enabledForOrgs?: string[];
    enabledForUsers?: string[];
  }
): Promise<FeatureFlag> {
  return apiFetch<FeatureFlag>(`/api/v1/admin/feature-flags/${flagId}`, {
    token,
    method: "PATCH",
    body: JSON.stringify(updates),
  });
}

export async function deleteFeatureFlag(
  token: string,
  flagId: string
): Promise<{ deleted: boolean }> {
  return apiFetch(`/api/v1/admin/feature-flags/${flagId}`, {
    token,
    method: "DELETE",
  });
}

// ============================================================================
// Rate Limit Management Types & Functions (Phase 7.7)
// ============================================================================

export type ProviderName = "anthropic" | "openai";

export interface ProviderUsageStats {
  provider: ProviderName;
  available: boolean;
  tokensUsed: number;
  requestsUsed: number;
  tokensRemaining: number;
  requestsRemaining: number;
  rateLimitedUntil: number | null;
  consecutiveErrors: number;
}

export interface RateLimitStats {
  providers: ProviderUsageStats[];
  timestamp: string;
}

export async function getRateLimitStats(token: string): Promise<RateLimitStats> {
  return apiFetch<RateLimitStats>("/api/v1/admin/rate-limits", { token });
}

export async function resetRateLimitProvider(
  token: string,
  provider: ProviderName
): Promise<{ success: boolean; provider: string; message: string }> {
  return apiFetch(`/api/v1/admin/rate-limits/${provider}/reset`, {
    token,
    method: "POST",
  });
}

// ============================================================================
// Project & Workflow Administration Types & Functions
// ============================================================================

export interface AdminProject {
  id: string;
  name: string;
  intent: string;
  status: string;
  projectType: string | null;
  createdAt: string;
  updatedAt: string;
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  createdBy: {
    id: string;
    name: string;
    email: string;
  };
  _count: {
    workflows: number;
    turns: number;
    artifacts: number;
  };
}

export interface AdminProjectDetail extends AdminProject {
  organization: {
    id: string;
    name: string;
    slug: string;
    plan: string;
  };
  workflows: {
    id: string;
    currentPhase: string;
    tokensUsed: number;
    tokenBudget: number;
    startedAt: string;
    completedAt: string | null;
    failedAt: string | null;
  }[];
  artifacts: {
    id: string;
    name: string;
    type: string;
    createdAt: string;
  }[];
  _count: {
    workflows: number;
    turns: number;
    artifacts: number;
    checkpoints: number;
  };
  totalTokensUsed: number;
}

export interface AdminWorkflow {
  id: string;
  currentPhase: string;
  tokensUsed: number;
  tokenBudget: number;
  startedAt: string;
  completedAt: string | null;
  failedAt: string | null;
  createdAt: string;
  project: {
    id: string;
    name: string;
    organization: {
      id: string;
      name: string;
    };
  };
  _count: {
    turns: number;
  };
}

export interface AdminWorkflowDetail extends AdminWorkflow {
  project: {
    id: string;
    name: string;
    intent: string;
    organization: {
      id: string;
      name: string;
      slug: string;
    };
    createdBy: {
      id: string;
      name: string;
      email: string;
    };
  };
  turns: {
    id: string;
    agentName: string;
    status: string;
    durationMs: number | null;
    createdAt: string;
  }[];
}

export async function listProjects(
  token: string,
  options: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    organizationId?: string;
  } = {}
): Promise<{ projects: AdminProject[] } & PaginatedResponse<AdminProject>> {
  const params = new URLSearchParams();
  if (options.page) params.set("page", String(options.page));
  if (options.limit) params.set("limit", String(options.limit));
  if (options.search) params.set("search", options.search);
  if (options.status) params.set("status", options.status);
  if (options.organizationId) params.set("organizationId", options.organizationId);

  const query = params.toString();
  return apiFetch(`/api/v1/admin/projects${query ? `?${query}` : ""}`, { token });
}

export async function getProjectDetails(
  token: string,
  projectId: string
): Promise<AdminProjectDetail> {
  return apiFetch<AdminProjectDetail>(`/api/v1/admin/projects/${projectId}`, { token });
}

export async function archiveProject(
  token: string,
  projectId: string,
  reason?: string
): Promise<AdminProject> {
  return apiFetch<AdminProject>(`/api/v1/admin/projects/${projectId}/archive`, {
    token,
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function restoreProject(
  token: string,
  projectId: string
): Promise<AdminProject> {
  return apiFetch<AdminProject>(`/api/v1/admin/projects/${projectId}/restore`, {
    token,
    method: "POST",
  });
}

export async function listWorkflows(
  token: string,
  options: {
    page?: number;
    limit?: number;
    status?: "active" | "completed" | "failed";
    phase?: string;
    projectId?: string;
  } = {}
): Promise<{ workflows: AdminWorkflow[] } & PaginatedResponse<AdminWorkflow>> {
  const params = new URLSearchParams();
  if (options.page) params.set("page", String(options.page));
  if (options.limit) params.set("limit", String(options.limit));
  if (options.status) params.set("status", options.status);
  if (options.phase) params.set("phase", options.phase);
  if (options.projectId) params.set("projectId", options.projectId);

  const query = params.toString();
  return apiFetch(`/api/v1/admin/workflows${query ? `?${query}` : ""}`, { token });
}

export async function getWorkflowDetails(
  token: string,
  workflowId: string
): Promise<AdminWorkflowDetail> {
  return apiFetch<AdminWorkflowDetail>(`/api/v1/admin/workflows/${workflowId}`, { token });
}

export async function cancelWorkflow(
  token: string,
  workflowId: string,
  reason?: string
): Promise<AdminWorkflow> {
  return apiFetch<AdminWorkflow>(`/api/v1/admin/workflows/${workflowId}/cancel`, {
    token,
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

// ============================================================================
// Provider Key Management
// ============================================================================

export interface ProviderKeyStatus {
  provider: string;
  enabled: boolean;
  isConfigured: boolean;
  hasEnvKey: boolean;
}

export interface ProviderUsageSummary {
  provider: string;
  totalTokens: number;
  requestCount: number;
  estimatedCostUsd: number;
}

export async function getProviderKeys(token: string): Promise<ProviderKeyStatus[]> {
  return apiFetch<ProviderKeyStatus[]>("/api/v1/admin/provider-keys", { token });
}

export async function setProviderKey(
  token: string,
  provider: string,
  apiKey: string
): Promise<{ provider: string; isConfigured: boolean }> {
  return apiFetch(`/api/v1/admin/provider-keys/${provider}`, {
    token,
    method: "PUT",
    body: JSON.stringify({ apiKey }),
  });
}

export async function deleteProviderKey(
  token: string,
  provider: string
): Promise<{ provider: string; isConfigured: boolean }> {
  return apiFetch(`/api/v1/admin/provider-keys/${provider}`, {
    token,
    method: "DELETE",
  });
}

export async function toggleProvider(
  token: string,
  provider: string,
  enabled: boolean
): Promise<{ provider: string; enabled: boolean }> {
  return apiFetch(`/api/v1/admin/provider-keys/${provider}/toggle`, {
    token,
    method: "PATCH",
    body: JSON.stringify({ enabled }),
  });
}

export async function getUsageByProvider(
  token: string,
  days: number = 30
): Promise<ProviderUsageSummary[]> {
  return apiFetch<ProviderUsageSummary[]>(
    `/api/v1/admin/usage/by-provider?days=${days}`,
    { token }
  );
}

// ============================================================================
// Load Balancer Weights
// ============================================================================

export interface ProviderWeight {
  provider: string;
  weight: number;
}

export interface ProviderAvailabilityInfo {
  provider: string;
  available: boolean;
  healthScore: number;
}

export interface ProviderUsageInfo {
  provider: string;
  available: boolean;
  consecutiveErrors: number;
  requestsUsed: number;
  tokensUsed: number;
}

export interface LoadBalancerWeights {
  enabled: boolean;
  enabledProviders: string[];
  baseWeights: ProviderWeight[];
  effectiveWeights: ProviderWeight[];
  availability: ProviderAvailabilityInfo[];
  usageStats: ProviderUsageInfo[];
}

export async function getLoadBalancerWeights(token: string): Promise<LoadBalancerWeights> {
  return apiFetch<LoadBalancerWeights>("/api/v1/admin/load-balancer/weights", { token });
}

export async function toggleLoadBalancing(
  token: string,
  enabled: boolean
): Promise<{ enabled: boolean }> {
  return apiFetch("/api/v1/admin/load-balancer/toggle", {
    token,
    method: "PATCH",
    body: JSON.stringify({ enabled }),
  });
}

export async function updateLoadBalancerWeights(
  token: string,
  weights: { anthropic: number; openai: number; gemini: number }
): Promise<{ anthropic: number; openai: number; gemini: number }> {
  return apiFetch("/api/v1/admin/load-balancer/weights", {
    token,
    method: "PUT",
    body: JSON.stringify(weights),
  });
}
