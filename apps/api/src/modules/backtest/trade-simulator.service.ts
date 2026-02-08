import { Injectable } from '@nestjs/common';
import { Candle } from '../market-data/market-data.types';
import { BacktestConfig, SignalEvent, TradeRecord } from './backtest.types';

/** Standard pip sizes per pair */
const PIP_SIZES: Record<string, number> = {
  XAUUSD: 0.1,
  USDJPY: 0.01,
  EURJPY: 0.01,
  GBPJPY: 0.01,
  AUDJPY: 0.01,
  NZDJPY: 0.01,
  CADJPY: 0.01,
  CHFJPY: 0.01,
};
const DEFAULT_PIP_SIZE = 0.0001;

/** Default spreads in pips by pair */
const DEFAULT_SPREADS: Record<string, number> = {
  EURUSD: 1.2,
  GBPUSD: 1.5,
  USDJPY: 1.3,
  AUDUSD: 1.4,
  USDCAD: 1.8,
  NZDUSD: 2.0,
  EURGBP: 1.6,
  EURJPY: 1.8,
  XAUUSD: 3.5,
};

@Injectable()
export class TradeSimulatorService {
  /**
   * Simulate trades by replaying signals against candle data.
   * Handles TP/SL exits, signal-based exits, end-of-data exits,
   * and optional friction (spread, slippage, commission).
   */
  simulateTrades(
    candles: Candle[],
    signals: SignalEvent[],
    config: BacktestConfig,
  ): TradeRecord[] {
    if (signals.length === 0 || candles.length === 0) return [];

    const pipSize = this.getPipSize(config.pair);
    const trades: TradeRecord[] = [];

    // Friction parameters
    const spreadPips = config.spreadPips ?? DEFAULT_SPREADS[config.pair] ?? 1.5;
    const slippagePips = config.slippagePips ?? 0.5;
    const commissionPerLot = config.commissionPerLot ?? 7;

    // Build a candle index by date for fast lookups
    const candleDateMap = new Map<number, number>();
    candles.forEach((c, idx) => candleDateMap.set(c.date.getTime(), idx));

    let signalIdx = 0;

    while (signalIdx < signals.length) {
      const signal = signals[signalIdx];
      const direction = signal.direction;

      // Find the candle index for this signal
      let entryCandleIdx = candleDateMap.get(signal.date.getTime());
      if (entryCandleIdx === undefined) {
        entryCandleIdx = candles.findIndex(
          (c) => c.date.getTime() >= signal.date.getTime(),
        );
        if (entryCandleIdx === -1) {
          signalIdx++;
          continue;
        }
      }

      // Apply spread and slippage to entry price
      const rawEntryPrice = signal.price;
      const slippageAmount = (Math.random() * 2 - 1) * slippagePips * pipSize;
      const spreadAmount = (spreadPips / 2) * pipSize;

      // Buy enters at ask (price + half spread), sell enters at bid (price - half spread)
      const entryPrice = direction === 'buy'
        ? rawEntryPrice + spreadAmount + slippageAmount
        : rawEntryPrice - spreadAmount + slippageAmount;

      // Calculate TP/SL prices from adjusted entry
      const tpPips = config.takeProfit;
      const slPips = config.stopLoss;

      let tpPrice: number | undefined;
      let slPrice: number | undefined;

      if (tpPips) {
        tpPrice =
          direction === 'buy'
            ? entryPrice + tpPips * pipSize
            : entryPrice - tpPips * pipSize;
      }
      if (slPips) {
        slPrice =
          direction === 'buy'
            ? entryPrice - slPips * pipSize
            : entryPrice + slPips * pipSize;
      }

      // Scan subsequent candles for exit
      let exitPrice = entryPrice;
      let exitDate = signal.date;
      let exitReason: TradeRecord['exitReason'] = 'end';

      let foundExit = false;

      for (let i = entryCandleIdx + 1; i < candles.length; i++) {
        const candle = candles[i];

        // Check SL first (worst case scenario)
        if (slPrice !== undefined) {
          if (direction === 'buy' && candle.low <= slPrice) {
            exitPrice = slPrice;
            exitDate = candle.date;
            exitReason = 'sl';
            foundExit = true;
            break;
          }
          if (direction === 'sell' && candle.high >= slPrice) {
            exitPrice = slPrice;
            exitDate = candle.date;
            exitReason = 'sl';
            foundExit = true;
            break;
          }
        }

        // Check TP
        if (tpPrice !== undefined) {
          if (direction === 'buy' && candle.high >= tpPrice) {
            exitPrice = tpPrice;
            exitDate = candle.date;
            exitReason = 'tp';
            foundExit = true;
            break;
          }
          if (direction === 'sell' && candle.low <= tpPrice) {
            exitPrice = tpPrice;
            exitDate = candle.date;
            exitReason = 'tp';
            foundExit = true;
            break;
          }
        }

        // Check for opposite signal
        const nextSignal = signals[signalIdx + 1];
        if (
          nextSignal &&
          candle.date.getTime() >= nextSignal.date.getTime()
        ) {
          // Apply slippage to exit on signal
          const exitSlippage = (Math.random() * 2 - 1) * slippagePips * pipSize;
          exitPrice = nextSignal.price + exitSlippage;
          exitDate = nextSignal.date;
          exitReason = 'signal';
          foundExit = true;
          break;
        }
      }

      // If no exit found, close at last candle
      if (!foundExit) {
        const lastCandle = candles[candles.length - 1];
        exitPrice = lastCandle.close;
        exitDate = lastCandle.date;
        exitReason = 'end';
      }

      // Calculate pips and P/L
      const rawPips =
        direction === 'buy'
          ? (exitPrice - entryPrice) / pipSize
          : (entryPrice - exitPrice) / pipSize;

      const pips = parseFloat(rawPips.toFixed(1));

      // P/L in account currency
      const lotSize = config.lotSize ?? 0.01;
      const pipValue = this.getPipValue(config.pair, lotSize);
      const grossPL = pips * pipValue;

      // Deduct commission (per round trip per lot)
      const commission = commissionPerLot * lotSize;
      const profitLoss = parseFloat((grossPL - commission).toFixed(2));

      trades.push({
        entryDate: signal.date,
        exitDate,
        direction,
        entryPrice: parseFloat(entryPrice.toFixed(5)),
        exitPrice: parseFloat(exitPrice.toFixed(5)),
        pips,
        profitLoss,
        exitReason,
      });

      // Advance to next signal after exit
      signalIdx++;
      // Skip signals that occurred before our exit
      while (
        signalIdx < signals.length &&
        signals[signalIdx].date.getTime() <= exitDate.getTime()
      ) {
        signalIdx++;
      }
    }

    return trades;
  }

  private getPipSize(pair: string): number {
    return PIP_SIZES[pair] ?? DEFAULT_PIP_SIZE;
  }

  /**
   * Calculate pip value in USD for a given pair and lot size.
   * Standard lot = 100,000 units. Mini lot = 10,000. Micro lot = 1,000.
   */
  private getPipValue(pair: string, lotSize: number): number {
    const pipSize = this.getPipSize(pair);
    const units = lotSize * 100_000;

    if (pair === 'XAUUSD') {
      return units * 0.1 * 0.01;
    }
    if (pair.endsWith('USD')) {
      return units * pipSize;
    }
    return units * pipSize;
  }
}
