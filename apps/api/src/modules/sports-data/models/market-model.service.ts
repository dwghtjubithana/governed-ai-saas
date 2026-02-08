import { Injectable } from '@nestjs/common';
import { ModelPrediction } from '../sports-data.types';

const SHARP_BOOKMAKERS = [
  'pinnacle',
  'betfair',
  'betfair_ex_eu',
  'sbobet',
  'pinnacle_sport',
];

@Injectable()
export class MarketModelService {
  /**
   * Extract probability estimates from sharp bookmaker odds.
   *
   * Identifies sharp bookmakers (Pinnacle, Betfair, SBO) if present in the
   * supplied list; otherwise falls back to the best available book.
   * Removes overround using the multiplicative method and returns normalised
   * probabilities as a ModelPrediction.
   */
  extractSharpProbability(
    odds: {
      bookmaker: string;
      homeOdds?: number;
      awayOdds?: number;
      drawOdds?: number;
    }[],
  ): ModelPrediction {
    if (!odds || odds.length === 0) {
      return this.neutralPrediction();
    }

    // Try to find a sharp bookmaker first
    let selected = odds.find((o) =>
      SHARP_BOOKMAKERS.includes(o.bookmaker.toLowerCase()),
    );

    // Fallback: pick the book with the lowest overround (closest to sharp)
    if (!selected) {
      let lowestOverround = Infinity;
      for (const o of odds) {
        if (o.homeOdds && o.awayOdds) {
          const overround = this.calculateOverround(
            o.homeOdds,
            o.awayOdds,
            o.drawOdds,
          );
          if (overround < lowestOverround) {
            lowestOverround = overround;
            selected = o;
          }
        }
      }
    }

    if (!selected || !selected.homeOdds || !selected.awayOdds) {
      return this.neutralPrediction();
    }

    const fair = this.removeOverround(
      selected.homeOdds,
      selected.awayOdds,
      selected.drawOdds,
      'multiplicative',
    );

    const homeWinProb = fair.home;
    const awayWinProb = fair.away;
    const drawProb = fair.draw ?? 0;

    // Confidence: sharper books and lower overround = higher confidence
    const overround = this.calculateOverround(
      selected.homeOdds,
      selected.awayOdds,
      selected.drawOdds,
    );
    const isSharp = SHARP_BOOKMAKERS.includes(selected.bookmaker.toLowerCase());
    // Base confidence from overround (lower is better)
    const overroundConfidence = Math.max(0, 1 - overround * 5);
    const confidence = isSharp
      ? Math.min(1, overroundConfidence + 0.15)
      : overroundConfidence;

    return {
      homeWinProb: parseFloat(homeWinProb.toFixed(4)),
      drawProb: parseFloat(drawProb.toFixed(4)),
      awayWinProb: parseFloat(awayWinProb.toFixed(4)),
      confidence: parseFloat(confidence.toFixed(4)),
      model: 'market',
    };
  }

  /**
   * Calculate the overround (vig / juice) from decimal odds.
   *
   * Overround = sum of implied probabilities - 1.
   * Returns as a decimal, e.g. 0.05 = 5% overround.
   */
  calculateOverround(
    homeOdds: number,
    awayOdds?: number,
    drawOdds?: number,
  ): number {
    let sum = 1 / homeOdds;
    if (awayOdds) sum += 1 / awayOdds;
    if (drawOdds) sum += 1 / drawOdds;
    return parseFloat((sum - 1).toFixed(6));
  }

