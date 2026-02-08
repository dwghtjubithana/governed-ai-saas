import { apiFetch } from "./api";

// ─── Live Trading Types ─────────────────────────────────────────────────────

export type ConnectorType = "metaapi" | "rest_bridge";

export interface ConnectorCredentials {
  type: ConnectorType;
  metaApiToken?: string;
  metaApiAccountId?: string;
  restBridgeUrl?: string;
  restBridgeAuthToken?: string;
}

export interface RiskControls {
  maxDailyLossPercent: number;
  maxDrawdownPercent: number;
  maxOpenPositions: number;
}

export interface LiveAccount {
  id: string;
  deploymentId: string;
  connectorType: ConnectorType;
  brokerAccountId: string | null;
  initialBalance: number;
  balance: number;
  equity: number;
  margin: number;
  freeMargin: number;
  marginLevel: number | null;
  unrealizedPnl: number;
  realizedPnl: number;
  dailyPnl: number;
  dailyPnlResetAt: string;
  peakEquity: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  lastSyncAt: string | null;
  createdAt: string;
  updatedAt: string;
  // Risk metrics (computed by backend)
  riskStatus?: "ok" | "warning" | "halted";
  dailyLossPct?: number;
  drawdownPct?: number;
  dailyLossWarning?: boolean;
  drawdownWarning?: boolean;
  riskControls?: RiskControls;
}

export interface LivePosition {
  id: string;
  accountId: string;
  deploymentId: string;
  brokerTicket: string | null;
  pair: string;
  side: "buy" | "sell";
  status: "open" | "closed";
  entryPrice: number;
  exitPrice: number | null;
  currentPrice: number | null;
  lotSize: number;
  takeProfitPrice: number | null;
  stopLossPrice: number | null;
  pips: number | null;
  profitLoss: number | null;
  commission: number | null;
  swap: number | null;
  exitReason: string | null;
  signalReason: string | null;
  openedAt: string;
  closedAt: string | null;
}

export interface LiveEquityPoint {
  id: string;
  accountId: string;
  balance: number;
  equity: number;
  margin: number;
  unrealizedPnl: number;
  dailyPnl: number;
  drawdownPct: number;
  timestamp: string;
}

export interface ConnectorInfo {
  type: ConnectorType;
  name: string;
  description: string;
  features: string[];
  limitations: string[];
  setupSteps: string[];
}

export interface ConnectionTestResult {
  ok: boolean;
  mode: string;
  detail: string;
}

// ─── API Functions ───────────────────────────────────────────────────────────

export async function getLiveAccount(
  deploymentId: string,
): Promise<LiveAccount | null> {
  return apiFetch<LiveAccount | null>(
    `/api/v1/deployments/${deploymentId}/live/account`,
  );
}

export async function getLivePositions(
  deploymentId: string,
  status?: "open" | "closed",
  limit?: number,
): Promise<LivePosition[]> {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (limit) params.set("limit", String(limit));
  const query = params.toString();
  return apiFetch<LivePosition[]>(
    `/api/v1/deployments/${deploymentId}/live/positions${query ? `?${query}` : ""}`,
  );
}

export async function getLiveEquityCurve(
  deploymentId: string,
  limit?: number,
): Promise<LiveEquityPoint[]> {
  const params = limit ? `?limit=${limit}` : "";
  return apiFetch<LiveEquityPoint[]>(
    `/api/v1/deployments/${deploymentId}/live/equity-curve${params}`,
  );
}

export async function testConnectorConnection(
  deploymentId: string,
  credentials: ConnectorCredentials,
): Promise<ConnectionTestResult> {
  return apiFetch<ConnectionTestResult>(
    `/api/v1/deployments/${deploymentId}/live/test-connection`,
    {
      method: "POST",
      body: JSON.stringify(credentials),
    },
  );
}

export async function getConnectorsList(): Promise<ConnectorInfo[]> {
  return apiFetch<ConnectorInfo[]>("/api/v1/connectors");
}

export async function getConnectorInfo(type: string): Promise<ConnectorInfo> {
  return apiFetch<ConnectorInfo>(`/api/v1/connectors/${type}`);
}
