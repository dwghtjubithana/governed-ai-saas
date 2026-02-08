import { Injectable } from '@nestjs/common';
import { BacktestMetrics, TradeRecord } from './backtest.types';

const EMPTY_METRICS: BacktestMetrics = {
  totalTrades: 0,
  winRate: 0,
  maxDrawdown: 0,
  roi: 0,
  profitFactor: 0,
  sharpeRatio: 0,
  totalPips: 0,
  averagePips: 0,
  maxConsecutiveWins: 0,
  maxConsecutiveLosses: 0,
  sortinoRatio: 0,
  calmarRatio: 0,
  expectancy: 0,
  averageWin: 0,
  averageLoss: 0,
  maxDrawdownDuration: 0,
  recoveryFactor: 0,
  payoffRatio: 0,
  totalCommissions: 0,
  totalSlippage: 0,
  netProfitAfterCosts: 0,
};

@Injectable()
export class MetricsCalculatorService {
  calculate(trades: TradeRecord[], lotSize: number): BacktestMetrics {
    if (trades.length === 0) {
      return { ...EMPTY_METRICS };
    }

    const totalTrades = trades.length;
    const wins = trades.filter((t) => t.profitLoss > 0);
    const losses = trades.filter((t) => t.profitLoss <= 0);

    // Win rate
    const winRate = parseFloat((wins.length / totalTrades).toFixed(4));

    // Total pips and average
    const totalPips = parseFloat(
      trades.reduce((sum, t) => sum + t.pips, 0).toFixed(1),
    );
    const averagePips = parseFloat((totalPips / totalTrades).toFixed(1));

    // Profit factor = gross profit / gross loss
    const grossProfit = wins.reduce((sum, t) => sum + t.profitLoss, 0);
    const grossLoss = Math.abs(
      losses.reduce((sum, t) => sum + t.profitLoss, 0),
    );
    const profitFactor =
      grossLoss === 0
        ? grossProfit > 0
          ? 999
          : 0
        : parseFloat((grossProfit / grossLoss).toFixed(4));

    // ROI = total P/L / initial capital
    const initialCapital = lotSize * 100_000;
    const totalPL = trades.reduce((sum, t) => sum + t.profitLoss, 0);
    const roi = parseFloat((totalPL / initialCapital).toFixed(4));

    // Max drawdown from equity curve
    const { maxDrawdown, maxDrawdownDuration } = this.calculateMaxDrawdownWithDuration(trades);

    // Sharpe ratio (annualized)
    const sharpeRatio = this.calculateSharpeRatio(trades);

    // Sortino ratio (uses only downside deviation)
    const sortinoRatio = this.calculateSortinoRatio(trades);

    // Consecutive wins/losses
    const { maxConsecutiveWins, maxConsecutiveLosses } =
      this.calculateConsecutive(trades);

    // Average win / loss
    const averageWin = wins.length > 0
      ? parseFloat((grossProfit / wins.length).toFixed(2))
      : 0;
    const averageLoss = losses.length > 0
      ? parseFloat((grossLoss / losses.length).toFixed(2))
      : 0;

    // Payoff ratio = average win / average loss
    const payoffRatio = averageLoss === 0
      ? averageWin > 0 ? 999 : 0
      : parseFloat((averageWin / averageLoss).toFixed(4));

    // Expectancy = (winRate * avgWin) - (lossRate * avgLoss)
    const lossRate = 1 - winRate;
    const expectancy = parseFloat(
      (winRate * averageWin - lossRate * averageLoss).toFixed(2),
    );

    // Recovery factor = net profit / max drawdown (in currency)
    const peakEquity = this.getPeakEquity(trades);
    const maxDDAmount = peakEquity * maxDrawdown;
    const recoveryFactor = maxDDAmount === 0
      ? totalPL > 0 ? 999 : 0
      : parseFloat((totalPL / maxDDAmount).toFixed(4));

    // Calmar ratio = annualized return / max drawdown
    const tradingDays = this.estimateTradingDays(trades);
    const annualizedReturn = tradingDays > 0 ? (totalPL / initialCapital) * (252 / tradingDays) : 0;
    const calmarRatio = maxDrawdown === 0
      ? annualizedReturn > 0 ? 999 : 0
      : parseFloat((annualizedReturn / maxDrawdown).toFixed(4));

    // Net profit after costs (already included in profitLoss since friction is applied)
    const netProfitAfterCosts = parseFloat(totalPL.toFixed(2));

    return {
      totalTrades,
      winRate,
      maxDrawdown,
      roi,
      profitFactor,
      sharpeRatio,
      totalPips,
      averagePips,
      maxConsecutiveWins,
      maxConsecutiveLosses,
      sortinoRatio,
      calmarRatio,
      expectancy,
      averageWin,
      averageLoss,
      maxDrawdownDuration,
      recoveryFactor,
      payoffRatio,
      totalCommissions: 0, // tracked at trade level
      totalSlippage: 0,    // tracked at trade level
      netProfitAfterCosts,
    };
  }

