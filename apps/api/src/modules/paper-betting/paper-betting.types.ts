export interface PaperBettingConfig {
  sport: string;
  league: string;
  market: string;
  modelType: string;
  oddsFormat: 'decimal' | 'american';
  stakingStrategy: 'flat' | 'kelly' | 'percentage';
  baseStake: number;
  initialBankroll: number;
  minOdds: number;
  maxOdds: number;
  minEdgePercent: number;
  maxStakePercentBankroll: number;
  maxOpenBets: number;
  tickIntervalMs: number;
  eventDurationTicks: number;
}

export interface PaperBettingState {
  lastTickTime: string | null;
  tickCount: number;
  pendingEvents: GeneratedEvent[];
}

export interface GeneratedEvent {
  id: string;
  name: string;
  market: string;
  selections: GeneratedSelection[];
  createdAtTick: number;
  settlesAtTick: number;
}

export interface GeneratedSelection {
  name: string;
  odds: number;
  trueProb: number;
}

export interface PaperBettingTickResult {
  newBets: string[];
  settledBets: string[];
  bankroll: number;
  exposure: number;
  unrealizedPnl: number;
  realizedPnl: number;
  dailyPnl: number;
  openBetCount: number;
}

export type PaperBettingJobPayload = {
  deploymentId: string;
};

export const DEFAULT_PAPER_BETTING_CONFIG: PaperBettingConfig = {
  sport: 'football',
  league: 'Simulated League',
  market: 'match_winner',
  modelType: 'ELO',
  oddsFormat: 'decimal',
  stakingStrategy: 'flat',
  baseStake: 10,
  initialBankroll: 1000,
  minOdds: 1.2,
  maxOdds: 10.0,
  minEdgePercent: 2,
  maxStakePercentBankroll: 5,
  maxOpenBets: 10,
  tickIntervalMs: 60_000,
  eventDurationTicks: 5,
};
