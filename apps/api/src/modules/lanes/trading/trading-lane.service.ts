import { Injectable } from '@nestjs/common';
import { RiskAppetite } from '../lane.types';
import {
  TradingBrokerProfile,
  TradingDomainContext,
  TradingPreflightResult,
  TradingRiskPolicy,
  TradingStrategySpec,
} from './trading-lane.types';

const DEFAULT_BROKER_PROFILE: TradingBrokerProfile = {
  spreadPips: 1.2,
  minLot: 0.01,
  maxLot: 100,
  lotStep: 0.01,
};

const DEFAULT_STRATEGY_SPEC: TradingStrategySpec = {
  lotSize: 0.01,
  expectedSlippagePips: 0.2,
};

const DEFAULT_RISK_POLICY: TradingRiskPolicy = {
  maxSpreadPips: 2,
  maxSlippagePips: 1,
};

@Injectable()
export class TradingLaneService {
  validatePreflight(
    domainContext?: Record<string, unknown>,
    riskAppetite: RiskAppetite = 'moderate',
  ): TradingPreflightResult {
    const source = (domainContext || {}) as TradingDomainContext;
    const brokerProfile = {
      ...DEFAULT_BROKER_PROFILE,
      ...(source.brokerProfile || {}),
    };
    const strategySpec = {
      ...DEFAULT_STRATEGY_SPEC,
      ...(source.strategySpec || {}),
    };
    const riskPolicy = {
      ...DEFAULT_RISK_POLICY,
      ...(source.riskPolicy || {}),
    };
    const effectiveRiskPolicy = this.applyRiskAppetiteToPolicy(
      riskPolicy,
      riskAppetite,
    );

    if (
      !this.isFiniteNumber(brokerProfile.minLot) ||
      !this.isFiniteNumber(brokerProfile.maxLot) ||
      !this.isFiniteNumber(brokerProfile.lotStep) ||
      brokerProfile.minLot <= 0 ||
      brokerProfile.maxLot <= 0 ||
      brokerProfile.lotStep <= 0
    ) {
      return {
        passed: false,
        reason: 'Broker profile gate failed: minLot, maxLot, and lotStep must be positive numbers',
      };
    }

    if (brokerProfile.minLot > brokerProfile.maxLot) {
      return {
        passed: false,
        reason: 'Broker profile gate failed: minLot cannot exceed maxLot',
      };
    }

    if (!this.isFiniteNumber(brokerProfile.spreadPips) || brokerProfile.spreadPips < 0) {
      return {
        passed: false,
        reason: 'Broker profile gate failed: spreadPips must be a non-negative number',
      };
    }

    if (!this.isFiniteNumber(strategySpec.lotSize) || strategySpec.lotSize <= 0) {
      return {
        passed: false,
        reason: 'Strategy gate failed: lotSize must be a positive number',
      };
    }

    if (
      strategySpec.expectedSlippagePips !== undefined &&
      (!this.isFiniteNumber(strategySpec.expectedSlippagePips) ||
        strategySpec.expectedSlippagePips < 0)
    ) {
      return {
        passed: false,
        reason: 'Strategy gate failed: expectedSlippagePips must be a non-negative number',
      };
    }

    if (
      !this.isFiniteNumber(riskPolicy.maxSpreadPips) ||
      !this.isFiniteNumber(riskPolicy.maxSlippagePips) ||
      riskPolicy.maxSpreadPips < 0 ||
      riskPolicy.maxSlippagePips < 0
    ) {
      return {
        passed: false,
        reason: 'Risk policy gate failed: maxSpreadPips and maxSlippagePips must be non-negative numbers',
      };
    }

    if (brokerProfile.spreadPips > effectiveRiskPolicy.maxSpreadPips) {
      return {
        passed: false,
        reason: `Spread gate failed: current spread ${brokerProfile.spreadPips} pips exceeds max ${effectiveRiskPolicy.maxSpreadPips.toFixed(2)} pips (${riskAppetite})`,
      };
    }

    const slippage = strategySpec.expectedSlippagePips ?? 0;
    if (slippage > effectiveRiskPolicy.maxSlippagePips) {
      return {
        passed: false,
        reason: `Slippage gate failed: expected slippage ${slippage} pips exceeds max ${effectiveRiskPolicy.maxSlippagePips.toFixed(2)} pips (${riskAppetite})`,
      };
    }

    if (strategySpec.lotSize < brokerProfile.minLot) {
      return {
        passed: false,
        reason: `Lot gate failed: lot size ${strategySpec.lotSize} is below broker minimum ${brokerProfile.minLot}`,
      };
    }

    if (strategySpec.lotSize > brokerProfile.maxLot) {
      return {
        passed: false,
        reason: `Lot gate failed: lot size ${strategySpec.lotSize} exceeds broker maximum ${brokerProfile.maxLot}`,
      };
    }

    if (!this.isLotStepAligned(strategySpec.lotSize, brokerProfile)) {
      return {
        passed: false,
        reason: `Lot gate failed: lot size ${strategySpec.lotSize} does not align with broker lot step ${brokerProfile.lotStep}`,
      };
    }

    return {
      passed: true,
      normalizedDomainContext: {
        brokerProfile,
        strategySpec,
        riskPolicy: effectiveRiskPolicy,
      },
    };
  }

  private applyRiskAppetiteToPolicy(
    policy: TradingRiskPolicy,
    riskAppetite: RiskAppetite,
  ): TradingRiskPolicy {
    const multiplier =
      riskAppetite === 'conservative'
        ? 0.75
        : riskAppetite === 'aggressive'
          ? 1.5
          : 1;

    return {
      maxSpreadPips: this.round2(policy.maxSpreadPips * multiplier),
      maxSlippagePips: this.round2(policy.maxSlippagePips * multiplier),
    };
  }

  private round2(value: number): number {
    return Math.round(value * 100) / 100;
  }

  private isFiniteNumber(value: number): boolean {
    return Number.isFinite(value);
  }

  private isLotStepAligned(
    lotSize: number,
    brokerProfile: TradingBrokerProfile,
  ): boolean {
    const relative = (lotSize - brokerProfile.minLot) / brokerProfile.lotStep;
    const nearest = Math.round(relative);
    return Math.abs(relative - nearest) < 1e-8;
  }
}
