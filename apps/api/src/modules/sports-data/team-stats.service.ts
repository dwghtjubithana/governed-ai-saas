import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { EloModelService } from './models/elo-model.service';

@Injectable()
export class TeamStatsService {
  private readonly logger = new Logger(TeamStatsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eloModel: EloModelService,
  ) {}

  /**
   * Update team stats from completed events in the DB.
   */
  async updateTeamStats(sport: string, league: string): Promise<number> {
    const completedEvents = await this.prisma.sportsEvent.findMany({
      where: {
        sport,
        league: league || undefined,
        completed: true,
        result: { not: null },
      },
      orderBy: { commenceTime: 'asc' },
    });

    let updatedCount = 0;

    for (const event of completedEvents) {
      if (!event.result || event.homeScore === null || event.awayScore === null) continue;

      // Get or create team stats
      const homeStats = await this.getOrCreateStats(sport, league || 'default', event.homeTeam);
      const awayStats = await this.getOrCreateStats(sport, league || 'default', event.awayTeam);

      // Update ELO ratings
      const { newHomeRating, newAwayRating } = this.eloModel.updateRatings(
        homeStats.eloRating,
        awayStats.eloRating,
        event.result as 'home' | 'away' | 'draw',
      );

      // Update running averages
      const homeMatchCount = homeStats.matchesPlayed + 1;
      const awayMatchCount = awayStats.matchesPlayed + 1;

      const homeNewAvgScored = this.runningAvg(homeStats.avgGoalsScored, event.homeScore, homeMatchCount);
      const homeNewAvgConceded = this.runningAvg(homeStats.avgGoalsConceded, event.awayScore, homeMatchCount);
      const awayNewAvgScored = this.runningAvg(awayStats.avgGoalsScored, event.awayScore, awayMatchCount);
      const awayNewAvgConceded = this.runningAvg(awayStats.avgGoalsConceded, event.homeScore, awayMatchCount);

      // Update form string (last 5 results)
      const homeFormChar = event.result === 'home' ? 'W' : event.result === 'draw' ? 'D' : 'L';
      const awayFormChar = event.result === 'away' ? 'W' : event.result === 'draw' ? 'D' : 'L';
      const homeForm = this.updateForm(homeStats.form, homeFormChar);
      const awayForm = this.updateForm(awayStats.form, awayFormChar);

      // Update home/away win rates
      const homeWinRate = event.result === 'home'
        ? this.runningAvg(homeStats.homeWinRate, 1, homeMatchCount)
        : this.runningAvg(homeStats.homeWinRate, 0, homeMatchCount);
      const awayWinRate = event.result === 'away'
        ? this.runningAvg(awayStats.awayWinRate, 1, awayMatchCount)
        : this.runningAvg(awayStats.awayWinRate, 0, awayMatchCount);

      // Persist updates
      await this.prisma.teamStats.update({
        where: { id: homeStats.id },
        data: {
          eloRating: newHomeRating,
          avgGoalsScored: homeNewAvgScored,
          avgGoalsConceded: homeNewAvgConceded,
          form: homeForm,
          homeWinRate,
          matchesPlayed: homeMatchCount,
          lastUpdated: new Date(),
        },
      });

      await this.prisma.teamStats.update({
        where: { id: awayStats.id },
        data: {
          eloRating: newAwayRating,
          avgGoalsScored: awayNewAvgScored,
          avgGoalsConceded: awayNewAvgConceded,
          form: awayForm,
          awayWinRate,
          matchesPlayed: awayMatchCount,
          lastUpdated: new Date(),
        },
      });

      updatedCount++;
    }

    this.logger.log(`Updated stats for ${updatedCount} events in ${sport}/${league}`);
    return updatedCount;
  }

  /**
   * Get stats for a specific team.
   */
  async getTeamStats(sport: string, league: string, teamName: string) {
    return this.prisma.teamStats.findUnique({
      where: { sport_league_teamName: { sport, league, teamName } },
    });
  }

  /**
   * Get league table sorted by ELO rating.
   */
  async getLeagueTable(sport: string, league: string) {
    return this.prisma.teamStats.findMany({
      where: { sport, league },
      orderBy: { eloRating: 'desc' },
    });
  }

  /**
   * Get recent form for a team.
   */
  async getForm(teamName: string, sport: string, league: string): Promise<string | null> {
    const stats = await this.prisma.teamStats.findUnique({
      where: { sport_league_teamName: { sport, league, teamName } },
    });
    return stats?.form ?? null;
  }

  // ─── Private ─────────────────────────────────────────────────────────

  private async getOrCreateStats(sport: string, league: string, teamName: string) {
    const existing = await this.prisma.teamStats.findUnique({
      where: { sport_league_teamName: { sport, league, teamName } },
    });

    if (existing) return existing;

    return this.prisma.teamStats.create({
      data: {
        sport,
        league,
        teamName,
        eloRating: 1500,
        avgGoalsScored: 1.3,
        avgGoalsConceded: 1.1,
      },
    });
  }

  private runningAvg(currentAvg: number, newValue: number, newCount: number): number {
    if (newCount <= 1) return newValue;
    return parseFloat(
      ((currentAvg * (newCount - 1) + newValue) / newCount).toFixed(4),
    );
  }

  private updateForm(currentForm: string | null, result: string): string {
    const form = currentForm ?? '';
    const updated = form + result;
    // Keep only last 5
    return updated.slice(-5);
  }
}
