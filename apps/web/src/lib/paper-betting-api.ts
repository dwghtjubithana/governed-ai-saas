import { apiFetch } from "./api";

// ─── Paper Betting Types ─────────────────────────────────────────────────────

export interface BettingAccount {
  id: string;
  deploymentId: string;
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
}

export interface Bet {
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

// ─── API Functions ───────────────────────────────────────────────────────────

export async function getPaperBettingAccount(
  deploymentId: string,
): Promise<BettingAccount | null> {
  return apiFetch<BettingAccount | null>(
    `/api/v1/deployments/${deploymentId}/paper-betting/account`,
  );
}

export async function getPaperBets(
  deploymentId: string,
  status?: string,
  limit?: number,
): Promise<Bet[]> {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (limit) params.set("limit", String(limit));
  const query = params.toString();
  return apiFetch<Bet[]>(
    `/api/v1/deployments/${deploymentId}/paper-betting/bets${query ? `?${query}` : ""}`,
  );
}

export async function getPaperBankrollCurve(
  deploymentId: string,
  limit?: number,
): Promise<BankrollPoint[]> {
  const params = limit ? `?limit=${limit}` : "";
  return apiFetch<BankrollPoint[]>(
    `/api/v1/deployments/${deploymentId}/paper-betting/bankroll-curve${params}`,
  );
}
