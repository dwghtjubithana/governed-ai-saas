import { Injectable } from '@nestjs/common';
import type { BettingRiskControls } from './live-betting.types';

interface BettingAccountData {
  initialBankroll: number;
  bankroll: number;
  exposure: number;
  dailyPnl: number;
  peakBankroll: number;
  dailyPnlResetAt: Date;
}

@Injectable()
export class BettingRiskControlsService {
  checkRiskLimits(
    account: BettingAccountData,
    controls: BettingRiskControls,
  ): { ok: boolean; reason?: string } {
    // Check daily loss
    const dailyLossCheck = this.checkDailyLoss(account, controls);
    if (!dailyLossCheck.ok) return dailyLossCheck;

    // Check drawdown
    const drawdownCheck = this.checkDrawdown(account, controls);
    if (!drawdownCheck.ok) return drawdownCheck;

    // Check exposure
    const exposureCheck = this.checkExposure(account, controls);
    if (!exposureCheck.ok) return exposureCheck;

    return { ok: true };
  }

  checkDailyLoss(
    account: BettingAccountData,
    controls: BettingRiskControls,
  ): { ok: boolean; reason?: string } {
    const dailyLossPct =
      (-account.dailyPnl / account.initialBankroll) * 100;
    if (dailyLossPct >= controls.maxDailyLossPercent) {
      return {
        ok: false,
        reason: `max_daily_loss: ${dailyLossPct.toFixed(1)}% >= ${controls.maxDailyLossPercent}%`,
      };
    }
    return { ok: true };
  }

  checkDrawdown(
    account: BettingAccountData,
    controls: BettingRiskControls,
  ): { ok: boolean; reason?: string } {
    const drawdownPct = this.calculateDrawdownPct(account);
    if (drawdownPct >= controls.maxDrawdownPercent) {
      return {
        ok: false,
        reason: `max_drawdown: ${drawdownPct.toFixed(1)}% >= ${controls.maxDrawdownPercent}%`,
      };
    }
    return { ok: true };
  }

  checkExposure(
    account: BettingAccountData,
    controls: BettingRiskControls,
  ): { ok: boolean; reason?: string } {
    const exposurePct =
      (account.exposure / account.initialBankroll) * 100;
    if (exposurePct >= controls.maxExposurePercent) {
      return {
        ok: false,
        reason: `max_exposure: ${exposurePct.toFixed(1)}% >= ${controls.maxExposurePercent}%`,
      };
    }
    return { ok: true };
  }

  canPlaceBet(
    account: BettingAccountData,
    controls: BettingRiskControls,
    openBetCount: number,
  ): boolean {
    return openBetCount < controls.maxOpenBets;
  }

  shouldResetDailyPnl(account: BettingAccountData): boolean {
    const now = new Date();
    const resetAt = new Date(account.dailyPnlResetAt);
    return now.getUTCDate() !== resetAt.getUTCDate();
  }

  calculateDrawdownPct(account: BettingAccountData): number {
    if (account.peakBankroll <= 0) return 0;
    return (
      ((account.peakBankroll - account.bankroll) / account.peakBankroll) *
      100
    );
  }

  getRiskStatus(
    account: BettingAccountData,
    controls: BettingRiskControls,
  ): 'ok' | 'warning' | 'halted' {
    const riskCheck = this.checkRiskLimits(account, controls);
    if (!riskCheck.ok) return 'halted';

    // Warning at 75% of any threshold
    const dailyLossPct =
      (-account.dailyPnl / account.initialBankroll) * 100;
    const drawdownPct = this.calculateDrawdownPct(account);
    const exposurePct =
      (account.exposure / account.initialBankroll) * 100;

    if (
      dailyLossPct >= controls.maxDailyLossPercent * 0.75 ||
      drawdownPct >= controls.maxDrawdownPercent * 0.75 ||
      exposurePct >= controls.maxExposurePercent * 0.75
    ) {
      return 'warning';
    }

    return 'ok';
  }
}
