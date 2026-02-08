import { BadRequestException, Injectable } from '@nestjs/common';
import { SignalGeneratorService } from './signal-generator.service';
import { TradeSimulatorService } from './trade-simulator.service';
import { MetricsCalculatorService } from './metrics-calculator.service';
import { BacktestConfig, BacktestMetrics, TradeRecord } from './backtest.types';
import {
  WalkForwardConfig,
  WalkForwardResult,
  WalkForwardWindow,
  ParameterRange,
} from './walk-forward.types';
import { Candle } from '../market-data/market-data.types';

@Injectable()
export class WalkForwardService {
  constructor(
    private readonly signalGenerator: SignalGeneratorService,
    private readonly tradeSimulator: TradeSimulatorService,
    private readonly metricsCalculator: MetricsCalculatorService,
  ) {}

  /**
   * Run walk-forward optimization across rolling windows.
   *
   * For each window the candle set is split into in-sample (IS) and
   * out-of-sample (OOS) portions.  The IS portion is used to find the
   * best parameter set (grid search when paramRanges are provided),
   * and the OOS portion is evaluated with those parameters.
   *
   * The overall OOS metrics are computed by concatenating every OOS
   * trade list and recalculating.  The degradation ratio compares
   * overall OOS Sharpe to the average IS Sharpe -- a value above 0.5
   * indicates the strategy is robust and not over-fit.
   */
  runWalkForward(
    config: BacktestConfig,
    walkConfig: WalkForwardConfig,
    candles: Candle[],
  ): WalkForwardResult {
    const { numWindows, inSamplePct, optimizeMetric, paramRanges } = walkConfig;
    const totalCandles = candles.length;

    if (!Number.isFinite(numWindows) || numWindows <= 0) {
      throw new BadRequestException('Walk-forward config error: numWindows must be > 0');
    }
    if (totalCandles === 0) {
      throw new BadRequestException('Walk-forward config error: candle set is empty');
    }
    if (numWindows > totalCandles) {
      throw new BadRequestException('Walk-forward config error: numWindows cannot exceed candle count');
    }
    if (!Number.isFinite(inSamplePct) || inSamplePct <= 0 || inSamplePct >= 1) {
      throw new BadRequestException('Walk-forward config error: inSamplePct must be between 0 and 1');
    }

    this.validateParamRanges(paramRanges);
    const windowSize = Math.floor(totalCandles / numWindows);

    const windows: WalkForwardWindow[] = [];
    const allOOSTrades: TradeRecord[] = [];
    let isSharpeSum = 0;

    for (let w = 0; w < numWindows; w++) {
      const windowStart = w * windowSize;
      const windowEnd = w === numWindows - 1 ? totalCandles : windowStart + windowSize;
      const windowCandles = candles.slice(windowStart, windowEnd);

      const splitIdx = Math.floor(windowCandles.length * inSamplePct);
      const isCandles = windowCandles.slice(0, splitIdx);
      const oosCandles = windowCandles.slice(splitIdx);

      // --- In-sample: optimize or just run ---
      let bestParams: Record<string, number> = {};
      let isMetrics: BacktestMetrics;

      if (paramRanges.length > 0) {
        const result = this.optimizeWindow(
          config,
          isCandles,
          paramRanges,
          optimizeMetric,
        );
        bestParams = result.bestParams;
        isMetrics = result.bestMetrics;
      } else {
        const signals = this.signalGenerator.generateSignals(isCandles, config);
        const trades = this.tradeSimulator.simulateTrades(isCandles, signals, config);
        isMetrics = this.metricsCalculator.calculate(trades, config.lotSize);
      }

      // --- Out-of-sample: evaluate with best params ---
      const oosConfig: BacktestConfig = { ...config, ...bestParams };
      const oosSignals = this.signalGenerator.generateSignals(oosCandles, oosConfig);
      const oosTrades = this.tradeSimulator.simulateTrades(oosCandles, oosSignals, oosConfig);
      const oosMetrics = this.metricsCalculator.calculate(oosTrades, oosConfig.lotSize);

      allOOSTrades.push(...oosTrades);
      isSharpeSum += isMetrics.sharpeRatio;

      const startDate =
        windowCandles.length > 0
          ? windowCandles[0].date.toISOString()
          : '';
      const endDate =
        windowCandles.length > 0
          ? windowCandles[windowCandles.length - 1].date.toISOString()
          : '';

      windows.push({
        windowIndex: w,
        inSampleMetrics: isMetrics,
        outOfSampleMetrics: oosMetrics,
        bestParams,
        startDate,
        endDate,
      });
    }

    // --- Overall OOS metrics from concatenated trades ---
    const overallOOS = this.metricsCalculator.calculate(allOOSTrades, config.lotSize);

    // --- Degradation ratio ---
    const avgIsSharpe = numWindows > 0 ? isSharpeSum / numWindows : 0;
    const degradationRatio =
      avgIsSharpe !== 0
        ? parseFloat((overallOOS.sharpeRatio / avgIsSharpe).toFixed(4))
        : 0;

    const isRobust = degradationRatio > 0.5;

    return {
      windows,
      overallOOS,
      degradationRatio,
      isRobust,
    };
  }

