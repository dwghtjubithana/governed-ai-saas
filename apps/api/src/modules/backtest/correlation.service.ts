import { Injectable } from '@nestjs/common';
import { Candle } from '../market-data/market-data.types';

export interface Divergence {
  index: number;
  correlation: number;
  timestamp?: Date;
}

export interface CorrelationResult {
  pairs: string[];
  matrix: number[][];
}

@Injectable()
export class CorrelationService {
  /**
   * Pearson correlation coefficient between two price series.
   * Aligns to the minimum length of the two arrays.
   * Returns 0 if the standard deviation of either series is 0.
   */
  calculateCorrelation(closesA: number[], closesB: number[]): number {
    const n = Math.min(closesA.length, closesB.length);
    if (n === 0) return 0;

    const a = closesA.slice(0, n);
    const b = closesB.slice(0, n);

    let sumA = 0;
    let sumB = 0;
    for (let i = 0; i < n; i++) {
      sumA += a[i];
      sumB += b[i];
    }
    const meanA = sumA / n;
    const meanB = sumB / n;

    let numerator = 0;
    let sumSqA = 0;
    let sumSqB = 0;
    for (let i = 0; i < n; i++) {
      const diffA = a[i] - meanA;
      const diffB = b[i] - meanB;
      numerator += diffA * diffB;
      sumSqA += diffA * diffA;
      sumSqB += diffB * diffB;
    }

    const stdA = Math.sqrt(sumSqA);
    const stdB = Math.sqrt(sumSqB);

    if (stdA === 0 || stdB === 0) return 0;

    return numerator / (stdA * stdB);
  }

  /**
   * Build an NxN correlation matrix from a map of pair name to close prices.
   * The returned `pairs` array gives the row/column order.
   */
  getCorrelationMatrix(
    pairData: Map<string, number[]>,
  ): CorrelationResult {
    const pairs = Array.from(pairData.keys());
    const n = pairs.length;
    const matrix: number[][] = [];

    for (let i = 0; i < n; i++) {
      const row: number[] = [];
      for (let j = 0; j < n; j++) {
        if (i === j) {
          row.push(1);
        } else {
          row.push(
            this.calculateCorrelation(
              pairData.get(pairs[i])!,
              pairData.get(pairs[j])!,
            ),
          );
        }
      }
      matrix.push(row);
    }

    return { pairs, matrix };
  }

  /**
   * Convert a price series into a return series.
   * return[i] = (close[i+1] - close[i]) / close[i]
   * Result length is closes.length - 1.
   */
  calculateReturns(closes: number[]): number[] {
    const returns: number[] = [];
    for (let i = 1; i < closes.length; i++) {
      returns.push((closes[i] - closes[i - 1]) / closes[i - 1]);
    }
    return returns;
  }

  /**
   * Detect divergences by sliding a window across two price series and
   * computing the rolling Pearson correlation. Flags indices where the
   * correlation drops below the given threshold.
   */
  findDivergences(
    closesA: number[],
    closesB: number[],
    windowSize = 20,
    threshold = 0.3,
  ): Divergence[] {
    const n = Math.min(closesA.length, closesB.length);
    const divergences: Divergence[] = [];

    if (n < windowSize) return divergences;

    for (let i = windowSize - 1; i < n; i++) {
      const windowA = closesA.slice(i - windowSize + 1, i + 1);
      const windowB = closesB.slice(i - windowSize + 1, i + 1);
      const correlation = this.calculateCorrelation(windowA, windowB);

      if (correlation < threshold) {
        divergences.push({ index: i, correlation });
      }
    }

    return divergences;
  }

  /**
   * Simple linear regression of B on A to compute the hedge ratio (slope/beta).
   * For pairs trading: for each unit of A, hedge with beta units of B.
   */
  hedgingRatio(closesA: number[], closesB: number[]): number {
    const n = Math.min(closesA.length, closesB.length);
    if (n === 0) return 0;

    const a = closesA.slice(0, n);
    const b = closesB.slice(0, n);

    let sumA = 0;
    let sumB = 0;
    for (let i = 0; i < n; i++) {
      sumA += a[i];
      sumB += b[i];
    }
    const meanA = sumA / n;
    const meanB = sumB / n;

    let numerator = 0;
    let denominator = 0;
    for (let i = 0; i < n; i++) {
      const diffA = a[i] - meanA;
      numerator += diffA * (b[i] - meanB);
      denominator += diffA * diffA;
    }

    if (denominator === 0) return 0;

    return numerator / denominator;
  }
}
