import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { TheOddsApiProvider } from './providers/the-odds-api.provider';

export interface OddsMovement {
  bookmaker: string;
  market: string;
  fromOdds: number;
  toOdds: number;
  changeImpliedProb: number;
  timestamp: Date;
  isSignificant: boolean;
}

@Injectable()
export class OddsTrackerService {
  private readonly logger = new Logger(OddsTrackerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly oddsApi: TheOddsApiProvider,
  ) {}

  /**
   * Fetch current odds for all upcoming events in the given sport and
   * persist them as OddsSnapshot records in the database.
   * Returns the count of snapshots created.
   */
  async snapshotOdds(sport: string): Promise<number> {
    if (!this.oddsApi.isAvailable()) {
      this.logger.debug(`TheOddsApiProvider not available — skipping snapshot for ${sport}`);
      return 0;
    }

    let snapshotCount = 0;

    try {
      const events = await this.oddsApi.getUpcomingEvents(sport);

      for (const event of events) {
        // Upsert the event so we have a DB record to attach snapshots to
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

        // Create a snapshot for each bookmaker+market combination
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
          snapshotCount++;
        }
      }

      this.logger.log(`Snapshotted ${snapshotCount} odds entries for ${sport}`);
    } catch (error) {
      this.logger.error(`Failed to snapshot odds for ${sport}: ${error}`);
    }

    return snapshotCount;
  }

  /**
   * Query the OddsSnapshot table for a given event, grouped by bookmaker + market.
   * Returns a timeline of odds changes per bookmaker.
   */
  async getOddsTimeline(
    eventId: string,
  ): Promise<
    { bookmaker: string; market: string; snapshots: { odds: number; timestamp: Date }[] }[]
  > {
    const snapshots = await this.prisma.oddsSnapshot.findMany({
      where: { eventId },
      orderBy: { timestamp: 'asc' },
    });

    // Group by bookmaker + market
    const grouped = new Map<string, { bookmaker: string; market: string; snapshots: { odds: number; timestamp: Date }[] }>();

    for (const snap of snapshots) {
      const key = `${snap.bookmaker}::${snap.market}`;

      if (!grouped.has(key)) {
        grouped.set(key, {
          bookmaker: snap.bookmaker,
          market: snap.market,
          snapshots: [],
        });
      }

      // Pick the primary odds value for the market
      const oddsValue = this.getPrimaryOdds(snap);
      if (oddsValue !== null) {
        grouped.get(key)!.snapshots.push({
          odds: oddsValue,
          timestamp: snap.timestamp,
        });
      }
    }

    return Array.from(grouped.values());
  }

  /**
   * For each bookmaker's odds on this event, compare consecutive snapshots and
   * flag moves where |1/newOdds - 1/oldOdds| > threshold.
   * Default threshold is 3% (0.03).
   */
  async detectSignificantMoves(
    eventId: string,
    threshold = 0.03,
  ): Promise<OddsMovement[]> {
    const timelines = await this.getOddsTimeline(eventId);
    const movements: OddsMovement[] = [];

    for (const timeline of timelines) {
      const snaps = timeline.snapshots;

      for (let i = 1; i < snaps.length; i++) {
        const oldOdds = snaps[i - 1].odds;
        const newOdds = snaps[i].odds;

        if (oldOdds <= 0 || newOdds <= 0) continue;

        const changeImpliedProb = Math.abs(1 / newOdds - 1 / oldOdds);
        const isSignificant = changeImpliedProb > threshold;

        movements.push({
          bookmaker: timeline.bookmaker,
          market: timeline.market,
          fromOdds: oldOdds,
          toOdds: newOdds,
          changeImpliedProb: parseFloat(changeImpliedProb.toFixed(4)),
          timestamp: snaps[i].timestamp,
          isSignificant,
        });
      }
    }

    // Return only significant moves, sorted by magnitude descending
    return movements
      .filter((m) => m.isSignificant)
      .sort((a, b) => b.changeImpliedProb - a.changeImpliedProb);
  }

  /**
   * Compare opening odds (first snapshot) to closing odds (last snapshot before
   * event start) for each bookmaker.
   */
  async getOpeningVsClosing(
    eventId: string,
  ): Promise<
    { bookmaker: string; openingOdds: number; closingOdds: number; movementPct: number }[]
  > {
    // Get the event to know its commence time
    const event = await this.prisma.sportsEvent.findFirst({
      where: { id: eventId },
    });

    const snapshotFilter: { eventId: string; timestamp?: { lt: Date } } = { eventId };
    if (event?.commenceTime) {
      snapshotFilter.timestamp = { lt: event.commenceTime };
    }

    const snapshots = await this.prisma.oddsSnapshot.findMany({
      where: snapshotFilter,
      orderBy: { timestamp: 'asc' },
    });

    // Group by bookmaker
    const grouped = new Map<
      string,
      { bookmaker: string; first: number | null; last: number | null }
    >();

    for (const snap of snapshots) {
      const oddsValue = this.getPrimaryOdds(snap);
      if (oddsValue === null) continue;

      if (!grouped.has(snap.bookmaker)) {
        grouped.set(snap.bookmaker, {
          bookmaker: snap.bookmaker,
          first: oddsValue,
          last: oddsValue,
        });
      } else {
        // Always update last — snapshots are ordered asc
        grouped.get(snap.bookmaker)!.last = oddsValue;
      }
    }

    const results: { bookmaker: string; openingOdds: number; closingOdds: number; movementPct: number }[] = [];

    for (const entry of grouped.values()) {
      if (entry.first === null || entry.last === null) continue;

      const movementPct =
        entry.first !== 0
          ? parseFloat((((entry.last - entry.first) / entry.first) * 100).toFixed(2))
          : 0;

      results.push({
        bookmaker: entry.bookmaker,
        openingOdds: entry.first,
        closingOdds: entry.last,
        movementPct,
      });
    }

    return results;
  }

  // ─── Private Helpers ─────────────────────────────────────────────────

  /**
   * Extract the primary odds value from a snapshot depending on market type.
   * For h2h: uses homeOdds. For totals: uses overOdds. Falls back through available fields.
   */
  private getPrimaryOdds(snapshot: {
    market: string;
    homeOdds: number | null;
    awayOdds: number | null;
    drawOdds: number | null;
    overOdds: number | null;
    underOdds: number | null;
  }): number | null {
    if (snapshot.market === 'totals') {
      return snapshot.overOdds ?? snapshot.underOdds ?? null;
    }
    // h2h or spreads — prefer homeOdds
    return snapshot.homeOdds ?? snapshot.awayOdds ?? snapshot.drawOdds ?? null;
  }
}
