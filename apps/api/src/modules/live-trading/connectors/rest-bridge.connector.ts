import type { TradingConnector } from './trading-connector.interface';
import type {
  BrokerAccountInfo,
  BrokerPosition,
  OrderRequest,
  OrderResult,
  CloseResult,
} from '../live-trading.types';

/**
 * REST Bridge connector implementation.
 * Connects to a user-hosted MT5 REST bridge (e.g., mt5-rest or custom EA).
 *
 * Expected REST API endpoints:
 * - GET  /health          → { ok: boolean, detail: string }
 * - GET  /account         → BrokerAccountInfo
 * - GET  /positions       → BrokerPosition[]
 * - POST /order           → OrderResult
 * - DELETE /position/:id  → CloseResult
 * - PATCH /position/:id   → { success: boolean }
 *
 * Features:
 * - Full control over infrastructure
 * - No third-party dependency
 * - Lower latency (local network)
 * - Custom extensions possible
 *
 * Limitations:
 * - Requires user-hosted bridge
 * - Self-managed uptime
 * - No streaming (polling only)
 * - Manual setup required
 */
export class RestBridgeConnector implements TradingConnector {
  private connected = false;

  constructor(
    private readonly baseUrl: string,
    private readonly authToken?: string,
  ) {
    // Normalize base URL (remove trailing slash)
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  async connect(): Promise<void> {
    try {
      // Verify connectivity by calling health endpoint
      const health = await this.getHealth();

      if (!health.ok) {
        throw new Error(health.detail || 'Bridge health check failed');
      }

      this.connected = true;
      console.log(
        `[RestBridgeConnector] Connected to bridge at ${this.baseUrl}`,
      );
    } catch (error) {
      this.connected = false;
      const message =
        error instanceof Error ? error.message : 'Unknown connection error';
      console.error(`[RestBridgeConnector] Connection failed: ${message}`);
      throw new Error(`REST Bridge connection failed: ${message}`);
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    console.log(`[RestBridgeConnector] Disconnected from ${this.baseUrl}`);
  }

  async getHealth(): Promise<{ ok: boolean; mode: string; detail: string }> {
    try {
      const response = await this.fetch('/health', { method: 'GET' });

      if (!response.ok) {
        return {
          ok: false,
          mode: 'rest-bridge',
          detail: `Health check returned ${response.status}`,
        };
      }

      const data = (await response.json()) as { ok?: boolean; detail?: string };

      return {
        ok: data.ok ?? true,
        mode: 'rest-bridge',
        detail: data.detail || 'Connected to REST bridge',
      };
    } catch (error) {
      return {
        ok: false,
        mode: 'rest-bridge',
        detail:
          error instanceof Error ? error.message : 'Failed to connect to bridge',
      };
    }
  }

  async getAccountInfo(): Promise<BrokerAccountInfo> {
    this.ensureConnected();

    try {
      const response = await this.fetch('/account', { method: 'GET' });

      if (!response.ok) {
        throw new Error(`Account info request failed: ${response.status}`);
      }

      const data = (await response.json()) as {
        balance: number;
        equity: number;
        margin: number;
        freeMargin: number;
        marginLevel?: number;
        free_margin?: number;
        margin_level?: number;
      };

      return {
        balance: data.balance,
        equity: data.equity,
        margin: data.margin,
        freeMargin: data.freeMargin ?? data.free_margin ?? 0,
        marginLevel: data.marginLevel ?? data.margin_level,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to get account info';
      throw new Error(`REST Bridge getAccountInfo failed: ${message}`);
    }
  }

  async getOpenPositions(): Promise<BrokerPosition[]> {
    this.ensureConnected();

    try {
      const response = await this.fetch('/positions', { method: 'GET' });

      if (!response.ok) {
        throw new Error(`Positions request failed: ${response.status}`);
      }

      const data = (await response.json()) as Array<{
        ticket?: string;
        id?: string;
        symbol: string;
        side?: string;
        type?: string;
        volume: number;
        openPrice?: number;
        open_price?: number;
        currentPrice?: number;
        current_price?: number;
        takeProfit?: number;
        take_profit?: number;
        stopLoss?: number;
        stop_loss?: number;
        profit: number;
        commission?: number;
        swap?: number;
        openTime?: string;
        open_time?: string;
      }>;

      return data.map((pos) => ({
        ticket: pos.ticket || pos.id || '',
        symbol: pos.symbol,
        side: (pos.side || pos.type || 'buy').toLowerCase().includes('sell')
          ? 'sell'
          : 'buy',
        volume: pos.volume,
        openPrice: pos.openPrice ?? pos.open_price ?? 0,
        currentPrice: pos.currentPrice ?? pos.current_price ?? 0,
        takeProfit: pos.takeProfit ?? pos.take_profit,
        stopLoss: pos.stopLoss ?? pos.stop_loss,
        profit: pos.profit,
        commission: pos.commission,
        swap: pos.swap,
        openTime: new Date(pos.openTime || pos.open_time || Date.now()),
      })) as BrokerPosition[];
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to get positions';
      throw new Error(`REST Bridge getOpenPositions failed: ${message}`);
    }
  }

  async openPosition(order: OrderRequest): Promise<OrderResult> {
    this.ensureConnected();

    try {
      const response = await this.fetch('/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: order.symbol,
          side: order.side,
          volume: order.volume,
          takeProfit: order.takeProfit,
          stopLoss: order.stopLoss,
          comment: order.comment,
        }),
      });

      const data = (await response.json()) as {
        success: boolean;
        ticket?: string;
        openPrice?: number;
        open_price?: number;
        error?: string;
        message?: string;
      };

      if (!response.ok || !data.success) {
        return {
          success: false,
          error: data.error || data.message || 'Order execution failed',
        };
      }

      return {
        success: true,
        ticket: data.ticket,
        openPrice: data.openPrice ?? data.open_price,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Order execution error';
      console.error(`[RestBridgeConnector] openPosition failed: ${message}`);
      return {
        success: false,
        error: message,
      };
    }
  }

  async closePosition(ticket: string, volume?: number): Promise<CloseResult> {
    this.ensureConnected();

    try {
      const url = volume
        ? `/position/${ticket}?volume=${volume}`
        : `/position/${ticket}`;

      const response = await this.fetch(url, { method: 'DELETE' });

      const data = (await response.json()) as {
        success: boolean;
        closePrice?: number;
        close_price?: number;
        profit?: number;
        error?: string;
        message?: string;
      };

      if (!response.ok || !data.success) {
        return {
          success: false,
          error: data.error || data.message || 'Close position failed',
        };
      }

      return {
        success: true,
        closePrice: data.closePrice ?? data.close_price,
        profit: data.profit,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Close position error';
      console.error(`[RestBridgeConnector] closePosition failed: ${message}`);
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
      const response = await this.fetch(`/position/${ticket}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          takeProfit: takeProfit ?? undefined,
          stopLoss: stopLoss ?? undefined,
        }),
      });

      if (!response.ok) {
        return false;
      }

      const data = (await response.json()) as { success?: boolean };
      return data.success !== false;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Modify position error';
      console.error(`[RestBridgeConnector] modifyPosition failed: ${message}`);
      return false;
    }
  }

  private async fetch(
    path: string,
    options: RequestInit = {},
  ): Promise<Response> {
    const url = `${this.baseUrl}${path}`;

    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string>),
    };

    if (this.authToken) {
      headers['Authorization'] = `Bearer ${this.authToken}`;
    }

    const response = await fetch(url, {
      ...options,
      headers,
    });

    return response;
  }

  private ensureConnected(): void {
    if (!this.connected) {
      throw new Error(
        'REST Bridge connector not connected. Call connect() first.',
      );
    }
  }
}
