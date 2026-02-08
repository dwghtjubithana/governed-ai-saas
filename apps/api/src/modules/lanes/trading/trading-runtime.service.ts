import { Injectable } from '@nestjs/common';
import { Mt5ConnectorLocalService } from './mt5-connector-local.service';
import { Mt5ConnectorMockService } from './mt5-connector-mock.service';
import { TradingExecutionHealth } from './trading-execution.port';

@Injectable()
export class TradingRuntimeService {
  constructor(
    private readonly mockConnector: Mt5ConnectorMockService,
    private readonly localConnector: Mt5ConnectorLocalService,
  ) {}

  async getExecutionHealth(): Promise<TradingExecutionHealth> {
    const mode = (process.env.TRADING_EXECUTION_MODE || 'mock').toLowerCase();
    if (mode === 'mt5-local') {
      return this.localConnector.getHealth();
    }
    return this.mockConnector.getHealth();
  }
}