  /**
   * Remove the bookmaker's overround to recover fair (true) probabilities.
   *
   * Supports three methods:
   * - **multiplicative** (default): divide each implied probability by the
   *   sum of all implied probabilities.
   * - **power**: iterative method to find a power coefficient k such that
   *   sum(p_i^k) = 1 (Shin-like but simpler).
   * - **shin**: simplified Shin method that accounts for insider trading.
   */
  removeOverround(
    homeOdds: number,
    awayOdds: number,
    drawOdds?: number,
    method: 'multiplicative' | 'power' | 'shin' = 'multiplicative',
  ): { home: number; away: number; draw?: number } {
    const impliedHome = 1 / homeOdds;
    const impliedAway = 1 / awayOdds;
    const impliedDraw = drawOdds ? 1 / drawOdds : undefined;

    switch (method) {
      case 'multiplicative':
        return this.multiplicativeRemoval(impliedHome, impliedAway, impliedDraw);
      case 'power':
        return this.powerRemoval(impliedHome, impliedAway, impliedDraw);
      case 'shin':
        return this.shinRemoval(impliedHome, impliedAway, impliedDraw);
      default:
        return this.multiplicativeRemoval(impliedHome, impliedAway, impliedDraw);
    }
  }

  /**
   * Detect "steam" -- rapid odds movement that indicates sharp money.
   *
   * Returns true if the odds drop by more than `threshold` percent
   * within a 30-minute window at any point in the supplied history.
   */
  detectSteam(
    oddsHistory: { odds: number; timestamp: Date }[],
    threshold = 3,
  ): boolean {
    if (oddsHistory.length < 2) return false;

    // Sort by timestamp ascending
    const sorted = [...oddsHistory].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );

    const windowMs = 30 * 60 * 1000; // 30 minutes in milliseconds
    const thresholdDecimal = threshold / 100;

    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const timeDiff =
          new Date(sorted[j].timestamp).getTime() -
          new Date(sorted[i].timestamp).getTime();

        if (timeDiff > windowMs) break; // past the 30-minute window

