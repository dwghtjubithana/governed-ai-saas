import { Injectable } from '@nestjs/common';
import { Candle } from '../market-data/market-data.types';
import { BacktestConfig, SignalEvent } from './backtest.types';
import { IndicatorsService } from './indicators.service';

@Injectable()
export class SignalGeneratorService {
  constructor(private readonly indicators: IndicatorsService) {}

  generateSignals(candles: Candle[], config: BacktestConfig): SignalEvent[] {
    switch (config.strategyType) {
      case 'sma_crossover':
        return this.smaCrossover(candles, config);
      case 'rsi_reversal':
        return this.rsiReversal(candles, config);
      case 'breakout':
        return this.breakout(candles, config);
      case 'macd_crossover':
        return this.macdCrossover(candles, config);
      case 'bollinger_bounce':
        return this.bollingerBounce(candles, config);
      case 'ema_ribbon':
        return this.emaRibbon(candles, config);
      case 'stochastic_rsi':
        return this.stochasticRsi(candles, config);
      case 'supertrend':
        return this.supertrendStrategy(candles, config);
      case 'volume_breakout':
        return this.volumeBreakout(candles, config);
      case 'multi_indicator':
        return this.multiIndicator(candles, config);
      case 'mean_reversion':
        return this.meanReversion(candles, config);
      default:
        return this.smaCrossover(candles, config);
    }
  }

  // ─── Existing Strategies ────────────────────────────────────────────────────

  private smaCrossover(candles: Candle[], config: BacktestConfig): SignalEvent[] {
    const fast = config.fastPeriod ?? 10;
    const slow = config.slowPeriod ?? 20;
    const signals: SignalEvent[] = [];

    if (candles.length < slow + 1) return signals;

    const fastSma = this.indicators.calculateSMA(candles, fast);
    const slowSma = this.indicators.calculateSMA(candles, slow);

    const startIdx = slow - 1;

    for (let i = startIdx + 1; i < candles.length; i++) {
      const fastIdx = i - (fast - 1);
      const slowIdx = i - (slow - 1);
      const prevFastIdx = fastIdx - 1;
      const prevSlowIdx = slowIdx - 1;

      if (prevFastIdx < 0 || prevSlowIdx < 0) continue;

      const prevFast = fastSma[prevFastIdx];
      const prevSlow = slowSma[prevSlowIdx];
      const currFast = fastSma[fastIdx];
      const currSlow = slowSma[slowIdx];

      if (prevFast === undefined || prevSlow === undefined) continue;
      if (currFast === undefined || currSlow === undefined) continue;

      if (prevFast <= prevSlow && currFast > currSlow) {
        signals.push({
          date: candles[i].date,
          direction: 'buy',
          price: candles[i].close,
          reason: `SMA(${fast}) crossed above SMA(${slow})`,
        });
      } else if (prevFast >= prevSlow && currFast < currSlow) {
        signals.push({
          date: candles[i].date,
          direction: 'sell',
          price: candles[i].close,
          reason: `SMA(${fast}) crossed below SMA(${slow})`,
        });
      }
    }

    return signals;
  }

  private rsiReversal(candles: Candle[], config: BacktestConfig): SignalEvent[] {
    const period = config.rsiPeriod ?? 14;
    const overbought = config.rsiOverbought ?? 70;
    const oversold = config.rsiOversold ?? 30;
    const signals: SignalEvent[] = [];

    const rsiValues = this.indicators.calculateRSI(candles, period);
    if (rsiValues.length < 2) return signals;

    for (let i = 1; i < rsiValues.length; i++) {
      const prev = rsiValues[i - 1];
      const curr = rsiValues[i];
      const candleIdx = period + i;

      if (candleIdx >= candles.length) break;

      if (prev <= oversold && curr > oversold) {
        signals.push({
          date: candles[candleIdx].date,
          direction: 'buy',
          price: candles[candleIdx].close,
          reason: `RSI(${period}) crossed above ${oversold} (was ${prev.toFixed(1)}, now ${curr.toFixed(1)})`,
        });
      } else if (prev >= overbought && curr < overbought) {
        signals.push({
          date: candles[candleIdx].date,
          direction: 'sell',
          price: candles[candleIdx].close,
          reason: `RSI(${period}) crossed below ${overbought} (was ${prev.toFixed(1)}, now ${curr.toFixed(1)})`,
        });
      }
    }

    return signals;
  }

