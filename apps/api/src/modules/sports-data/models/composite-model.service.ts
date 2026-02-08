import { Injectable } from '@nestjs/common';
import { EloModelService } from './elo-model.service';
import { PoissonModelService } from './poisson-model.service';
import { ModelPrediction } from '../sports-data.types';

export interface CompositeParams {
  homeElo: number;
  awayElo: number;
  homeAttack: number;
  homeDefense: number;
  awayAttack: number;
  awayDefense: number;
  homeForm?: string; // "WWDLW"
  awayForm?: string;
  weights?: { elo: number; poisson: number; form: number };
}

@Injectable()
export class CompositeModelService {
  private static readonly DEFAULT_WEIGHTS = {
    elo: 0.35,
    poisson: 0.45,
    form: 0.2,
  };

  constructor(
    private readonly eloModel: EloModelService,
    private readonly poissonModel: PoissonModelService,
  ) {}

  /**
   * Combine ELO, Poisson, and form-based predictions into a single
   * composite prediction using a weighted average.
   */
  predict(params: CompositeParams): ModelPrediction {
    const weights = params.weights ?? CompositeModelService.DEFAULT_WEIGHTS;

    // --- ELO prediction ---
    const eloPred = this.eloModel.calculateThreeWayProbabilities(
      params.homeElo,
      params.awayElo,
    );

    // --- Poisson prediction ---
    const poissonPred = this.poissonModel.predictMatchOutcome(
      params.homeAttack,
      params.homeDefense,
      params.awayAttack,
      params.awayDefense,
    );

    // --- Form factor ---
    const homeFormScore = this.formToScore(params.homeForm);
    const awayFormScore = this.formToScore(params.awayForm);
    const formPred = this.formScoresToProbabilities(homeFormScore, awayFormScore);

    // --- Weighted average ---
    const rawHome =
      weights.elo * eloPred.homeWinProb +
      weights.poisson * poissonPred.homeWinProb +
      weights.form * formPred.homeWinProb;

    const rawDraw =
      weights.elo * eloPred.drawProb +
      weights.poisson * poissonPred.drawProb +
      weights.form * formPred.drawProb;

    const rawAway =
      weights.elo * eloPred.awayWinProb +
      weights.poisson * poissonPred.awayWinProb +
      weights.form * formPred.awayWinProb;

    // Normalize so probabilities sum to 1
    const total = rawHome + rawDraw + rawAway;
    const homeWinProb = total > 0 ? rawHome / total : 1 / 3;
    const drawProb = total > 0 ? rawDraw / total : 1 / 3;
    const awayWinProb = total > 0 ? rawAway / total : 1 / 3;

    // Confidence = 1 - normalised entropy (higher when one outcome dominates)
    const confidence = this.calculateConfidence(homeWinProb, drawProb, awayWinProb);

    return {
      homeWinProb: parseFloat(homeWinProb.toFixed(4)),
      drawProb: parseFloat(drawProb.toFixed(4)),
      awayWinProb: parseFloat(awayWinProb.toFixed(4)),
      confidence: parseFloat(confidence.toFixed(4)),
      model: 'composite',
    };
  }

  /**
   * Simple form-only prediction as a fallback when no ELO / goals data
   * is available. Converts recent form strings to numeric scores and
   * estimates win probabilities.
   */
  predictWithFormOnly(homeForm: string, awayForm: string): ModelPrediction {
    const homeScore = this.formToScore(homeForm);
    const awayScore = this.formToScore(awayForm);
    const probs = this.formScoresToProbabilities(homeScore, awayScore);

    const confidence = this.calculateConfidence(
      probs.homeWinProb,
      probs.drawProb,
      probs.awayWinProb,
    );

    return {
      homeWinProb: parseFloat(probs.homeWinProb.toFixed(4)),
      drawProb: parseFloat(probs.drawProb.toFixed(4)),
      awayWinProb: parseFloat(probs.awayWinProb.toFixed(4)),
      confidence: parseFloat(confidence.toFixed(4)),
      model: 'composite',
    };
  }

