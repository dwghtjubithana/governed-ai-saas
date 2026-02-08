import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { TheOddsApiProvider } from './providers/the-odds-api.provider';
import { EloModelService } from './models/elo-model.service';
import { PoissonModelService } from './models/poisson-model.service';
import { ValueFinderService } from './models/value-finder.service';
import {
  NormalizedEvent,
  NormalizedOdds,
  EventResult,
  SupportedSport,
  ModelPrediction,
  ValueBet,
  BettingModel,
} from './sports-data.types';

@Injectable()
export class SportsDataService {
  private readonly logger = new Logger(SportsDataService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly oddsApi: TheOddsApiProvider,
    private readonly eloModel: EloModelService,
    private readonly poissonModel: PoissonModelService,
    private readonly valueFinder: ValueFinderService,
  ) {}

  /**
   * Whether real sports data is available (API key configured).
   */
  isRealDataAvailable(): boolean {
    return this.oddsApi.isAvailable();
  }

  /**
   * Get supported sports from the API.
   */
  async getSupportedSports(): Promise<SupportedSport[]> {
    return this.oddsApi.getSports();
  }

  /**
   * Fetch upcoming events, cache in DB, return normalized.
   * Falls back to synthetic events if no API key.
   */
  async getUpcomingEvents(
    sport: string,
    league?: string,
  ): Promise<NormalizedEvent[]> {
    if (!this.oddsApi.isAvailable()) {
      return this.generateSyntheticEvents(sport, league);
    }

    try {
      const sportKey = league ? `${sport}_${league.toLowerCase()}` : sport;
      const events = await this.oddsApi.getUpcomingEvents(sportKey);

      // Cache events and odds in DB
      for (const event of events) {
        await this.cacheEvent(event);
      }

      this.logger.log(`Fetched ${events.length} events for ${sportKey}`);
      return events;
    } catch (error) {
      this.logger.error(`Failed to fetch events: ${error}`);
      return this.generateSyntheticEvents(sport, league);
    }
  }

  /**
   * Get odds for a specific event from DB cache.
   */
  async getEventOdds(eventId: string): Promise<NormalizedOdds[]> {
    const snapshots = await this.prisma.oddsSnapshot.findMany({
      where: { eventId },
      orderBy: { timestamp: 'desc' },
    });

    return snapshots.map((s) => ({
      bookmaker: s.bookmaker,
      market: s.market,
      homeOdds: s.homeOdds ?? undefined,
      awayOdds: s.awayOdds ?? undefined,
      drawOdds: s.drawOdds ?? undefined,
      overOdds: s.overOdds ?? undefined,
      underOdds: s.underOdds ?? undefined,
      line: s.line ?? undefined,
    }));
  }

  /**
   * Fetch completed results and update DB.
   */
  async getCompletedResults(sport: string, daysFrom = 3): Promise<EventResult[]> {
    if (!this.oddsApi.isAvailable()) return [];

    const results = await this.oddsApi.getCompletedScores(sport, daysFrom);

    // Update events in DB
    for (const result of results) {
      await this.prisma.sportsEvent.updateMany({
        where: { externalId: result.externalId },
        data: {
          completed: true,
          homeScore: result.homeScore,
          awayScore: result.awayScore,
          result: result.result,
        },
      });
    }

    return results;
  }

  /**
   * Get historical odds from DB.
   */
  async getHistoricalOdds(eventId: string): Promise<NormalizedOdds[]> {
    const snapshots = await this.prisma.oddsSnapshot.findMany({
      where: { eventId },
      orderBy: { timestamp: 'asc' },
    });

    return snapshots.map((s) => ({
      bookmaker: s.bookmaker,
      market: s.market,
      homeOdds: s.homeOdds ?? undefined,
      awayOdds: s.awayOdds ?? undefined,
      drawOdds: s.drawOdds ?? undefined,
      overOdds: s.overOdds ?? undefined,
      underOdds: s.underOdds ?? undefined,
      line: s.line ?? undefined,
    }));
  }