  private breakout(candles: Candle[], config: BacktestConfig): SignalEvent[] {
    const lookback = config.lookbackPeriod ?? 20;
    const signals: SignalEvent[] = [];

    if (candles.length < lookback + 1) return signals;

    for (let i = lookback; i < candles.length; i++) {
      const window = candles.slice(i - lookback, i);
      const highestHigh = Math.max(...window.map((c) => c.high));
      const lowestLow = Math.min(...window.map((c) => c.low));
      const current = candles[i];

      if (current.close > highestHigh) {
        signals.push({
          date: current.date,
          direction: 'buy',
          price: current.close,
          reason: `Breakout above ${lookback}-period high (${highestHigh.toFixed(5)})`,
        });
      } else if (current.close < lowestLow) {
        signals.push({
          date: current.date,
          direction: 'sell',
          price: current.close,
          reason: `Breakout below ${lookback}-period low (${lowestLow.toFixed(5)})`,
        });
      }
    }

    return signals;
  }

  // ─── New Strategies ─────────────────────────────────────────────────────────

  /**
   * MACD Crossover: MACD line crosses signal line, filtered by ADX > 20
   */
  private macdCrossover(candles: Candle[], config: BacktestConfig): SignalEvent[] {
    const fast = config.macdFast ?? 12;
    const slow = config.macdSlow ?? 26;
    const signal = config.macdSignal ?? 9;
    const signals: SignalEvent[] = [];

    const macd = this.indicators.calculateMACD(candles, fast, slow, signal);
    if (macd.signalLine.length < 2) return signals;

    // ADX for trend strength filter
    const adx = this.indicators.calculateADX(candles, 14);

    // MACD signal line starts at: (slowPeriod-1) + (signalPeriod-1) relative to candles
    const macdCandleOffset = (slow - 1) + (signal - 1);
    // ADX starts at: 2 * period relative to candles (period for DM/TR, period for DX smoothing)
    const adxCandleOffset = 28; // 14 * 2

    for (let i = 1; i < macd.signalLine.length; i++) {
      const candleIdx = macdCandleOffset + i;
      if (candleIdx >= candles.length) break;

      const prevMacd = macd.macdLine[(signal - 1) + i - 1];
      const currMacd = macd.macdLine[(signal - 1) + i];
      const prevSig = macd.signalLine[i - 1];
      const currSig = macd.signalLine[i];

      if (prevMacd === undefined || currMacd === undefined) continue;
      if (prevSig === undefined || currSig === undefined) continue;

      // Optional ADX filter: only trade when ADX > 20 (trending market)
      const adxIdx = candleIdx - adxCandleOffset;
      if (adxIdx >= 0 && adxIdx < adx.length && adx[adxIdx] < 20) continue;

      if (prevMacd <= prevSig && currMacd > currSig) {
        signals.push({
          date: candles[candleIdx].date,
          direction: 'buy',
          price: candles[candleIdx].close,
          reason: `MACD crossed above signal (MACD=${currMacd.toFixed(5)}, Signal=${currSig.toFixed(5)})`,
        });
      } else if (prevMacd >= prevSig && currMacd < currSig) {
        signals.push({
          date: candles[candleIdx].date,
          direction: 'sell',
          price: candles[candleIdx].close,
          reason: `MACD crossed below signal (MACD=${currMacd.toFixed(5)}, Signal=${currSig.toFixed(5)})`,
        });
      }
    }

    return signals;
  }

