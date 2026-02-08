import type { TradingConnector } from './trading-connector.interface';
import type {
  BrokerAccountInfo,
  BrokerPosition,
  OrderRequest,
  OrderResult,
  CloseResult,
} from '../live-trading.types';
import MetaApi from 'metaapi.cloud-sdk';

// MetaApi SDK types
type MetaApiInstance = MetaApi;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MetaApiAccount = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RpcMetaApiConnection = any;

/**
 * MetaApi.cloud connector implementation.
 * Uses the MetaApi SDK to connect to MT4/MT5 accounts via their cloud service.
 *
 * Features:
 * - Cloud-hosted (no local EA required)
 * - Account provisioning and management
 * - Streaming prices (via RPC connection)
 * - Market order execution
 * - Position modification
 *
 * Limitations:
 * - Monthly subscription cost
 * - Latency ~200-500ms
 * - Rate limits (tiered by plan)
 * - Dependent on MetaApi service availability
 */
export class MetaApiConnector implements TradingConnector {
  private metaApi: MetaApiInstance | null = null;
  private account: MetaApiAccount | null = null;
  private connection: RpcMetaApiConnection | null = null;
  private connected = false;

  constructor(
    private readonly token: string,
    private readonly accountId: string,
  ) {}

  async connect(): Promise<void> {
    try {
      this.metaApi = new MetaApi(this.token);
      this.account = await this.metaApi.metatraderAccountApi.getAccount(
        this.accountId,
      );

      // Deploy account if needed (MetaApi manages cloud deployment)
      if (
        this.account.state !== 'DEPLOYED' &&
        this.account.state !== 'DEPLOYING'
      ) {
        await this.account.deploy();
      }

      // Wait for deployment and synchronization
      await this.account.waitDeployed();

      // Create RPC connection for trading operations
      this.connection = this.account.getRPCConnection();
      await this.connection.connect();
      await this.connection.waitSynchronized();

      this.connected = true;
      console.log(
        `[MetaApiConnector] Connected to account ${this.accountId} successfully`,
      );
    } catch (error) {
      this.connected = false;
      const message =
        error instanceof Error ? error.message : 'Unknown connection error';
      console.error(`[MetaApiConnector] Connection failed: ${message}`);
      throw new Error(`MetaApi connection failed: ${message}`);
    }
  }

  async disconnect(): Promise<void> {
    try {
      if (this.connection) {
        await this.connection.close();
        this.connection = null;
      }
      this.connected = false;
      console.log(`[MetaApiConnector] Disconnected from account ${this.accountId}`);
    } catch (error) {
      console.error('[MetaApiConnector] Error during disconnect:', error);
    }
  }

  async getHealth(): Promise<{ ok: boolean; mode: string; detail: string }> {
    if (!this.connected || !this.connection) {
      return {
        ok: false,
        mode: 'metaapi',
        detail: 'Not connected to MetaApi',
      };
    }

    try {
      // Try to get account info as health check
      const info = await this.connection.getAccountInformation();
      return {
        ok: true,
        mode: 'metaapi',
        detail: `Connected to ${info.broker || 'broker'}, balance: ${info.balance}`,
      };
    } catch (error) {
      return {
        ok: false,
        mode: 'metaapi',
        detail: error instanceof Error ? error.message : 'Health check failed',
      };
    }
  }

  async getAccountInfo(): Promise<BrokerAccountInfo> {
    this.ensureConnected();

    try {
      const info = await this.connection!.getAccountInformation();
      return {
        balance: info.balance,
        equity: info.equity,
        margin: info.margin,
        freeMargin: info.freeMargin,
        marginLevel: info.marginLevel,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to get account info';
      throw new Error(`MetaApi getAccountInfo failed: ${message}`);
    }
  }

  async getOpenPositions(): Promise<BrokerPosition[]> {
    this.ensureConnected();

    try {
      const positions = await this.connection!.getPositions();

      return positions.map(
        (pos: {
          id: string;
          symbol: string;
          type: string;
          volume: number;
          openPrice: number;
          currentPrice: number;
          takeProfit?: number;
          stopLoss?: number;
          profit: number;
          commission?: number;
          swap?: number;
          time: string;
        }) => ({
          ticket: pos.id,
          symbol: pos.symbol,
          side: pos.type === 'POSITION_TYPE_BUY' ? 'buy' : 'sell',
          volume: pos.volume,
          openPrice: pos.openPrice,
          currentPrice: pos.currentPrice,
          takeProfit: pos.takeProfit,
          stopLoss: pos.stopLoss,
          profit: pos.profit,
          commission: pos.commission,
          swap: pos.swap,
          openTime: new Date(pos.time),
        }),
      ) as BrokerPosition[];
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to get positions';
      throw new Error(`MetaApi getOpenPositions failed: ${message}`);
    }
  }

  async openPosition(order: OrderRequest): Promise<OrderResult> {
    this.ensureConnected();

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let result: any;

      if (order.side === 'buy') {
        result = await this.connection!.createMarketBuyOrder(
          order.symbol,
          order.volume,
          order.stopLoss,
          order.takeProfit,
          {
            comment: order.comment || 'Live trading bot',
          },
        );
      } else {
        result = await this.connection!.createMarketSellOrder(
          order.symbol,
          order.volume,
          order.stopLoss,
          order.takeProfit,
          {
            comment: order.comment || 'Live trading bot',
          },
        );
      }

      if (result.stringCode === 'TRADE_RETCODE_DONE') {
        return {
          success: true,
          ticket: result.positionId || result.orderId,
          openPrice: result.price,
        };
      }

      return {
        success: false,
        error: result.message || 'Order execution failed',
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Order execution error';
      console.error(`[MetaApiConnector] openPosition failed: ${message}`);
      return {
        success: false,
        error: message,
      };
    }
  }

  async closePosition(ticket: string, volume?: number): Promise<CloseResult> {
    this.ensureConnected();

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let result: any;

      if (volume) {
        // Partial close
        result = await this.connection!.closePositionPartially(ticket, volume);
      } else {
        // Full close
        result = await this.connection!.closePosition(ticket);
      }

      if (result.stringCode === 'TRADE_RETCODE_DONE') {
        return {
          success: true,
          closePrice: result.price,
          profit: result.profit,
        };
      }

      return {
        success: false,
        error: result.message || 'Close position failed',
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Close position error';
      console.error(`[MetaApiConnector] closePosition failed: ${message}`);
      return {
        success: false,
        error: message,
      };
    }
  }

  async modifyPosition(
    ticket: string,
    takeProfit?: number | null,
    stopLoss?: number | null,
  ): Promise<boolean> {
    this.ensureConnected();

    try {
      const result = await this.connection!.modifyPosition(ticket, {
        takeProfit: takeProfit ?? undefined,
        stopLoss: stopLoss ?? undefined,
      });

      return result.stringCode === 'TRADE_RETCODE_DONE';
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Modify position error';
      console.error(`[MetaApiConnector] modifyPosition failed: ${message}`);
      return false;
    }
  }

  private ensureConnected(): void {
    if (!this.connected || !this.connection) {
      throw new Error('MetaApi connector not connected. Call connect() first.');
    }
  }
}