  /**
   * Generate predictions for events using the specified model.
   */
  async generatePredictions(
    events: NormalizedEvent[],
    model: BettingModel = 'elo',
    sport = 'soccer',
    league = '',
  ): Promise<Map<string, ModelPrediction>> {
    const predictions = new Map<string, ModelPrediction>();

    for (const event of events) {
      let prediction: ModelPrediction;

      switch (model) {
        case 'elo':
          prediction = await this.predictWithElo(event, sport, league);
          break;
        case 'poisson':
          prediction = await this.predictWithPoisson(event, sport, league);
          break;
        case 'composite':
          prediction = await this.predictComposite(event, sport, league);
          break;
        default:
          prediction = await this.predictWithElo(event, sport, league);
      }

      predictions.set(event.externalId, prediction);
    }

    return predictions;
  }

  /**
   * Find value bets from events using model predictions.
   */
  async findValueBets(
    events: NormalizedEvent[],
    model: BettingModel = 'elo',
    sport = 'soccer',
    league = '',
    minEdge = 0.03,
  ): Promise<ValueBet[]> {
    const predictions = await this.generatePredictions(events, model, sport, league);
    return this.valueFinder.findValueBets(events, predictions, minEdge);
  }

  // ─── Prediction Methods ──────────────────────────────────────────────

  private async predictWithElo(
    event: NormalizedEvent,
    sport: string,
    league: string,
  ): Promise<ModelPrediction> {
    const homeStats = await this.getOrCreateTeamStats(sport, league, event.homeTeam);
    const awayStats = await this.getOrCreateTeamStats(sport, league, event.awayTeam);

    const probs = this.eloModel.calculateThreeWayProbabilities(
      homeStats.eloRating,
      awayStats.eloRating,
    );

    // Confidence based on matches played
    const minMatches = Math.min(homeStats.matchesPlayed, awayStats.matchesPlayed);
    const confidence = Math.min(1, minMatches / 20); // Full confidence after 20 matches

    return {
      homeWinProb: probs.homeWinProb,
      drawProb: probs.drawProb,
      awayWinProb: probs.awayWinProb,
      confidence: parseFloat(confidence.toFixed(2)),
      model: 'elo',
    };
  }

