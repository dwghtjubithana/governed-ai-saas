import { Injectable } from '@nestjs/common';

export interface ScoreProbabilityMatrix {
  /** matrix[homeGoals][awayGoals] = probability */
  matrix: number[][];
  maxGoals: number;
}

export interface MatchOutcomeProbabilities {
  homeWinProb: number;
  drawProb: number;
  awayWinProb: number;
}

export interface OverUnderProbabilities {
  overProb: number;
  underProb: number;
  line: number;
}

@Injectable()
export class PoissonModelService {
  /**
   * Calculate Poisson probability: P(X = k) = (λ^k * e^(-λ)) / k!
   */
  poissonProbability(lambda: number, k: number): number {
    if (lambda <= 0 || k < 0) return 0;
    // Use log to avoid overflow for large k
    const logProb = k * Math.log(lambda) - lambda - this.logFactorial(k);
    return Math.exp(logProb);
  }

  /**
   * Predict score probabilities for a match.
   * Uses expected goals for home and away teams.
   */
  predictScoreProbabilities(
    avgGoalsHome: number,
    avgGoalsAway: number,
    maxGoals = 6,
  ): ScoreProbabilityMatrix {
    const matrix: number[][] = [];

    for (let h = 0; h <= maxGoals; h++) {
      matrix[h] = [];
      for (let a = 0; a <= maxGoals; a++) {
        // Independent Poisson: P(H=h, A=a) = P(H=h) * P(A=a)
        const pHome = this.poissonProbability(avgGoalsHome, h);
        const pAway = this.poissonProbability(avgGoalsAway, a);
        matrix[h][a] = parseFloat((pHome * pAway).toFixed(6));
      }
    }

    return { matrix, maxGoals };
  }

  /**
   * Predict match outcome (home/draw/away) using team attack/defense strengths.
   *
   * Expected goals calculation:
   *   homeExpected = homeAttack * awayDefense * leagueAvgGoals
   *   awayExpected = awayAttack * homeDefense * leagueAvgGoals
   *
   * Where attack/defense are relative to league average (1.0 = average).
   */
  predictMatchOutcome(
    homeAttack: number,
    homeDefense: number,
    awayAttack: number,
    awayDefense: number,
    leagueAvgGoals = 1.35, // per team per match
    homeAdvantage = 1.2,    // home teams score ~20% more
  ): MatchOutcomeProbabilities & { expectedHomeGoals: number; expectedAwayGoals: number } {
    const expectedHomeGoals = homeAttack * awayDefense * leagueAvgGoals * homeAdvantage;
    const expectedAwayGoals = awayAttack * homeDefense * leagueAvgGoals;

    const { matrix, maxGoals } = this.predictScoreProbabilities(
      expectedHomeGoals,
      expectedAwayGoals,
    );

    let homeWinProb = 0;
    let drawProb = 0;
    let awayWinProb = 0;

    for (let h = 0; h <= maxGoals; h++) {
      for (let a = 0; a <= maxGoals; a++) {
        if (h > a) homeWinProb += matrix[h][a];
        else if (h === a) drawProb += matrix[h][a];
        else awayWinProb += matrix[h][a];
      }
    }

    // Normalize to account for truncation at maxGoals
    const total = homeWinProb + drawProb + awayWinProb;
    if (total > 0) {
      homeWinProb /= total;
      drawProb /= total;
      awayWinProb /= total;
    }

    return {
      homeWinProb: parseFloat(homeWinProb.toFixed(4)),
      drawProb: parseFloat(drawProb.toFixed(4)),
      awayWinProb: parseFloat(awayWinProb.toFixed(4)),
      expectedHomeGoals: parseFloat(expectedHomeGoals.toFixed(2)),
      expectedAwayGoals: parseFloat(expectedAwayGoals.toFixed(2)),
    };
  }

  /**
   * Predict Over/Under probabilities.
   */
  predictOverUnder(
    avgGoalsHome: number,
    avgGoalsAway: number,
    line = 2.5,
  ): OverUnderProbabilities {
    const { matrix, maxGoals } = this.predictScoreProbabilities(
      avgGoalsHome,
      avgGoalsAway,
    );

    let underProb = 0;
    let overProb = 0;

    for (let h = 0; h <= maxGoals; h++) {
      for (let a = 0; a <= maxGoals; a++) {
        const totalGoals = h + a;
        if (totalGoals < line) underProb += matrix[h][a];
        else if (totalGoals > line) overProb += matrix[h][a];
        // Exactly on line = push (rare with .5 lines)
      }
    }

    const total = underProb + overProb;
    if (total > 0) {
      underProb /= total;
      overProb /= total;
    }

    return {
      overProb: parseFloat(overProb.toFixed(4)),
      underProb: parseFloat(underProb.toFixed(4)),
      line,
    };
  }

  /**
   * Calculate attack and defense strength from team stats.
   * Returns values relative to league average (1.0 = average).
   */
  calculateStrengths(
    teamGoalsScored: number,
    teamGoalsConceded: number,
    leagueAvgScored: number,
    leagueAvgConceded: number,
  ): { attack: number; defense: number } {
    const attack = leagueAvgScored > 0 ? teamGoalsScored / leagueAvgScored : 1;
    const defense = leagueAvgConceded > 0 ? teamGoalsConceded / leagueAvgConceded : 1;
    return {
      attack: parseFloat(attack.toFixed(4)),
      defense: parseFloat(defense.toFixed(4)),
    };
  }

  // ─── Private ─────────────────────────────────────────────────────────

  private logFactorial(n: number): number {
    if (n <= 1) return 0;
    let result = 0;
    for (let i = 2; i <= n; i++) {
      result += Math.log(i);
    }
    return result;
  }
}
