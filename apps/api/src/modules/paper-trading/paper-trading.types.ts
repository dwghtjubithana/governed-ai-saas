import { BacktestConfig, SignalEvent } from '../backtest/backtest.types';
import { Candle } from '../market-data/market-data.types';

export interface PaperTradingConfig extends BacktestConfig {
  initialBalance: number;
  tickIntervalMs: number;
  maxOpenPositions: number;
}

export interface PaperTradingState {
  lastProcessedCandleDate: string | null;
  candleBuffer: Candle[];
  tickCount: number;
}

export interface PaperTickResult {
  newSignals: SignalEvent[];
  positionsOpened: string[];
  positionsClosed: string[];
  balance: number;
  equity: number;
  unrealizedPnl: number;
  realizedPnl: number;
  openPositionCount: number;
}

export interface PaperPositionData {
  pair: string;
  side: 'buy' | 'sell';
  entryPrice: number;
  lotSize: number;
  takeProfitPrice?: number;
  stopLossPrice?: number;
  signalReason: string;
}
