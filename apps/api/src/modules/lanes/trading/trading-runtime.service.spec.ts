import { Mt5ConnectorLocalService } from './mt5-connector-local.service';
import { Mt5ConnectorMockService } from './mt5-connector-mock.service';
import { TradingRuntimeService } from './trading-runtime.service';

describe('TradingRuntimeService', () => {
  const originalMode = process.env.TRADING_EXECUTION_MODE;
  const originalUrl = process.env.MT5_CONNECTOR_URL;

  afterEach(() => {
    process.env.TRADING_EXECUTION_MODE = originalMode;
    process.env.MT5_CONNECTOR_URL = originalUrl;
  });

  it('defaults to mock connector health', async () => {
    delete process.env.TRADING_EXECUTION_MODE;
    const service = new TradingRuntimeService(
      new Mt5ConnectorMockService(),
      new Mt5ConnectorLocalService(),
    );

    const health = await service.getExecutionHealth();
    expect(health.ok).toBe(true);
    expect(health.mode).toBe('mock');
  });

  it('uses local connector mode when configured', async () => {
    process.env.TRADING_EXECUTION_MODE = 'mt5-local';
    process.env.MT5_CONNECTOR_URL = 'http://127.0.0.1:9000';

    const service = new TradingRuntimeService(
      new Mt5ConnectorMockService(),
      new Mt5ConnectorLocalService(),
    );

    const health = await service.getExecutionHealth();
    expect(health.ok).toBe(true);
    expect(health.mode).toBe('mt5-local');
  });
});