  /**
   * Bollinger Bounce: Price touches lower band + RSI oversold = buy;
   * upper band + RSI overbought = sell
   */
  private bollingerBounce(candles: Candle[], config: BacktestConfig): SignalEvent[] {
    const bbPeriod = config.bbPeriod ?? 20;
    const bbStdDev = config.bbStdDev ?? 2;
    const rsiPeriod = config.rsiPeriod ?? 14;
    const signals: SignalEvent[] = [];

    const bb = this.indicators.calculateBollingerBands(candles, bbPeriod, bbStdDev);
    const rsi = this.indicators.calculateRSI(candles, rsiPeriod);

    if (bb.upper.length === 0 || rsi.length === 0) return signals;

    // BB starts at index (bbPeriod-1), RSI starts at index (rsiPeriod)
    const bbOffset = bbPeriod - 1;
    const rsiOffset = rsiPeriod;

    for (let i = Math.max(bbOffset, rsiOffset); i < candles.length; i++) {
      const bbIdx = i - bbOffset;
      const rsiIdx = i - rsiOffset;

      if (bbIdx < 0 || bbIdx >= bb.lower.length) continue;
      if (rsiIdx < 0 || rsiIdx >= rsi.length) continue;

      const close = candles[i].close;
      const low = candles[i].low;
      const high = candles[i].high;
      const rsiVal = rsi[rsiIdx];

      // Buy: price touches or crosses below lower band AND RSI < 35
      if (low <= bb.lower[bbIdx] && rsiVal < 35) {
        signals.push({
          date: candles[i].date,
          direction: 'buy',
          price: close,
          reason: `BB bounce: price at lower band (${bb.lower[bbIdx].toFixed(5)}), RSI=${rsiVal.toFixed(1)}`,
        });
      }
      // Sell: price touches or crosses above upper band AND RSI > 65
      else if (high >= bb.upper[bbIdx] && rsiVal > 65) {
        signals.push({
          date: candles[i].date,
          direction: 'sell',
          price: close,
          reason: `BB bounce: price at upper band (${bb.upper[bbIdx].toFixed(5)}), RSI=${rsiVal.toFixed(1)}`,
        });
      }
    }

    return signals;
  }

  /**
   * EMA Ribbon: 3 EMAs (8/21/55) alignment for trend following.
   * Buy when 8 > 21 > 55 (all aligned bullish).
   * Sell when 8 < 21 < 55 (all aligned bearish).
   */
  private emaRibbon(candles: Candle[], config: BacktestConfig): SignalEvent[] {
    const fastP = config.emaFast ?? 8;
    const midP = config.emaMid ?? 21;
    const slowP = config.emaSlow ?? 55;
    const signals: SignalEvent[] = [];

    const fastEma = this.indicators.calculateEMA(candles, fastP);
    const midEma = this.indicators.calculateEMA(candles, midP);
    const slowEma = this.indicators.calculateEMA(candles, slowP);

    if (slowEma.length < 2) return signals;

    // Align: fast starts at (fastP-1), mid at (midP-1), slow at (slowP-1)
    const slowOffset = slowP - 1;

    for (let i = slowOffset + 1; i < candles.length; i++) {
      const fIdx = i - (fastP - 1);
      const mIdx = i - (midP - 1);
      const sIdx = i - (slowP - 1);
      const prevFIdx = fIdx - 1;
      const prevMIdx = mIdx - 1;
      const prevSIdx = sIdx - 1;

      if (prevFIdx < 0 || prevMIdx < 0 || prevSIdx < 0) continue;
      if (fIdx >= fastEma.length || mIdx >= midEma.length || sIdx >= slowEma.length) continue;

      const currBullish = fastEma[fIdx] > midEma[mIdx] && midEma[mIdx] > slowEma[sIdx];
      const prevBullish = fastEma[prevFIdx] > midEma[prevMIdx] && midEma[prevMIdx] > slowEma[prevSIdx];

      const currBearish = fastEma[fIdx] < midEma[mIdx] && midEma[mIdx] < slowEma[sIdx];
      const prevBearish = fastEma[prevFIdx] < midEma[prevMIdx] && midEma[prevMIdx] < slowEma[prevSIdx];

      if (currBullish && !prevBullish) {
        signals.push({
          date: candles[i].date,
          direction: 'buy',
          price: candles[i].close,
          reason: `EMA Ribbon aligned bullish: EMA(${fastP})>${midP}>${slowP}`,
        });
      } else if (currBearish && !prevBearish) {
        signals.push({
          date: candles[i].date,
          direction: 'sell',
          price: candles[i].close,
          reason: `EMA Ribbon aligned bearish: EMA(${fastP})<${midP}<${slowP}`,
        });
      }
    }

    return signals;
  }