  private async predictWithPoisson(
    event: NormalizedEvent,
    sport: string,
    league: string,
  ): Promise<ModelPrediction> {
    const homeStats = await this.getOrCreateTeamStats(sport, league, event.homeTeam);
    const awayStats = await this.getOrCreateTeamStats(sport, league, event.awayTeam);

    // Get league averages
    const leagueStats = await this.getLeagueAverages(sport, league);

    const homeStrength = this.poissonModel.calculateStrengths(
      homeStats.avgGoalsScored,
      homeStats.avgGoalsConceded,
      leagueStats.avgScored,
      leagueStats.avgConceded,
    );
    const awayStrength = this.poissonModel.calculateStrengths(
      awayStats.avgGoalsScored,
      awayStats.avgGoalsConceded,
      leagueStats.avgScored,
      leagueStats.avgConceded,
    );

    const result = this.poissonModel.predictMatchOutcome(
      homeStrength.attack,
      homeStrength.defense,
      awayStrength.attack,
      awayStrength.defense,
      leagueStats.avgScored,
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
    event: NormalizedEvent,
    sport: string,
    league: string,
  ): Promise<ModelPrediction> {
    const eloPred = await this.predictWithElo(event, sport, league);
    const poissonPred = await this.predictWithPoisson(event, sport, league);

    // Weighted average: ELO 40%, Poisson 60% (Poisson is more granular for soccer)
    const wElo = 0.4;
    const wPoisson = 0.6;

    return {
      homeWinProb: parseFloat((eloPred.homeWinProb * wElo + poissonPred.homeWinProb * wPoisson).toFixed(4)),
      drawProb: parseFloat((eloPred.drawProb * wElo + poissonPred.drawProb * wPoisson).toFixed(4)),
      awayWinProb: parseFloat((eloPred.awayWinProb * wElo + poissonPred.awayWinProb * wPoisson).toFixed(4)),
      confidence: parseFloat((Math.max(eloPred.confidence, poissonPred.confidence)).toFixed(2)),
      model: 'composite',
    };
  }

  // ─── DB Cache Methods ────────────────────────────────────────────────

  private async cacheEvent(event: NormalizedEvent): Promise<void> {
    try {
      const dbEvent = await this.prisma.sportsEvent.upsert({
        where: { externalId: event.externalId },
        update: {
          homeTeam: event.homeTeam,
          awayTeam: event.awayTeam,
          commenceTime: event.commenceTime,
        },
        create: {
          externalId: event.externalId,
          sport: event.sport,
          league: event.league,
          homeTeam: event.homeTeam,
          awayTeam: event.awayTeam,
          commenceTime: event.commenceTime,
        },
      });

      // Store odds snapshots
      for (const odds of event.odds) {
        await this.prisma.oddsSnapshot.create({
          data: {
            eventId: dbEvent.id,
            bookmaker: odds.bookmaker,
            market: odds.market,
            homeOdds: odds.homeOdds,
            awayOdds: odds.awayOdds,
            drawOdds: odds.drawOdds,
            overOdds: odds.overOdds,
            underOdds: odds.underOdds,
            line: odds.line,
          },
        });
      }
    } catch (error) {
      this.logger.warn(`Failed to cache event ${event.externalId}: ${error}`);
    }
  }

  private async getOrCreateTeamStats(
    sport: string,
    league: string,
    teamName: string,
  ) {
    const existing = await this.prisma.teamStats.findUnique({
      where: {
        sport_league_teamName: { sport, league: league || 'default', teamName },
      },
    });

    if (existing) return existing;

    return this.prisma.teamStats.create({
      data: {
        sport,
        league: league || 'default',
        teamName,
        eloRating: 1500,
        avgGoalsScored: 1.3,
        avgGoalsConceded: 1.1,
      },
    });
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

  // ─── Synthetic Fallback ──────────────────────────────────────────────

  private generateSyntheticEvents(
    sport: string,
    _league?: string,
  ): NormalizedEvent[] {
    const teams = this.getSyntheticTeams(sport);
    const events: NormalizedEvent[] = [];
    const now = Date.now();

    for (let i = 0; i < Math.min(teams.length - 1, 5); i++) {
      const homeIdx = i * 2;
      const awayIdx = i * 2 + 1;
      if (awayIdx >= teams.length) break;

      const homeOdds = 1.5 + Math.random() * 2;
      const awayOdds = 1.5 + Math.random() * 2;
      const drawOdds = 2.8 + Math.random() * 1.5;

      events.push({
        id: `synthetic-${sport}-${i}`,
        externalId: `synthetic-${sport}-${i}`,
        sport,
        league: 'Synthetic League',
        homeTeam: teams[homeIdx],
        awayTeam: teams[awayIdx],
        commenceTime: new Date(now + (i + 1) * 3600_000),
        odds: [
          {
            bookmaker: 'synthetic',
            market: 'h2h',
            homeOdds: parseFloat(homeOdds.toFixed(2)),
            awayOdds: parseFloat(awayOdds.toFixed(2)),
            drawOdds: parseFloat(drawOdds.toFixed(2)),
          },
          {
            bookmaker: 'synthetic',
            market: 'totals',
            overOdds: 1.85 + Math.random() * 0.3,
            underOdds: 1.85 + Math.random() * 0.3,
            line: 2.5,
          },
        ],
      });
    }

    return events;
  }

  private getSyntheticTeams(sport: string): string[] {
    const teamSets: Record<string, string[]> = {
      soccer: [
        'Arsenal', 'Chelsea', 'Liverpool', 'Man City',
        'Tottenham', 'Man United', 'Newcastle', 'Aston Villa',
        'Brighton', 'West Ham',
      ],
      basketball: [
        'Lakers', 'Celtics', 'Warriors', 'Bucks',
        'Heat', '76ers', 'Nuggets', 'Suns',
      ],
      tennis: [
        'Player A', 'Player B', 'Player C', 'Player D',
        'Player E', 'Player F',
      ],
      american_football: [
        'Chiefs', 'Eagles', '49ers', 'Bills',
        'Cowboys', 'Bengals', 'Ravens', 'Lions',
      ],
      default: [
        'Team Alpha', 'Team Beta', 'Team Gamma', 'Team Delta',
        'Team Epsilon', 'Team Zeta',
      ],
    };

    return teamSets[sport] ?? teamSets.default;
  }
}
