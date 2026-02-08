import { Injectable } from '@nestjs/common';
import { RiskAppetite } from '../lane.types';
import {
  BettingRiskPolicy,
  BetSpec,
  SportsDomainContext,
  SportsPreflightResult,
} from './sports-lane.types';

const DEFAULT_BET_SPEC: BetSpec = {
  odds: 2,
  oddsFormat: 'decimal',
  modelProbability: 0.52,
  stake: 10,
  bankroll: 1000,
};

const DEFAULT_RISK_POLICY: BettingRiskPolicy = {
  minEdgePercent: 0.5,
  maxStakePercentBankroll: 2,
};

@Injectable()
export class SportsLaneService {
  validatePreflight(
    domainContext?: Record<string, unknown>,
    riskAppetite: RiskAppetite = 'moderate',
  ): SportsPreflightResult {
    const source = (domainContext || {}) as SportsDomainContext;
    const betSpec = {
      ...DEFAULT_BET_SPEC,
      ...(source.betSpec || {}),
    };
    const riskPolicy = {
      ...DEFAULT_RISK_POLICY,
      ...(source.riskPolicy || {}),
    };
    const effectiveRiskPolicy = this.applyRiskAppetiteToPolicy(
      riskPolicy,
      riskAppetite,
    );

    if (!this.isFiniteNumber(betSpec.bankroll) || betSpec.bankroll <= 0) {
      return {
        passed: false,
        reason: 'Bankroll gate failed: bankroll must be a positive number',
      };
    }

    if (!this.isFiniteNumber(betSpec.stake) || betSpec.stake <= 0) {
      return {
        passed: false,
        reason: 'Bankroll gate failed: stake must be a positive number',
      };
    }

    if (betSpec.oddsFormat && betSpec.oddsFormat !== 'decimal' && betSpec.oddsFormat !== 'american') {
      return {
        passed: false,
        reason: 'Odds gate failed: oddsFormat must be decimal or american',
      };
    }

    const oddsFormat = betSpec.oddsFormat ?? 'decimal';
    if (!this.isFiniteNumber(betSpec.odds)) {
      return {
        passed: false,
        reason: 'Odds gate failed: odds must be a finite number',
      };
    }
    if (oddsFormat === 'decimal' && betSpec.odds <= 0) {
      return {
        passed: false,
        reason: 'Odds gate failed: decimal odds must be a positive number',
      };
    }
    if (oddsFormat === 'american' && betSpec.odds === 0) {
      return {
        passed: false,
        reason: 'Odds gate failed: american odds cannot be 0',
      };
    }

    if (!this.isFiniteNumber(betSpec.modelProbability)) {
      return {
        passed: false,
        reason: 'Probability gate failed: modelProbability must be a number',
      };
    }

    if (betSpec.modelProbability <= 0 || betSpec.modelProbability >= 1) {
      return {
        passed: false,
        reason:
          'Probability gate failed: modelProbability must be between 0 and 1',
      };
    }

    const decimalOdds = this.toDecimalOdds(betSpec.odds, oddsFormat);
    if (!this.isFiniteNumber(decimalOdds) || decimalOdds <= 1) {
      return {
        passed: false,
        reason:
          'Odds gate failed: normalized decimal odds must be greater than 1',
      };
    }

    const impliedProbability = 1 / decimalOdds;
    const edgePercent = (betSpec.modelProbability - impliedProbability) * 100;
    if (edgePercent < effectiveRiskPolicy.minEdgePercent) {
      return {
        passed: false,
        reason: `EV gate failed: edge ${edgePercent.toFixed(2)}% is below minimum ${effectiveRiskPolicy.minEdgePercent.toFixed(2)}% (${riskAppetite})`,
      };
    }

    const stakePercent = (betSpec.stake / betSpec.bankroll) * 100;
    if (stakePercent > effectiveRiskPolicy.maxStakePercentBankroll) {
      return {
        passed: false,
        reason: `Bankroll gate failed: stake uses ${stakePercent.toFixed(2)}% of bankroll, max is ${effectiveRiskPolicy.maxStakePercentBankroll.toFixed(2)}% (${riskAppetite})`,
      };
    }

    return {
      passed: true,
      normalizedDomainContext: {
        betSpec: {
          ...betSpec,
          odds: decimalOdds,
          oddsFormat: 'decimal',
        },
        riskPolicy: effectiveRiskPolicy,
      },
    };
  }

  private applyRiskAppetiteToPolicy(
    policy: BettingRiskPolicy,
    riskAppetite: RiskAppetite,
  ): BettingRiskPolicy {
    const minEdgeMultiplier =
      riskAppetite === 'conservative'
        ? 1.5
        : riskAppetite === 'aggressive'
          ? 0.6
          : 1;
    const stakeMultiplier =
      riskAppetite === 'conservative'
        ? 0.7
        : riskAppetite === 'aggressive'
          ? 1.6
          : 1;

    return {
      minEdgePercent: this.round2(Math.max(0, policy.minEdgePercent * minEdgeMultiplier)),
      maxStakePercentBankroll: this.round2(
        Math.max(0.1, policy.maxStakePercentBankroll * stakeMultiplier),
      ),
    };
  }

  private round2(value: number): number {
    return Math.round(value * 100) / 100;
  }

  private isFiniteNumber(value: number): boolean {
    return Number.isFinite(value);
  }

  private toDecimalOdds(odds: number, format: BetSpec['oddsFormat']): number {
    const sourceFormat = format || 'decimal';
    if (sourceFormat === 'decimal') {
      return odds;
    }

    if (odds > 0) {
      return 1 + odds / 100;
    }

    return 1 + 100 / Math.abs(odds);
  }
}