  /**
   * Stochastic RSI: Stochastic %K crosses %D in oversold/overbought + RSI confirmation
   */
  private stochasticRsi(candles: Candle[], config: BacktestConfig): SignalEvent[] {
    const kPeriod = config.stochKPeriod ?? 14;
    const dPeriod = config.stochDPeriod ?? 3;
    const rsiPeriod = config.rsiPeriod ?? 14;
    const signals: SignalEvent[] = [];

    const stoch = this.indicators.calculateStochastic(candles, kPeriod, dPeriod);
    const rsi = this.indicators.calculateRSI(candles, rsiPeriod);

    if (stoch.k.length < 2 || rsi.length === 0) return signals;

    // Stoch k/d starts at candle index (kPeriod-1) + (dPeriod-1)
    const stochOffset = (kPeriod - 1) + (dPeriod - 1);
    const rsiOffset = rsiPeriod;

    for (let i = 1; i < stoch.k.length; i++) {
      const candleIdx = stochOffset + i;
      if (candleIdx >= candles.length) break;

      const rsiIdx = candleIdx - rsiOffset;
      if (rsiIdx < 0 || rsiIdx >= rsi.length) continue;

      const prevK = stoch.k[i - 1];
      const currK = stoch.k[i];
      const prevD = stoch.d[i - 1];
      const currD = stoch.d[i];
      const rsiVal = rsi[rsiIdx];

      // Buy: %K crosses above %D in oversold zone (<20) AND RSI < 40
      if (prevK <= prevD && currK > currD && currK < 20 && rsiVal < 40) {
        signals.push({
          date: candles[candleIdx].date,
          direction: 'buy',
          price: candles[candleIdx].close,
          reason: `Stochastic buy: %K(${currK.toFixed(1)}) crossed %D(${currD.toFixed(1)}), RSI=${rsiVal.toFixed(1)}`,
        });
      }
      // Sell: %K crosses below %D in overbought zone (>80) AND RSI > 60
      else if (prevK >= prevD && currK < currD && currK > 80 && rsiVal > 60) {
        signals.push({
          date: candles[candleIdx].date,
          direction: 'sell',
          price: candles[candleIdx].close,
          reason: `Stochastic sell: %K(${currK.toFixed(1)}) crossed %D(${currD.toFixed(1)}), RSI=${rsiVal.toFixed(1)}`,
        });
      }
    }

    return signals;
  }

  /**
   * Supertrend: Direction flips from bearish to bullish = buy, reverse = sell
   */
  private supertrendStrategy(candles: Candle[], config: BacktestConfig): SignalEvent[] {
    const period = config.supertrendPeriod ?? 10;
    const multiplier = config.supertrendMultiplier ?? 3;
    const signals: SignalEvent[] = [];

    const st = this.indicators.calculateSupertrend(candles, period, multiplier);
    if (st.direction.length < 2) return signals;

    const atrOffset = period; // candle index where supertrend starts

    for (let i = 1; i < st.direction.length; i++) {
      const candleIdx = atrOffset + i;
      if (candleIdx >= candles.length) break;

      const prevDir = st.direction[i - 1];
      const currDir = st.direction[i];

      if (prevDir === -1 && currDir === 1) {
        signals.push({
          date: candles[candleIdx].date,
          direction: 'buy',
          price: candles[candleIdx].close,
          reason: `Supertrend flipped bullish (ST=${st.supertrend[i].toFixed(5)})`,
        });
      } else if (prevDir === 1 && currDir === -1) {
        signals.push({
          date: candles[candleIdx].date,
          direction: 'sell',
          price: candles[candleIdx].close,
          reason: `Supertrend flipped bearish (ST=${st.supertrend[i].toFixed(5)})`,
        });
      }
    }

    return signals;
  }

