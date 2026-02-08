import { Injectable } from '@nestjs/common';
import { IndicatorsService } from './indicators.service';
import { Candle } from '../market-data/market-data.types';

export type MarketRegime = 'trending_up' | 'trending_down' | 'ranging' | 'volatile';

/** Minimum candles required for reliable regime detection */
const MIN_CANDLES_ADX = 30; // ADX needs ~2*period+1 (29 for period 14)
const MIN_CANDLES_VOLATILITY = 16; // ATR needs period+1 (15 for period 14)
const MIN_CANDLES_SLOPE = 50; // linear regression lookback

const DEFAULT_REGIME: MarketRegime = 'ranging';

@Injectable()
export class RegimeDetectorService {
  constructor(private readonly indicators: IndicatorsService) {}

  // ─── Primary Detection Method ──────────────────────────────────────────────

  /**
   * Detect the current market regime from candle data.
   *
   * @param candles - Array of OHLCV candles (oldest first)
   * @param method  - Detection algorithm: 'adx' (default), 'volatility', or 'slope'
   * @returns The detected MarketRegime
   */
  detectRegime(
    candles: Candle[],
    method: 'adx' | 'volatility' | 'slope' = 'adx',
  ): MarketRegime {
    if (!candles || candles.length === 0) {
      return DEFAULT_REGIME;
    }

    switch (method) {
      case 'adx':
        return this.detectByADX(candles);
      case 'volatility':
        return this.detectByVolatility(candles);
      case 'slope':
        return this.detectBySlope(candles);
      default:
        return this.detectByADX(candles);
    }
  }

  // ─── Regime History ────────────────────────────────────────────────────────

  /**
   * Slide a window across the candle data and return a regime for each position.
   *
   * The returned array has length `candles.length - windowSize + 1`. Each entry
   * represents the regime detected using the sub-array ending at that position.
   *
   * @param candles    - Full candle dataset
   * @param windowSize - Number of candles per window (default 50)
   * @returns Array of MarketRegime values
   */
  getRegimeHistory(candles: Candle[], windowSize = 50): MarketRegime[] {
    if (!candles || candles.length === 0) {
      return [];
    }

    // If we don't have enough candles for even one window, return a single
    // regime computed from whatever data is available.
    if (candles.length < windowSize) {
      return [this.detectRegime(candles)];
    }

    const regimes: MarketRegime[] = [];
    for (let i = windowSize - 1; i < candles.length; i++) {
      const window = candles.slice(i - windowSize + 1, i + 1);
      regimes.push(this.detectRegime(window));
    }

    return regimes;
  }

  // ─── Strategy / Regime Compatibility ───────────────────────────────────────

  /**
   * Determine whether a given strategy type should be active in the current
   * regime. This is a heuristic filter -- it does not prevent trading but
   * signals whether conditions are favourable.
   *
   * @param strategyType - One of the StrategyType values (or any string)
   * @param regime       - The current market regime
   * @returns true if the strategy is expected to perform well in this regime
   */
  shouldTradeInRegime(strategyType: string, regime: MarketRegime): boolean {
    const strategy = strategyType.toLowerCase();

    // Trend-following strategies: thrive in trending markets
    const trendStrategies = [
      'sma_crossover',
      'macd_crossover',
      'ema_ribbon',
      'supertrend',
    ];
    if (trendStrategies.includes(strategy)) {
      return regime === 'trending_up' || regime === 'trending_down';
    }

    // Mean-reversion strategies: thrive in range-bound markets
    const meanReversionStrategies = [
      'mean_reversion',
      'bollinger_bounce',
      'stochastic_rsi',
    ];
    if (meanReversionStrategies.includes(strategy)) {
      return regime === 'ranging';
    }

    // Breakout strategies: best when consolidation is about to end, or in
    // volatile conditions where momentum carries through
    const breakoutStrategies = ['breakout', 'volume_breakout'];
    if (breakoutStrategies.includes(strategy)) {
      return regime === 'ranging' || regime === 'volatile';
    }

    // Adaptive / multi-signal strategies: can trade in any regime
    const universalStrategies = ['multi_indicator', 'rsi_reversal'];
    if (universalStrategies.includes(strategy)) {
      return true;
    }

    // Unknown strategy type -- default to allowing trading so we don't
    // silently block custom strategies.
    return true;
  }

  // ─── ADX-Based Detection ───────────────────────────────────────────────────

  private detectByADX(candles: Candle[]): MarketRegime {
    if (candles.length < MIN_CANDLES_ADX) {
      return DEFAULT_REGIME;
    }

    const adxValues = this.indicators.calculateADX(candles, 14);
    if (adxValues.length === 0) {
      return DEFAULT_REGIME;
    }

    const lastADX = adxValues[adxValues.length - 1];

    // Strong trend (ADX > 25): determine direction via EMA
    if (lastADX > 25) {
      return this.getEMADirection(candles);
    }

    // Weak / no trend (ADX < 20): distinguish ranging from volatile using ATR
    if (lastADX < 20) {
      return this.isVolatileByATR(candles) ? 'volatile' : 'ranging';
    }

    // Transition zone (20 <= ADX <= 25): check for ATR spike
    if (this.hasATRSpike(candles)) {
      return 'volatile';
    }

    return 'ranging';
  }

  // ─── Volatility-Based Detection ────────────────────────────────────────────

