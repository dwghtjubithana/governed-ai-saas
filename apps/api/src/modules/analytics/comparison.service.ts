import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface VersionComparison {
  versionId: string;
  version: number;
  label: string | null;
  metrics: Record<string, number>;
}

export interface OptimizationHint {
  severity: 'info' | 'warning' | 'critical';
  category: string;
  message: string;
  suggestion: string;
}

@Injectable()
export class ComparisonService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Compare metrics across strategy versions.
   */
  async compareVersions(versionIds: string[]): Promise<VersionComparison[]> {
    const versions = await this.prisma.strategyVersion.findMany({
      where: { id: { in: versionIds } },
      select: { id: true, version: true, label: true, metrics: true },
    });

    return versions.map((v) => ({
      versionId: v.id,
      version: v.version,
      label: v.label,
      metrics: (v.metrics ?? {}) as Record<string, number>,
    }));
  }

  /**
   * Rank versions by a specific metric.
   */
  async rankVersions(
    strategyId: string,
    metric: string,
    ascending = false,
  ): Promise<VersionComparison[]> {
    const versions = await this.prisma.strategyVersion.findMany({
      where: { strategyId },
      select: { id: true, version: true, label: true, metrics: true },
    });

    const comparisons = versions.map((v) => ({
      versionId: v.id,
      version: v.version,
      label: v.label,
      metrics: (v.metrics ?? {}) as Record<string, number>,
    }));

    return comparisons.sort((a, b) => {
      const aVal = a.metrics[metric] ?? 0;
      const bVal = b.metrics[metric] ?? 0;
      return ascending ? aVal - bVal : bVal - aVal;
    });
  }

  /**
   * Generate optimization hints from version metrics.
   */
  getOptimizationHints(metrics: Record<string, number>): OptimizationHint[] {
    const hints: OptimizationHint[] = [];

    const winRate = metrics.winRate ?? 0;
    const maxDrawdown = metrics.maxDrawdown ?? 0;
    const profitFactor = metrics.profitFactor ?? 0;
    const totalTrades = metrics.totalTrades ?? 0;
    const sharpeRatio = metrics.sharpeRatio ?? 0;

    // Drawdown analysis
    if (maxDrawdown > 0.3) {
      hints.push({
        severity: 'critical',
        category: 'Risk',
        message: `High max drawdown (${(maxDrawdown * 100).toFixed(1)}%)`,
        suggestion: 'Consider tighter stop losses, reducing position size, or adding a trailing stop.',
      });
    } else if (maxDrawdown > 0.15) {
      hints.push({
        severity: 'warning',
        category: 'Risk',
        message: `Moderate drawdown (${(maxDrawdown * 100).toFixed(1)}%)`,
        suggestion: 'Review risk per trade. A drawdown filter or regime detection could help.',
      });
    }

    // Win rate + profit factor analysis
    if (winRate < 0.4 && profitFactor > 1.5) {
      hints.push({
        severity: 'info',
        category: 'Style',
        message: `Low win rate (${(winRate * 100).toFixed(1)}%) but good profit factor (${profitFactor.toFixed(2)})`,
        suggestion: 'Winners are much larger than losers. Consider letting winners run even longer.',
      });
    }

    if (winRate > 0.6 && profitFactor < 1.2) {
      hints.push({
        severity: 'warning',
        category: 'Style',
        message: `High win rate (${(winRate * 100).toFixed(1)}%) but low profit factor (${profitFactor.toFixed(2)})`,
        suggestion: 'Losses are disproportionately large. Tighten stop losses to cut losing trades shorter.',
      });
    }

    // Sample size
    if (totalTrades < 30) {
      hints.push({
        severity: 'warning',
        category: 'Confidence',
        message: `Small sample size (${totalTrades} trades)`,
        suggestion: 'Run a longer backtest or more paper trading sessions for statistically significant results.',
      });
    }

    // Sharpe ratio
    if (sharpeRatio < 0.5 && totalTrades >= 30) {
      hints.push({
        severity: 'warning',
        category: 'Efficiency',
        message: `Low Sharpe ratio (${sharpeRatio.toFixed(2)})`,
        suggestion: 'Returns are inconsistent. Consider adding a trend filter or reducing trade frequency in choppy markets.',
      });
    } else if (sharpeRatio > 3 && totalTrades < 50) {
      hints.push({
        severity: 'info',
        category: 'Confidence',
        message: `Very high Sharpe ratio (${sharpeRatio.toFixed(2)}) — may be overfit`,
        suggestion: 'Run walk-forward validation to check if this performance holds out-of-sample.',
      });
    }

    // Profit factor thresholds
    if (profitFactor < 1 && totalTrades >= 20) {
      hints.push({
        severity: 'critical',
        category: 'Performance',
        message: 'Strategy is losing money (profit factor < 1)',
        suggestion: 'Review entry logic, consider different indicators, or test on a different timeframe.',
      });
    }

    return hints;
  }
}
