import { Injectable } from '@nestjs/common';
import {
  TradingExecutionHealth,
  TradingExecutionPort,
} from './trading-execution.port';

@Injectable()
export class Mt5ConnectorLocalService implements TradingExecutionPort {
  async getHealth(): Promise<TradingExecutionHealth> {
    const endpoint = process.env.MT5_CONNECTOR_URL?.trim();
    if (!endpoint) {
      return {
        ok: false,
        mode: 'mt5-local',
        detail:
          'MT5 connector URL not configured. Set MT5_CONNECTOR_URL for local connector mode.',
      };
    }

    // Network probing intentionally deferred. This is a placeholder contract.
    return {
      ok: true,
      mode: 'mt5-local',
      detail: `MT5 connector configured at ${endpoint}`,
    };
  }
}

