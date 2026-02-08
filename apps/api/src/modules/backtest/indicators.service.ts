import { Injectable } from '@nestjs/common';
import { Candle } from '../market-data/market-data.types';

export interface MACDResult {
  macdLine: number[];
  signalLine: number[];
  histogram: number[];
}

export interface BollingerBandsResult {
  upper: number[];
  middle: number[];
  lower: number[];
}

export interface StochasticResult {
  k: number[];
  d: number[];
}

export interface SupertrendResult {
  supertrend: number[];
  direction: (1 | -1)[];  // 1 = bullish, -1 = bearish
}

@Injectable()
export class IndicatorsService {
  // ─── Moving Averages ────────────────────────────────────────────────────────

  calculateSMA(candles: Candle[], period: number): number[] {
    const sma: number[] = [];
    for (let i = period - 1; i < candles.length; i++) {
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) {
        sum += candles[j].close;
      }
      sma.push(sum / period);
    }
    return sma;
  }

  calculateEMA(candles: Candle[], period: number): number[] {
    if (candles.length < period) return [];

    const multiplier = 2 / (period + 1);
    const ema: number[] = [];

    // Seed with SMA of first `period` candles
    let sum = 0;
    for (let i = 0; i < period; i++) {
      sum += candles[i].close;
    }
    ema.push(sum / period);

    // EMA for remaining candles
    for (let i = period; i < candles.length; i++) {
      const prev = ema[ema.length - 1];
      ema.push((candles[i].close - prev) * multiplier + prev);
    }

    return ema;
  }

  // ─── MACD ───────────────────────────────────────────────────────────────────

  calculateMACD(
    candles: Candle[],
    fastPeriod = 12,
    slowPeriod = 26,
    signalPeriod = 9,
  ): MACDResult {
    const fastEMA = this.calculateEMA(candles, fastPeriod);
    const slowEMA = this.calculateEMA(candles, slowPeriod);

    // Align: fastEMA starts at index (fastPeriod-1), slowEMA at (slowPeriod-1)
    // MACD line starts at slowPeriod-1 relative to candles
    const offset = slowPeriod - fastPeriod;
    const macdLine: number[] = [];
    for (let i = 0; i < slowEMA.length; i++) {
      macdLine.push(fastEMA[i + offset] - slowEMA[i]);
    }

    // Signal line = EMA of MACD line
    const signalLine = this.emaFromValues(macdLine, signalPeriod);

    // Histogram = MACD - Signal (aligned)
    const sigOffset = signalPeriod - 1;
    const histogram: number[] = [];
    for (let i = 0; i < signalLine.length; i++) {
      histogram.push(macdLine[i + sigOffset] - signalLine[i]);
    }

    return { macdLine, signalLine, histogram };
  }

  // ─── Bollinger Bands ────────────────────────────────────────────────────────

  calculateBollingerBands(
    candles: Candle[],
    period = 20,
    stdDevMultiplier = 2,
  ): BollingerBandsResult {
    const upper: number[] = [];
    const middle: number[] = [];
    const lower: number[] = [];

    for (let i = period - 1; i < candles.length; i++) {
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) {
        sum += candles[j].close;
      }
      const sma = sum / period;

      let variance = 0;
      for (let j = i - period + 1; j <= i; j++) {
        variance += (candles[j].close - sma) ** 2;
      }
      const stdDev = Math.sqrt(variance / period);

      middle.push(sma);
      upper.push(sma + stdDevMultiplier * stdDev);
      lower.push(sma - stdDevMultiplier * stdDev);
    }

    return { upper, middle, lower };
  }

  // ─── ATR (Average True Range) ───────────────────────────────────────────────

  calculateATR(candles: Candle[], period = 14): number[] {
    if (candles.length < period + 1) return [];

    const trueRanges: number[] = [];
    for (let i = 1; i < candles.length; i++) {
      const high = candles[i].high;
      const low = candles[i].low;
      const prevClose = candles[i - 1].close;
      const tr = Math.max(
        high - low,
        Math.abs(high - prevClose),
        Math.abs(low - prevClose),
      );
      trueRanges.push(tr);
    }

    // First ATR = simple average of first `period` TRs
    const atr: number[] = [];
    let sum = 0;
    for (let i = 0; i < period; i++) {
      sum += trueRanges[i];
    }
    atr.push(sum / period);

    // Subsequent ATRs use Wilder's smoothing
    for (let i = period; i < trueRanges.length; i++) {
      const prev = atr[atr.length - 1];
      atr.push((prev * (period - 1) + trueRanges[i]) / period);
    }

    return atr;
  }

  // ─── RSI ────────────────────────────────────────────────────────────────────

  calculateRSI(candles: Candle[], period = 14): number[] {
    if (candles.length < period + 1) return [];

    const changes: number[] = [];
    for (let i = 1; i < candles.length; i++) {
      changes.push(candles[i].close - candles[i - 1].close);
    }

    let avgGain = 0;
    let avgLoss = 0;
    for (let i = 0; i < period; i++) {
      if (changes[i] > 0) avgGain += changes[i];
      else avgLoss += Math.abs(changes[i]);
    }
    avgGain /= period;
    avgLoss /= period;

    const rsi: number[] = [];
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    rsi.push(100 - 100 / (1 + rs));

    for (let i = period; i < changes.length; i++) {
      const change = changes[i];
      const gain = change > 0 ? change : 0;
      const loss = change < 0 ? Math.abs(change) : 0;
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
      const smoothedRs = avgLoss === 0 ? 100 : avgGain / avgLoss;
      rsi.push(100 - 100 / (1 + smoothedRs));
    }

    return rsi;
  }

  // ─── Stochastic Oscillator ──────────────────────────────────────────────────

  calculateStochastic(
    candles: Candle[],
    kPeriod = 14,
    dPeriod = 3,
  ): StochasticResult {
    const rawK: number[] = [];

    for (let i = kPeriod - 1; i < candles.length; i++) {
      let highestHigh = -Infinity;
      let lowestLow = Infinity;
      for (let j = i - kPeriod + 1; j <= i; j++) {
        if (candles[j].high > highestHigh) highestHigh = candles[j].high;
        if (candles[j].low < lowestLow) lowestLow = candles[j].low;
      }
      const range = highestHigh - lowestLow;
      const k = range === 0 ? 50 : ((candles[i].close - lowestLow) / range) * 100;
      rawK.push(k);
    }

    // %D = SMA of %K
    const d: number[] = [];
    for (let i = dPeriod - 1; i < rawK.length; i++) {
      let sum = 0;
      for (let j = i - dPeriod + 1; j <= i; j++) {
        sum += rawK[j];
      }
      d.push(sum / dPeriod);
    }

    // Align %K with %D
    const k = rawK.slice(dPeriod - 1);

    return { k, d };
  }

  // ─── ADX (Average Directional Index) ────────────────────────────────────────

  calculateADX(candles: Candle[], period = 14): number[] {
    if (candles.length < period * 2 + 1) return [];

    // Step 1: Calculate +DM, -DM, TR
    const plusDM: number[] = [];
    const minusDM: number[] = [];
    const tr: number[] = [];

    for (let i = 1; i < candles.length; i++) {
      const highDiff = candles[i].high - candles[i - 1].high;
      const lowDiff = candles[i - 1].low - candles[i].low;

      plusDM.push(highDiff > lowDiff && highDiff > 0 ? highDiff : 0);
      minusDM.push(lowDiff > highDiff && lowDiff > 0 ? lowDiff : 0);

      const high = candles[i].high;
      const low = candles[i].low;
      const prevClose = candles[i - 1].close;
      tr.push(Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose)));
    }

    // Step 2: Smooth with Wilder's method
    const smoothPlusDM = this.wilderSmooth(plusDM, period);
    const smoothMinusDM = this.wilderSmooth(minusDM, period);
    const smoothTR = this.wilderSmooth(tr, period);

    // Step 3: Calculate +DI and -DI
    const dx: number[] = [];
    for (let i = 0; i < smoothPlusDM.length; i++) {
      const plusDI = smoothTR[i] === 0 ? 0 : (smoothPlusDM[i] / smoothTR[i]) * 100;
      const minusDI = smoothTR[i] === 0 ? 0 : (smoothMinusDM[i] / smoothTR[i]) * 100;
      const diSum = plusDI + minusDI;
      dx.push(diSum === 0 ? 0 : (Math.abs(plusDI - minusDI) / diSum) * 100);
    }

    // Step 4: ADX = Wilder smooth of DX
    return this.wilderSmooth(dx, period);
  }

  // ─── On-Balance Volume ──────────────────────────────────────────────────────

  calculateOBV(candles: Candle[]): number[] {
    if (candles.length === 0) return [];

    const obv: number[] = [0];
    for (let i = 1; i < candles.length; i++) {
      const vol = candles[i].volume || 0;
      if (candles[i].close > candles[i - 1].close) {
        obv.push(obv[obv.length - 1] + vol);
      } else if (candles[i].close < candles[i - 1].close) {
        obv.push(obv[obv.length - 1] - vol);
      } else {
        obv.push(obv[obv.length - 1]);
      }
    }
    return obv;
  }

  // ─── VWAP ───────────────────────────────────────────────────────────────────

  calculateVWAP(candles: Candle[]): number[] {
    const vwap: number[] = [];
    let cumulativeTPV = 0;
    let cumulativeVol = 0;

    for (const c of candles) {
      const tp = (c.high + c.low + c.close) / 3;
      const vol = c.volume || 1; // fallback to 1 if no volume
      cumulativeTPV += tp * vol;
      cumulativeVol += vol;
      vwap.push(cumulativeTPV / cumulativeVol);
    }

    return vwap;
  }

  // ─── Supertrend ─────────────────────────────────────────────────────────────

  calculateSupertrend(
    candles: Candle[],
    period = 10,
    multiplier = 3,
  ): SupertrendResult {
    const atr = this.calculateATR(candles, period);
    if (atr.length === 0) return { supertrend: [], direction: [] };

    // ATR starts at index `period` relative to candles (period TRs, first ATR at index period-1 of TRs = index period of candles)
    const atrOffset = period; // candle index where first ATR is available

    const supertrend: number[] = [];
    const direction: (1 | -1)[] = [];

    let prevUpperBand = 0;
    let prevLowerBand = 0;
    let prevSupertrend = 0;
    let prevDir: 1 | -1 = 1;

    for (let i = 0; i < atr.length; i++) {
      const candleIdx = atrOffset + i;
      const hl2 = (candles[candleIdx].high + candles[candleIdx].low) / 2;
      let upperBand = hl2 + multiplier * atr[i];
      let lowerBand = hl2 - multiplier * atr[i];

      // Adjust bands based on previous values
      if (i > 0) {
        if (lowerBand > prevLowerBand || candles[candleIdx - 1].close < prevLowerBand) {
          // keep current lower band
        } else {
          lowerBand = prevLowerBand;
        }

        if (upperBand < prevUpperBand || candles[candleIdx - 1].close > prevUpperBand) {
          // keep current upper band
        } else {
          upperBand = prevUpperBand;
        }
      }

      // Determine direction
      let dir: 1 | -1;
      if (i === 0) {
        dir = candles[candleIdx].close > upperBand ? 1 : -1;
      } else {
        if (prevSupertrend === prevUpperBand) {
          dir = candles[candleIdx].close > upperBand ? 1 : -1;
        } else {
          dir = candles[candleIdx].close < lowerBand ? -1 : 1;
        }
      }

      const st = dir === 1 ? lowerBand : upperBand;

      supertrend.push(st);
      direction.push(dir);

      prevUpperBand = upperBand;
      prevLowerBand = lowerBand;
      prevSupertrend = st;
      prevDir = dir;
    }

    return { supertrend, direction };
  }

  // ─── Utility Methods ────────────────────────────────────────────────────────

  /** Calculate EMA from an array of raw values (not candles) */
  private emaFromValues(values: number[], period: number): number[] {
    if (values.length < period) return [];

    const multiplier = 2 / (period + 1);
    const ema: number[] = [];

    let sum = 0;
    for (let i = 0; i < period; i++) {
      sum += values[i];
    }
    ema.push(sum / period);

    for (let i = period; i < values.length; i++) {
      const prev = ema[ema.length - 1];
      ema.push((values[i] - prev) * multiplier + prev);
    }

    return ema;
  }

  /** Wilder's smoothing method (used by ATR, ADX) */
  private wilderSmooth(values: number[], period: number): number[] {
    if (values.length < period) return [];

    const result: number[] = [];
    let sum = 0;
    for (let i = 0; i < period; i++) {
      sum += values[i];
    }
    result.push(sum / period);

    for (let i = period; i < values.length; i++) {
      const prev = result[result.length - 1];
      result.push((prev * (period - 1) + values[i]) / period);
    }

    return result;
  }

  /** Average volume over last N candles */
  calculateAverageVolume(candles: Candle[], period: number): number {
    if (candles.length < period) return 0;
    let sum = 0;
    for (let i = candles.length - period; i < candles.length; i++) {
      sum += candles[i].volume || 0;
    }
    return sum / period;
  }
}