  /**
   * Grid-search optimization over the in-sample candles.
   *
   * Every combination of parameters (capped at 1000) is evaluated by
   * running signals -> trades -> metrics.  The combination that
   * maximises the chosen metric is returned.
   */
  private optimizeWindow(
    config: BacktestConfig,
    candles: Candle[],
    paramRanges: ParameterRange[],
    metric: string,
  ): { bestParams: Record<string, number>; bestMetrics: BacktestMetrics } {
    const combinations = this.generateParamCombinations(paramRanges);

    let bestParams: Record<string, number> = {};
    let bestMetrics: BacktestMetrics | null = null;
    let bestScore = -Infinity;

    for (const combo of combinations) {
      const testConfig: BacktestConfig = { ...config, ...combo };
      const signals = this.signalGenerator.generateSignals(candles, testConfig);
      const trades = this.tradeSimulator.simulateTrades(candles, signals, testConfig);
      const metrics = this.metricsCalculator.calculate(trades, testConfig.lotSize);

      const score = (metrics as unknown as Record<string, number>)[metric];
      if (typeof score === 'number' && score > bestScore) {
        bestScore = score;
        bestParams = { ...combo };
        bestMetrics = metrics;
      }
    }

    // Fallback: if no combination produced a valid score, run with
    // the original config so callers always receive valid metrics.
    if (!bestMetrics) {
      const signals = this.signalGenerator.generateSignals(candles, config);
      const trades = this.tradeSimulator.simulateTrades(candles, signals, config);
      bestMetrics = this.metricsCalculator.calculate(trades, config.lotSize);
    }

    return { bestParams, bestMetrics };
  }

  /**
   * Generate the cartesian product of all parameter ranges.
   *
   * Each range produces values from `min` to `max` in increments of
   * `step`.  The total number of combinations is capped at 1000 to
   * prevent combinatorial explosion.
   */
  private generateParamCombinations(
    ranges: ParameterRange[],
  ): Record<string, number>[] {
    if (ranges.length === 0) return [{}];

    let combinations: Record<string, number>[] = [{}];

    for (const range of ranges) {
      const values: number[] = [];
      for (
        let v = range.min;
        v <= range.max;
        v = parseFloat((v + range.step).toFixed(10))
      ) {
        values.push(v);
      }

      const expanded: Record<string, number>[] = [];
      for (const existing of combinations) {
        for (const val of values) {
          expanded.push({ ...existing, [range.param]: val });

          if (expanded.length >= 1000) {
            return expanded;
          }
        }
      }

      combinations = expanded;
    }

    return combinations;
  }

  private validateParamRanges(ranges: ParameterRange[]) {
    for (const range of ranges) {
      if (
        !Number.isFinite(range.min) ||
        !Number.isFinite(range.max) ||
        !Number.isFinite(range.step)
      ) {
        throw new BadRequestException(
          `Walk-forward config error: parameter range "${range.param}" must be finite numbers`,
        );
      }
      if (range.step <= 0) {
        throw new BadRequestException(
          `Walk-forward config error: parameter range "${range.param}" step must be > 0`,
        );
      }
      if (range.min > range.max) {
        throw new BadRequestException(
          `Walk-forward config error: parameter range "${range.param}" min cannot exceed max`,
        );
      }
    }
  }
}
