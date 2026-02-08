import { BadRequestException, Injectable } from '@nestjs/common';

@Injectable()
export class ProfileSchemaValidatorService {
  validateTradingProfilePayload(profile: Record<string, unknown>): void {
    const errors: string[] = [];
    const broker = this.asRecord(profile.brokerProfile);
    const risk = this.asRecord(profile.riskPolicy);

    if (!broker) {
      errors.push('Missing `brokerProfile` object.');
    } else {
      const spreadPips = this.toNumber(broker.spreadPips);
      const minLot = this.toNumber(broker.minLot);
      const maxLot = this.toNumber(broker.maxLot);
      const lotStep = this.toNumber(broker.lotStep);

      if (spreadPips === null || spreadPips < 0) {
        errors.push('`brokerProfile.spreadPips` must be a number >= 0.');
      }
      if (minLot === null || minLot <= 0) {
        errors.push('`brokerProfile.minLot` must be a number > 0.');
      }
      if (maxLot === null || maxLot <= 0) {
        errors.push('`brokerProfile.maxLot` must be a number > 0.');
      }
      if (minLot !== null && maxLot !== null && minLot > maxLot) {
        errors.push('`brokerProfile.minLot` must be <= `brokerProfile.maxLot`.');
      }
      if (lotStep === null || lotStep <= 0) {
        errors.push('`brokerProfile.lotStep` must be a number > 0.');
      }
    }

    if (!risk) {
      errors.push('Missing `riskPolicy` object.');
    } else {
      const maxSpreadPips = this.toNumber(risk.maxSpreadPips);
      const maxSlippagePips = this.toNumber(risk.maxSlippagePips);
      if (maxSpreadPips === null || maxSpreadPips <= 0) {
        errors.push('`riskPolicy.maxSpreadPips` must be a number > 0.');
      }
      if (maxSlippagePips === null || maxSlippagePips < 0) {
        errors.push('`riskPolicy.maxSlippagePips` must be a number >= 0.');
      }
    }

    if (errors.length > 0) {
      throw new BadRequestException({
        message: 'Invalid trading profile schema',
        errors,
      });
    }
  }

  validateSportsProfilePayload(profile: Record<string, unknown>): void {
    const errors: string[] = [];
    const bet = this.asRecord(profile.betSpec);
    const risk = this.asRecord(profile.riskPolicy);

    if (!bet) {
      errors.push('Missing `betSpec` object.');
    } else {
      const odds = this.toNumber(bet.odds);
      const oddsFormat = typeof bet.oddsFormat === 'string' ? bet.oddsFormat : '';
      const modelProbability = this.toNumber(bet.modelProbability);
      const stake = this.toNumber(bet.stake);
      const bankroll = this.toNumber(bet.bankroll);

      if (odds === null || odds <= 0) {
        errors.push('`betSpec.odds` must be a number > 0.');
      }
      if (!['decimal', 'american'].includes(oddsFormat)) {
        errors.push('`betSpec.oddsFormat` must be `decimal` or `american`.');
      }
      if (
        modelProbability === null ||
        modelProbability <= 0 ||
        modelProbability >= 1
      ) {
        errors.push('`betSpec.modelProbability` must be between 0 and 1.');
      }
      if (stake === null || stake <= 0) {
        errors.push('`betSpec.stake` must be a number > 0.');
      }
      if (bankroll === null || bankroll <= 0) {
        errors.push('`betSpec.bankroll` must be a number > 0.');
      }
      if (stake !== null && bankroll !== null && stake > bankroll) {
        errors.push('`betSpec.stake` must be <= `betSpec.bankroll`.');
      }
    }

    if (!risk) {
      errors.push('Missing `riskPolicy` object.');
    } else {
      const minEdgePercent = this.toNumber(risk.minEdgePercent);
      const maxStakePercentBankroll = this.toNumber(risk.maxStakePercentBankroll);
      if (minEdgePercent === null || minEdgePercent < 0) {
        errors.push('`riskPolicy.minEdgePercent` must be a number >= 0.');
      }
      if (
        maxStakePercentBankroll === null ||
        maxStakePercentBankroll <= 0 ||
        maxStakePercentBankroll > 100
      ) {
        errors.push(
          '`riskPolicy.maxStakePercentBankroll` must be > 0 and <= 100.',
        );
      }
    }

    if (errors.length > 0) {
      throw new BadRequestException({
        message: 'Invalid sports profile schema',
        errors,
      });
    }
  }

  private asRecord(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return null;
    }
    return value as Record<string, unknown>;
  }

  private toNumber(value: unknown): number | null {
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }
}

