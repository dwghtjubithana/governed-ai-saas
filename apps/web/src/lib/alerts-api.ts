import { apiFetch } from "./api";

export interface AlertConfig {
  id: string;
  userId: string;
  deploymentId: string | null;
  strategyId: string | null;
  alertType: string;
  threshold: number | null;
  channel: string;
  enabled: boolean;
  createdAt: string;
}

export interface AlertEvent {
  id: string;
  alertConfigId: string | null;
  userId: string;
  deploymentId: string | null;
  alertType: string;
  severity: "info" | "warning" | "critical";
  title: string;
  message: string;
  data: Record<string, unknown> | null;
  read: boolean;
  createdAt: string;
}

export interface CreateAlertConfigInput {
  deploymentId?: string;
  strategyId?: string;
  alertType: string;
  threshold?: number;
  channel?: string;
}

export async function fetchAlerts(
  token: string,
  options?: { unreadOnly?: boolean; limit?: number },
): Promise<AlertEvent[]> {
  const params = new URLSearchParams();
  if (options?.unreadOnly) params.set("unreadOnly", "true");
  if (options?.limit) params.set("limit", String(options.limit));
  const qs = params.toString();
  return apiFetch(`/api/v1/alerts${qs ? `?${qs}` : ""}`, { token });
}

export async function fetchUnreadCount(token: string): Promise<number> {
  const result = await apiFetch<{ count: number }>("/api/v1/alerts/unread-count", { token });
  return result.count;
}

export async function fetchAlertConfigs(token: string): Promise<AlertConfig[]> {
  return apiFetch("/api/v1/alerts/configs", { token });
}

export async function createAlertConfig(
  config: CreateAlertConfigInput,
  token: string,
): Promise<AlertConfig> {
  return apiFetch("/api/v1/alerts/configs", {
    token,
    method: "POST",
    body: JSON.stringify(config),
  });
}

export async function updateAlertConfig(
  id: string,
  data: Partial<CreateAlertConfigInput & { enabled: boolean }>,
  token: string,
): Promise<AlertConfig> {
  return apiFetch(`/api/v1/alerts/configs/${id}`, {
    token,
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export async function deleteAlertConfig(id: string, token: string): Promise<void> {
  await apiFetch(`/api/v1/alerts/configs/${id}`, { token, method: "DELETE" });
}

export async function markAlertRead(id: string, token: string): Promise<void> {
  await apiFetch(`/api/v1/alerts/${id}/read`, { token, method: "PATCH" });
}

export async function markAllAlertsRead(token: string): Promise<void> {
  await apiFetch("/api/v1/alerts/read-all", { token, method: "PATCH" });
}
