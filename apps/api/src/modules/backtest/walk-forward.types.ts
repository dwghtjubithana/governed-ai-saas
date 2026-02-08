import { BacktestMetrics } from './backtest.types';

export interface WalkForwardResult {
  windows: WalkForwardWindow[];
  overallOOS: BacktestMetrics;
  degradationRatio: number;       // OOS Sharpe / IS Sharpe (>0.5 is robust)
  isRobust: boolean;
}

export interface WalkForwardWindow {
  windowIndex: number;
  inSampleMetrics: BacktestMetrics;
  outOfSampleMetrics: BacktestMetrics;
  bestParams: Record<string, number>;
  startDate: string;
  endDate: string;
}

export interface ParameterRange {
  param: string;
  min: number;
  max: number;
  step: number;
}

export interface WalkForwardConfig {
  inSamplePct: number;    // 0.7 = 70% IS
  numWindows: number;     // number of rolling windows
  optimizeMetric: 'sharpeRatio' | 'profitFactor' | 'roi' | 'sortinoRatio';
  paramRanges: ParameterRange[];
}
