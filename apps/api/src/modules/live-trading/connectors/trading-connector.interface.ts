import type {
  BrokerAccountInfo,
  BrokerPosition,
  OrderRequest,
  OrderResult,
  CloseResult,
} from '../live-trading.types';

/**
 * TradingConnector interface - abstracts broker connectivity.
 * Both MetaApi and REST Bridge connectors implement this interface,
 * allowing the live trading engine to work with either.
 */
export interface TradingConnector {
  // ─── Connection Management ──────────────────────────────────────────────

  /**
   * Establish connection to the broker.
   * For MetaApi: deploys account and waits for synchronization
   * For REST Bridge: verifies endpoint connectivity
   */
  connect(): Promise<void>;

  /**
   * Gracefully disconnect from the broker.
   */
  disconnect(): Promise<void>;

  /**
   * Check connection health.
   */
  getHealth(): Promise<{ ok: boolean; mode: string; detail: string }>;

  // ─── Account Information ────────────────────────────────────────────────

  /**
   * Get current account balance, equity, margin info.
   */
  getAccountInfo(): Promise<BrokerAccountInfo>;

  // ─── Position Management ────────────────────────────────────────────────

  /**
   * Get all currently open positions from the broker.
   */
  getOpenPositions(): Promise<BrokerPosition[]>;

  // ─── Order Execution ────────────────────────────────────────────────────

  /**
   * Open a new position (market order).
   * @param order Order details
   * @returns Result including ticket number if successful
   */
  openPosition(order: OrderRequest): Promise<OrderResult>;

  /**
   * Close an existing position.
   * @param ticket The broker's position ticket/ID
   * @param volume Optional partial close volume (default: full close)
   * @returns Result including close price and profit
   */
  closePosition(ticket: string, volume?: number): Promise<CloseResult>;

  /**
   * Modify TP/SL on an existing position.
   * @param ticket The broker's position ticket/ID
   * @param takeProfit New take profit price (null to remove)
   * @param stopLoss New stop loss price (null to remove)
   * @returns true if modification succeeded
   */
  modifyPosition(
    ticket: string,
    takeProfit?: number | null,
    stopLoss?: number | null,
  ): Promise<boolean>;
}
