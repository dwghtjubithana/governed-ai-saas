import { Injectable } from '@nestjs/common';
import { Candle } from '../market-data/market-data.types';
import { IndicatorsService } from './indicators.service';
import { SignalEvent } from './backtest.types';

/** Maps entry timeframe to a higher timeframe for trend confirmation */
const HTF_MAP: Record<string, string> = {
  M1: 'M15',
  M5: 'H1',
  M15: 'H1',
  M30: 'H4',
  H1: 'H4',
  H4: 'D1',
  D1: 'W1',
};

export type HTFTrend = 'bullish' | 'bearish' | 'neutral';
export type HTFTrendMethod = 'ema' | 'adx' | 'sma200';

@Injectable()
export class MultiTimeframeService {
  constructor(private readonly indicators: IndicatorsService) {}

  /**
   * Get the higher timeframe for a given entry timeframe.
   */
  getHigherTimeframe(timeframe: string): string {
    return HTF_MAP[timeframe] ?? 'D1';
  }

  /**
   * Determine the trend on a higher timeframe.
   */
  getHTFTrend(
    htfCandles: Candle[],
    method: HTFTrendMethod = 'ema',
  ): HTFTrend {
    if (htfCandles.length < 55) return 'neutral';

    switch (method) {
      case 'ema':
        return this.emaTrend(htfCandles);
      case 'adx':
        return this.adxTrend(htfCandles);
      case 'sma200':
        return this.sma200Trend(htfCandles);
      default:
        return this.emaTrend(htfCandles);
    }
  }

  /**
   * Filter signals to only allow those aligned with the higher timeframe trend.
   * Buy signals only pass in bullish HTF, sell signals only in bearish HTF.
   * Neutral allows both.
   */
  filterSignalsByHTFTrend(
    signals: SignalEvent[],
    htfTrend: HTFTrend,
  ): SignalEvent[] {
    if (htfTrend === 'neutral') return signals;

    return signals.filter((s) => {
      if (htfTrend === 'bullish') return s.direction === 'buy';
      if (htfTrend === 'bearish') return s.direction === 'sell';
      return true;
    });
  }

  // ─── Private Trend Detection Methods ────────────────────────────────────────

  /**
   * EMA trend: EMA(21) above EMA(55) = bullish, below = bearish
   */
  private emaTrend(candles: Candle[]): HTFTrend {
    const ema21 = this.indicators.calculateEMA(candles, 21);
    const ema55 = this.indicators.calculateEMA(candles, 55);

    if (ema21.length === 0 || ema55.length === 0) return 'neutral';

    const lastEma21 = ema21[ema21.length - 1];
    const lastEma55 = ema55[ema55.length - 1];

    // Require meaningful separation (not just touching)
    const price = candles[candles.length - 1].close;
    const separation = Math.abs(lastEma21 - lastEma55) / price;

    if (separation < 0.0005) return 'neutral'; // less than 0.05% = no clear trend

    if (lastEma21 > lastEma55) return 'bullish';
    return 'bearish';
  }

  /**
   * ADX trend: ADX > 25 = trending. Direction from DI+ vs DI-.
   */
  private adxTrend(candles: Candle[]): HTFTrend {
    const adx = this.indicators.calculateADX(candles, 14);
    if (adx.length === 0) return 'neutral';

    const lastADX = adx[adx.length - 1];
    if (lastADX < 25) return 'neutral'; // no strong trend

    // Use price vs SMA to determine direction when ADX is strong
    const sma = this.indicators.calculateSMA(candles, 20);
    if (sma.length === 0) return 'neutral';

    const lastClose = candles[candles.length - 1].close;
    const lastSma = sma[sma.length - 1];

    return lastClose > lastSma ? 'bullish' : 'bearish';
  }

  /**
   * SMA200 trend: price above SMA(200) = bullish, below = bearish
   */
  private sma200Trend(candles: Candle[]): HTFTrend {
    if (candles.length < 200) {
      // Fall back to SMA(50) if not enough data
      const sma = this.indicators.calculateSMA(candles, Math.min(50, candles.length));
      if (sma.length === 0) return 'neutral';
      return candles[candles.length - 1].close > sma[sma.length - 1]
        ? 'bullish'
        : 'bearish';
    }

    const sma200 = this.indicators.calculateSMA(candles, 200);
    if (sma200.length === 0) return 'neutral';

    const lastClose = candles[candles.length - 1].close;
    const lastSma = sma200[sma200.length - 1];

    return lastClose > lastSma ? 'bullish' : 'bearish';
  }
}
