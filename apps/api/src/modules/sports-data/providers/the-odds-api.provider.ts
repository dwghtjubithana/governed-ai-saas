import { Injectable, Logger } from '@nestjs/common';
import { NormalizedEvent, NormalizedOdds, EventResult, SupportedSport } from '../sports-data.types';

interface OddsApiSport {
  key: string;
  group: string;
  title: string;
  description: string;
  active: boolean;
}

interface OddsApiBookmaker {
  key: string;
  title: string;
  markets: {
    key: string;
    outcomes: {
      name: string;
      price: number;
      point?: number;
    }[];
  }[];
}

interface OddsApiEvent {
  id: string;
  sport_key: string;
  sport_title: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers?: OddsApiBookmaker[];
}

interface OddsApiScore {
  id: string;
  sport_key: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  completed: boolean;
  scores?: {
    name: string;
    score: string;
  }[];
}

@Injectable()
export class TheOddsApiProvider {
  private readonly logger = new Logger(TheOddsApiProvider.name);
  private readonly baseUrl = 'https://api.the-odds-api.com/v4';
  private readonly apiKey: string | undefined;
  private remainingRequests = 500;

  constructor() {
    this.apiKey = process.env.THE_ODDS_API_KEY;
    if (!this.apiKey) {
      this.logger.warn('THE_ODDS_API_KEY not set — sports data will use synthetic fallback');
    }
  }

  isAvailable(): boolean {
    return !!this.apiKey;
  }

  getRemainingRequests(): number {
    return this.remainingRequests;
  }

  async getSports(): Promise<SupportedSport[]> {
    if (!this.apiKey) return [];

    try {
      const url = `${this.baseUrl}/sports?apiKey=${this.apiKey}`;
      const response = await fetch(url);
      this.trackRateLimit(response);

      if (!response.ok) {
        this.logger.error(`Sports API error: ${response.status}`);
        return [];
      }

      const data: OddsApiSport[] = await response.json();
      return data.map((s) => ({
        key: s.key,
        group: s.group,
        title: s.title,
        description: s.description,
        active: s.active,
      }));
    } catch (error) {
      this.logger.error(`Failed to fetch sports: ${error}`);
      return [];
    }
  }

  async getUpcomingEvents(
    sport: string,
    regions = 'eu',
    markets = 'h2h,spreads,totals',
  ): Promise<NormalizedEvent[]> {
    if (!this.apiKey) return [];

    try {
      const url =
        `${this.baseUrl}/sports/${sport}/odds` +
        `?apiKey=${this.apiKey}` +
        `&regions=${regions}` +
        `&markets=${markets}` +
        `&oddsFormat=decimal`;

      const response = await fetch(url);
      this.trackRateLimit(response);

      if (!response.ok) {
        this.logger.error(`Odds API error: ${response.status}`);
        return [];
      }

      const data: OddsApiEvent[] = await response.json();
      return data.map((event) => this.normalizeEvent(event, sport));
    } catch (error) {
      this.logger.error(`Failed to fetch events for ${sport}: ${error}`);
      return [];
    }
  }

  async getCompletedScores(
    sport: string,
    daysFrom = 3,
  ): Promise<EventResult[]> {
    if (!this.apiKey) return [];

    try {
      const url =
        `${this.baseUrl}/sports/${sport}/scores` +
        `?apiKey=${this.apiKey}` +
        `&daysFrom=${daysFrom}`;

      const response = await fetch(url);
      this.trackRateLimit(response);

      if (!response.ok) {
        this.logger.error(`Scores API error: ${response.status}`);
        return [];
      }

      const data: OddsApiScore[] = await response.json();
      return data
        .filter((s) => s.completed && s.scores)
        .map((s) => this.normalizeScore(s));
    } catch (error) {
      this.logger.error(`Failed to fetch scores for ${sport}: ${error}`);
      return [];
    }
  }

  // ─── Private Helpers ─────────────────────────────────────────────────

  private normalizeEvent(event: OddsApiEvent, sport: string): NormalizedEvent {
    const odds: NormalizedOdds[] = [];

    for (const bookmaker of event.bookmakers ?? []) {
      for (const market of bookmaker.markets) {
        const normalized: NormalizedOdds = {
          bookmaker: bookmaker.key,
          market: market.key,
        };

        if (market.key === 'h2h') {
          for (const outcome of market.outcomes) {
            if (outcome.name === event.home_team) normalized.homeOdds = outcome.price;
            else if (outcome.name === event.away_team) normalized.awayOdds = outcome.price;
            else if (outcome.name === 'Draw') normalized.drawOdds = outcome.price;
          }
        } else if (market.key === 'spreads') {
          for (const outcome of market.outcomes) {
            if (outcome.name === event.home_team) {
              normalized.homeOdds = outcome.price;
              normalized.line = outcome.point;
            } else if (outcome.name === event.away_team) {
              normalized.awayOdds = outcome.price;
            }
          }
        } else if (market.key === 'totals') {
          for (const outcome of market.outcomes) {
            if (outcome.name === 'Over') {
              normalized.overOdds = outcome.price;
              normalized.line = outcome.point;
            } else if (outcome.name === 'Under') {
              normalized.underOdds = outcome.price;
            }
          }
        }

        odds.push(normalized);
      }
    }

    // Extract league from sport key (e.g., soccer_epl -> EPL)
    const league = sport.includes('_')
      ? sport.split('_').slice(1).join('_').toUpperCase()
      : sport.toUpperCase();

    const sportName = sport.split('_')[0];

    return {
      id: event.id,
      externalId: event.id,
      sport: sportName,
      league,
      homeTeam: event.home_team,
      awayTeam: event.away_team,
      commenceTime: new Date(event.commence_time),
      odds,
    };
  }

  private normalizeScore(score: OddsApiScore): EventResult {
    let homeScore = 0;
    let awayScore = 0;

    if (score.scores) {
      for (const s of score.scores) {
        const scoreVal = parseInt(s.score, 10) || 0;
        if (s.name === score.home_team) homeScore = scoreVal;
        else if (s.name === score.away_team) awayScore = scoreVal;
      }
    }

    let result: EventResult['result'] = 'draw';
    if (homeScore > awayScore) result = 'home';
    else if (awayScore > homeScore) result = 'away';

    return {
      externalId: score.id,
      homeScore,
      awayScore,
      result,
    };
  }

  private trackRateLimit(response: Response): void {
    const remaining = response.headers.get('x-requests-remaining');
    if (remaining) {
      this.remainingRequests = parseInt(remaining, 10);
      this.logger.debug(`Odds API remaining requests: ${this.remainingRequests}`);
    }
  }
}