  private calculateMaxDrawdownWithDuration(trades: TradeRecord[]): {
    maxDrawdown: number;
    maxDrawdownDuration: number;
  } {
    let equity = 0;
    let peak = 0;
    let maxDd = 0;
    let maxDdDuration = 0;
    let currentDdStart = -1;

    for (let i = 0; i < trades.length; i++) {
      equity += trades[i].profitLoss;
      if (equity > peak) {
        peak = equity;
        currentDdStart = -1; // reset drawdown period
      } else {
        if (currentDdStart === -1) currentDdStart = i;
      }

      const dd = peak - equity;
      if (dd > maxDd) {
        maxDd = dd;
        if (currentDdStart >= 0) {
          maxDdDuration = i - currentDdStart + 1;
        }
      }
    }

    if (peak <= 0) {
      return { maxDrawdown: maxDd > 0 ? 1 : 0, maxDrawdownDuration: maxDdDuration };
    }
    return {
      maxDrawdown: parseFloat((maxDd / peak).toFixed(4)),
      maxDrawdownDuration: maxDdDuration,
    };
  }

  private calculateSharpeRatio(trades: TradeRecord[]): number {
    if (trades.length < 2) return 0;

    const returns = trades.map((t) => t.profitLoss);
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance =
      returns.reduce((sum, r) => sum + (r - mean) ** 2, 0) /
      (returns.length - 1);
    const stdDev = Math.sqrt(variance);

    if (stdDev === 0) return mean > 0 ? 999 : 0;

    const annualizationFactor = Math.sqrt(252);
    return parseFloat(((mean / stdDev) * annualizationFactor).toFixed(4));
  }

  private calculateSortinoRatio(trades: TradeRecord[]): number {
    if (trades.length < 2) return 0;

    const returns = trades.map((t) => t.profitLoss);
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;

    // Only use negative returns for downside deviation
    const negativeReturns = returns.filter((r) => r < 0);
    if (negativeReturns.length === 0) return mean > 0 ? 999 : 0;

    const downsideVariance =
      negativeReturns.reduce((sum, r) => sum + r ** 2, 0) / negativeReturns.length;
    const downsideDev = Math.sqrt(downsideVariance);

    if (downsideDev === 0) return mean > 0 ? 999 : 0;

    const annualizationFactor = Math.sqrt(252);
    return parseFloat(((mean / downsideDev) * annualizationFactor).toFixed(4));
  }

  private calculateConsecutive(trades: TradeRecord[]): {
    maxConsecutiveWins: number;
    maxConsecutiveLosses: number;
  } {
    let maxWins = 0;
    let maxLosses = 0;
    let currentWins = 0;
    let currentLosses = 0;

    for (const trade of trades) {
      if (trade.profitLoss > 0) {
        currentWins++;
        currentLosses = 0;
        if (currentWins > maxWins) maxWins = currentWins;
      } else {
        currentLosses++;
        currentWins = 0;
        if (currentLosses > maxLosses) maxLosses = currentLosses;
      }
    }

    return {
      maxConsecutiveWins: maxWins,
      maxConsecutiveLosses: maxLosses,
    };
  }

  private getPeakEquity(trades: TradeRecord[]): number {
    let equity = 0;
    let peak = 0;
    for (const trade of trades) {
      equity += trade.profitLoss;
      if (equity > peak) peak = equity;
    }
    return peak;
  }

  private estimateTradingDays(trades: TradeRecord[]): number {
    if (trades.length < 2) return 1;
    const firstDate = trades[0].entryDate;
    const lastDate = trades[trades.length - 1].exitDate;
    const msPerDay = 24 * 60 * 60 * 1000;
    const calendarDays = (new Date(lastDate).getTime() - new Date(firstDate).getTime()) / msPerDay;
    // Approximate trading days as ~71% of calendar days
    return Math.max(1, Math.round(calendarDays * 0.71));
  }
}
