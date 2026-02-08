import { BadRequestException } from '@nestjs/common';
import { ProfileSchemaValidatorService } from './profile-schema-validator.service';

describe('ProfileSchemaValidatorService', () => {
  let service: ProfileSchemaValidatorService;

  beforeEach(() => {
    service = new ProfileSchemaValidatorService();
  });

  it('accepts valid trading profile payload', () => {
    expect(() =>
      service.validateTradingProfilePayload({
        brokerProfile: {
          spreadPips: 1.2,
          minLot: 0.01,
          maxLot: 10,
          lotStep: 0.01,
        },
        riskPolicy: {
          maxSpreadPips: 2,
          maxSlippagePips: 1,
        },
      }),
    ).not.toThrow();
  });

  it('rejects invalid trading profile payload', () => {
    expect(() =>
      service.validateTradingProfilePayload({
        brokerProfile: {
          spreadPips: -1,
          minLot: 5,
          maxLot: 1,
          lotStep: 0,
        },
      }),
    ).toThrow(BadRequestException);
  });

  it('accepts valid sports profile payload', () => {
    expect(() =>
      service.validateSportsProfilePayload({
        betSpec: {
          odds: 2,
          oddsFormat: 'decimal',
          modelProbability: 0.56,
          stake: 10,
          bankroll: 1000,
        },
        riskPolicy: {
          minEdgePercent: 1,
          maxStakePercentBankroll: 2,
        },
      }),
    ).not.toThrow();
  });

  it('rejects invalid sports profile payload', () => {
    expect(() =>
      service.validateSportsProfilePayload({
        betSpec: {
          odds: 0,
          oddsFormat: 'foo',
          modelProbability: 1.2,
          stake: 1000,
          bankroll: 100,
        },
      }),
    ).toThrow(BadRequestException);
  });
});

