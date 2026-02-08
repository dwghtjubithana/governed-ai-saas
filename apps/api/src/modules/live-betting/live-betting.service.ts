import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { LiveBettingEngineService } from './live-betting-engine.service';
import { BookmakerFactoryService } from './bookmaker-factory.service';
import { BettingRiskControlsService } from './betting-risk-controls.service';
import {
  addLiveBettingJob,
  removeLiveBettingJob,
} from './live-betting.queue';
import type {
  LiveBettingConfig,
  BookmakerCredentials,
  BettingRiskControls,
} from './live-betting.types';
import { DEFAULT_PAPER_BETTING_CONFIG } from '../paper-betting/paper-betting.types';

@Injectable()
export class LiveBettingService {
  private readonly logger = new Logger(LiveBettingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: LiveBettingEngineService,
    private readonly connectorFactory: BookmakerFactoryService,
    private readonly riskControls: BettingRiskControlsService,
  ) {}

  async startEngine(deploymentId: string): Promise<void> {
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: { strategyVersion: true },
    });

    if (!deployment) {
      this.logger.warn(`Deployment ${deploymentId} not found`);
      return;
    }

    const config = this.extractConfig(deployment);

    if (!this.validateCredentials(config.connector)) {
      throw new Error('Invalid bookmaker credentials');
    }

    const connectionTest = await this.testConnection(config.connector);
    if (!connectionTest.ok) {
      throw new Error(`Connection test failed: ${connectionTest.detail}`);
    }

    await this.engine.initializeAccount(deploymentId, config);
    await addLiveBettingJob(deploymentId, config.tickIntervalMs);

    this.logger.log(
      `Started live betting engine for ${deploymentId} (interval: ${config.tickIntervalMs}ms)`,
    );
  }

  async pauseEngine(deploymentId: string): Promise<void> {
    await removeLiveBettingJob(deploymentId);
    this.logger.log(`Paused live betting engine for ${deploymentId}`);
  }

  async resumeEngine(deploymentId: string): Promise<void> {
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: { strategyVersion: true },
    });

    if (!deployment) return;

    const config = this.extractConfig(deployment);
    await addLiveBettingJob(deploymentId, config.tickIntervalMs);
    this.logger.log(`Resumed live betting engine for ${deploymentId}`);
  }

  async stopEngine(deploymentId: string): Promise<void> {
    await this.engine.cancelAllBets(deploymentId, 'manual');
    await removeLiveBettingJob(deploymentId);
    this.logger.log(`Stopped live betting engine for ${deploymentId}`);
  }

  async resumeAllActive(): Promise<void> {
    const activeDeployments = await this.prisma.strategyDeployment.findMany({
      where: { status: 'running', mode: 'live' },
      include: {
        strategyVersion: { include: { strategy: true } },
        bettingAccount: true,
      },
    });

    const sportsDeployments = activeDeployments.filter(
      (d) =>
        d.bettingAccount !== null &&
        d.strategyVersion?.strategy?.lane === 'sports',
    );

    this.logger.log(
      `Found ${sportsDeployments.length} active live betting deployments to resume`,
    );

    for (const deployment of sportsDeployments) {
      const config = this.extractConfig(deployment);
      try {
        await addLiveBettingJob(deployment.id, config.tickIntervalMs);
        this.logger.log(`Resumed live betting deployment ${deployment.id}`);
      } catch (error) {
        this.logger.error(
          `Failed to resume live betting deployment ${deployment.id}: ${error}`,
        );
      }
    }
  }

  async testConnection(
    credentials: BookmakerCredentials,
  ): Promise<{ ok: boolean; detail: string }> {
    try {
      const connector = this.connectorFactory.createConnector(credentials);
      await connector.connect();
      const health = await connector.getHealth();
      await connector.disconnect();
      return health;
    } catch (error) {
      return {
        ok: false,
        detail: error instanceof Error ? error.message : 'Connection failed',
      };
    }
  }

  async getAccountSummary(deploymentId: string) {
    const account = await this.prisma.bettingAccount.findUnique({
      where: { deploymentId },
    });

    if (!account) return null;

    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: { strategyVersion: true },
    });

    if (!deployment) return account;

    const config = this.extractConfig(deployment);
    const riskStatus = this.riskControls.getRiskStatus(account, config.riskControls);
    const drawdownPct = this.riskControls.calculateDrawdownPct(account);
    const dailyLossPct = (-account.dailyPnl / account.initialBankroll) * 100;

    return {
      ...account,
      riskStatus,
      dailyLossPct: parseFloat(dailyLossPct.toFixed(2)),
      drawdownPct: parseFloat(drawdownPct.toFixed(2)),
      riskControls: config.riskControls,
    };
  }

  async getBets(
    deploymentId: string,
    status?: string,
    limit = 50,
    offset = 0,
  ) {
    const account = await this.prisma.bettingAccount.findUnique({
      where: { deploymentId },
    });
    if (!account) return [];

    return this.prisma.bet.findMany({
      where: {
        accountId: account.id,
        ...(status ? { status: status as any } : {}),
      },
      orderBy: { placedAt: 'desc' },
      take: limit,
      skip: offset,
    });
  }

  async getBankrollCurve(deploymentId: string, limit = 200) {
    const account = await this.prisma.bettingAccount.findUnique({
      where: { deploymentId },
    });
    if (!account) return [];

    return this.prisma.bankrollPoint.findMany({
      where: { accountId: account.id },
      orderBy: { timestamp: 'asc' },
      take: limit,
    });
  }

  // ─── Private ───────────────────────────────────────────────────────

  private validateCredentials(credentials: BookmakerCredentials): boolean {
    if (credentials.type === 'betfair_exchange') {
      return Boolean(credentials.betfairAppKey && credentials.betfairUsername && credentials.betfairPassword);
    }
    if (credentials.type === 'rest_bridge') {
      return Boolean(credentials.restBridgeUrl);
    }
    return false;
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
