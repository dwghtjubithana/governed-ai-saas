export type StrategyType =
  | 'sma_crossover'
  | 'rsi_reversal'
  | 'breakout'
  | 'macd_crossover'
  | 'bollinger_bounce'
  | 'ema_ribbon'
  | 'stochastic_rsi'
  | 'supertrend'
  | 'volume_breakout'
  | 'multi_indicator'
  | 'mean_reversion';

export interface SignalEvent {
  date: Date;
  direction: 'buy' | 'sell';
  price: number;
  reason: string;
}

export interface TradeRecord {
  entryDate: Date;
  exitDate: Date;
  direction: 'buy' | 'sell';
  entryPrice: number;
  exitPrice: number;
  pips: number;
  profitLoss: number;
  exitReason: 'tp' | 'sl' | 'signal' | 'end';
}

export interface BacktestConfig {
  pair: string;
  timeframe: string;
  strategyType: StrategyType;
  lotSize: number;
  takeProfit?: number; // pips
  stopLoss?: number; // pips
  startDate?: string; // ISO date
  endDate?: string; // ISO date

  // SMA Crossover
  fastPeriod?: number;
  slowPeriod?: number;

  // RSI Reversal
  rsiPeriod?: number;
  rsiOverbought?: number;
  rsiOversold?: number;

  // Breakout
  lookbackPeriod?: number;

  // MACD Crossover
  macdFast?: number;       // default 12
  macdSlow?: number;       // default 26
  macdSignal?: number;     // default 9

  // Bollinger Bands
  bbPeriod?: number;       // default 20
  bbStdDev?: number;       // default 2

  // EMA Ribbon
  emaFast?: number;        // default 8
  emaMid?: number;         // default 21
  emaSlow?: number;        // default 55

  // Stochastic
  stochKPeriod?: number;   // default 14
  stochDPeriod?: number;   // default 3

  // Supertrend
  supertrendPeriod?: number;     // default 10
  supertrendMultiplier?: number; // default 3

  // Volume
  volumeMultiplier?: number; // default 1.5 (spike threshold)

  // Multi-indicator
  confluenceThreshold?: number; // default 3 (out of 5 indicators must agree)

  // Friction modeling
  spreadPips?: number;        // default: pair-specific
  slippagePips?: number;      // default: 0.5
  commissionPerLot?: number;  // default: 7 (USD per round trip)

  // Multi-timeframe
  useMultiTimeframe?: boolean;
  htfTimeframe?: string;
  htfTrendMethod?: 'ema' | 'adx' | 'sma200';

  // Position sizing
  positionSizing?: 'fixed' | 'atr_based' | 'percent_risk' | 'kelly';
  riskPercentPerTrade?: number;    // default 1
  atrMultiplier?: number;          // default 1.5

  // Regime filter
  useRegimeFilter?: boolean;
  regimeMethod?: 'adx' | 'volatility' | 'slope';
}

export interface BacktestResult {
  trades: TradeRecord[];
  metrics: BacktestMetrics;
  summary: string;
}

export interface BacktestMetrics {
  totalTrades: number;
  winRate: number;
  maxDrawdown: number;
  roi: number;
  profitFactor: number;
  sharpeRatio: number;
  totalPips: number;
  averagePips: number;
  maxConsecutiveWins: number;
  maxConsecutiveLosses: number;
  // Advanced metrics
  sortinoRatio: number;
  calmarRatio: number;
  expectancy: number;
  averageWin: number;
  averageLoss: number;
  maxDrawdownDuration: number;
  recoveryFactor: number;
  payoffRatio: number;
  totalCommissions: number;
  totalSlippage: number;
  netProfitAfterCosts: number;
}
