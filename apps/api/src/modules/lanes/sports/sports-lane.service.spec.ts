import { SportsLaneService } from './sports-lane.service';

describe('SportsLaneService', () => {
  let service: SportsLaneService;

  beforeEach(() => {
    service = new SportsLaneService();
  });

  it('passes preflight for positive edge within bankroll limits', () => {
    const result = service.validatePreflight({
      betSpec: {
        odds: 2,
        oddsFormat: 'decimal',
        modelProbability: 0.56,
        stake: 20,
        bankroll: 1000,
      },
      riskPolicy: {
        minEdgePercent: 1,
        maxStakePercentBankroll: 3,
      },
    });

    expect(result.passed).toBe(true);
    expect(result.normalizedDomainContext?.betSpec?.oddsFormat).toBe('decimal');
  });

  it('fails when edge is below threshold', () => {
    const result = service.validatePreflight({
      betSpec: {
        odds: 2,
        oddsFormat: 'decimal',
        modelProbability: 0.5,
        stake: 10,
        bankroll: 1000,
      },
      riskPolicy: {
        minEdgePercent: 1,
        maxStakePercentBankroll: 2,
      },
    });

    expect(result.passed).toBe(false);
    expect(result.reason).toContain('EV gate failed');
  });

  it('fails when stake exceeds bankroll limit', () => {
    const result = service.validatePreflight({
      betSpec: {
        odds: -110,
        oddsFormat: 'american',
        modelProbability: 0.56,
        stake: 50,
        bankroll: 1000,
      },
      riskPolicy: {
        minEdgePercent: 0.2,
        maxStakePercentBankroll: 2,
      },
    });

    expect(result.passed).toBe(false);
    expect(result.reason).toContain('Bankroll gate failed');
  });

  it('allows larger stake when risk appetite is aggressive', () => {
    const result = service.validatePreflight(
      {
        betSpec: {
          odds: -110,
          oddsFormat: 'american',
          modelProbability: 0.56,
          stake: 30,
          bankroll: 1000,
        },
        riskPolicy: {
          minEdgePercent: 0.5,
          maxStakePercentBankroll: 2,
        },
      },
      'aggressive',
    );

    expect(result.passed).toBe(true);
  });

  it('fails when bankroll or stake are invalid', () => {
    const result = service.validatePreflight({
      betSpec: {
        odds: 2,
        oddsFormat: 'decimal',
        modelProbability: 0.56,
        stake: 0,
        bankroll: 0,
      },
    });

    expect(result.passed).toBe(false);
    expect(result.reason).toContain('Bankroll gate failed');
  });

  it('fails when odds format is unsupported', () => {
    const result = service.validatePreflight({
      betSpec: {
        odds: 2,
        oddsFormat: 'fractional' as any,
        modelProbability: 0.56,
        stake: 10,
        bankroll: 1000,
      },
    });

    expect(result.passed).toBe(false);
    expect(result.reason).toContain('oddsFormat');
  });
});
