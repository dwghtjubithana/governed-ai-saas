import { Injectable } from '@nestjs/common';
import { NormalizedEvent, NormalizedOdds, ValueBet, ModelPrediction } from '../sports-data.types';

@Injectable()
export class ValueFinderService {
  /**
   * Find value bets where model probability exceeds implied probability.
   */
  findValueBets(
    events: NormalizedEvent[],
    predictions: Map<string, ModelPrediction>,
    minEdge = 0.03, // 3% minimum edge
  ): ValueBet[] {
    const valueBets: ValueBet[] = [];

    for (const event of events) {
      const prediction = predictions.get(event.externalId);
      if (!prediction) continue;

      // Find best odds across bookmakers for each selection
      const bestOdds = this.getBestOdds(event.odds);

      // Check home win
      if (bestOdds.home && bestOdds.homeBookmaker) {
        const impliedProb = 1 / bestOdds.home;
        const edge = prediction.homeWinProb - impliedProb;
        if (edge >= minEdge) {
          valueBets.push({
            eventId: event.externalId,
            eventName: `${event.homeTeam} vs ${event.awayTeam}`,
            market: 'h2h',
            selection: 'home',
            bestOdds: bestOdds.home,
            bestBookmaker: bestOdds.homeBookmaker,
            impliedProb: parseFloat(impliedProb.toFixed(4)),
            modelProb: prediction.homeWinProb,
            edge: parseFloat(edge.toFixed(4)),
            kellyStake: this.calculateKellyStake(edge, bestOdds.home),
            confidence: prediction.confidence,
          });
        }
      }

      // Check draw
      if (bestOdds.draw && bestOdds.drawBookmaker) {
        const impliedProb = 1 / bestOdds.draw;
        const edge = prediction.drawProb - impliedProb;
        if (edge >= minEdge) {
          valueBets.push({
            eventId: event.externalId,
            eventName: `${event.homeTeam} vs ${event.awayTeam}`,
            market: 'h2h',
            selection: 'draw',
            bestOdds: bestOdds.draw,
            bestBookmaker: bestOdds.drawBookmaker,
            impliedProb: parseFloat(impliedProb.toFixed(4)),
            modelProb: prediction.drawProb,
            edge: parseFloat(edge.toFixed(4)),
            kellyStake: this.calculateKellyStake(edge, bestOdds.draw),
            confidence: prediction.confidence,
          });
        }
      }

      // Check away win
      if (bestOdds.away && bestOdds.awayBookmaker) {
        const impliedProb = 1 / bestOdds.away;
        const edge = prediction.awayWinProb - impliedProb;
        if (edge >= minEdge) {
          valueBets.push({
            eventId: event.externalId,
            eventName: `${event.homeTeam} vs ${event.awayTeam}`,
            market: 'h2h',
            selection: 'away',
            bestOdds: bestOdds.away,
            bestBookmaker: bestOdds.awayBookmaker,
            impliedProb: parseFloat(impliedProb.toFixed(4)),
            modelProb: prediction.awayWinProb,
            edge: parseFloat(edge.toFixed(4)),
            kellyStake: this.calculateKellyStake(edge, bestOdds.away),
            confidence: prediction.confidence,
          });
        }
      }
    }

    // Sort by edge descending
    return valueBets.sort((a, b) => b.edge - a.edge);
  }

  /**
   * Calculate Kelly Criterion stake as fraction of bankroll.
   *
   * Kelly formula: f = (bp - q) / b
   * Where b = odds - 1, p = model probability, q = 1 - p
   *
   * Returns fractional kelly (1/4) by default for safety.
   */
  calculateKellyStake(
    edge: number,
    decimalOdds: number,
    fraction = 0.25, // Quarter Kelly for safety
  ): number {
    if (edge <= 0 || decimalOdds <= 1) return 0;

    const b = decimalOdds - 1;
    const p = (1 / decimalOdds) + edge; // model probability
    const q = 1 - p;

    const kelly = (b * p - q) / b;
    const fractionalKelly = Math.max(0, kelly * fraction);

    return parseFloat(fractionalKelly.toFixed(4));
  }

  /**
   * Calculate stake amount from Kelly fraction and bankroll.
   */
  calculateStakeAmount(
    bankroll: number,
    kellyFraction: number,
    maxStakePct = 0.05, // Never bet more than 5% of bankroll
  ): number {
    const stake = bankroll * Math.min(kellyFraction, maxStakePct);
    return parseFloat(Math.max(0, stake).toFixed(2));
  }

  /**
   * Compare odds across bookmakers for an event.
   * Returns best available odds for each selection.
   */
  getBestOdds(odds: NormalizedOdds[]): {
    home?: number;
    homeBookmaker?: string;
    away?: number;
    awayBookmaker?: string;
    draw?: number;
    drawBookmaker?: string;
    over?: number;
    overBookmaker?: string;
    under?: number;
    underBookmaker?: string;
  } {
    const result: Record<string, { odds: number; bookmaker: string }> = {};

    for (const o of odds) {
      if (o.market !== 'h2h' && o.market !== 'totals') continue;

      if (o.homeOdds && (!result.home || o.homeOdds > result.home.odds)) {
        result.home = { odds: o.homeOdds, bookmaker: o.bookmaker };
      }
      if (o.awayOdds && (!result.away || o.awayOdds > result.away.odds)) {
        result.away = { odds: o.awayOdds, bookmaker: o.bookmaker };
      }
      if (o.drawOdds && (!result.draw || o.drawOdds > result.draw.odds)) {
        result.draw = { odds: o.drawOdds, bookmaker: o.bookmaker };
      }
      if (o.overOdds && (!result.over || o.overOdds > result.over.odds)) {
        result.over = { odds: o.overOdds, bookmaker: o.bookmaker };
      }
      if (o.underOdds && (!result.under || o.underOdds > result.under.odds)) {
        result.under = { odds: o.underOdds, bookmaker: o.bookmaker };
      }
    }

    return {
      home: result.home?.odds,
      homeBookmaker: result.home?.bookmaker,
      away: result.away?.odds,
      awayBookmaker: result.away?.bookmaker,
      draw: result.draw?.odds,
      drawBookmaker: result.draw?.bookmaker,
      over: result.over?.odds,
      overBookmaker: result.over?.bookmaker,
      under: result.under?.odds,
      underBookmaker: result.under?.bookmaker,
    };
  }

  /**
   * Calculate Closing Line Value.
   * Positive CLV means you consistently beat the closing line — key profitability indicator.
   */
  getClosingLineValue(placedOdds: number, closingOdds: number): number {
    if (placedOdds <= 1 || closingOdds <= 1) return 0;
    const placedImplied = 1 / placedOdds;
    const closingImplied = 1 / closingOdds;
    return parseFloat((closingImplied - placedImplied).toFixed(4));
  }

  /**
   * Calculate overround (bookmaker margin) from a set of odds.
   * Fair market = 100%, bookmaker margin = anything above.
   */
  calculateOverround(homeOdds: number, awayOdds: number, drawOdds?: number): number {
    let overround = (1 / homeOdds) + (1 / awayOdds);
    if (drawOdds) overround += 1 / drawOdds;
    return parseFloat((overround * 100).toFixed(2));
  }

  /**
   * Identify sharp bookmaker odds (Pinnacle, Betfair) as "true" market.
   */
  getSharpBookmakerOdds(odds: NormalizedOdds[]): NormalizedOdds | undefined {
    const sharpBooks = ['pinnacle', 'betfair', 'betfair_ex_eu', 'pinnacle_com'];
    return odds.find((o) => sharpBooks.includes(o.bookmaker.toLowerCase()));
  }
}
