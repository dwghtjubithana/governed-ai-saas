import { Injectable } from '@nestjs/common';

export interface EloRating {
  teamName: string;
  rating: number;
}

export interface EloMatchResult {
  homeTeam: string;
  awayTeam: string;
  result: 'home' | 'away' | 'draw';
}

@Injectable()
export class EloModelService {
  // Default K-factor for league matches
  private readonly defaultK = 32;
  // Home advantage in ELO points
  private readonly homeAdvantage = 65;

  /**
   * Calculate win probability for team A against team B.
   * Returns P(A wins). P(B wins) = 1 - P(A wins) for 2-way.
   * For 3-way (draw possible), use calculateThreeWayProbabilities.
   */
  calculateWinProbability(ratingA: number, ratingB: number): number {
    const exponent = (ratingB - ratingA) / 400;
    return 1 / (1 + Math.pow(10, exponent));
  }

  /**
   * Calculate 3-way probabilities (home/draw/away) from ELO ratings.
   * Home advantage is added to the home team's rating.
   */
  calculateThreeWayProbabilities(
    homeRating: number,
    awayRating: number,
    drawFactor = 0.26, // ~26% of matches are draws in soccer
  ): { homeWinProb: number; drawProb: number; awayWinProb: number } {
    // Apply home advantage
    const adjustedHomeRating = homeRating + this.homeAdvantage;

    const rawHomeProb = this.calculateWinProbability(adjustedHomeRating, awayRating);
    const rawAwayProb = 1 - rawHomeProb;

    // Redistribute some probability to draws
    // Draw probability is higher when teams are closer in rating
    const ratingDiff = Math.abs(adjustedHomeRating - awayRating);
    const drawMultiplier = Math.max(0.5, 1 - ratingDiff / 600);
    const drawProb = drawFactor * drawMultiplier;

    // Scale home/away probabilities to sum to (1 - drawProb)
    const remaining = 1 - drawProb;
    const homeWinProb = rawHomeProb * remaining;
    const awayWinProb = rawAwayProb * remaining;

    return {
      homeWinProb: parseFloat(homeWinProb.toFixed(4)),
      drawProb: parseFloat(drawProb.toFixed(4)),
      awayWinProb: parseFloat(awayWinProb.toFixed(4)),
    };
  }

  /**
   * Update ELO ratings after a match.
   * Returns updated ratings for both teams.
   */
  updateRatings(
    homeRating: number,
    awayRating: number,
    result: 'home' | 'away' | 'draw',
    kFactor = this.defaultK,
  ): { newHomeRating: number; newAwayRating: number } {
    // Apply home advantage for expected score calculation
    const adjustedHomeRating = homeRating + this.homeAdvantage;
    const expectedHome = this.calculateWinProbability(adjustedHomeRating, awayRating);
    const expectedAway = 1 - expectedHome;

    let actualHome: number;
    let actualAway: number;

    switch (result) {
      case 'home':
        actualHome = 1;
        actualAway = 0;
        break;
      case 'away':
        actualHome = 0;
        actualAway = 1;
        break;
      case 'draw':
        actualHome = 0.5;
        actualAway = 0.5;
        break;
    }

    // Update WITHOUT home advantage in the actual rating
    const newHomeRating = Math.round(homeRating + kFactor * (actualHome - expectedHome));
    const newAwayRating = Math.round(awayRating + kFactor * (actualAway - expectedAway));

    return { newHomeRating, newAwayRating };
  }

  /**
   * Calculate edge: difference between model probability and implied probability from odds.
   * Positive edge = value bet.
   */
  getEdge(modelProb: number, impliedProb: number): number {
    return parseFloat((modelProb - impliedProb).toFixed(4));
  }

  /**
   * Convert decimal odds to implied probability.
   */
  oddsToImpliedProb(decimalOdds: number): number {
    if (decimalOdds <= 1) return 1;
    return parseFloat((1 / decimalOdds).toFixed(4));
  }

  /**
   * Build ELO ratings from historical results.
   * Returns a map of team name -> rating.
   */
  buildRatingsFromHistory(
    results: EloMatchResult[],
    initialRating = 1500,
    kFactor = this.defaultK,
  ): Map<string, number> {
    const ratings = new Map<string, number>();

    for (const match of results) {
      const homeRating = ratings.get(match.homeTeam) ?? initialRating;
      const awayRating = ratings.get(match.awayTeam) ?? initialRating;

      const { newHomeRating, newAwayRating } = this.updateRatings(
        homeRating,
        awayRating,
        match.result,
        kFactor,
      );

      ratings.set(match.homeTeam, newHomeRating);
      ratings.set(match.awayTeam, newAwayRating);
    }

    return ratings;
  }
}
