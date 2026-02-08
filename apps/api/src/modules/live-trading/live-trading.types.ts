import type { Candle } from '../market-data/market-data.types';
import type { SignalEvent } from '../backtest/backtest.types';

// ─── Connector Types ────────────────────────────────────────────────────────

export type ConnectorType = 'metaapi' | 'rest_bridge';

export interface ConnectorCredentials {
  type: ConnectorType;
  // MetaApi
  metaApiToken?: string;
  metaApiAccountId?: string;
  // REST Bridge
  restBridgeUrl?: string;
  restBridgeAuthToken?: string;
}

// ─── Risk Controls ──────────────────────────────────────────────────────────

export interface RiskControls {
  maxDailyLossPercent: number; // e.g., 5 = 5%
  maxDrawdownPercent: number; // e.g., 10 = 10%
  maxOpenPositions: number; // e.g., 3
}

// ─── Live Trading Config ────────────────────────────────────────────────────

export interface LiveTradingConfig {
  pair: string;
  timeframe: string;
  strategyType: 'sma_crossover' | 'rsi_reversal' | 'breakout';
  lotSize: number;
  takeProfitPips?: number;
  stopLossPips?: number;
  tickIntervalMs: number;
  connector: ConnectorCredentials;
  riskControls: RiskControls;
  // Strategy-specific config (passed to SignalGeneratorService)
  fastPeriod?: number;
  slowPeriod?: number;
  rsiPeriod?: number;
  rsiOverbought?: number;
  rsiOversold?: number;
  lookbackPeriod?: number;
}

// ─── Live Trading State ─────────────────────────────────────────────────────

export interface LiveTradingState {
  lastProcessedCandleDate: string | null;
  candleBuffer: Candle[];
  tickCount: number;
  haltReason?: string;
}

// ─── Tick Result ────────────────────────────────────────────────────────────

export interface LiveTickResult {
  newSignals: SignalEvent[];
  positionsOpened: string[];
  positionsClosed: string[];
  balance: number;
  equity: number;
  margin: number;
  unrealizedPnl: number;
  realizedPnl: number;
  dailyPnl: number;
  drawdownPct: number;
  openPositionCount: number;
  halted: boolean;
  haltReason?: string;
}

// ─── Broker Data Types ──────────────────────────────────────────────────────

export interface BrokerAccountInfo {
  balance: number;
  equity: number;
  margin: number;
  freeMargin: number;
  marginLevel?: number;
}

export interface BrokerPosition {
  ticket: string;
  symbol: string;
  side: 'buy' | 'sell';
  volume: number;
  openPrice: number;
  currentPrice: number;
  takeProfit?: number;
  stopLoss?: number;
  profit: number;
  commission?: number;
  swap?: number;
  openTime: Date;
}

// ─── Order Types ────────────────────────────────────────────────────────────

export interface OrderRequest {
  symbol: string;
  side: 'buy' | 'sell';
  volume: number;
  takeProfit?: number;
  stopLoss?: number;
  comment?: string;
}

export interface OrderResult {
  success: boolean;
  ticket?: string;
  openPrice?: number;
  error?: string;
}

export interface CloseResult {
  success: boolean;
  closePrice?: number;
  profit?: number;
  error?: string;
}

// ─── Position Data (for opening) ────────────────────────────────────────────

export interface LivePositionData {
  pair: string;
  side: 'buy' | 'sell';
  entryPrice: number;
  lotSize: number;
  takeProfitPrice?: number;
  stopLossPrice?: number;
  signalReason?: string;
  brokerTicket?: string;
}

// ─── Connector Info (for frontend) ──────────────────────────────────────────

export interface ConnectorInfo {
  type: ConnectorType;
  name: string;
  description: string;
  features: string[];
  limitations: string[];
  setupSteps: string[];
}

// ─── Job Payload ────────────────────────────────────────────────────────────

export interface LiveTradingJobPayload {
  deploymentId: string;
}
