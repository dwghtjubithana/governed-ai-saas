import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { EloModelService } from './models/elo-model.service';
import { PoissonModelService } from './models/poisson-model.service';
import { ValueFinderService } from './models/value-finder.service';
import { TeamStatsService } from './team-stats.service';
import { ModelPrediction, NormalizedEvent, NormalizedOdds } from './sports-data.types';

export interface SportsBacktestConfig {
  sport: string;
  league?: string;
  model: 'elo' | 'poisson' | 'composite';
  stakingMethod: 'flat' | 'kelly' | 'fractional_kelly';
  baseStake: number;
  initialBankroll: number;
  minEdge: number; // 0.03 = 3%
  minConfidence?: number; // 0-1
  allowedMarkets?: Array<'h2h' | 'spreads' | 'totals'>;
  allowedBookmakers?: string[];
  maxOddsAgeMinutes?: number;
  startDate?: string;
  endDate?: string;
}

export interface SportsBacktestResult {
  totalEvents: number;
  betsPlaced: number;
  wins: number;
  losses: number;
  initialBankroll: number;
  finalBankroll: number;
  roi: number;
  yield: number; // PnL / totalStaked
  accuracy: number; // wins / betsPlaced
  maxDrawdown: number;
  avgClv: number;
  clvPositiveRate: number;
  clvSamples: number;
  avgOddsAgeMinutes: number;
  skippedNoFreshOdds: number;
  skippedLowConfidence: number;
  bankrollCurve: { date: string; bankroll: number }[];
  monthlyReturns: { month: string; pnl: number; bets: number }[];
  byOddsRange: { range: string; bets: number; roi: number }[];
}

@Injectable()
export class SportsBacktestService {
  private readonly logger = new Logger(SportsBacktestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eloModel: EloModelService,
    private readonly poissonModel: PoissonModelService,
    private readonly valueFinder: ValueFinderService,
    private readonly teamStats: TeamStatsService,
  ) {}

