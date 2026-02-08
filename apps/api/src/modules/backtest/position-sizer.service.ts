import { Injectable } from '@nestjs/common';
import { Candle } from '../market-data/market-data.types';
import { IndicatorsService } from './indicators.service';

export type PositionSizingMethod = 'fixed' | 'atr_based' | 'percent_risk' | 'kelly';

export interface PositionSizeParams {
  method: PositionSizingMethod;
  balance: number;
  lotSize?: number;
  riskPercent?: number;        // default 1
  atrMultiplier?: number;      // default 1.5
  pipValue?: number;           // default 0.0001
  pipValuePerLot?: number;     // default 10
  slPips?: number;
  candles?: Candle[];
  winRate?: number;
  avgWin?: number;
  avgLoss?: number;
  kellyFraction?: number;      // default 0.25
  standardLotValue?: number;   // default 100000
}

const MIN_LOT = 0.01;
const MAX_LOT = 10.0;

@Injectable()
export class PositionSizerService {
  constructor(private readonly indicatorsService: IndicatorsService) {}

  // ─── Main Dispatcher ────────────────────────────────────────────────────────

  calculateLotSize(method: PositionSizingMethod, params: PositionSizeParams): number {
    switch (method) {
      case 'fixed':
        return this.clamp(this.fixedLot(params.lotSize ?? MIN_LOT));

      case 'atr_based':
        return this.clamp(
          this.atrBased(
            params.candles ?? [],
            params.balance,
            params.riskPercent ?? 1,
            params.atrMultiplier ?? 1.5,
            params.pipValue ?? 0.0001,
          ),
        );

      case 'percent_risk':
        return this.clamp(
          this.percentRisk(
            params.balance,
            params.riskPercent ?? 1,
            params.slPips ?? 50,
            params.pipValuePerLot ?? 10,
          ),
        );

      case 'kelly':
        return this.clamp(
          this.kelly(
            params.winRate ?? 0.5,
            params.avgWin ?? 1,
            params.avgLoss ?? 1,
            params.balance,
            params.kellyFraction ?? 0.25,
            params.standardLotValue ?? 100000,
          ),
        );

      default:
        return MIN_LOT;
    }
  }

  // ─── Fixed Lot ──────────────────────────────────────────────────────────────

  fixedLot(lotSize: number): number {
    return lotSize;
  }

  // ─── ATR-Based Position Sizing ──────────────────────────────────────────────

  atrBased(
    candles: Candle[],
    balance: number,
    riskPercent: number,
    atrMultiplier: number,
    pipValue: number,
  ): number {
    if (
      !this.isFiniteNumber(balance) ||
      !this.isFiniteNumber(riskPercent) ||
      !this.isFiniteNumber(atrMultiplier) ||
      !this.isFiniteNumber(pipValue) ||
      balance <= 0 ||
      riskPercent <= 0 ||
      atrMultiplier <= 0 ||
      pipValue <= 0
    ) {
      return MIN_LOT;
    }

    const atrValues = this.indicatorsService.calculateATR(candles, 14);
    if (atrValues.length === 0) return MIN_LOT;

    const atr = atrValues[atrValues.length - 1];
    if (!this.isFiniteNumber(atr) || atr <= 0) return MIN_LOT;
    const riskPerTrade = (balance * riskPercent) / 100;
    const slDistance = atr * atrMultiplier;
    const slPips = slDistance / pipValue;
    const lotSize = riskPerTrade / (slPips * 10);

    return lotSize;
  }

  // ─── Percent Risk Position Sizing ───────────────────────────────────────────

  percentRisk(
    balance: number,
    riskPercent: number,
    slPips: number,
    pipValuePerLot: number,
  ): number {
    if (
      !this.isFiniteNumber(balance) ||
      !this.isFiniteNumber(riskPercent) ||
      !this.isFiniteNumber(slPips) ||
      !this.isFiniteNumber(pipValuePerLot) ||
      balance <= 0 ||
      riskPercent <= 0 ||
      slPips <= 0 ||
      pipValuePerLot <= 0
    ) {
      return MIN_LOT;
    }

    const riskPerTrade = (balance * riskPercent) / 100;
    const lotSize = riskPerTrade / (slPips * pipValuePerLot);

    return lotSize;
  }

  // ─── Kelly Criterion Position Sizing ────────────────────────────────────────

  kelly(
    winRate: number,
    avgWin: number,
    avgLoss: number,
    balance: number,
    fraction: number,
    standardLotValue: number,
  ): number {
    if (
      !this.isFiniteNumber(balance) ||
      !this.isFiniteNumber(fraction) ||
      !this.isFiniteNumber(standardLotValue) ||
      balance <= 0 ||
      fraction <= 0 ||
      standardLotValue <= 0
    ) {
      return MIN_LOT;
    }

    if (!this.isFiniteNumber(winRate) || winRate <= 0 || winRate >= 1) return MIN_LOT;
    if (!this.isFiniteNumber(avgWin) || avgWin <= 0) return MIN_LOT;
    if (!this.isFiniteNumber(avgLoss) || avgLoss <= 0) return MIN_LOT;
    if (avgLoss === 0) return MIN_LOT;

    const winLossRatio = avgWin / avgLoss;
    const kellyPct = winRate - (1 - winRate) / winLossRatio;

    if (kellyPct <= 0) return MIN_LOT;

    const lotSize = (balance * kellyPct * fraction) / standardLotValue;

    return lotSize;
  }

  // ─── Utility ────────────────────────────────────────────────────────────────

  private clamp(lotSize: number): number {
    if (!Number.isFinite(lotSize) || lotSize < MIN_LOT) return MIN_LOT;
    if (lotSize > MAX_LOT) return MAX_LOT;
    return parseFloat(lotSize.toFixed(2));
  }

  private isFiniteNumber(value: number): boolean {
    return Number.isFinite(value);
  }
}
