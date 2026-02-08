import { BadRequestException, Injectable } from '@nestjs/common';
import { SportsLaneService } from './sports/sports-lane.service';
import { TradingLaneService } from './trading/trading-lane.service';
import { LaneRuntimeConfig } from './lane.types';
import { TradingRuntimeService } from './trading/trading-runtime.service';

@Injectable()
export class LaneValidationService {
  constructor(
    private readonly tradingLane: TradingLaneService,
    private readonly sportsLane: SportsLaneService,
    private readonly tradingRuntime: TradingRuntimeService,
  ) {}

  async validateStartConfig(config: LaneRuntimeConfig): Promise<LaneRuntimeConfig> {
    const result =
      config.lane === 'trading'
        ? this.tradingLane.validatePreflight(
            config.domainContext,
            config.riskAppetite,
          )
        : this.sportsLane.validatePreflight(
            config.domainContext,
            config.riskAppetite,
          );

    if (!result.passed) {
      if (config.enforcementMode === 'warn') {
        return {
          ...config,
          preflightWarnings: [result.reason || 'Lane preflight warning'],
          domainContext: result.normalizedDomainContext || config.domainContext,
        };
      }
      throw new BadRequestException(
        `Lane preflight failed (${config.lane}): ${result.reason || 'Unknown reason'}`,
      );
    }

    if (config.lane === 'trading') {
      const health = await this.tradingRuntime.getExecutionHealth();
      if (!health.ok) {
        throw new BadRequestException(
          `Trading runtime unavailable (${health.mode}): ${health.detail}`,
        );
      }
    }

    return {
      ...config,
      domainContext: result.normalizedDomainContext || config.domainContext,
    };
  }
}
