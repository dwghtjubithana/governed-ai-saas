import { Injectable } from '@nestjs/common';
import {
  TradingExecutionHealth,
  TradingExecutionPort,
} from './trading-execution.port';

@Injectable()
export class Mt5ConnectorMockService implements TradingExecutionPort {
  async getHealth(): Promise<TradingExecutionHealth> {
    return {
      ok: true,
      mode: 'mock',
      detail: 'Mock MT5 connector ready (paper simulation mode)',
    };
  }
}

