import { apiFetch } from "./api";

// ─── Live Betting Types ─────────────────────────────────────────────────────

export type BookmakerConnectorType = "betfair_exchange" | "rest_bridge";

export interface BookmakerCredentials {
  type: BookmakerConnectorType;
  betfairAppKey?: string;
  betfairUsername?: string;
  betfairPassword?: string;
  betfairSessionToken?: string;
  restBridgeUrl?: string;
  restBridgeAuthToken?: string;
}

export interface BettingRiskControls {
  maxDailyLossPercent: number;
  maxDrawdownPercent: number;
  maxOpenBets: number;
  maxExposurePercent: number;
  minEdgePercent: number;
}

export interface LiveBettingAccount {
  id: string;
  deploymentId: string;
  connectorType: BookmakerConnectorType | null;
  bookmakerAccountId: string | null;
  initialBankroll: number;
  bankroll: number;
  exposure: number;
  unrealizedPnl: number;
  realizedPnl: number;
  dailyPnl: number;
  dailyPnlResetAt: string;
  peakBankroll: number;
  totalBets: number;
  winningBets: number;
  losingBets: number;
  voidBets: number;
  lastSyncAt: string | null;
  createdAt: string;
  updatedAt: string;
  // Risk metrics (computed by backend)
  riskStatus?: "ok" | "warning" | "halted";
  dailyLossPct?: number;
  drawdownPct?: number;
  riskControls?: BettingRiskControls;
}

export interface LiveBet {
  id: string;
  accountId: string;
  deploymentId: string;
  bookmakerBetId: string | null;
  eventId: string;
  eventName: string;
  market: string;
  selection: string;
  odds: number;
  oddsFormat: string;
  stake: number;
  potentialPayout: number;
  status: "pending" | "active" | "won" | "lost" | "void" | "cashout";
  settlementAmount: number | null;
  profitLoss: number | null;
  eventStartTime: string | null;
  settleByTime: string | null;
  placedAt: string;
  settledAt: string | null;
  signalReason: string | null;
  exitReason: string | null;
}

export interface BankrollPoint {
  id: string;
  accountId: string;
  bankroll: number;
  exposure: number;
  unrealizedPnl: number;
  dailyPnl: number;
  drawdownPct: number;
  timestamp: string;
}

export interface BookmakerConnectorInfo {
  type: BookmakerConnectorType;
  name: string;
  description: string;
  features: string[];
  limitations: string[];
  setupSteps: string[];
}

export interface ConnectionTestResult {
  ok: boolean;
  detail: string;
}

// ─── API Functions ───────────────────────────────────────────────────────────

export async function getLiveBettingAccount(
  deploymentId: string,
): Promise<LiveBettingAccount | null> {
  return apiFetch<LiveBettingAccount | null>(
    `/api/v1/deployments/${deploymentId}/live-betting/account`,
  );
}

export async function getLiveBets(
  deploymentId: string,
  status?: string,
  limit?: number,
): Promise<LiveBet[]> {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (limit) params.set("limit", String(limit));
  const query = params.toString();
  return apiFetch<LiveBet[]>(
    `/api/v1/deployments/${deploymentId}/live-betting/bets${query ? `?${query}` : ""}`,
  );
}

export async function getLiveBankrollCurve(
  deploymentId: string,
  limit?: number,
): Promise<BankrollPoint[]> {
  const params = limit ? `?limit=${limit}` : "";
  return apiFetch<BankrollPoint[]>(
    `/api/v1/deployments/${deploymentId}/live-betting/bankroll-curve${params}`,
  );
}

export async function testBookmakerConnection(
  deploymentId: string,
  credentials: BookmakerCredentials,
): Promise<ConnectionTestResult> {
  return apiFetch<ConnectionTestResult>(
    `/api/v1/deployments/${deploymentId}/live-betting/test-connection`,
    {
      method: "POST",
      body: JSON.stringify(credentials),
    },
  );
}

export async function getBookmakersList(): Promise<BookmakerConnectorInfo[]> {
  return apiFetch<BookmakerConnectorInfo[]>("/api/v1/bookmakers");
}

export async function getBookmakerInfo(
  type: string,
): Promise<BookmakerConnectorInfo> {
  return apiFetch<BookmakerConnectorInfo>(`/api/v1/bookmakers/${type}`);
}
