import { apiFetch } from "./api";

export interface PerformanceSummary {
  deploymentId: string;
  lane: string;
  mode: string;
  totalTrades: number;
  winRate: number;
  profitLoss: number;
  roi: number;
  sharpeRatio: number;
  sortinoRatio: number;
  calmarRatio: number;
  maxDrawdown: number;
  maxDrawdownDuration: number;
  profitFactor: number;
  expectancy: number;
  recoveryFactor: number;
  avgWin: number;
  avgLoss: number;
  payoffRatio: number;
  bestTrade: number;
  worstTrade: number;
}

export interface DrawdownPeriod {
  startDate: string;
  endDate: string | null;
  peakValue: number;
  troughValue: number;
  drawdownPct: number;
  durationBars: number;
  recovered: boolean;
}

export interface TimeAnalysis {
  byHour: Record<number, { pnl: number; count: number; winRate: number }>;
  byDayOfWeek: Record<number, { pnl: number; count: number; winRate: number }>;
  byMonth: Record<string, { pnl: number; count: number; winRate: number }>;
}

export interface RiskMetrics {
  var95: number;
  var99: number;
  expectedShortfall: number;
  maxAdverseExcursion: number;
  maxFavorableExcursion: number;
  exposurePercentage: number;
}

export interface VersionComparison {
  versionId: string;
  version: number;
  label: string | null;
  metrics: Record<string, number>;
}

export interface OptimizationHint {
  severity: "info" | "warning" | "critical";
  category: string;
  message: string;
  suggestion: string;
}

export interface LeagueROI {
  league: string;
  totalBets: number;
  wins: number;
  losses: number;
  totalStaked: number;
  totalPnl: number;
  roi: number;
  yield: number;
}

export interface OddsRangeROI {
  range: string;
  totalBets: number;
  wins: number;
  totalStaked: number;
  totalPnl: number;
  roi: number;
}

export interface ModelAccuracy {
  totalPredictions: number;
  correctPredictions: number;
  accuracy: number;
  calibration: { predictedProb: number; actualWinRate: number; count: number }[];
}

// ─── API Functions ─────────────────────────────────────────────────

export async function fetchPerformance(
  deploymentId: string,
  token: string,
): Promise<PerformanceSummary> {
  return apiFetch(`/api/v1/analytics/deployments/${deploymentId}/performance`, { token });
}

export async function fetchDrawdowns(
  deploymentId: string,
  token: string,
): Promise<DrawdownPeriod[]> {
  return apiFetch(`/api/v1/analytics/deployments/${deploymentId}/drawdowns`, { token });
}

export async function fetchTimeAnalysis(
  deploymentId: string,
  token: string,
): Promise<TimeAnalysis> {
  return apiFetch(`/api/v1/analytics/deployments/${deploymentId}/time-analysis`, { token });
}

export async function fetchRiskMetrics(
  deploymentId: string,
  token: string,
): Promise<RiskMetrics> {
  return apiFetch(`/api/v1/analytics/deployments/${deploymentId}/risk`, { token });
}

export async function fetchVersionComparison(
  strategyId: string,
  metric: string,
  token: string,
): Promise<VersionComparison[]> {
  return apiFetch(
    `/api/v1/analytics/strategies/${strategyId}/compare-versions?metric=${metric}`,
    { token },
  );
}

export async function fetchOptimizationHints(
  versionId: string,
  token: string,
): Promise<OptimizationHint[]> {
  return apiFetch(`/api/v1/analytics/versions/${versionId}/hints`, { token });
}

export async function fetchBettingLeagueROI(
  deploymentId: string,
  token: string,
): Promise<LeagueROI[]> {
  return apiFetch(`/api/v1/analytics/deployments/${deploymentId}/betting/leagues`, { token });
}

export async function fetchBettingOddsROI(
  deploymentId: string,
  token: string,
): Promise<OddsRangeROI[]> {
  return apiFetch(`/api/v1/analytics/deployments/${deploymentId}/betting/odds-ranges`, { token });
}

export async function fetchModelAccuracy(
  deploymentId: string,
  token: string,
): Promise<ModelAccuracy> {
  return apiFetch(`/api/v1/analytics/deployments/${deploymentId}/betting/model-accuracy`, { token });
}