  /**
   * Volume Breakout: Breakout above/below range + volume spike (>1.5x average)
   */
  private volumeBreakout(candles: Candle[], config: BacktestConfig): SignalEvent[] {
    const lookback = config.lookbackPeriod ?? 20;
    const volMultiplier = config.volumeMultiplier ?? 1.5;
    const signals: SignalEvent[] = [];

    if (candles.length < lookback + 1) return signals;

    for (let i = lookback; i < candles.length; i++) {
      const window = candles.slice(i - lookback, i);
      const highestHigh = Math.max(...window.map((c) => c.high));
      const lowestLow = Math.min(...window.map((c) => c.low));
      const current = candles[i];

      // Calculate average volume
      const avgVol = this.indicators.calculateAverageVolume(candles.slice(0, i + 1), lookback);
      const currentVol = current.volume || 0;
      const volumeSpike = avgVol > 0 && currentVol > avgVol * volMultiplier;

      // Only signal on breakout WITH volume confirmation
      if (current.close > highestHigh && volumeSpike) {
        signals.push({
          date: current.date,
          direction: 'buy',
          price: current.close,
          reason: `Volume breakout above ${lookback}-high (${highestHigh.toFixed(5)}), vol=${currentVol} > ${(avgVol * volMultiplier).toFixed(0)}`,
        });
      } else if (current.close < lowestLow && volumeSpike) {
        signals.push({
          date: current.date,
          direction: 'sell',
          price: current.close,
          reason: `Volume breakout below ${lookback}-low (${lowestLow.toFixed(5)}), vol=${currentVol} > ${(avgVol * volMultiplier).toFixed(0)}`,
        });
      }
    }

    return signals;
  }

  /**
   * Multi-Indicator Confluence: Score from RSI + MACD + BB + EMA + Stochastic.
   * Trade when score >= confluenceThreshold.
   */
  private multiIndicator(candles: Candle[], config: BacktestConfig): SignalEvent[] {
    const threshold = config.confluenceThreshold ?? 3;
    const signals: SignalEvent[] = [];

    // Pre-calculate all indicators
    const rsi = this.indicators.calculateRSI(candles, 14);
    const macd = this.indicators.calculateMACD(candles, 12, 26, 9);
    const bb = this.indicators.calculateBollingerBands(candles, 20, 2);
    const ema21 = this.indicators.calculateEMA(candles, 21);
    const ema55 = this.indicators.calculateEMA(candles, 55);
    const stoch = this.indicators.calculateStochastic(candles, 14, 3);

    // Start from where all indicators are available (slowest = EMA 55, from index 54)
    const startIdx = 55;
    const rsiOffset = 14;
    const bbOffset = 19;
    const macdSigOffset = 25 + 8; // slow-1 + signal-1
    const ema21Offset = 20;
    const ema55Offset = 54;
    const stochOffset = 13 + 2; // kPeriod-1 + dPeriod-1

    let prevBuyScore = 0;
    let prevSellScore = 0;

    for (let i = startIdx; i < candles.length; i++) {
      let buyScore = 0;
      let sellScore = 0;
      const reasons: string[] = [];

      // 1. RSI signal
      const rsiIdx = i - rsiOffset;
      if (rsiIdx >= 0 && rsiIdx < rsi.length) {
        if (rsi[rsiIdx] < 35) { buyScore++; reasons.push(`RSI=${rsi[rsiIdx].toFixed(0)}`); }
        if (rsi[rsiIdx] > 65) { sellScore++; reasons.push(`RSI=${rsi[rsiIdx].toFixed(0)}`); }
      }

      // 2. MACD signal
      const macdIdx = i - macdSigOffset;
      if (macdIdx >= 0 && macdIdx < macd.signalLine.length) {
        const macdVal = macd.macdLine[macdIdx + (8)]; // signal offset
        const sigVal = macd.signalLine[macdIdx];
        if (macdVal !== undefined && sigVal !== undefined) {
          if (macdVal > sigVal) { buyScore++; reasons.push('MACD>Sig'); }
          if (macdVal < sigVal) { sellScore++; reasons.push('MACD<Sig'); }
        }
      }

      // 3. Bollinger Bands signal
      const bbIdx = i - bbOffset;
      if (bbIdx >= 0 && bbIdx < bb.lower.length) {
        if (candles[i].close < bb.lower[bbIdx]) { buyScore++; reasons.push('Below BB'); }
        if (candles[i].close > bb.upper[bbIdx]) { sellScore++; reasons.push('Above BB'); }
      }

      // 4. EMA trend
      const ema21Idx = i - ema21Offset;
      const ema55Idx = i - ema55Offset;
      if (ema21Idx >= 0 && ema55Idx >= 0 && ema21Idx < ema21.length && ema55Idx < ema55.length) {
        if (ema21[ema21Idx] > ema55[ema55Idx]) { buyScore++; reasons.push('EMA21>55'); }
        if (ema21[ema21Idx] < ema55[ema55Idx]) { sellScore++; reasons.push('EMA21<55'); }
      }

      // 5. Stochastic signal
      const stochIdx = i - stochOffset;
      if (stochIdx >= 0 && stochIdx < stoch.k.length) {
        if (stoch.k[stochIdx] < 20) { buyScore++; reasons.push(`%K=${stoch.k[stochIdx].toFixed(0)}`); }
        if (stoch.k[stochIdx] > 80) { sellScore++; reasons.push(`%K=${stoch.k[stochIdx].toFixed(0)}`); }
      }

      // Generate signal on threshold crossing (not every bar)
      if (buyScore >= threshold && prevBuyScore < threshold) {
        signals.push({
          date: candles[i].date,
          direction: 'buy',
          price: candles[i].close,
          reason: `Confluence buy (${buyScore}/5): ${reasons.join(', ')}`,
        });
      } else if (sellScore >= threshold && prevSellScore < threshold) {
        signals.push({
          date: candles[i].date,
          direction: 'sell',
          price: candles[i].close,
          reason: `Confluence sell (${sellScore}/5): ${reasons.join(', ')}`,
        });
      }

      prevBuyScore = buyScore;
      prevSellScore = sellScore;
    }

    return signals;
  }