  private detectByVolatility(candles: Candle[]): MarketRegime {
    if (candles.length < MIN_CANDLES_VOLATILITY) {
      return DEFAULT_REGIME;
    }

    const atrValues = this.indicators.calculateATR(candles, 14);
    if (atrValues.length === 0) {
      return DEFAULT_REGIME;
    }

    const lastATR = atrValues[atrValues.length - 1];
    const avgPrice = this.averageClose(candles);
    if (avgPrice === 0) {
      return DEFAULT_REGIME;
    }

    const atrRatio = lastATR / avgPrice;

    // High volatility
    if (atrRatio > 0.02) {
      return 'volatile';
    }

    // Very low volatility -- tight range
    if (atrRatio < 0.005) {
      return 'ranging';
    }

    // Middle ground -- check EMA slope to determine trend direction
    return this.getEMADirection(candles);
  }

  // ─── Slope-Based Detection (Linear Regression) ─────────────────────────────

  private detectBySlope(candles: Candle[]): MarketRegime {
    const lookback = Math.min(candles.length, 50);
    if (lookback < 10) {
      return DEFAULT_REGIME;
    }

    const recentCandles = candles.slice(candles.length - lookback);
    const closes = recentCandles.map((c) => c.close);

    const { slope, residualStdDev } = this.linearRegression(closes);

    // Normalise slope relative to average price so the threshold is
    // scale-independent.
    const avgPrice = this.averageClose(recentCandles);
    if (avgPrice === 0) {
      return DEFAULT_REGIME;
    }

    const normalisedSlope = slope / avgPrice;
    // Threshold: ~0.1% per bar is considered a meaningful trend
    const slopeThreshold = 0.001;

    // Check residual noise relative to price
    const normalisedResidual = residualStdDev / avgPrice;
    const residualThreshold = 0.015;

    // High residual noise overrides trend classification
    if (normalisedResidual > residualThreshold) {
      return 'volatile';
    }

    if (normalisedSlope > slopeThreshold) {
      return 'trending_up';
    }

    if (normalisedSlope < -slopeThreshold) {
      return 'trending_down';
    }

    return 'ranging';
  }

  // ─── Helper: EMA Direction ─────────────────────────────────────────────────

  /**
   * Use a short-period EMA to determine whether the market is trending up or
   * down. Compares the last two EMA values; if the EMA is rising the market
   * is trending up, otherwise trending down.
   */
  private getEMADirection(candles: Candle[]): MarketRegime {
    const period = Math.min(20, Math.max(2, Math.floor(candles.length / 2)));
    const ema = this.indicators.calculateEMA(candles, period);

    if (ema.length < 2) {
      // Not enough data -- fall back to simple close comparison
      const last = candles[candles.length - 1].close;
      const first = candles[0].close;
      return last >= first ? 'trending_up' : 'trending_down';
    }

    const lastEMA = ema[ema.length - 1];
    const prevEMA = ema[ema.length - 2];

    return lastEMA >= prevEMA ? 'trending_up' : 'trending_down';
  }

  // ─── Helper: ATR-Based Volatility Check ────────────────────────────────────

  /**
   * Returns true when the ATR / average-price ratio exceeds a threshold,
   * indicating elevated volatility.
   */
  private isVolatileByATR(candles: Candle[]): boolean {
    const atrValues = this.indicators.calculateATR(candles, 14);
    if (atrValues.length === 0) {
      return false;
    }

    const lastATR = atrValues[atrValues.length - 1];
    const avgPrice = this.averageClose(candles);
    if (avgPrice === 0) {
      return false;
    }

    // Ratio > 1.5% is considered elevated volatility
    return lastATR / avgPrice > 0.015;
  }

  /**
   * Detect a sudden ATR spike -- the latest ATR is significantly higher than
   * the average ATR over the lookback period.
   */
  private hasATRSpike(candles: Candle[]): boolean {
    const atrValues = this.indicators.calculateATR(candles, 14);
    if (atrValues.length < 5) {
      return false;
    }

    const lastATR = atrValues[atrValues.length - 1];

    // Average ATR excluding the last value
    let sum = 0;
    for (let i = 0; i < atrValues.length - 1; i++) {
      sum += atrValues[i];
    }
    const avgATR = sum / (atrValues.length - 1);

    // Spike if latest ATR is more than 1.5x the average
    return avgATR > 0 && lastATR > avgATR * 1.5;
  }

  // ─── Helper: Linear Regression ─────────────────────────────────────────────

  /**
   * Ordinary least-squares linear regression on a sequence of values.
   * Returns slope and standard deviation of residuals.
   */
  private linearRegression(values: number[]): {
    slope: number;
    intercept: number;
    residualStdDev: number;
  } {
    const n = values.length;
    if (n < 2) {
      return { slope: 0, intercept: values[0] ?? 0, residualStdDev: 0 };
    }

    // x = 0, 1, 2, ..., n-1
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumX2 = 0;

    for (let i = 0; i < n; i++) {
      sumX += i;
      sumY += values[i];
      sumXY += i * values[i];
      sumX2 += i * i;
    }

    const denominator = n * sumX2 - sumX * sumX;
    if (denominator === 0) {
      return { slope: 0, intercept: sumY / n, residualStdDev: 0 };
    }

    const slope = (n * sumXY - sumX * sumY) / denominator;
    const intercept = (sumY - slope * sumX) / n;

    // Residual standard deviation
    let ssResidual = 0;
    for (let i = 0; i < n; i++) {
      const predicted = intercept + slope * i;
      const residual = values[i] - predicted;
      ssResidual += residual * residual;
    }
    const residualStdDev = Math.sqrt(ssResidual / n);

    return { slope, intercept, residualStdDev };
  }

  // ─── Helper: Average Close Price ───────────────────────────────────────────

  private averageClose(candles: Candle[]): number {
    if (candles.length === 0) return 0;

    let sum = 0;
    for (const c of candles) {
      sum += c.close;
    }
    return sum / candles.length;
  }
}
