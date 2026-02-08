import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

// ─── Exported Interfaces ──────────────────────────────────────────────────────

export interface PortfolioPerformance {
  portfolioId: string;
  totalStrategies: number;
  activeDeployments: number;
  totalPnl: number;
  roi: number;
  sharpeRatio: number;
  maxDrawdown: number;
  bestStrategy: { name: string; pnl: number } | null;
  worstStrategy: { name: string; pnl: number } | null;
}

export interface WeightSuggestion {
  strategyName: string;
  currentWeight: number;
  suggestedWeight: number;
  sharpeRatio: number;
  reason: string;
}

// ─── Internal Helpers ─────────────────────────────────────────────────────────

interface DeploymentPnlData {
  strategyName: string;
  pnls: number[];
  dailyPnls: Map<string, number>;
  totalPnl: number;
  winCount: number;
  tradeCount: number;
  initialBalance: number;
}

// ─── Service ──────────────────────────────────────────────────────────────────

@Injectable()
export class PortfolioAnalyticsService {
  private readonly logger = new Logger(PortfolioAnalyticsService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ─── 1. Portfolio Performance ─────────────────────────────────────────

  async getPortfolioPerformance(
    portfolioId: string,
  ): Promise<PortfolioPerformance> {
    const portfolio = await this.prisma.strategyPortfolio.findUnique({
      where: { id: portfolioId },
      include: {
        items: {
          include: {
            strategyVersion: { include: { strategy: true } },
          },
        },
        deployments: {
          where: { status: { in: ['running', 'paused', 'stopped'] } },
          include: {
            strategyVersion: { include: { strategy: true } },
            paperAccount: true,
            liveAccount: true,
            bettingAccount: true,
          },
        },
      },
    });

    if (!portfolio) {
      return this.emptyPerformance(portfolioId);
    }

    const activeDeployments = portfolio.deployments.filter(
      (d) => d.status === 'running',
    );

    if (portfolio.deployments.length === 0) {
      return {
        ...this.emptyPerformance(portfolioId),
        totalStrategies: portfolio.items.length,
      };
    }

    // Gather P&L data from every deployment
    const deploymentDataList = await Promise.all(
      portfolio.deployments.map((d) => this.getDeploymentPnlData(d)),
    );

    const totalPnl = deploymentDataList.reduce(
      (sum, d) => sum + d.totalPnl,
      0,
    );
    const totalTrades = deploymentDataList.reduce(
      (sum, d) => sum + d.tradeCount,
      0,
    );
    const totalWins = deploymentDataList.reduce(
      (sum, d) => sum + d.winCount,
      0,
    );
    const totalInitialBalance = deploymentDataList.reduce(
      (sum, d) => sum + d.initialBalance,
      0,
    );

    // ROI: total P&L / total initial balance
    const roi =
      totalInitialBalance > 0 ? totalPnl / totalInitialBalance : 0;

    // Portfolio Sharpe from combined daily returns
    const combinedDailyPnl = this.mergeDailyPnls(deploymentDataList);
    const dailyReturns = Array.from(combinedDailyPnl.values());
    const sharpeRatio = this.calculateSharpeFromReturns(dailyReturns);

    // Max drawdown from combined equity curve
    const maxDrawdown = this.calculateMaxDrawdownFromPnls(
      this.buildCombinedEquityCurve(deploymentDataList),
    );

    // Best and worst strategies
    const strategyPnls = this.aggregateByStrategy(deploymentDataList);
    let bestStrategy: { name: string; pnl: number } | null = null;
    let worstStrategy: { name: string; pnl: number } | null = null;

    if (strategyPnls.length > 0) {
      const sorted = [...strategyPnls].sort((a, b) => b.pnl - a.pnl);
      bestStrategy = { name: sorted[0].name, pnl: parseFloat(sorted[0].pnl.toFixed(2)) };
      worstStrategy = {
        name: sorted[sorted.length - 1].name,
        pnl: parseFloat(sorted[sorted.length - 1].pnl.toFixed(2)),
      };
    }

    return {
      portfolioId,
      totalStrategies: portfolio.items.length,
      activeDeployments: activeDeployments.length,
      totalPnl: parseFloat(totalPnl.toFixed(2)),
      roi: parseFloat(roi.toFixed(4)),
      sharpeRatio: parseFloat(sharpeRatio.toFixed(4)),
      maxDrawdown: parseFloat(maxDrawdown.toFixed(4)),
      bestStrategy,
      worstStrategy,
    };
  }

  // ─── 2. Strategy Correlations ─────────────────────────────────────────

  async getStrategyCorrelations(
    portfolioId: string,
  ): Promise<{ strategies: string[]; matrix: number[][] }> {
    const portfolio = await this.prisma.strategyPortfolio.findUnique({
      where: { id: portfolioId },
      include: {
        deployments: {
          include: {
            strategyVersion: { include: { strategy: true } },
          },
        },
      },
    });

    if (!portfolio || portfolio.deployments.length === 0) {
      return { strategies: [], matrix: [] };
    }

    const deploymentDataList = await Promise.all(
      portfolio.deployments.map((d) => this.getDeploymentPnlData(d)),
    );

    // Group daily P&L by strategy name
    const strategyDailyPnl = new Map<string, Map<string, number>>();
    for (const data of deploymentDataList) {
      const existing = strategyDailyPnl.get(data.strategyName);
      if (existing) {
        // Merge daily P&L into existing strategy data
        for (const [day, pnl] of data.dailyPnls) {
          existing.set(day, (existing.get(day) ?? 0) + pnl);
        }
      } else {
        strategyDailyPnl.set(data.strategyName, new Map(data.dailyPnls));
      }
    }

    const strategies = Array.from(strategyDailyPnl.keys());
    if (strategies.length < 2) {
      // Single strategy: return 1x1 identity matrix
      return {
        strategies,
        matrix: strategies.map(() => strategies.map(() => 1)),
      };
    }

    // Collect all unique days across all strategies
    const allDays = new Set<string>();
    for (const dailyMap of strategyDailyPnl.values()) {
      for (const day of dailyMap.keys()) {
        allDays.add(day);
      }
    }
    const sortedDays = Array.from(allDays).sort();

    // Build aligned P&L series (missing days get 0)
    const seriesMap = new Map<string, number[]>();
    for (const name of strategies) {
      const dailyMap = strategyDailyPnl.get(name)!;
      seriesMap.set(
        name,
        sortedDays.map((day) => dailyMap.get(day) ?? 0),
      );
    }

    // Build correlation matrix using inline Pearson calculation
    const n = strategies.length;
    const matrix: number[][] = [];
    for (let i = 0; i < n; i++) {
      const row: number[] = [];
      for (let j = 0; j < n; j++) {
        if (i === j) {
          row.push(1);
        } else {
          row.push(
            parseFloat(
              this.pearsonCorrelation(
                seriesMap.get(strategies[i])!,
                seriesMap.get(strategies[j])!,
              ).toFixed(4),
            ),
          );
        }
      }
      matrix.push(row);
    }

    return { strategies, matrix };
  }

  // ─── 3. Weight Optimization ───────────────────────────────────────────

  async getWeightOptimization(
    portfolioId: string,
  ): Promise<WeightSuggestion[]> {
    const portfolio = await this.prisma.strategyPortfolio.findUnique({
      where: { id: portfolioId },
      include: {
        items: {
          include: {
            strategyVersion: { include: { strategy: true } },
          },
        },
        deployments: {
          include: {
            strategyVersion: { include: { strategy: true } },
          },
        },
      },
    });

    if (
      !portfolio ||
      portfolio.items.length === 0 ||
      portfolio.deployments.length === 0
    ) {
      return [];
    }

    const deploymentDataList = await Promise.all(
      portfolio.deployments.map((d) => this.getDeploymentPnlData(d)),
    );

    // Aggregate daily P&L by strategy
    const strategyDailyPnl = new Map<string, Map<string, number>>();
    for (const data of deploymentDataList) {
      const existing = strategyDailyPnl.get(data.strategyName);
      if (existing) {
        for (const [day, pnl] of data.dailyPnls) {
          existing.set(day, (existing.get(day) ?? 0) + pnl);
        }
      } else {
        strategyDailyPnl.set(data.strategyName, new Map(data.dailyPnls));
      }
    }

    // Compute Sharpe for each strategy
    const strategySharpes: { name: string; sharpe: number }[] = [];
    for (const [name, dailyMap] of strategyDailyPnl) {
      const returns = Array.from(dailyMap.values());
      const sharpe = this.calculateSharpeFromReturns(returns);
      strategySharpes.push({ name, sharpe });
    }

    // Equal weight as the current allocation
    const numStrategies = strategySharpes.length;
    const currentWeight = numStrategies > 0 ? 1 / numStrategies : 0;

    // Max-Sharpe allocation: weight proportional to positive Sharpe
    const positiveSharpes = strategySharpes.filter((s) => s.sharpe > 0);
    const totalPositiveSharpe = positiveSharpes.reduce(
      (sum, s) => sum + s.sharpe,
      0,
    );

    return strategySharpes.map(({ name, sharpe }) => {
      let suggestedWeight: number;
      let reason: string;

      if (sharpe <= 0) {
        suggestedWeight = 0;
        reason =
          sharpe < 0
            ? `Negative Sharpe ratio (${sharpe.toFixed(2)}). Strategy is losing money on a risk-adjusted basis. Suggest removing from portfolio.`
            : 'Sharpe ratio is zero. Strategy has no risk-adjusted return. Suggest reducing allocation until performance improves.';
      } else if (totalPositiveSharpe > 0) {
        suggestedWeight = sharpe / totalPositiveSharpe;
        reason =
          sharpe >= 1.5
            ? `Strong risk-adjusted returns (Sharpe ${sharpe.toFixed(2)}). Increase allocation.`
            : sharpe >= 0.5
              ? `Moderate risk-adjusted returns (Sharpe ${sharpe.toFixed(2)}). Maintain near current weight.`
              : `Low but positive risk-adjusted returns (Sharpe ${sharpe.toFixed(2)}). Consider reducing allocation.`;
      } else {
        suggestedWeight = 0;
        reason = 'No strategies have positive Sharpe. Consider pausing portfolio.';
      }

      return {
        strategyName: name,
        currentWeight: parseFloat(currentWeight.toFixed(4)),
        suggestedWeight: parseFloat(suggestedWeight.toFixed(4)),
        sharpeRatio: parseFloat(sharpe.toFixed(4)),
        reason,
      };
    });
  }

  // ─── 4. Portfolio Drawdown ────────────────────────────────────────────

  async getPortfolioDrawdown(
    portfolioId: string,
  ): Promise<{
    portfolioDrawdown: number;
    strategyDrawdowns: { name: string; drawdown: number }[];
  }> {
    const portfolio = await this.prisma.strategyPortfolio.findUnique({
      where: { id: portfolioId },
      include: {
        deployments: {
          include: {
            strategyVersion: { include: { strategy: true } },
          },
        },
      },
    });

    if (!portfolio || portfolio.deployments.length === 0) {
      return { portfolioDrawdown: 0, strategyDrawdowns: [] };
    }

    const deploymentDataList = await Promise.all(
      portfolio.deployments.map((d) => this.getDeploymentPnlData(d)),
    );

    // Combined equity curve for portfolio-level drawdown
    const combinedCurve = this.buildCombinedEquityCurve(deploymentDataList);
    const portfolioDrawdown = this.calculateMaxDrawdownFromPnls(combinedCurve);

    // Per-strategy drawdown
    const strategyPnlMap = new Map<string, number[]>();
    for (const data of deploymentDataList) {
      const existing = strategyPnlMap.get(data.strategyName) ?? [];
      existing.push(...data.pnls);
      strategyPnlMap.set(data.strategyName, existing);
    }

    const strategyDrawdowns: { name: string; drawdown: number }[] = [];
    for (const [name, pnls] of strategyPnlMap) {
      const equityCurve = this.pnlsToEquityCurve(pnls);
      const drawdown = this.calculateMaxDrawdownFromPnls(equityCurve);
      strategyDrawdowns.push({
        name,
        drawdown: parseFloat(drawdown.toFixed(4)),
      });
    }

    // Sort by drawdown descending (worst first)
    strategyDrawdowns.sort((a, b) => b.drawdown - a.drawdown);

    return {
      portfolioDrawdown: parseFloat(portfolioDrawdown.toFixed(4)),
      strategyDrawdowns,
    };
  }

  // ─── Private: Data Loading ────────────────────────────────────────────

  private async getDeploymentPnlData(deployment: {
    id: string;
    mode: string;
    strategyVersion?: {
      strategy?: { name: string; lane: string } | null;
    } | null;
    paperAccount?: { initialBalance: number } | null;
    liveAccount?: { initialBalance: number } | null;
    bettingAccount?: { initialBankroll: number } | null;
  }): Promise<DeploymentPnlData> {
    const strategyName =
      deployment.strategyVersion?.strategy?.name ?? 'Unknown';
    const lane =
      deployment.strategyVersion?.strategy?.lane ?? 'trading';

    const empty: DeploymentPnlData = {
      strategyName,
      pnls: [],
      dailyPnls: new Map(),
      totalPnl: 0,
      winCount: 0,
      tradeCount: 0,
      initialBalance: 0,
    };

    if (lane === 'sports') {
      return this.loadBettingPnlData(deployment.id, strategyName, deployment);
    }

    return this.loadTradingPnlData(
      deployment.id,
      deployment.mode,
      strategyName,
      deployment,
    );
  }

  private async loadTradingPnlData(
    deploymentId: string,
    mode: string,
    strategyName: string,
    deployment: {
      paperAccount?: { initialBalance: number } | null;
      liveAccount?: { initialBalance: number } | null;
    },
  ): Promise<DeploymentPnlData> {
    const positions =
      mode === 'paper'
        ? await this.prisma.paperPosition.findMany({
            where: { deploymentId, status: 'closed' },
            select: { profitLoss: true, closedAt: true },
            orderBy: { closedAt: 'asc' },
          })
        : await this.prisma.livePosition.findMany({
            where: { deploymentId, status: 'closed' },
            select: { profitLoss: true, closedAt: true },
            orderBy: { closedAt: 'asc' },
          });

    const pnls: number[] = [];
    const dailyPnls = new Map<string, number>();
    let totalPnl = 0;
    let winCount = 0;

    for (const pos of positions) {
      const pnl = pos.profitLoss ?? 0;
      pnls.push(pnl);
      totalPnl += pnl;
      if (pnl > 0) winCount++;

      if (pos.closedAt) {
        const day = pos.closedAt.toISOString().slice(0, 10);
        dailyPnls.set(day, (dailyPnls.get(day) ?? 0) + pnl);
      }
    }

    const initialBalance =
      mode === 'paper'
        ? (deployment.paperAccount?.initialBalance ?? 0)
        : (deployment.liveAccount?.initialBalance ?? 0);

    return {
      strategyName,
      pnls,
      dailyPnls,
      totalPnl,
      winCount,
      tradeCount: pnls.length,
      initialBalance,
    };
  }

  private async loadBettingPnlData(
    deploymentId: string,
    strategyName: string,
    deployment: {
      bettingAccount?: { initialBankroll: number } | null;
    },
  ): Promise<DeploymentPnlData> {
    const bets = await this.prisma.bet.findMany({
      where: {
        deploymentId,
        status: { in: ['won', 'lost'] },
      },
      select: { profitLoss: true, settledAt: true },
      orderBy: { settledAt: 'asc' },
    });

    const pnls: number[] = [];
    const dailyPnls = new Map<string, number>();
    let totalPnl = 0;
    let winCount = 0;

    for (const bet of bets) {
      const pnl = bet.profitLoss ?? 0;
      pnls.push(pnl);
      totalPnl += pnl;
      if (pnl > 0) winCount++;

      if (bet.settledAt) {
        const day = bet.settledAt.toISOString().slice(0, 10);
        dailyPnls.set(day, (dailyPnls.get(day) ?? 0) + pnl);
      }
    }

    return {
      strategyName,
      pnls,
      dailyPnls,
      totalPnl,
      winCount,
      tradeCount: pnls.length,
      initialBalance: deployment.bettingAccount?.initialBankroll ?? 0,
    };
  }

  // ─── Private: Math Utilities ──────────────────────────────────────────

  /**
   * Pearson correlation coefficient between two equal-length numeric series.
   * Aligns to the minimum length. Returns 0 when std dev of either is 0.
   */
  private pearsonCorrelation(a: number[], b: number[]): number {
    const n = Math.min(a.length, b.length);
    if (n === 0) return 0;

    const sliceA = a.slice(0, n);
    const sliceB = b.slice(0, n);

    let sumA = 0;
    let sumB = 0;
    for (let i = 0; i < n; i++) {
      sumA += sliceA[i];
      sumB += sliceB[i];
    }
    const meanA = sumA / n;
    const meanB = sumB / n;

    let numerator = 0;
    let sumSqA = 0;
    let sumSqB = 0;
    for (let i = 0; i < n; i++) {
      const diffA = sliceA[i] - meanA;
      const diffB = sliceB[i] - meanB;
      numerator += diffA * diffB;
      sumSqA += diffA * diffA;
      sumSqB += diffB * diffB;
    }

    const stdA = Math.sqrt(sumSqA);
    const stdB = Math.sqrt(sumSqB);

    if (stdA === 0 || stdB === 0) return 0;

    return numerator / (stdA * stdB);
  }

  /**
   * Annualized Sharpe ratio from a series of daily P&L values.
   * Assumes 252 trading days per year.
   */
  private calculateSharpeFromReturns(dailyReturns: number[]): number {
    if (dailyReturns.length < 2) return 0;

    const n = dailyReturns.length;
    const mean = dailyReturns.reduce((s, r) => s + r, 0) / n;
    const variance =
      dailyReturns.reduce((s, r) => s + (r - mean) ** 2, 0) / (n - 1);
    const stdDev = Math.sqrt(variance);

    if (stdDev === 0) return mean > 0 ? 999 : 0;

    return (mean / stdDev) * Math.sqrt(252);
  }

  /**
   * Calculate max drawdown percentage from an equity curve (array of equity values).
   * Returns a value between 0 and 1 (e.g. 0.15 = 15% drawdown).
   */
  private calculateMaxDrawdownFromPnls(equityCurve: number[]): number {
    if (equityCurve.length === 0) return 0;

    let peak = equityCurve[0];
    let maxDrawdown = 0;

    for (const equity of equityCurve) {
      if (equity > peak) {
        peak = equity;
      }
      if (peak > 0) {
        const drawdown = (peak - equity) / peak;
        if (drawdown > maxDrawdown) {
          maxDrawdown = drawdown;
        }
      }
    }

    return maxDrawdown;
  }

  /**
   * Convert a P&L array into a cumulative equity curve starting from a
   * notional initial value of 1.
   */
  private pnlsToEquityCurve(pnls: number[]): number[] {
    if (pnls.length === 0) return [];

    const curve: number[] = [];
    let equity = 1; // Normalised starting value
    for (const pnl of pnls) {
      equity += pnl;
      curve.push(equity);
    }
    return curve;
  }

  /**
   * Merge daily P&L across all deployments into a single combined daily series.
   * Each day's value is the sum of all deployment P&Ls on that day.
   */
  private mergeDailyPnls(
    deploymentDataList: DeploymentPnlData[],
  ): Map<string, number> {
    const combined = new Map<string, number>();
    for (const data of deploymentDataList) {
      for (const [day, pnl] of data.dailyPnls) {
        combined.set(day, (combined.get(day) ?? 0) + pnl);
      }
    }
    return combined;
  }

  /**
   * Build a combined equity curve from all deployments by merging their
   * daily P&L and constructing a running total.
   */
  private buildCombinedEquityCurve(
    deploymentDataList: DeploymentPnlData[],
  ): number[] {
    const combined = this.mergeDailyPnls(deploymentDataList);
    const sortedDays = Array.from(combined.keys()).sort();

    if (sortedDays.length === 0) return [];

    const curve: number[] = [];
    let equity = 1; // Normalised starting value
    for (const day of sortedDays) {
      equity += combined.get(day)!;
      curve.push(equity);
    }
    return curve;
  }

  /**
   * Aggregate total P&L by strategy name across all deployments.
   */
  private aggregateByStrategy(
    deploymentDataList: DeploymentPnlData[],
  ): { name: string; pnl: number }[] {
    const map = new Map<string, number>();
    for (const data of deploymentDataList) {
      map.set(
        data.strategyName,
        (map.get(data.strategyName) ?? 0) + data.totalPnl,
      );
    }
    return Array.from(map.entries()).map(([name, pnl]) => ({ name, pnl }));
  }

  /**
   * Return an empty PortfolioPerformance for portfolios that have no data.
   */
  private emptyPerformance(portfolioId: string): PortfolioPerformance {
    return {
      portfolioId,
      totalStrategies: 0,
      activeDeployments: 0,
      totalPnl: 0,
      roi: 0,
      sharpeRatio: 0,
      maxDrawdown: 0,
      bestStrategy: null,
      worstStrategy: null,
    };
  }
}
