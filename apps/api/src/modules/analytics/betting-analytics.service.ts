import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface LeagueROI {
  league: string;
  totalBets: number;
  wins: number;
  losses: number;
  totalStaked: number;
  totalPnl: number;
  roi: number;
  yield: number; // PnL / total staked
}

export interface OddsRangeROI {
  range: string;
  minOdds: number;
  maxOdds: number;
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

@Injectable()
export class BettingAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * P&L breakdown by event name patterns (approximate league grouping).
   */
  async getROIByLeague(deploymentId: string): Promise<LeagueROI[]> {
    const bets = await this.prisma.bet.findMany({
      where: {
        deploymentId,
        status: { in: ['won', 'lost'] },
      },
      select: {
        eventName: true,
        stake: true,
        profitLoss: true,
        status: true,
      },
    });

    // Group by event prefix (approximate league)
    const groups = new Map<string, {
      bets: number; wins: number; losses: number;
      staked: number; pnl: number;
    }>();

    for (const bet of bets) {
      // Use full event name as grouping key (events from same league will have consistent naming)
      const league = this.extractLeagueFromEvent(bet.eventName);
      const group = groups.get(league) ?? { bets: 0, wins: 0, losses: 0, staked: 0, pnl: 0 };

      group.bets++;
      group.staked += bet.stake;
      group.pnl += bet.profitLoss ?? 0;
      if (bet.status === 'won') group.wins++;
      else group.losses++;

      groups.set(league, group);
    }

    return Array.from(groups.entries()).map(([league, g]) => ({
      league,
      totalBets: g.bets,
      wins: g.wins,
      losses: g.losses,
      totalStaked: parseFloat(g.staked.toFixed(2)),
      totalPnl: parseFloat(g.pnl.toFixed(2)),
      roi: g.staked > 0 ? parseFloat((g.pnl / g.staked * 100).toFixed(2)) : 0,
      yield: g.staked > 0 ? parseFloat((g.pnl / g.staked * 100).toFixed(2)) : 0,
    })).sort((a, b) => b.roi - a.roi);
  }

  /**
   * Performance by odds range.
   */
  async getROIByOddsRange(deploymentId: string): Promise<OddsRangeROI[]> {
    const bets = await this.prisma.bet.findMany({
      where: {
        deploymentId,
        status: { in: ['won', 'lost'] },
      },
      select: {
        odds: true,
        stake: true,
        profitLoss: true,
        status: true,
      },
    });

    const ranges = [
      { label: '1.0 - 1.5', min: 1.0, max: 1.5 },
      { label: '1.5 - 2.0', min: 1.5, max: 2.0 },
      { label: '2.0 - 3.0', min: 2.0, max: 3.0 },
      { label: '3.0 - 5.0', min: 3.0, max: 5.0 },
      { label: '5.0+', min: 5.0, max: Infinity },
    ];

    return ranges.map((range) => {
      const rangebets = bets.filter(
        (b) => b.odds >= range.min && b.odds < range.max,
      );

      const wins = rangebets.filter((b) => b.status === 'won').length;
      const totalStaked = rangebets.reduce((sum, b) => sum + b.stake, 0);
      const totalPnl = rangebets.reduce((sum, b) => sum + (b.profitLoss ?? 0), 0);

      return {
        range: range.label,
        minOdds: range.min,
        maxOdds: range.max === Infinity ? 999 : range.max,
        totalBets: rangebets.length,
        wins,
        totalStaked: parseFloat(totalStaked.toFixed(2)),
        totalPnl: parseFloat(totalPnl.toFixed(2)),
        roi: totalStaked > 0 ? parseFloat((totalPnl / totalStaked * 100).toFixed(2)) : 0,
      };
    });
  }

  /**
   * Model accuracy: parse signalReason to extract model probabilities and compare with outcomes.
   */
  async getModelAccuracy(deploymentId: string): Promise<ModelAccuracy> {
    const bets = await this.prisma.bet.findMany({
      where: {
        deploymentId,
        status: { in: ['won', 'lost'] },
        signalReason: { not: null },
      },
      select: {
        signalReason: true,
        status: true,
      },
    });

    // Parse model probability from signalReason
    const predictions: { prob: number; won: boolean }[] = [];

    for (const bet of bets) {
      if (!bet.signalReason) continue;
      const match = bet.signalReason.match(/Model prob:\s*([\d.]+)%/);
      if (!match) continue;

      predictions.push({
        prob: parseFloat(match[1]) / 100,
        won: bet.status === 'won',
      });
    }

    const totalPredictions = predictions.length;
    const correctPredictions = predictions.filter(
      (p) => (p.prob > 0.5 && p.won) || (p.prob <= 0.5 && !p.won),
    ).length;

    // Calibration: group by probability bucket
    const buckets = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0];
    const calibration = buckets.map((upperBound) => {
      const lower = upperBound - 0.1;
      const inBucket = predictions.filter(
        (p) => p.prob >= lower && p.prob < upperBound,
      );
      const winCount = inBucket.filter((p) => p.won).length;
      return {
        predictedProb: parseFloat((lower + 0.05).toFixed(2)),
        actualWinRate: inBucket.length > 0
          ? parseFloat((winCount / inBucket.length).toFixed(4))
          : 0,
        count: inBucket.length,
      };
    }).filter((b) => b.count > 0);

    return {
      totalPredictions,
      correctPredictions,
      accuracy: totalPredictions > 0
        ? parseFloat((correctPredictions / totalPredictions).toFixed(4))
        : 0,
      calibration,
    };
  }

  // ─── Private ─────────────────────────────────────────────────────────

  private extractLeagueFromEvent(eventName: string): string {
    // Try to extract common team pairs as league proxy
    // Events like "Arsenal vs Chelsea" — group by first team as league approximation
    const parts = eventName.split(' vs ');
    if (parts.length >= 2) {
      // Use both teams to create a more specific grouping
      return eventName;
    }
    return eventName;
  }
}