  /**
   * Mean Reversion: Price > 2σ from Bollinger middle = counter-trend entry.
   * Uses ATR-based TP/SL (managed by trade simulator).
   */
  private meanReversion(candles: Candle[], config: BacktestConfig): SignalEvent[] {
    const bbPeriod = config.bbPeriod ?? 20;
    const bbStdDev = config.bbStdDev ?? 2;
    const rsiPeriod = config.rsiPeriod ?? 14;
    const signals: SignalEvent[] = [];

    const bb = this.indicators.calculateBollingerBands(candles, bbPeriod, bbStdDev);
    const rsi = this.indicators.calculateRSI(candles, rsiPeriod);

    if (bb.upper.length === 0) return signals;

    const bbOffset = bbPeriod - 1;
    const rsiOffset = rsiPeriod;

    for (let i = Math.max(bbOffset, rsiOffset) + 1; i < candles.length; i++) {
      const bbIdx = i - bbOffset;
      const prevBbIdx = bbIdx - 1;
      const rsiIdx = i - rsiOffset;

      if (prevBbIdx < 0 || bbIdx >= bb.lower.length) continue;
      if (rsiIdx < 0 || rsiIdx >= rsi.length) continue;

      const close = candles[i].close;
      const prevClose = candles[i - 1].close;
      const rsiVal = rsi[rsiIdx];

      // Buy: price was below lower band, now crossing back above (mean reversion up)
      // RSI confirms oversold recovery
      if (prevClose <= bb.lower[prevBbIdx] && close > bb.lower[bbIdx] && rsiVal < 40) {
        signals.push({
          date: candles[i].date,
          direction: 'buy',
          price: close,
          reason: `Mean reversion buy: price crossing above lower BB, RSI=${rsiVal.toFixed(1)}`,
        });
      }
      // Sell: price was above upper band, now crossing back below
      else if (prevClose >= bb.upper[prevBbIdx] && close < bb.upper[bbIdx] && rsiVal > 60) {
        signals.push({
          date: candles[i].date,
          direction: 'sell',
          price: close,
          reason: `Mean reversion sell: price crossing below upper BB, RSI=${rsiVal.toFixed(1)}`,
        });
      }
    }

    return signals;
  }
}
