import { apiFetch } from "./api";

// ─── Paper Trading Types ─────────────────────────────────────────────────────

export interface PaperAccount {
  id: string;
  deploymentId: string;
  initialBalance: number;
  balance: number;
  equity: number;
  unrealizedPnl: number;
  realizedPnl: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaperPosition {
  id: string;
  accountId: string;
  deploymentId: string;
  pair: string;
  side: "buy" | "sell";
  status: "open" | "closed";
  entryPrice: number;
  exitPrice: number | null;
  lotSize: number;
  takeProfitPrice: number | null;
  stopLossPrice: number | null;
  pips: number | null;
  profitLoss: number | null;
  exitReason: string | null;
  signalReason: string | null;
  openedAt: string;
  closedAt: string | null;
}

export interface PaperEquityPoint {
  id: string;
  accountId: string;
  balance: number;
  equity: number;
  unrealizedPnl: number;
  timestamp: string;
}

// ─── API Functions ───────────────────────────────────────────────────────────

export async function getPaperAccount(
  deploymentId: string,
): Promise<PaperAccount | null> {
  return apiFetch<PaperAccount | null>(
    `/api/v1/deployments/${deploymentId}/paper/account`,
  );
}

export async function getPaperPositions(
  deploymentId: string,
  status?: "open" | "closed",
  limit?: number,
): Promise<PaperPosition[]> {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (limit) params.set("limit", String(limit));
  const query = params.toString();
  return apiFetch<PaperPosition[]>(
    `/api/v1/deployments/${deploymentId}/paper/positions${query ? `?${query}` : ""}`,
  );
}

export async function getPaperEquityCurve(
  deploymentId: string,
  limit?: number,
): Promise<PaperEquityPoint[]> {
  const params = limit ? `?limit=${limit}` : "";
  return apiFetch<PaperEquityPoint[]>(
    `/api/v1/deployments/${deploymentId}/paper/equity-curve${params}`,
  );
}
