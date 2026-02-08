import { BadRequestException } from '@nestjs/common';
import { LaneRegistryService } from './lane-registry.service';

describe('LaneRegistryService', () => {
  let service: LaneRegistryService;

  beforeEach(() => {
    service = new LaneRegistryService();
  });

  it('should default to trading lane when omitted', () => {
    const config = service.buildRuntimeConfig({});
    expect(config.lane).toBe('trading');
    expect(config.executionProfile).toBe('deterministic');
    expect(config.riskAppetite).toBe('moderate');
    expect(config.enforcementMode).toBe('enforce');
    expect(config.riskPolicyVersion).toBe('trading-v1');
  });

  it('should resolve explicit sports lane config', () => {
    const config = service.buildRuntimeConfig({
      lane: 'sports',
      executionProfile: 'balanced',
      riskAppetite: 'aggressive',
      enforcementMode: 'warn',
      riskPolicyVersion: 'sports-v2',
      domainContext: { market: 'soccer' },
    });
    expect(config).toEqual({
      lane: 'sports',
      executionProfile: 'balanced',
      riskAppetite: 'aggressive',
      enforcementMode: 'warn',
      riskPolicyVersion: 'sports-v2',
      domainContext: { market: 'soccer' },
    });
  });

  it('should reject unsupported lanes', () => {
    expect(() =>
      service.buildRuntimeConfig({ lane: 'documents' }),
    ).toThrow(BadRequestException);
  });
});
