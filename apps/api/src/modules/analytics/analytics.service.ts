import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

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
  var95: number; // Value at Risk (95% confidence)
  var99: number;
  expectedShortfall: number;
  maxAdverseExcursion: number;
  maxFavorableExcursion: number;
  exposurePercentage: number;
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Get comprehensive performance summary for a deployment.
   */
  async getPerformanceSummary(deploymentId: string): Promise<PerformanceSummary | null> {
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: {
        strategyVersion: { include: { strategy: true } },
        paperAccount: true,
        liveAccount: true,
        bettingAccount: true,
      },
    });

    if (!deployment) return null;

    const lane = deployment.strategyVersion?.strategy?.lane ?? 'trading';
    const mode = deployment.mode;

    if (lane === 'trading') {
      return this.tradingPerformance(deploymentId, lane, mode);
    } else {
      return this.bettingPerformance(deploymentId, lane, mode);
    }
  }

  /**
   * Get drawdown analysis for a deployment.
   */
  async getDrawdownAnalysis(deploymentId: string): Promise<DrawdownPeriod[]> {
    // Try paper equity first, then live, then bankroll
    const paperEquity = await this.prisma.paperEquityPoint.findMany({
      where: { account: { deploymentId } },
      orderBy: { timestamp: 'asc' },
    });

    if (paperEquity.length > 0) {
      return this.calculateDrawdowns(paperEquity.map((p) => ({
        value: p.equity,
        date: p.timestamp.toISOString(),
      })));
    }

    const liveEquity = await this.prisma.liveEquityPoint.findMany({
      where: { account: { deploymentId } },
      orderBy: { timestamp: 'asc' },
    });

    if (liveEquity.length > 0) {
      return this.calculateDrawdowns(liveEquity.map((p) => ({
        value: p.equity,
        date: p.timestamp.toISOString(),
      })));
    }

    const bankrollPoints = await this.prisma.bankrollPoint.findMany({
      where: { account: { deploymentId } },
      orderBy: { timestamp: 'asc' },
    });

    if (bankrollPoints.length > 0) {
      return this.calculateDrawdowns(bankrollPoints.map((p) => ({
        value: p.bankroll,
        date: p.timestamp.toISOString(),
      })));
    }

    return [];
  }

  /**
   * Time-based P&L analysis.
   */
  async getTimeAnalysis(deploymentId: string): Promise<TimeAnalysis> {
    const result: TimeAnalysis = {
      byHour: {},
      byDayOfWeek: {},
      byMonth: {},
    };

    // Try paper positions first
    const paperPositions = await this.prisma.paperPosition.findMany({
      where: { deploymentId, status: 'closed' },
      select: { profitLoss: true, closedAt: true },
    });

    if (paperPositions.length > 0) {
      for (const pos of paperPositions) {
        if (!pos.closedAt || pos.profitLoss === null) continue;
        this.addToTimeAnalysis(result, pos.closedAt, pos.profitLoss);
      }
      return result;
    }

    // Try live positions
    const livePositions = await this.prisma.livePosition.findMany({
      where: { deploymentId, status: 'closed' },
      select: { profitLoss: true, closedAt: true },
    });

    if (livePositions.length > 0) {
      for (const pos of livePositions) {
        if (!pos.closedAt || pos.profitLoss === null) continue;
        this.addToTimeAnalysis(result, pos.closedAt, pos.profitLoss);
      }
      return result;
    }

    // Try bets
    const bets = await this.prisma.bet.findMany({
      where: { deploymentId, status: { in: ['won', 'lost'] } },
      select: { profitLoss: true, settledAt: true },
    });

    for (const bet of bets) {
      if (!bet.settledAt || bet.profitLoss === null) continue;
      this.addToTimeAnalysis(result, bet.settledAt, bet.profitLoss);
    }

    return result;
  }

  /**
   * Risk metrics for a deployment.
   */
  async getRiskMetrics(deploymentId: string): Promise<RiskMetrics> {
    const returns = await this.getTradeReturns(deploymentId);

    if (returns.length === 0) {
      return {
        var95: 0, var99: 0, expectedShortfall: 0,
        maxAdverseExcursion: 0, maxFavorableExcursion: 0,
        exposurePercentage: 0,
      };
    }

    // Sort returns for percentile calculation
    const sorted = [...returns].sort((a, b) => a - b);

    // VaR at 95% confidence (5th percentile of losses)
    const var95Index = Math.floor(sorted.length * 0.05);
    const var95 = Math.abs(sorted[var95Index] ?? 0);

    // VaR at 99%
    const var99Index = Math.floor(sorted.length * 0.01);
    const var99 = Math.abs(sorted[var99Index] ?? 0);

    // Expected shortfall (average of losses beyond VaR95)
    const tailLosses = sorted.slice(0, var95Index + 1);
    const expectedShortfall = tailLosses.length > 0
      ? Math.abs(tailLosses.reduce((a, b) => a + b, 0) / tailLosses.length)
      : 0;

    // Max favorable/adverse excursion
    const maxAdverseExcursion = Math.abs(Math.min(...returns, 0));
    const maxFavorableExcursion = Math.max(...returns, 0);

    return {
      var95: parseFloat(var95.toFixed(2)),
      var99: parseFloat(var99.toFixed(2)),
      expectedShortfall: parseFloat(expectedShortfall.toFixed(2)),
      maxAdverseExcursion: parseFloat(maxAdverseExcursion.toFixed(2)),
      maxFavorableExcursion: parseFloat(maxFavorableExcursion.toFixed(2)),
      exposurePercentage: 0, // Calculated at deployment level
    };
  }

  // ─── Private Helpers ─────────────────────────────────────────────────

  private async tradingPerformance(
    deploymentId: string,
    lane: string,
    mode: string,
  ): Promise<PerformanceSummary> {
    const positions = mode === 'paper'
      ? await this.prisma.paperPosition.findMany({
          where: { deploymentId, status: 'closed' },
          select: { profitLoss: true, pips: true },
        })
      : await this.prisma.livePosition.findMany({
          where: { deploymentId, status: 'closed' },
          select: { profitLoss: true, pips: true },
        });

    const pnls = positions.map((p) => p.profitLoss ?? 0);
    return this.buildSummary(deploymentId, lane, mode, pnls);
  }

  private async bettingPerformance(
    deploymentId: string,
    lane: string,
    mode: string,
  ): Promise<PerformanceSummary> {
    const bets = await this.prisma.bet.findMany({
      where: { deploymentId, status: { in: ['won', 'lost'] } },
      select: { profitLoss: true },
    });

    const pnls = bets.map((b) => b.profitLoss ?? 0);
    return this.buildSummary(deploymentId, lane, mode, pnls);
  }

  private buildSummary(
    deploymentId: string,
    lane: string,
    mode: string,
    pnls: number[],
  ): PerformanceSummary {
    const totalTrades = pnls.length;
    if (totalTrades === 0) {
      return {
        deploymentId, lane, mode, totalTrades: 0,
        winRate: 0, profitLoss: 0, roi: 0, sharpeRatio: 0, sortinoRatio: 0,
        calmarRatio: 0, maxDrawdown: 0, maxDrawdownDuration: 0, profitFactor: 0,
        expectancy: 0, recoveryFactor: 0, avgWin: 0, avgLoss: 0, payoffRatio: 0,
        bestTrade: 0, worstTrade: 0,
      };
    }

    const wins = pnls.filter((p) => p > 0);
    const losses = pnls.filter((p) => p <= 0);
    const winRate = wins.length / totalTrades;
    const totalPnl = pnls.reduce((a, b) => a + b, 0);

    const grossProfit = wins.reduce((a, b) => a + b, 0);
    const grossLoss = Math.abs(losses.reduce((a, b) => a + b, 0));

    const avgWin = wins.length > 0 ? grossProfit / wins.length : 0;
    const avgLoss = losses.length > 0 ? grossLoss / losses.length : 0;

    const profitFactor = grossLoss === 0 ? (grossProfit > 0 ? 999 : 0) : grossProfit / grossLoss;
    const payoffRatio = avgLoss === 0 ? (avgWin > 0 ? 999 : 0) : avgWin / avgLoss;
    const expectancy = winRate * avgWin - (1 - winRate) * avgLoss;

    // Drawdown
    let equity = 0, peak = 0, maxDd = 0, ddDuration = 0, ddStart = -1;
    for (let i = 0; i < pnls.length; i++) {
      equity += pnls[i];
      if (equity > peak) { peak = equity; ddStart = -1; }
      else if (ddStart === -1) ddStart = i;

      const dd = peak > 0 ? (peak - equity) / peak : 0;
      if (dd > maxDd) {
        maxDd = dd;
        ddDuration = ddStart >= 0 ? i - ddStart + 1 : 0;
      }
    }

    // Sharpe
    const mean = totalPnl / totalTrades;
    const variance = pnls.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (totalTrades - 1 || 1);
    const stdDev = Math.sqrt(variance);
    const sharpeRatio = stdDev === 0 ? (mean > 0 ? 999 : 0) : (mean / stdDev) * Math.sqrt(252);

    // Sortino
    const negReturns = pnls.filter((r) => r < 0);
    const downsideDev = negReturns.length > 0
      ? Math.sqrt(negReturns.reduce((sum, r) => sum + r ** 2, 0) / negReturns.length)
      : 0;
    const sortinoRatio = downsideDev === 0 ? (mean > 0 ? 999 : 0) : (mean / downsideDev) * Math.sqrt(252);

    const recoveryFactor = maxDd > 0 && peak > 0 ? totalPnl / (peak * maxDd) : 0;
    const calmarRatio = maxDd === 0 ? 0 : (totalPnl / totalTrades * 252) / maxDd;

    return {
      deploymentId, lane, mode, totalTrades,
      winRate: parseFloat(winRate.toFixed(4)),
      profitLoss: parseFloat(totalPnl.toFixed(2)),
      roi: peak > 0 ? parseFloat((totalPnl / peak).toFixed(4)) : 0,
      sharpeRatio: parseFloat(sharpeRatio.toFixed(4)),
      sortinoRatio: parseFloat(sortinoRatio.toFixed(4)),
      calmarRatio: parseFloat(calmarRatio.toFixed(4)),
      maxDrawdown: parseFloat(maxDd.toFixed(4)),
      maxDrawdownDuration: ddDuration,
      profitFactor: parseFloat(profitFactor.toFixed(4)),
      expectancy: parseFloat(expectancy.toFixed(2)),
      recoveryFactor: parseFloat(recoveryFactor.toFixed(4)),
      avgWin: parseFloat(avgWin.toFixed(2)),
      avgLoss: parseFloat(avgLoss.toFixed(2)),
      payoffRatio: parseFloat(payoffRatio.toFixed(4)),
      bestTrade: Math.max(...pnls),
      worstTrade: Math.min(...pnls),
    };
  }

  private calculateDrawdowns(
    points: { value: number; date: string }[],
  ): DrawdownPeriod[] {
    const drawdowns: DrawdownPeriod[] = [];
    let peak = points[0]?.value ?? 0;
    let peakDate = points[0]?.date ?? '';
    let trough = peak;
    let troughDate = peakDate;
    let inDrawdown = false;
    let startDate = '';

    for (const point of points) {
      if (point.value > peak) {
        if (inDrawdown) {
          drawdowns.push({
            startDate,
            endDate: point.date,
            peakValue: peak,
            troughValue: trough,
            drawdownPct: parseFloat(((peak - trough) / peak * 100).toFixed(2)),
            durationBars: 0,
            recovered: true,
          });
          inDrawdown = false;
        }
        peak = point.value;
        peakDate = point.date;
        trough = peak;
        troughDate = peakDate;
      } else {
        if (!inDrawdown) {
          startDate = peakDate;
          inDrawdown = true;
        }
        if (point.value < trough) {
          trough = point.value;
          troughDate = point.date;
        }
      }
    }

    // Add current drawdown if still in one
    if (inDrawdown) {
      drawdowns.push({
        startDate,
        endDate: null,
        peakValue: peak,
        troughValue: trough,
        drawdownPct: parseFloat(((peak - trough) / peak * 100).toFixed(2)),
        durationBars: 0,
        recovered: false,
      });
    }

    return drawdowns.sort((a, b) => b.drawdownPct - a.drawdownPct);
  }

  private addToTimeAnalysis(
    result: TimeAnalysis,
    date: Date,
    pnl: number,
  ): void {
    const hour = date.getUTCHours();
    const dow = date.getUTCDay();
    const month = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    const isWin = pnl > 0;

    // By hour
    if (!result.byHour[hour]) result.byHour[hour] = { pnl: 0, count: 0, winRate: 0 };
    result.byHour[hour].pnl += pnl;
    result.byHour[hour].count++;

    // By day of week
    if (!result.byDayOfWeek[dow]) result.byDayOfWeek[dow] = { pnl: 0, count: 0, winRate: 0 };
    result.byDayOfWeek[dow].pnl += pnl;
    result.byDayOfWeek[dow].count++;

    // By month
    if (!result.byMonth[month]) result.byMonth[month] = { pnl: 0, count: 0, winRate: 0 };
    result.byMonth[month].pnl += pnl;
    result.byMonth[month].count++;

    // Recalculate win rates (running count of wins)
    // Store win count temporarily in winRate, normalize at end
    if (isWin) {
      result.byHour[hour].winRate++;
      result.byDayOfWeek[dow].winRate++;
      result.byMonth[month].winRate++;
    }
  }

  private async getTradeReturns(deploymentId: string): Promise<number[]> {
    const paperPositions = await this.prisma.paperPosition.findMany({
      where: { deploymentId, status: 'closed' },
      select: { profitLoss: true },
    });

    if (paperPositions.length > 0) {
      return paperPositions.map((p) => p.profitLoss ?? 0);
    }

    const livePositions = await this.prisma.livePosition.findMany({
      where: { deploymentId, status: 'closed' },
      select: { profitLoss: true },
    });

    if (livePositions.length > 0) {
      return livePositions.map((p) => p.profitLoss ?? 0);
    }

    const bets = await this.prisma.bet.findMany({
      where: { deploymentId, status: { in: ['won', 'lost'] } },
      select: { profitLoss: true },
    });

    return bets.map((b) => b.profitLoss ?? 0);
  }
}
