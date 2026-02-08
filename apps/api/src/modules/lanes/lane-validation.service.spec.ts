import { BadRequestException } from '@nestjs/common';
import { LaneValidationService } from './lane-validation.service';
import { SportsLaneService } from './sports/sports-lane.service';
import { TradingLaneService } from './trading/trading-lane.service';
import { Mt5ConnectorLocalService } from './trading/mt5-connector-local.service';
import { Mt5ConnectorMockService } from './trading/mt5-connector-mock.service';
import { TradingRuntimeService } from './trading/trading-runtime.service';

describe('LaneValidationService', () => {
  let service: LaneValidationService;

  beforeEach(() => {
    const runtime = new TradingRuntimeService(
      new Mt5ConnectorMockService(),
      new Mt5ConnectorLocalService(),
    );
    service = new LaneValidationService(
      new TradingLaneService(),
      new SportsLaneService(),
      runtime,
    );
  });

  it('validates trading preflight', async () => {
    const result = await service.validateStartConfig({
      lane: 'trading',
      executionProfile: 'deterministic',
      riskAppetite: 'moderate',
      enforcementMode: 'enforce',
      riskPolicyVersion: 'trading-v1',
      domainContext: {
        brokerProfile: { spreadPips: 1, minLot: 0.01, maxLot: 5, lotStep: 0.01 },
        strategySpec: { lotSize: 0.05, expectedSlippagePips: 0.2 },
        riskPolicy: { maxSpreadPips: 2, maxSlippagePips: 1 },
      },
    });

    expect(result.lane).toBe('trading');
  });

  it('throws when lane preflight fails', async () => {
    await expect(
      service.validateStartConfig({
        lane: 'sports',
        executionProfile: 'deterministic',
        riskAppetite: 'moderate',
        enforcementMode: 'enforce',
        riskPolicyVersion: 'sports-v1',
        domainContext: {
          betSpec: {
            odds: 2,
            oddsFormat: 'decimal',
            modelProbability: 0.5,
            stake: 10,
            bankroll: 1000,
          },
          riskPolicy: {
            minEdgePercent: 2,
            maxStakePercentBankroll: 5,
          },
        },
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('warns instead of throwing when enforcement mode is warn', async () => {
    const result = await service.validateStartConfig({
      lane: 'sports',
      executionProfile: 'deterministic',
      riskAppetite: 'moderate',
      enforcementMode: 'warn',
      riskPolicyVersion: 'sports-v1',
      domainContext: {
        betSpec: {
          odds: 2,
          oddsFormat: 'decimal',
          modelProbability: 0.5,
          stake: 10,
          bankroll: 1000,
        },
        riskPolicy: {
          minEdgePercent: 2,
          maxStakePercentBankroll: 5,
        },
      },
    });

    expect(result.preflightWarnings?.length).toBe(1);
  });
});
