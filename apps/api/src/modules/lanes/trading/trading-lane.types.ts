import { LanePreflightResult } from '../lane.types';

export interface TradingBrokerProfile {
  symbol?: string;
  spreadPips: number;
  minLot: number;
  maxLot: number;
  lotStep: number;
}

export interface TradingStrategySpec {
  lotSize: number;
  expectedSlippagePips?: number;
}

export interface TradingRiskPolicy {
  maxSpreadPips: number;
  maxSlippagePips: number;
}

export interface TradingDomainContext extends Record<string, unknown> {
  brokerProfile?: TradingBrokerProfile;
  strategySpec?: TradingStrategySpec;
  riskPolicy?: TradingRiskPolicy;
}

export interface TradingPreflightResult extends LanePreflightResult {
  normalizedDomainContext?: TradingDomainContext;
}