        const oddsDrop = (sorted[i].odds - sorted[j].odds) / sorted[i].odds;
        if (oddsDrop >= thresholdDecimal) {
          return true;
        }
      }
    }

    return false;
  }

  /**
   * Closing Line Value (CLV).
   *
   * CLV = (1/closingOdds - 1/placedOdds) / (1/closingOdds)
   *
   * Positive value = you locked in better odds than the closing line (good).
   * Negative value = you got worse odds (bad).
   */
  getClosingLineValue(placedOdds: number, closingOdds: number): number {
    if (closingOdds <= 1 || placedOdds <= 1) return 0;

    const impliedClosing = 1 / closingOdds;
    const impliedPlaced = 1 / placedOdds;

    const clv = (impliedClosing - impliedPlaced) / impliedClosing;
    return parseFloat(clv.toFixed(6));
  }

  /**
   * The bookmaker's expected hold (margin) percentage from a set of odds.
   *
   * This is effectively the overround expressed as a fraction of the
   * total implied probability, representing the bookmaker's expected
   * revenue per unit wagered.
   */
  getExpectedHoldPercentage(odds: {
    homeOdds: number;
    awayOdds: number;
    drawOdds?: number;
  }): number {
    const impliedSum = this.impliedProbabilitySum(
      odds.homeOdds,
      odds.awayOdds,
      odds.drawOdds,
    );

    // Hold % = 1 - (1 / impliedSum)
    // This represents the fraction the book expects to retain
    const hold = 1 - 1 / impliedSum;
    return parseFloat(hold.toFixed(6));
  }

  // ─── Private helpers ──────────────────────────────────────────────────

  /**
   * Multiplicative method: simply divide each implied probability by
   * the total sum of implied probabilities to remove the overround.
   */
  private multiplicativeRemoval(
    impliedHome: number,
    impliedAway: number,
    impliedDraw?: number,
  ): { home: number; away: number; draw?: number } {
    const sum = impliedHome + impliedAway + (impliedDraw ?? 0);
    if (sum === 0) {
      return impliedDraw !== undefined
        ? { home: 1 / 3, away: 1 / 3, draw: 1 / 3 }
        : { home: 0.5, away: 0.5 };
    }

    const result: { home: number; away: number; draw?: number } = {
      home: parseFloat((impliedHome / sum).toFixed(6)),
      away: parseFloat((impliedAway / sum).toFixed(6)),
    };

    if (impliedDraw !== undefined) {
      result.draw = parseFloat((impliedDraw / sum).toFixed(6));
    }

    return result;
  }

  /**
   * Power method: find exponent k such that sum(p_i^k) = 1.
   * Uses bisection to converge on k.
   */
  private powerRemoval(
    impliedHome: number,
    impliedAway: number,
    impliedDraw?: number,
  ): { home: number; away: number; draw?: number } {
    const probs = impliedDraw !== undefined
      ? [impliedHome, impliedAway, impliedDraw]
      : [impliedHome, impliedAway];

    // Bisection search for k
    let lo = 0.5;
    let hi = 2.0;
    const maxIter = 100;
    const tolerance = 1e-8;

    for (let iter = 0; iter < maxIter; iter++) {
      const mid = (lo + hi) / 2;
      const sum = probs.reduce((s, p) => s + Math.pow(p, mid), 0);

      if (Math.abs(sum - 1) < tolerance) break;

      if (sum > 1) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const k = (lo + hi) / 2;
    const adjusted = probs.map((p) => Math.pow(p, k));
    // Normalize for safety
    const adjSum = adjusted.reduce((s, v) => s + v, 0);

    const result: { home: number; away: number; draw?: number } = {
      home: parseFloat((adjusted[0] / adjSum).toFixed(6)),
      away: parseFloat((adjusted[1] / adjSum).toFixed(6)),
    };

    if (impliedDraw !== undefined) {
      result.draw = parseFloat((adjusted[2] / adjSum).toFixed(6));
    }

    return result;
  }

  /**
   * Simplified Shin method.
   *
   * Estimates the proportion of insider trading (z) using the formula:
   *   z = (sum_of_implied_probs - 1) / (n - 1)
   * where n = number of outcomes.
   *
   * Then fair probability = (sqrt(z^2 + 4*(1-z)*p_i^2/(sum_p)) - z) / (2*(1-z))
   * (simplified Newton-Raphson-derived approximation).
   */
  private shinRemoval(
    impliedHome: number,
    impliedAway: number,
    impliedDraw?: number,
  ): { home: number; away: number; draw?: number } {
    const probs = impliedDraw !== undefined
      ? [impliedHome, impliedAway, impliedDraw]
      : [impliedHome, impliedAway];

    const n = probs.length;
    const sumP = probs.reduce((s, p) => s + p, 0);

    // Estimate proportion of insider trading
    const z = (sumP - 1) / (n - 1);
    const clampedZ = Math.max(0, Math.min(z, 0.5)); // bound to reasonable range

    const fairProbs = probs.map((p) => {
      const discriminant = clampedZ * clampedZ + 4 * (1 - clampedZ) * (p * p) / sumP;
      const fair = (Math.sqrt(discriminant) - clampedZ) / (2 * (1 - clampedZ));
      return Math.max(0, fair);
    });

    // Normalize
    const fairSum = fairProbs.reduce((s, v) => s + v, 0);

    const result: { home: number; away: number; draw?: number } = {
      home: parseFloat((fairProbs[0] / fairSum).toFixed(6)),
      away: parseFloat((fairProbs[1] / fairSum).toFixed(6)),
    };

    if (impliedDraw !== undefined) {
      result.draw = parseFloat((fairProbs[2] / fairSum).toFixed(6));
    }

    return result;
  }

  /**
   * Sum of implied probabilities from decimal odds.
   */
  private impliedProbabilitySum(
    homeOdds: number,
    awayOdds: number,
    drawOdds?: number,
  ): number {
    let sum = 1 / homeOdds + 1 / awayOdds;
    if (drawOdds) sum += 1 / drawOdds;
    return sum;
  }

  /**
   * Return a neutral prediction when no usable odds are available.
   */
  private neutralPrediction(): ModelPrediction {
    return {
      homeWinProb: 0.3333,
      drawProb: 0.3334,
      awayWinProb: 0.3333,
      confidence: 0,
      model: 'market',
    };
  }
}
