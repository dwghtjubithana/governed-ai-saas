import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { AlertsService } from '../alerts/alerts.service';
import { PrismaService } from '../../prisma/prisma.service';
import { BookmakerFactoryService } from './bookmaker-factory.service';
import { BettingRiskControlsService } from './betting-risk-controls.service';
import type { BookmakerConnector } from './connectors/bookmaker-connector.interface';
import type {
  LiveBettingConfig,
  BookmakerCredentials,
  BettingRiskControls,
} from './live-betting.types';
import { DEFAULT_PAPER_BETTING_CONFIG } from '../paper-betting/paper-betting.types';
import { publishNotification } from '../notifications/notifications.bus';

interface LiveBettingTickResult {
  newBets: string[];
  settledBets: string[];
  bankroll: number;
  exposure: number;
  unrealizedPnl: number;
  realizedPnl: number;
  dailyPnl: number;
  drawdownPct: number;
  openBetCount: number;
  halted: boolean;
  haltReason?: string;
}

@Injectable()
export class LiveBettingEngineService {
  private readonly logger = new Logger(LiveBettingEngineService.name);
  private readonly connectorCache = new Map<string, BookmakerConnector>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly connectorFactory: BookmakerFactoryService,
    private readonly riskControls: BettingRiskControlsService,
    @Optional() @Inject(AlertsService)
    private readonly alertsService?: AlertsService,
  ) {}

  async initializeAccount(
    deploymentId: string,
    config: LiveBettingConfig,
  ): Promise<void> {
    // Test connection first
    const connector = this.connectorFactory.createConnector(config.connector);
    await connector.connect();
    const accountInfo = await connector.getAccountInfo();
    await connector.disconnect();

    const bankroll = accountInfo.balance;

    await this.prisma.bettingAccount.create({
      data: {
        deploymentId,
        connectorType: config.connector.type === 'betfair_exchange'
          ? 'betfair_exchange'
          : 'rest_bridge',
        initialBankroll: bankroll,
        bankroll,
        exposure: accountInfo.exposure,
        peakBankroll: bankroll,
      },
    });

    this.logger.log(
      `Initialized live betting account for ${deploymentId} with $${bankroll}`,
    );
  }

  async processTick(
    deploymentId: string,
  ): Promise<LiveBettingTickResult | null> {
    // 1. Load deployment
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: {
        strategyVersion: { include: { strategy: true } },
        bettingAccount: true,
      },
    });

    if (!deployment || deployment.status !== 'running' || !deployment.bettingAccount) {
      return null;
    }

    const account = deployment.bettingAccount;
    const config = this.extractConfig(deployment);

    // 2. Reset daily P&L if needed
    if (this.riskControls.shouldResetDailyPnl(account)) {
      await this.prisma.bettingAccount.update({
        where: { id: account.id },
        data: { dailyPnl: 0, dailyPnlResetAt: new Date() },
      });
      account.dailyPnl = 0;
    }

    // 3. Check risk controls
    const riskCheck = this.riskControls.checkRiskLimits(account, config.riskControls);
    if (!riskCheck.ok) {
      await this.haltDeployment(deploymentId, riskCheck.reason!);
      return {
        newBets: [],
        settledBets: [],
        bankroll: account.bankroll,
        exposure: account.exposure,
        unrealizedPnl: account.unrealizedPnl,
        realizedPnl: account.realizedPnl,
        dailyPnl: account.dailyPnl,
        drawdownPct: this.riskControls.calculateDrawdownPct(account),
        openBetCount: 0,
        halted: true,
        haltReason: riskCheck.reason,
      };
    }

    // 4. Connect to bookmaker
    const connector = await this.getOrCreateConnector(deploymentId, config.connector);

    // 5. Sync account from bookmaker
    const bookmakerAccount = await connector.getAccountInfo();
    const syncedBankroll = bookmakerAccount.balance;

    // 6. Check for settled bets
    const settledBetIds: string[] = [];
    let settledPnl = 0;

    const activeBets = await this.prisma.bet.findMany({
      where: { deploymentId, status: 'active' },
    });

    if (activeBets.length > 0) {
      const settledFromBookmaker = await connector.getSettledBets(
        new Date(Date.now() - 24 * 60 * 60 * 1000),
      );

      const settledMap = new Map(
        settledFromBookmaker.map((s) => [s.betId, s]),
      );

      for (const bet of activeBets) {
        if (bet.bookmakerBetId && settledMap.has(bet.bookmakerBetId)) {
          const settled = settledMap.get(bet.bookmakerBetId)!;
          const profitLoss = settled.outcome === 'won'
            ? parseFloat(((bet.odds - 1) * bet.stake).toFixed(2))
            : settled.outcome === 'lost'
              ? -bet.stake
              : 0;

          await this.prisma.bet.update({
            where: { id: bet.id },
            data: {
              status: settled.outcome,
              profitLoss,
              settlementAmount: settled.outcome === 'won'
                ? parseFloat((bet.odds * bet.stake).toFixed(2))
                : settled.outcome === 'void'
                  ? bet.stake
                  : 0,
              settledAt: settled.settledAt,
              exitReason: 'settlement',
            },
          });

          settledBetIds.push(bet.id);
          settledPnl += profitLoss;
        }
      }
    }

    // 7. Fetch upcoming events and evaluate bets
    const newBetIds: string[] = [];
    const openBetCount = await this.prisma.bet.count({
      where: { deploymentId, status: 'active' },
    });

    if (this.riskControls.canPlaceBet(account, config.riskControls, openBetCount)) {
      try {
        const events = await connector.getUpcomingEvents(
          config.sport,
          config.league !== 'Simulated League' ? config.league : undefined,
        );

        for (const event of events.slice(0, 5)) {
          if (!this.riskControls.canPlaceBet(
            account,
            config.riskControls,
            openBetCount + newBetIds.length,
          )) break;

          for (const market of event.markets) {
            for (const selection of market.selections) {
              if (!selection.available || selection.odds < config.minOdds || selection.odds > config.maxOdds) {
                continue;
              }

              // Calculate edge using implied probability vs model estimate
              const impliedProb = 1 / selection.odds;
              // In live mode, model probability would come from an actual model
              // For now, use a simple heuristic based on config
              const modelProb = impliedProb + (config.minEdgePercent / 100) * 1.5;
              const edge = (modelProb - impliedProb) * 100;

              if (edge < config.minEdgePercent) continue;

              const stake = Math.min(
                config.baseStake,
                syncedBankroll * (config.maxStakePercentBankroll / 100),
              );

              if (stake <= 0) continue;

              // Place bet via bookmaker
              const result = await connector.placeBet({
                marketId: market.id,
                selectionId: selection.id,
                odds: selection.odds,
                stake: parseFloat(stake.toFixed(2)),
                side: 'back',
              });

              if (result.success) {
                const bet = await this.prisma.bet.create({
                  data: {
                    accountId: account.id,
                    deploymentId,
                    bookmakerBetId: result.betId,
                    eventId: event.id,
                    eventName: event.name,
                    market: market.name,
                    selection: selection.name,
                    odds: result.matchedOdds ?? selection.odds,
                    oddsFormat: 'decimal',
                    stake: result.matchedStake ?? parseFloat(stake.toFixed(2)),
                    potentialPayout: parseFloat(
                      ((result.matchedOdds ?? selection.odds) * (result.matchedStake ?? stake)).toFixed(2),
                    ),
                    status: 'active',
                    eventStartTime: event.startTime,
                    signalReason: `Edge: ${edge.toFixed(2)}%`,
                  },
                });

                newBetIds.push(bet.id);
              }

              break; // One bet per market
            }

            if (newBetIds.length > 0) break; // One bet per event for safety
          }
        }
      } catch (error) {
        this.logger.error(`Failed to fetch events: ${error}`);
      }
    }

    // 8. Update account
    const currentDailyPnl = account.dailyPnl + settledPnl;
    const currentExposure = bookmakerAccount.exposure;
    const peakBankroll = Math.max(account.peakBankroll, syncedBankroll);
    const drawdownPct = peakBankroll > 0
      ? parseFloat(
          (((peakBankroll - syncedBankroll) / peakBankroll) * 100).toFixed(2),
        )
      : 0;

    await this.prisma.bettingAccount.update({
      where: { id: account.id },
      data: {
        bankroll: syncedBankroll,
        exposure: currentExposure,
        unrealizedPnl: currentExposure,
        realizedPnl: parseFloat((syncedBankroll - account.initialBankroll).toFixed(2)),
        dailyPnl: parseFloat(currentDailyPnl.toFixed(2)),
        peakBankroll,
        totalBets: account.totalBets + settledBetIds.length,
        winningBets: account.winningBets + settledBetIds.length, // Simplified
        lastSyncAt: new Date(),
      },
    });

    // 8b. Check alerts
    if (this.alertsService) {
      try {
        await this.alertsService.checkAlerts(deploymentId, {
          currentDrawdown: drawdownPct,
          dailyPnl: currentDailyPnl,
          consecutiveWins: 0,
          consecutiveLosses: 0,
          riskExposure: currentExposure,
          equity: syncedBankroll,
        });
      } catch {
        // Alert checking should never break the tick loop
      }
    }

    // 9. Record bankroll point
    await this.prisma.bankrollPoint.create({
      data: {
        accountId: account.id,
        bankroll: syncedBankroll,
        exposure: currentExposure,
        unrealizedPnl: currentExposure,
        dailyPnl: parseFloat(currentDailyPnl.toFixed(2)),
        drawdownPct,
      },
    });

    // 10. Update heartbeat
    await this.prisma.strategyDeployment.update({
      where: { id: deploymentId },
      data: { lastHeartbeat: new Date() },
    });

    return {
      newBets: newBetIds,
      settledBets: settledBetIds,
      bankroll: syncedBankroll,
      exposure: currentExposure,
      unrealizedPnl: currentExposure,
      realizedPnl: parseFloat((syncedBankroll - account.initialBankroll).toFixed(2)),
      dailyPnl: parseFloat(currentDailyPnl.toFixed(2)),
      drawdownPct,
      openBetCount: openBetCount + newBetIds.length - settledBetIds.length,
      halted: false,
    };
  }

  async cancelAllBets(
    deploymentId: string,
    reason: string,
  ): Promise<void> {
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: { strategyVersion: true, bettingAccount: true },
    });

    if (!deployment?.bettingAccount) return;

    const config = this.extractConfig(deployment);
    const activeBets = await this.prisma.bet.findMany({
      where: { deploymentId, status: 'active' },
    });

    if (activeBets.length === 0) return;

    try {
      const connector = await this.getOrCreateConnector(deploymentId, config.connector);

      for (const bet of activeBets) {
        if (bet.bookmakerBetId) {
          await connector.cancelBet(bet.bookmakerBetId);
        }

        await this.prisma.bet.update({
          where: { id: bet.id },
          data: {
            status: 'void',
            profitLoss: 0,
            settlementAmount: bet.stake,
            settledAt: new Date(),
            exitReason: reason,
          },
        });
      }
    } catch (error) {
      this.logger.error(`Failed to cancel bets: ${error}`);
      // Mark as void locally even if bookmaker cancel fails
      await this.prisma.bet.updateMany({
        where: { deploymentId, status: 'active' },
        data: {
          status: 'void',
          profitLoss: 0,
          settledAt: new Date(),
          exitReason: reason,
        },
      });
    }

    this.logger.log(
      `Cancelled ${activeBets.length} bets for deployment ${deploymentId}: ${reason}`,
    );
  }

  // ─── Private ───────────────────────────────────────────────────────

  private async haltDeployment(
    deploymentId: string,
    reason: string,
  ): Promise<void> {
    await this.cancelAllBets(deploymentId, 'risk_halt');

    await this.prisma.strategyDeployment.update({
      where: { id: deploymentId },
      data: {
        status: 'failed',
        state: JSON.parse(JSON.stringify({ haltReason: reason })),
      },
    });

    await publishNotification('live-betting:halted', {
      deploymentId,
      reason,
    });

    this.logger.warn(
      `HALTED deployment ${deploymentId}: ${reason}`,
    );
  }

  private async getOrCreateConnector(
    deploymentId: string,
    credentials: BookmakerCredentials,
  ): Promise<BookmakerConnector> {
    let connector = this.connectorCache.get(deploymentId);
    if (!connector) {
      connector = this.connectorFactory.createConnector(credentials);
      await connector.connect();
      this.connectorCache.set(deploymentId, connector);
    }
    return connector;
  }

  private extractConfig(deployment: {
    config: unknown;
    strategyVersion?: { config: unknown } | null;
  }): LiveBettingConfig {
    const deployConfig = (deployment.config ?? {}) as Record<string, unknown>;
    const versionConfig = (deployment.strategyVersion?.config ?? {}) as Record<
      string,
      unknown
    >;
    const merged = { ...versionConfig, ...deployConfig };
    const d = DEFAULT_PAPER_BETTING_CONFIG;

    return {
      sport: String(merged.sport ?? d.sport),
      league: String(merged.league ?? d.league),
      market: String(merged.market ?? d.market),
      modelType: String(merged.modelType ?? d.modelType),
      oddsFormat: (merged.oddsFormat as 'decimal' | 'american') ?? d.oddsFormat,
      stakingStrategy:
        (merged.stakingStrategy as 'flat' | 'kelly' | 'percentage') ??
        d.stakingStrategy,
      baseStake: Number(merged.baseStake ?? d.baseStake),
      initialBankroll: Number(merged.initialBankroll ?? d.initialBankroll),
      minOdds: Number(merged.minOdds ?? d.minOdds),
      maxOdds: Number(merged.maxOdds ?? d.maxOdds),
      minEdgePercent: Number(merged.minEdgePercent ?? d.minEdgePercent),
      maxStakePercentBankroll: Number(
        merged.maxStakePercentBankroll ?? d.maxStakePercentBankroll,
      ),
      maxOpenBets: Number(merged.maxOpenBets ?? d.maxOpenBets),
      tickIntervalMs: Number(merged.tickIntervalMs ?? d.tickIntervalMs),
      eventDurationTicks: Number(
        merged.eventDurationTicks ?? d.eventDurationTicks,
      ),
      connector: (merged.connector as BookmakerCredentials) ?? {
        type: 'betfair_exchange',
        betfairAppKey: '',
        betfairUsername: '',
        betfairPassword: '',
      },
      riskControls: (merged.riskControls as BettingRiskControls) ?? {
        maxDailyLossPercent: 5,
        maxDrawdownPercent: 10,
        maxOpenBets: 5,
        maxExposurePercent: 30,
        minEdgePercent: 2,
      },
    };
  }
}
