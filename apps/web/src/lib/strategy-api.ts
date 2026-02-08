import { apiFetch } from "./api";

// ─── Strategy Types ───────────────────────────────────────────────────────────

export interface Strategy {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  lane: "trading" | "sports";
  currentVersion: number;
  promotionPolicy: Record<string, unknown> | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  versions?: StrategyVersion[];
}

export interface StrategyVersion {
  id: string;
  strategyId: string;
  version: number;
  label: string | null;
  summary: string | null;
  config: Record<string, unknown> | null;
  metrics: Record<string, unknown> | null;
  isPromoted: boolean;
  promotedAt: string | null;
  createdById: string | null;
  createdAt: string;
  backtests?: BacktestRun[];
  simulations?: SimulationRun[];
}

export interface TradeRecord {
  entryDate: string;
  exitDate: string;
  direction: "buy" | "sell";
  entryPrice: number;
  exitPrice: number;
  pips: number;
  profitLoss: number;
  exitReason: "tp" | "sl" | "signal" | "end";
}

export interface BacktestRun {
  id: string;
  strategyVersionId: string;
  status: string;
  summary: string | null;
  metrics: Record<string, unknown> | null;
  trades?: TradeRecord[];
  config?: Record<string, unknown> | null;
  progress?: number;
  error?: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface SimulationRun {
  id: string;
  strategyVersionId: string;
  status: string;
  summary: string | null;
  metrics: Record<string, unknown> | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

// ─── Portfolio Types ──────────────────────────────────────────────────────────

export interface Portfolio {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  lane: "trading" | "sports";
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  items?: PortfolioItem[];
}

export interface PortfolioItem {
  id: string;
  portfolioId: string;
  strategyVersionId: string;
  weight: number;
  rules: Record<string, unknown> | null;
  isActive: boolean;
  createdAt: string;
  strategyVersion?: StrategyVersion & { strategy?: Strategy };
}

// ─── Deployment Types ─────────────────────────────────────────────────────────

export type DeploymentStatus = "running" | "paused" | "stopped" | "failed";
export type DeploymentMode = "paper" | "live";

export interface Deployment {
  id: string;
  portfolioId: string | null;
  strategyVersionId: string | null;
  status: DeploymentStatus;
  mode: DeploymentMode;
  config: Record<string, unknown> | null;
  startedAt: string | null;
  stoppedAt: string | null;
  lastHeartbeat: string | null;
  createdAt: string;
  updatedAt: string;
  portfolio?: Portfolio;
  strategyVersion?: StrategyVersion & { strategy?: Strategy };
}

// ─── Strategy API ─────────────────────────────────────────────────────────────

export async function listStrategies(
  organizationId: string,
): Promise<Strategy[]> {
  return apiFetch<Strategy[]>(
    `/api/v1/strategies?organizationId=${encodeURIComponent(organizationId)}`,
  );
}

export async function getStrategy(strategyId: string): Promise<Strategy> {
  return apiFetch<Strategy>(`/api/v1/strategies/${strategyId}`);
}

export async function createStrategy(data: {
  organizationId: string;
  name: string;
  description?: string;
  lane: "trading" | "sports";
  config?: Record<string, unknown>;
  metrics?: Record<string, unknown>;
}): Promise<Strategy> {
  return apiFetch<Strategy>("/api/v1/strategies", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function getStrategyVersions(
  strategyId: string,
): Promise<StrategyVersion[]> {
  return apiFetch<StrategyVersion[]>(
    `/api/v1/strategies/${strategyId}/versions`,
  );
}

export async function createVersion(
  strategyId: string,
  data: {
    label?: string;
    summary?: string;
    config?: Record<string, unknown>;
    metrics?: Record<string, unknown>;
  },
): Promise<StrategyVersion> {
  return apiFetch<StrategyVersion>(
    `/api/v1/strategies/${strategyId}/versions`,
    { method: "POST", body: JSON.stringify(data) },
  );
}

export async function cloneVersion(
  strategyId: string,
  versionId: string,
  data?: { label?: string; summary?: string },
): Promise<StrategyVersion> {
  return apiFetch<StrategyVersion>(
    `/api/v1/strategies/${strategyId}/versions/${versionId}/clone`,
    { method: "POST", body: JSON.stringify(data ?? {}) },
  );
}

export async function promoteVersion(
  strategyId: string,
  versionId: string,
): Promise<Strategy> {
  return apiFetch<Strategy>(
    `/api/v1/strategies/${strategyId}/versions/${versionId}/promote`,
    { method: "POST" },
  );
}

export async function rollbackVersion(
  strategyId: string,
  versionId: string,
): Promise<Strategy> {
  return apiFetch<Strategy>(
    `/api/v1/strategies/${strategyId}/versions/${versionId}/rollback`,
    { method: "POST" },
  );
}

export async function setPromotionPolicy(
  strategyId: string,
  policy: Record<string, unknown>,
): Promise<Strategy> {
  return apiFetch<Strategy>(
    `/api/v1/strategies/${strategyId}/promotion-policy`,
    { method: "POST", body: JSON.stringify({ policy }) },
  );
}

export async function evaluateStrategy(strategyId: string): Promise<Strategy> {
  return apiFetch<Strategy>(`/api/v1/strategies/${strategyId}/evaluate`, {
    method: "POST",
  });
}

export async function getStrategyDeployments(
  strategyId: string,
): Promise<Deployment[]> {
  return apiFetch<Deployment[]>(
    `/api/v1/strategies/${strategyId}/deployments`,
  );
}

export async function createBacktest(
  strategyId: string,
  versionId: string,
  data: {
    status?: string;
    summary?: string;
    metrics?: Record<string, unknown>;
  },
): Promise<BacktestRun> {
  return apiFetch<BacktestRun>(
    `/api/v1/strategies/${strategyId}/versions/${versionId}/backtests`,
    { method: "POST", body: JSON.stringify(data) },
  );
}

export async function createSimulation(
  strategyId: string,
  versionId: string,
  data: {
    status?: string;
    summary?: string;
    metrics?: Record<string, unknown>;
  },
): Promise<SimulationRun> {
  return apiFetch<SimulationRun>(
    `/api/v1/strategies/${strategyId}/versions/${versionId}/simulations`,
    { method: "POST", body: JSON.stringify(data) },
  );
}

export async function runBacktest(
  strategyId: string,
  versionId: string,
  config?: Record<string, unknown>,
  sync?: boolean,
): Promise<BacktestRun> {
  return apiFetch<BacktestRun>(
    `/api/v1/strategies/${strategyId}/versions/${versionId}/backtests/run`,
    {
      method: "POST",
      body: JSON.stringify({ config, sync }),
    },
  );
}

export async function getBacktestRun(
  strategyId: string,
  versionId: string,
  backtestId: string,
): Promise<BacktestRun> {
  return apiFetch<BacktestRun>(
    `/api/v1/strategies/${strategyId}/versions/${versionId}/backtests/${backtestId}`,
  );
}

// ─── Portfolio API ────────────────────────────────────────────────────────────

export async function listPortfolios(
  organizationId: string,
): Promise<Portfolio[]> {
  return apiFetch<Portfolio[]>(
    `/api/v1/portfolios?organizationId=${encodeURIComponent(organizationId)}`,
  );
}

export async function getPortfolio(portfolioId: string): Promise<Portfolio> {
  return apiFetch<Portfolio>(`/api/v1/portfolios/${portfolioId}`);
}

export async function createPortfolio(data: {
  organizationId: string;
  name: string;
  description?: string;
  lane: "trading" | "sports";
}): Promise<Portfolio> {
  return apiFetch<Portfolio>("/api/v1/portfolios", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function getPortfolioDeployments(
  portfolioId: string,
): Promise<Deployment[]> {
  return apiFetch<Deployment[]>(
    `/api/v1/portfolios/${portfolioId}/deployments`,
  );
}

export async function addPortfolioItem(
  portfolioId: string,
  data: {
    strategyVersionId: string;
    weight: number;
    rules?: Record<string, unknown>;
  },
): Promise<PortfolioItem> {
  return apiFetch<PortfolioItem>(`/api/v1/portfolios/${portfolioId}/items`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updatePortfolioItem(
  portfolioId: string,
  itemId: string,
  data: {
    weight?: number;
    rules?: Record<string, unknown>;
    isActive?: boolean;
  },
): Promise<PortfolioItem> {
  return apiFetch<PortfolioItem>(
    `/api/v1/portfolios/${portfolioId}/items/${itemId}`,
    { method: "PATCH", body: JSON.stringify(data) },
  );
}

export async function removePortfolioItem(
  portfolioId: string,
  itemId: string,
): Promise<void> {
  await apiFetch(`/api/v1/portfolios/${portfolioId}/items/${itemId}`, {
    method: "DELETE",
  });
}

// ─── Deployment API ───────────────────────────────────────────────────────────

export async function deployStrategy(
  versionId: string,
  data?: { mode?: DeploymentMode; config?: Record<string, unknown> },
): Promise<Deployment> {
  return apiFetch<Deployment>(`/api/v1/deployments/strategy/${versionId}`, {
    method: "POST",
    body: JSON.stringify(data ?? {}),
  });
}

export async function deployPortfolio(
  portfolioId: string,
  data?: { mode?: DeploymentMode; config?: Record<string, unknown> },
): Promise<Deployment> {
  return apiFetch<Deployment>(`/api/v1/deployments/portfolio/${portfolioId}`, {
    method: "POST",
    body: JSON.stringify(data ?? {}),
  });
}

export async function getDeployment(deploymentId: string): Promise<Deployment> {
  return apiFetch<Deployment>(`/api/v1/deployments/${deploymentId}`);
}

export async function pauseDeployment(
  deploymentId: string,
): Promise<Deployment> {
  return apiFetch<Deployment>(`/api/v1/deployments/${deploymentId}/pause`, {
    method: "POST",
  });
}

export async function resumeDeployment(
  deploymentId: string,
): Promise<Deployment> {
  return apiFetch<Deployment>(`/api/v1/deployments/${deploymentId}/resume`, {
    method: "POST",
  });
}

export async function stopDeployment(
  deploymentId: string,
): Promise<Deployment> {
  return apiFetch<Deployment>(`/api/v1/deployments/${deploymentId}/stop`, {
    method: "POST",
  });
}