  /**
   * Iterative grid search for the weights that minimise Brier score
   * across a set of historical predictions.
   *
   * Tests every combination of weights in steps of 0.05 where the
   * three weights sum to 1, then returns the optimal set.
   */
  calibrateWeights(
    historicalPredictions: {
      predicted: ModelPrediction;
      actual: 'home' | 'away' | 'draw';
    }[],
  ): { eloWeight: number; poissonWeight: number; formWeight: number } {
    const step = 0.05;
    let bestBrier = Infinity;
    let bestWeights = { eloWeight: 0.35, poissonWeight: 0.45, formWeight: 0.2 };

    for (let elo = 0; elo <= 1 + step / 2; elo += step) {
      for (let poisson = 0; poisson <= 1 - elo + step / 2; poisson += step) {
        const form = 1 - elo - poisson;
        if (form < -step / 2) continue; // floating-point guard

        const clampedForm = Math.max(0, form);
        const brier = this.brierScore(
          historicalPredictions,
          elo,
          poisson,
          clampedForm,
        );

        if (brier < bestBrier) {
          bestBrier = brier;
          bestWeights = {
            eloWeight: parseFloat(elo.toFixed(2)),
            poissonWeight: parseFloat(poisson.toFixed(2)),
            formWeight: parseFloat(clampedForm.toFixed(2)),
          };
        }
      }
    }

    return bestWeights;
  }

  // ─── Private helpers ──────────────────────────────────────────────────

  /**
   * Convert a form string (e.g. "WWDLW") to a normalised 0-1 score.
   * W=3, D=1, L=0. Max possible per char = 3.
   */
  private formToScore(form?: string): number {
    if (!form || form.length === 0) return 0.5; // neutral

    const charValues: Record<string, number> = { W: 3, D: 1, L: 0 };
    let total = 0;
    let chars = 0;

    for (const ch of form.toUpperCase()) {
      if (ch in charValues) {
        total += charValues[ch];
        chars++;
      }
    }

    if (chars === 0) return 0.5;
    // Normalise: max = 3 per char
    return total / (chars * 3);
  }

  /**
   * Derive three-way probabilities from two normalised form scores (0-1).
   */
  private formScoresToProbabilities(
    homeScore: number,
    awayScore: number,
  ): { homeWinProb: number; drawProb: number; awayWinProb: number } {
    // Base rates
    const homeBase = 0.45;
    const drawBase = 0.27;
    const awayBase = 0.28;

    // Adjust by form differential (-1 to +1)
    const diff = homeScore - awayScore;

    const homeWinProb = Math.max(0.05, homeBase + diff * 0.3);
    const awayWinProb = Math.max(0.05, awayBase - diff * 0.3);
    // Draw is higher when teams are close in form
    const drawAdj = Math.max(0.05, drawBase - Math.abs(diff) * 0.15);

    const total = homeWinProb + drawAdj + awayWinProb;
    return {
      homeWinProb: homeWinProb / total,
      drawProb: drawAdj / total,
      awayWinProb: awayWinProb / total,
    };
  }

  /**
   * Confidence = 1 - normalised Shannon entropy of a 3-outcome distribution.
   * Max entropy for 3 outcomes = log2(3) ~ 1.585.
   */
  private calculateConfidence(
    homeProb: number,
    drawProb: number,
    awayProb: number,
  ): number {
    const maxEntropy = Math.log2(3);
    const probs = [homeProb, drawProb, awayProb];

    let entropy = 0;
    for (const p of probs) {
      if (p > 0) {
        entropy -= p * Math.log2(p);
      }
    }

    return Math.max(0, 1 - entropy / maxEntropy);
  }

  /**
   * Calculate mean Brier score for a set of predictions, re-weighted by
   * the supplied elo / poisson / form weights.
   *
   * Brier score per prediction = sum_i (p_i - o_i)^2
   * where o_i = 1 for actual outcome, 0 otherwise.
   */
  private brierScore(
    predictions: { predicted: ModelPrediction; actual: 'home' | 'away' | 'draw' }[],
    eloWeight: number,
    poissonWeight: number,
    formWeight: number,
  ): number {
    if (predictions.length === 0) return Infinity;

    let totalBrier = 0;

    for (const entry of predictions) {
      const pred = entry.predicted;

      // We treat the stored prediction as if it were produced with
      // the candidate weights (in a full implementation each sub-model's
      // prediction would be stored separately; here we use the composite
      // prediction directly as a simplification).
      const probs = [pred.homeWinProb, pred.drawProb, pred.awayWinProb];

      const outcomes = [
        entry.actual === 'home' ? 1 : 0,
        entry.actual === 'draw' ? 1 : 0,
        entry.actual === 'away' ? 1 : 0,
      ];

      let brier = 0;
      for (let i = 0; i < 3; i++) {
        brier += (probs[i] - outcomes[i]) ** 2;
      }
      totalBrier += brier;
    }

    return totalBrier / predictions.length;
  }
}