  /**
   * Run a backtest of a betting strategy against historical completed events.
   *
   * For each event that has both odds snapshots AND a result:
   *   1. Get team stats at the time of the event
   *   2. Generate model prediction based on config.model
   *   3. Find value bets using ValueFinderService
   *   4. If edge > config.minEdge, simulate placing the bet
   *   5. Track bankroll changes over time
   *
   * Returns final metrics: ROI, yield, CLV, accuracy.
   */
  async runSportsBacktest(config: SportsBacktestConfig): Promise<SportsBacktestResult> {
    const emptyResult: SportsBacktestResult = {
      totalEvents: 0,
      betsPlaced: 0,
      wins: 0,
      losses: 0,
      initialBankroll: config.initialBankroll,
      finalBankroll: config.initialBankroll,
      roi: 0,
      yield: 0,
      accuracy: 0,
      maxDrawdown: 0,
      avgClv: 0,
      clvPositiveRate: 0,
      clvSamples: 0,
      avgOddsAgeMinutes: 0,
      skippedNoFreshOdds: 0,
      skippedLowConfidence: 0,
      bankrollCurve: [],
      monthlyReturns: [],
      byOddsRange: [],
    };

    // Build date filter
    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (config.startDate) dateFilter.gte = new Date(config.startDate);
    if (config.endDate) dateFilter.lte = new Date(config.endDate);

    // Query completed events within the date range and sport/league filter
    const events = await this.prisma.sportsEvent.findMany({
      where: {
        sport: config.sport,
        league: config.league || undefined,
        completed: true,
        result: { not: null },
        ...(Object.keys(dateFilter).length > 0 ? { commenceTime: dateFilter } : {}),
      },
      include: { odds: { orderBy: { timestamp: 'asc' } } },
      orderBy: { commenceTime: 'asc' },
    });

    if (events.length === 0) {
      this.logger.warn('No completed events found for backtest — returning empty result');
      return emptyResult;
    }

    // Track state throughout the backtest
    let bankroll = config.initialBankroll;
    let peakBankroll = bankroll;
    let maxDrawdown = 0;
    let totalStaked = 0;
    let wins = 0;
    let losses = 0;
    let skippedNoFreshOdds = 0;
    let skippedLowConfidence = 0;
    const clvValues: number[] = [];
    const oddsAgeValues: number[] = [];

    const bankrollCurve: { date: string; bankroll: number }[] = [];
    const monthlyMap = new Map<string, { pnl: number; bets: number }>();
    const oddsRangeMap = new Map<string, { bets: number; pnl: number; staked: number }>();

    let betsPlaced = 0;

    for (const event of events) {
      // Skip events with no odds snapshots
      if (!event.odds || event.odds.length === 0) continue;

      // Build a NormalizedEvent for the ValueFinderService
      const normalizedOdds: NormalizedOdds[] = event.odds.map((s) => ({
        bookmaker: s.bookmaker,
        market: s.market,
        timestamp: s.timestamp,
        homeOdds: s.homeOdds ?? undefined,
        awayOdds: s.awayOdds ?? undefined,
        drawOdds: s.drawOdds ?? undefined,
        overOdds: s.overOdds ?? undefined,
        underOdds: s.underOdds ?? undefined,
        line: s.line ?? undefined,
      }));

      const filteredOdds = this.filterOddsSnapshots(
        normalizedOdds,
        config.allowedMarkets,
        config.allowedBookmakers,
        event.commenceTime,
        config.maxOddsAgeMinutes,
      );

      if (filteredOdds.length === 0) {
        skippedNoFreshOdds++;
        continue;
      }

      const normalizedEvent: NormalizedEvent = {
        id: event.id,
        externalId: event.externalId,
        sport: event.sport,
        league: event.league,
        homeTeam: event.homeTeam,
        awayTeam: event.awayTeam,
        commenceTime: event.commenceTime,
        odds: filteredOdds,
      };

      // Generate prediction based on config model
      const prediction = await this.generatePrediction(
        normalizedEvent,
        config.model,
        config.sport,
        config.league ?? '',
      );

      if (
        typeof config.minConfidence === 'number' &&
        prediction.confidence < config.minConfidence
      ) {
        skippedLowConfidence++;
        continue;
      }

      // Use ValueFinderService to detect value bets
      const predictions = new Map<string, ModelPrediction>();
      predictions.set(event.externalId, prediction);
      const valueBets = this.valueFinder.findValueBets(
        [normalizedEvent],
        predictions,
        config.minEdge,
      );

      const closingOdds = this.getClosingOdds(
        normalizedOdds,
        config.allowedMarkets,
        config.allowedBookmakers,
        event.commenceTime,
      );

      // Place bets on each identified value opportunity
      for (const vb of valueBets) {
        const best = this.getBestOddsForSelection(filteredOdds, vb.selection);
        if (!best) continue;

        // Determine stake based on staking method
        const stake = this.calculateStake(
          config.stakingMethod,
          config.baseStake,
          bankroll,
          vb.edge,
          vb.bestOdds,
        );

        if (stake <= 0 || stake > bankroll) continue;

        // Determine if bet won
        const betWon = this.didBetWin(vb.selection, event.result as string);

        const prevBankroll = bankroll;
        bankroll = this.simulateBet(bankroll, stake, vb.bestOdds, betWon);
        const pnl = bankroll - prevBankroll;

        totalStaked += stake;
        betsPlaced++;

        if (betWon) {
          wins++;
        } else {
          losses++;
        }

        const oddsAgeMinutes = this.getOddsAgeMinutes(best.timestamp, event.commenceTime);
        if (oddsAgeMinutes !== null) {
          oddsAgeValues.push(oddsAgeMinutes);
        }

        const closing = this.pickClosingOddsForSelection(closingOdds, vb.selection);
        if (closing) {
          const clv = this.valueFinder.getClosingLineValue(vb.bestOdds, closing);
          clvValues.push(clv);
        }

        // Track bankroll peak and drawdown
        if (bankroll > peakBankroll) peakBankroll = bankroll;
        const drawdown = peakBankroll > 0 ? (peakBankroll - bankroll) / peakBankroll : 0;
        if (drawdown > maxDrawdown) maxDrawdown = drawdown;

        // Record bankroll curve point
        const dateStr = event.commenceTime.toISOString().slice(0, 10);
        bankrollCurve.push({ date: dateStr, bankroll: parseFloat(bankroll.toFixed(2)) });

        // Aggregate monthly returns
        const monthKey = event.commenceTime.toISOString().slice(0, 7); // YYYY-MM
        const monthly = monthlyMap.get(monthKey) ?? { pnl: 0, bets: 0 };
        monthly.pnl += pnl;
        monthly.bets += 1;
        monthlyMap.set(monthKey, monthly);

        // Aggregate by odds range
        const rangeKey = this.getOddsRange(vb.bestOdds);
        const rangeData = oddsRangeMap.get(rangeKey) ?? { bets: 0, pnl: 0, staked: 0 };
        rangeData.bets += 1;
        rangeData.pnl += pnl;
        rangeData.staked += stake;
        oddsRangeMap.set(rangeKey, rangeData);
      }
    }

    // Build final result
    const totalPnl = bankroll - config.initialBankroll;
    const roi = config.initialBankroll > 0 ? totalPnl / config.initialBankroll : 0;
    const yieldPct = totalStaked > 0 ? totalPnl / totalStaked : 0;
    const accuracy = betsPlaced > 0 ? wins / betsPlaced : 0;
    const avgClv = clvValues.length > 0
      ? parseFloat((clvValues.reduce((sum, v) => sum + v, 0) / clvValues.length).toFixed(4))
      : 0;
    const clvPositiveRate = clvValues.length > 0
      ? parseFloat((clvValues.filter((v) => v > 0).length / clvValues.length).toFixed(4))
      : 0;
    const avgOddsAgeMinutes = oddsAgeValues.length > 0
      ? parseFloat((oddsAgeValues.reduce((sum, v) => sum + v, 0) / oddsAgeValues.length).toFixed(2))
      : 0;

    const monthlyReturns = Array.from(monthlyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, data]) => ({
        month,
        pnl: parseFloat(data.pnl.toFixed(2)),
        bets: data.bets,
      }));

    const byOddsRange = Array.from(oddsRangeMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([range, data]) => ({
        range,
        bets: data.bets,
        roi: data.staked > 0
          ? parseFloat((data.pnl / data.staked).toFixed(4))
          : 0,
      }));

    return {
      totalEvents: events.length,
      betsPlaced,
      wins,
      losses,
      initialBankroll: config.initialBankroll,
      finalBankroll: parseFloat(bankroll.toFixed(2)),
      roi: parseFloat(roi.toFixed(4)),
      yield: parseFloat(yieldPct.toFixed(4)),
      accuracy: parseFloat(accuracy.toFixed(4)),
      maxDrawdown: parseFloat(maxDrawdown.toFixed(4)),
      avgClv,
      clvPositiveRate,
      clvSamples: clvValues.length,
      avgOddsAgeMinutes,
      skippedNoFreshOdds,
      skippedLowConfidence,
      bankrollCurve,
      monthlyReturns,
      byOddsRange,
    };
  }

  // ─── Private Helpers ─────────────────────────────────────────────────

  /**
   * Simulate a single bet settlement.
   * Returns the new bankroll after the bet resolves.
   */
  private simulateBet(
    bankroll: number,
    stake: number,
    odds: number,
    won: boolean,
  ): number {
    if (won) {
      // Win: profit = stake * (odds - 1)
      return bankroll + stake * (odds - 1);
    }
    // Loss: lose the stake
    return bankroll - stake;
  }

  /**
   * Calculate stake size based on the configured staking method.
   */
  private calculateStake(
    method: 'flat' | 'kelly' | 'fractional_kelly',
    baseStake: number,
    bankroll: number,
    edge: number,
    odds: number,
  ): number {
    switch (method) {
      case 'flat':
        return Math.min(baseStake, bankroll);

      case 'kelly': {
        const kellyFraction = this.valueFinder.calculateKellyStake(edge, odds, 1.0);
        return this.valueFinder.calculateStakeAmount(bankroll, kellyFraction);
      }

      case 'fractional_kelly': {
        // Quarter Kelly (default fraction in ValueFinderService)
        const kellyFraction = this.valueFinder.calculateKellyStake(edge, odds, 0.25);
        return this.valueFinder.calculateStakeAmount(bankroll, kellyFraction);
      }

      default:
        return Math.min(baseStake, bankroll);
    }
  }

  /**
   * Determine if a bet selection won based on the event result.
   */
  private didBetWin(
    selection: 'home' | 'away' | 'draw' | 'over' | 'under',
    eventResult: string,
  ): boolean {
    // For h2h markets
    if (selection === 'home' || selection === 'away' || selection === 'draw') {
      return selection === eventResult;
    }
    // Over/under markets cannot be reliably resolved without total goals data
    // in the current schema, so we skip them (treat as loss)
    return false;
  }

  /**
   * Generate a model prediction for an event using the configured model type.
   */
  private async generatePrediction(
    event: NormalizedEvent,
    model: 'elo' | 'poisson' | 'composite',
    sport: string,
    league: string,
  ): Promise<ModelPrediction> {
    const homeStats = await this.getOrCreateTeamStats(sport, league, event.homeTeam);
    const awayStats = await this.getOrCreateTeamStats(sport, league, event.awayTeam);

    switch (model) {
      case 'elo':
        return this.predictWithElo(homeStats, awayStats);

      case 'poisson':
        return this.predictWithPoisson(homeStats, awayStats, sport, league);

      case 'composite':
        return this.predictComposite(homeStats, awayStats, sport, league);

      default:
        return this.predictWithElo(homeStats, awayStats);
    }
  }

  private predictWithElo(
    homeStats: { eloRating: number; matchesPlayed: number },
    awayStats: { eloRating: number; matchesPlayed: number },
  ): ModelPrediction {
    const probs = this.eloModel.calculateThreeWayProbabilities(
      homeStats.eloRating,
      awayStats.eloRating,
    );
    const minMatches = Math.min(homeStats.matchesPlayed, awayStats.matchesPlayed);
    const confidence = Math.min(1, minMatches / 20);

    return {
      homeWinProb: probs.homeWinProb,
      drawProb: probs.drawProb,
      awayWinProb: probs.awayWinProb,
      confidence: parseFloat(confidence.toFixed(2)),
      model: 'elo',
    };
  }

  private async predictWithPoisson(
    homeStats: {
      eloRating: number;
      matchesPlayed: number;
      avgGoalsScored: number;
      avgGoalsConceded: number;
    },
    awayStats: {
      eloRating: number;
      matchesPlayed: number;
      avgGoalsScored: number;
      avgGoalsConceded: number;
    },
    sport: string,
    league: string,
  ): Promise<ModelPrediction> {
    const leagueAvg = await this.getLeagueAverages(sport, league);

    const homeStrength = this.poissonModel.calculateStrengths(
      homeStats.avgGoalsScored,
      homeStats.avgGoalsConceded,
      leagueAvg.avgScored,
      leagueAvg.avgConceded,
    );
    const awayStrength = this.poissonModel.calculateStrengths(
      awayStats.avgGoalsScored,
      awayStats.avgGoalsConceded,
      leagueAvg.avgScored,
      leagueAvg.avgConceded,
    );

    const result = this.poissonModel.predictMatchOutcome(
      homeStrength.attack,
      homeStrength.defense,
      awayStrength.attack,
      awayStrength.defense,
      leagueAvg.avgScored,
    );

    const minMatches = Math.min(homeStats.matchesPlayed, awayStats.matchesPlayed);
    const confidence = Math.min(1, minMatches / 20);

    return {
      homeWinProb: result.homeWinProb,
      drawProb: result.drawProb,
      awayWinProb: result.awayWinProb,
      confidence: parseFloat(confidence.toFixed(2)),
      model: 'poisson',
    };
  }

  private async predictComposite(
    homeStats: {
      eloRating: number;
      matchesPlayed: number;
      avgGoalsScored: number;
      avgGoalsConceded: number;
    },
    awayStats: {
      eloRating: number;
      matchesPlayed: number;
      avgGoalsScored: number;
      avgGoalsConceded: number;
    },
    sport: string,
    league: string,
  ): Promise<ModelPrediction> {
    const eloPred = this.predictWithElo(homeStats, awayStats);
    const poissonPred = await this.predictWithPoisson(homeStats, awayStats, sport, league);

    // Weighted average: ELO 40%, Poisson 60%
    const wElo = 0.4;
    const wPoisson = 0.6;

    return {
      homeWinProb: parseFloat(
        (eloPred.homeWinProb * wElo + poissonPred.homeWinProb * wPoisson).toFixed(4),
      ),
      drawProb: parseFloat(
        (eloPred.drawProb * wElo + poissonPred.drawProb * wPoisson).toFixed(4),
      ),
      awayWinProb: parseFloat(
        (eloPred.awayWinProb * wElo + poissonPred.awayWinProb * wPoisson).toFixed(4),
      ),
      confidence: parseFloat(
        Math.max(eloPred.confidence, poissonPred.confidence).toFixed(2),
      ),
      model: 'composite',
    };
  }

  private async getOrCreateTeamStats(sport: string, league: string, teamName: string) {
    const existing = await this.teamStats.getTeamStats(sport, league || 'default', teamName);
    if (existing) return existing;

    // Return sensible defaults when no stats exist
    return {
      eloRating: 1500,
      avgGoalsScored: 1.3,
      avgGoalsConceded: 1.1,
      matchesPlayed: 0,
      form: null as string | null,
      homeWinRate: 0,
      awayWinRate: 0,
    };
  }

  private async getLeagueAverages(
    sport: string,
    league: string,
  ): Promise<{ avgScored: number; avgConceded: number }> {
    const teams = await this.prisma.teamStats.findMany({
      where: { sport, league: league || 'default' },
    });

    if (teams.length === 0) {
      return { avgScored: 1.35, avgConceded: 1.35 };
    }

    const totalScored = teams.reduce((sum, t) => sum + t.avgGoalsScored, 0);
    const totalConceded = teams.reduce((sum, t) => sum + t.avgGoalsConceded, 0);

    return {
      avgScored: totalScored / teams.length,
      avgConceded: totalConceded / teams.length,
    };
  }

  /**
   * Classify odds into standard ranges for reporting.
   */
  private getOddsRange(odds: number): string {
    if (odds < 1.5) return '1.00-1.49';
    if (odds < 2.0) return '1.50-1.99';
    if (odds < 2.5) return '2.00-2.49';
    if (odds < 3.0) return '2.50-2.99';
    if (odds < 4.0) return '3.00-3.99';
    if (odds < 6.0) return '4.00-5.99';
    return '6.00+';
  }

  private filterOddsSnapshots(
    odds: NormalizedOdds[],
    allowedMarkets: SportsBacktestConfig['allowedMarkets'],
    allowedBookmakers: SportsBacktestConfig['allowedBookmakers'],
    commenceTime: Date,
    maxAgeMinutes?: number,
  ): NormalizedOdds[] {
    const markets = allowedMarkets?.length ? new Set(allowedMarkets) : null;
    const books = allowedBookmakers?.length
      ? new Set(allowedBookmakers.map((b) => b.toLowerCase()))
      : null;
    const maxAgeMs = typeof maxAgeMinutes === 'number' ? maxAgeMinutes * 60 * 1000 : null;

    return odds.filter((o) => {
      if (markets && !markets.has(o.market as 'h2h' | 'spreads' | 'totals')) {
        return false;
      }
      if (books && !books.has(o.bookmaker.toLowerCase())) {
        return false;
      }
      if (!o.timestamp) return false;
      if (o.timestamp > commenceTime) return false;
      if (maxAgeMs !== null) {
        const ageMs = commenceTime.getTime() - o.timestamp.getTime();
        if (ageMs > maxAgeMs) return false;
      }
      return true;
    });
  }

  private getClosingOdds(
    odds: NormalizedOdds[],
    allowedMarkets: SportsBacktestConfig['allowedMarkets'],
    allowedBookmakers: SportsBacktestConfig['allowedBookmakers'],
    commenceTime: Date,
  ) {
    const markets = allowedMarkets?.length ? new Set(allowedMarkets) : null;
    const books = allowedBookmakers?.length
      ? new Set(allowedBookmakers.map((b) => b.toLowerCase()))
      : null;

    const eligible = odds.filter((o) => {
      if (markets && !markets.has(o.market as 'h2h' | 'spreads' | 'totals')) return false;
      if (books && !books.has(o.bookmaker.toLowerCase())) return false;
      if (!o.timestamp) return false;
      return o.timestamp <= commenceTime;
    });

    return {
      home: this.pickBestOdds(eligible, 'homeOdds'),
      away: this.pickBestOdds(eligible, 'awayOdds'),
      draw: this.pickBestOdds(eligible, 'drawOdds'),
      over: this.pickBestOdds(eligible, 'overOdds'),
      under: this.pickBestOdds(eligible, 'underOdds'),
    };
  }

  private pickBestOdds(
    odds: NormalizedOdds[],
    field: 'homeOdds' | 'awayOdds' | 'drawOdds' | 'overOdds' | 'underOdds',
  ): number | null {
    let best: { odds: number; timestamp: Date } | null = null;
    for (const o of odds) {
      const value = o[field];
      if (!value || !o.timestamp) continue;
      if (!best || value > best.odds) {
        best = { odds: value, timestamp: o.timestamp };
      }
    }
    return best?.odds ?? null;
  }

  private getBestOddsForSelection(
    odds: NormalizedOdds[],
    selection: 'home' | 'away' | 'draw' | 'over' | 'under',
  ): { odds: number; timestamp: Date } | null {
    const fieldMap: Record<typeof selection, 'homeOdds' | 'awayOdds' | 'drawOdds' | 'overOdds' | 'underOdds'> = {
      home: 'homeOdds',
      away: 'awayOdds',
      draw: 'drawOdds',
      over: 'overOdds',
      under: 'underOdds',
    };
    const field = fieldMap[selection];
    let best: { odds: number; timestamp: Date } | null = null;
    for (const o of odds) {
      const value = o[field];
      if (!value || !o.timestamp) continue;
      if (!best || value > best.odds) {
        best = { odds: value, timestamp: o.timestamp };
      }
    }
    return best;
  }

  private pickClosingOddsForSelection(
    closing: { home: number | null; away: number | null; draw: number | null; over: number | null; under: number | null },
    selection: 'home' | 'away' | 'draw' | 'over' | 'under',
  ): number | null {
    switch (selection) {
      case 'home':
        return closing.home;
      case 'away':
        return closing.away;
      case 'draw':
        return closing.draw;
      case 'over':
        return closing.over;
      case 'under':
        return closing.under;
      default:
        return null;
    }
  }

  private getOddsAgeMinutes(timestamp: Date | undefined, commenceTime: Date): number | null {
    if (!timestamp) return null;
    const diffMs = commenceTime.getTime() - timestamp.getTime();
    if (diffMs < 0) return null;
    return parseFloat((diffMs / 60000).toFixed(2));
  }

  async runSportsBacktestRun(
    strategyVersionId: string,
    config: SportsBacktestConfig,
  ) {
    const run = await this.prisma.sportsBacktestRun.create({
      data: {
        strategyVersionId,
        status: 'queued',
        config: config as any,
        progress: 0,
      },
    });

    try {
      await this.prisma.sportsBacktestRun.update({
        where: { id: run.id },
        data: { status: 'running', startedAt: new Date(), progress: 10 },
      });

      const result = await this.runSportsBacktest(config);

      return await this.prisma.sportsBacktestRun.update({
        where: { id: run.id },
        data: {
          status: 'completed',
          metrics: result as any,
          completedAt: new Date(),
          progress: 100,
          summary: `Sports backtest completed (${config.sport}${config.league ? `/${config.league}` : ''})`,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.sportsBacktestRun.update({
        where: { id: run.id },
        data: {
          status: 'failed',
          error: message,
          completedAt: new Date(),
          progress: 100,
        },
      });
      throw error;
    }
  }

  async getSportsBacktestRun(id: string) {
    return this.prisma.sportsBacktestRun.findUnique({ where: { id } });
  }
}
