import { Injectable } from '@nestjs/common';
import type { LiveAccount } from '@prisma/client';
import type { RiskControls } from './live-trading.types';

export interface RiskCheckResult {
  ok: boolean;
  reason?: 'max_daily_loss' | 'max_drawdown' | 'max_open_positions';
  details?: string;
}

/**
 * Risk controls service for live trading.
 * Enforces risk limits and halts trading when breached.
 */
@Injectable()
export class RiskControlsService {
  /**
   * Check if any risk limits have been breached.
   * @param account Current live account state
   * @param controls Risk control settings
   * @returns Whether trading can continue, and reason if not
   */
  checkRiskLimits(account: LiveAccount, controls: RiskControls): RiskCheckResult {
    // Check daily loss limit
    const dailyLossCheck = this.checkDailyLoss(account, controls);
    if (!dailyLossCheck.ok) {
      return dailyLossCheck;
    }

    // Check drawdown from peak equity
    const drawdownCheck = this.checkDrawdown(account, controls);
    if (!drawdownCheck.ok) {
      return drawdownCheck;
    }

    return { ok: true };
  }

  /**
   * Check if daily loss limit has been breached.
   */
  checkDailyLoss(account: LiveAccount, controls: RiskControls): RiskCheckResult {
    if (controls.maxDailyLossPercent <= 0) {
      return { ok: true }; // Disabled
    }

    // Daily P&L is stored as a signed value (negative = loss)
    const dailyLossPct = (-account.dailyPnl / account.initialBalance) * 100;

    if (dailyLossPct >= controls.maxDailyLossPercent) {
      return {
        ok: false,
        reason: 'max_daily_loss',
        details: `Daily loss ${dailyLossPct.toFixed(2)}% exceeds limit of ${controls.maxDailyLossPercent}%`,
      };
    }

    return { ok: true };
  }

  /**
   * Check if maximum drawdown has been breached.
   */
  checkDrawdown(account: LiveAccount, controls: RiskControls): RiskCheckResult {
    if (controls.maxDrawdownPercent <= 0) {
      return { ok: true }; // Disabled
    }

    // Drawdown from peak equity
    const drawdownPct =
      ((account.peakEquity - account.equity) / account.peakEquity) * 100;

    if (drawdownPct >= controls.maxDrawdownPercent) {
      return {
        ok: false,
        reason: 'max_drawdown',
        details: `Drawdown ${drawdownPct.toFixed(2)}% exceeds limit of ${controls.maxDrawdownPercent}%`,
      };
    }

    return { ok: true };
  }

  /**
   * Check if a new position can be opened based on position limits.
   * @param openPositionCount Current number of open positions
   * @param controls Risk control settings
   */
  canOpenPosition(openPositionCount: number, controls: RiskControls): boolean {
    if (controls.maxOpenPositions <= 0) {
      return true; // No limit
    }
    return openPositionCount < controls.maxOpenPositions;
  }

  /**
   * Check if daily P&L should be reset (new trading day).
   * Resets at midnight UTC.
   * @param account Live account with dailyPnlResetAt timestamp
   * @returns true if reset is needed
   */
  shouldResetDailyPnl(account: LiveAccount): boolean {
    const now = new Date();
    const resetAt = new Date(account.dailyPnlResetAt);

    // Check if we've crossed into a new UTC day
    return (
      now.getUTCFullYear() !== resetAt.getUTCFullYear() ||
      now.getUTCMonth() !== resetAt.getUTCMonth() ||
      now.getUTCDate() !== resetAt.getUTCDate()
    );
  }

  /**
   * Calculate current drawdown percentage from peak.
   */
  calculateDrawdownPct(equity: number, peakEquity: number): number {
    if (peakEquity <= 0) return 0;
    return ((peakEquity - equity) / peakEquity) * 100;
  }

  /**
   * Calculate daily loss percentage.
   */
  calculateDailyLossPct(dailyPnl: number, initialBalance: number): number {
    if (initialBalance <= 0) return 0;
    return (-dailyPnl / initialBalance) * 100;
  }

  /**
   * Get risk status for display.
   */
  getRiskStatus(
    account: LiveAccount,
    controls: RiskControls,
  ): {
    status: 'ok' | 'warning' | 'halted';
    dailyLossPct: number;
    drawdownPct: number;
    dailyLossWarning: boolean;
    drawdownWarning: boolean;
  } {
    const dailyLossPct = this.calculateDailyLossPct(
      account.dailyPnl,
      account.initialBalance,
    );
    const drawdownPct = this.calculateDrawdownPct(
      account.equity,
      account.peakEquity,
    );

    // Warning threshold at 75% of limit
    const dailyLossWarning =
      controls.maxDailyLossPercent > 0 &&
      dailyLossPct >= controls.maxDailyLossPercent * 0.75;
    const drawdownWarning =
      controls.maxDrawdownPercent > 0 &&
      drawdownPct >= controls.maxDrawdownPercent * 0.75;

    // Check if halted
    const riskCheck = this.checkRiskLimits(account, controls);

    let status: 'ok' | 'warning' | 'halted' = 'ok';
    if (!riskCheck.ok) {
      status = 'halted';
    } else if (dailyLossWarning || drawdownWarning) {
      status = 'warning';
    }

    return {
      status,
      dailyLossPct,
      drawdownPct,
      dailyLossWarning,
      drawdownWarning,
    };
  }
}
