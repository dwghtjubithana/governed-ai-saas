import { LanePreflightResult } from '../lane.types';

export type OddsFormat = 'decimal' | 'american';

export interface BetSpec {
  odds: number;
  oddsFormat?: OddsFormat;
  modelProbability: number;
  stake: number;
  bankroll: number;
}

export interface BettingRiskPolicy {
  minEdgePercent: number;
  maxStakePercentBankroll: number;
}

export interface SportsDomainContext extends Record<string, unknown> {
  betSpec?: BetSpec;
  riskPolicy?: BettingRiskPolicy;
}

export interface SportsPreflightResult extends LanePreflightResult {
  normalizedDomainContext?: SportsDomainContext;
}
