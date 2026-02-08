import { TradingLaneService } from './trading-lane.service';

describe('TradingLaneService', () => {
  let service: TradingLaneService;

  beforeEach(() => {
    service = new TradingLaneService();
  });

  it('passes preflight with aligned lot and spread/slippage inside policy', () => {
    const result = service.validatePreflight({
      brokerProfile: {
        spreadPips: 1.1,
        minLot: 0.01,
        maxLot: 5,
        lotStep: 0.01,
      },
      strategySpec: {
        lotSize: 0.05,
        expectedSlippagePips: 0.3,
      },
      riskPolicy: {
        maxSpreadPips: 2,
        maxSlippagePips: 0.5,
      },
    });

    expect(result.passed).toBe(true);
    expect(result.normalizedDomainContext?.strategySpec?.lotSize).toBe(0.05);
  });

  it('fails when spread exceeds max spread policy', () => {
    const result = service.validatePreflight({
      brokerProfile: {
        spreadPips: 2.5,
        minLot: 0.01,
        maxLot: 5,
        lotStep: 0.01,
      },
      strategySpec: {
        lotSize: 0.05,
      },
      riskPolicy: {
        maxSpreadPips: 2,
        maxSlippagePips: 1,
      },
    });

    expect(result.passed).toBe(false);
    expect(result.reason).toContain('Spread gate failed');
  });

  it('fails when lot size is not step aligned', () => {
    const result = service.validatePreflight({
      brokerProfile: {
        spreadPips: 1,
        minLot: 0.01,
        maxLot: 5,
        lotStep: 0.01,
      },
      strategySpec: {
        lotSize: 0.015,
      },
      riskPolicy: {
        maxSpreadPips: 2,
        maxSlippagePips: 1,
      },
    });

    expect(result.passed).toBe(false);
    expect(result.reason).toContain('Lot gate failed');
  });

  it('allows wider spread when risk appetite is aggressive', () => {
    const result = service.validatePreflight(
      {
        brokerProfile: {
          spreadPips: 2.4,
          minLot: 0.01,
          maxLot: 5,
          lotStep: 0.01,
        },
        strategySpec: {
          lotSize: 0.05,
        },
        riskPolicy: {
          maxSpreadPips: 2,
          maxSlippagePips: 1,
        },
      },
      'aggressive',
    );

    expect(result.passed).toBe(true);
  });

  it('fails when broker profile is invalid', () => {
    const result = service.validatePreflight({
      brokerProfile: {
        spreadPips: 1,
        minLot: 1,
        maxLot: 0.5,
        lotStep: 0,
      },
      strategySpec: {
        lotSize: 0.5,
      },
      riskPolicy: {
        maxSpreadPips: 2,
        maxSlippagePips: 1,
      },
    });

    expect(result.passed).toBe(false);
    expect(result.reason).toContain('Broker profile gate failed');
  });

  it('fails when strategy or risk inputs are invalid', () => {
    const result = service.validatePreflight({
      brokerProfile: {
        spreadPips: 1,
        minLot: 0.01,
        maxLot: 5,
        lotStep: 0.01,
      },
      strategySpec: {
        lotSize: -1,
        expectedSlippagePips: -0.2,
      },
      riskPolicy: {
        maxSpreadPips: -1,
        maxSlippagePips: -1,
      },
    });

    expect(result.passed).toBe(false);
    expect(result.reason).toContain('gate failed');
  });
});
