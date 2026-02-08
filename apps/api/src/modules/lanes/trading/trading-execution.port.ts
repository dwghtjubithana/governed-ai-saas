export interface TradingExecutionHealth {
  ok: boolean;
  mode: 'mock' | 'mt5-local';
  detail: string;
}

export interface TradingExecutionPort {
  getHealth(): Promise<TradingExecutionHealth>;
}

