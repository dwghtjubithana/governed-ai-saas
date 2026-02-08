import type { PaperBettingConfig } from '../paper-betting/paper-betting.types';

export interface BookmakerCredentials {
  type: 'betfair_exchange' | 'rest_bridge';
  // Betfair Exchange
  betfairAppKey?: string;
  betfairSessionToken?: string;
  betfairUsername?: string;
  betfairPassword?: string;
  // REST Bridge
  restBridgeUrl?: string;
  restBridgeAuthToken?: string;
}

export interface BettingRiskControls {
  maxDailyLossPercent: number;
  maxDrawdownPercent: number;
  maxOpenBets: number;
  maxExposurePercent: number;
  minEdgePercent: number;
}

export interface LiveBettingConfig extends PaperBettingConfig {
  connector: BookmakerCredentials;
  riskControls: BettingRiskControls;
}

export interface BookmakerEvent {
  id: string;
  name: string;
  competition: string;
  startTime: Date;
  markets: BookmakerMarket[];
}

export interface BookmakerMarket {
  id: string;
  name: string;
  selections: BookmakerSelection[];
}

export interface BookmakerSelection {
  id: string;
  name: string;
  odds: number;
  available: boolean;
}

export interface PlaceBetRequest {
  marketId: string;
  selectionId: string;
  odds: number;
  stake: number;
  side: 'back' | 'lay';
}

export interface PlaceBetResult {
  success: boolean;
  betId?: string;
  matchedOdds?: number;
  matchedStake?: number;
  error?: string;
}

export interface SettledBetInfo {
  betId: string;
  outcome: 'won' | 'lost' | 'void';
  settledAmount: number;
  settledAt: Date;
}

export interface BookmakerAccountInfo {
  balance: number;
  exposure: number;
  availableFunds: number;
}

export interface BookmakerConnectorInfo {
  type: string;
  name: string;
  description: string;
  features: string[];
  limitations: string[];
  setupSteps: string[];
}

export type LiveBettingJobPayload = {
  deploymentId: string;
};
