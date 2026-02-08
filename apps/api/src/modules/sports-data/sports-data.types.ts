export interface SportsDataConfig {
  provider: 'the_odds_api' | 'api_football';
}

export interface NormalizedEvent {
  id: string;
  externalId: string;
  sport: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  commenceTime: Date;
  odds: NormalizedOdds[];
}

export interface NormalizedOdds {
  bookmaker: string;
  market: string;
  timestamp?: Date;
  homeOdds?: number;
  awayOdds?: number;
  drawOdds?: number;
  overOdds?: number;
  underOdds?: number;
  line?: number;
}

export interface EventResult {
  externalId: string;
  homeScore: number;
  awayScore: number;
  result: 'home' | 'away' | 'draw';
}

export interface SupportedSport {
  key: string;
  group: string;
  title: string;
  description: string;
  active: boolean;
}

export interface ModelPrediction {
  homeWinProb: number;
  drawProb: number;
  awayWinProb: number;
  confidence: number;
  model: string;
}

export interface ValueBet {
  eventId: string;
  eventName: string;
  market: string;
  selection: 'home' | 'away' | 'draw' | 'over' | 'under';
  bestOdds: number;
  bestBookmaker: string;
  impliedProb: number;
  modelProb: number;
  edge: number; // modelProb - impliedProb
  kellyStake: number;
  confidence: number;
}

export type StakingMethod = 'flat' | 'kelly' | 'fractional_kelly';
export type BettingModel = 'elo' | 'poisson' | 'composite';
export type BettingMarket = 'h2h' | 'spreads' | 'totals';
