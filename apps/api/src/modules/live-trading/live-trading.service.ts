import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { LiveTradingEngineService } from './live-trading-engine.service';
import { ConnectorFactoryService } from './connector-factory.service';
import { RiskControlsService } from './risk-controls.service';
import {
  addLiveTradingJob,
  removeLiveTradingJob,
} from './live-trading.queue';
import type {
  LiveTradingConfig,
  ConnectorCredentials,
} from './live-trading.types';

@Injectable()
export class LiveTradingService {
  private readonly logger = new Logger(LiveTradingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: LiveTradingEngineService,
    private readonly connectorFactory: ConnectorFactoryService,
    private readonly riskControls: RiskControlsService,
  ) {}

  /**
   * Start the live trading engine for a deployment.
   * Creates live account, tests connection, and starts tick job.
   */
  async startEngine(deploymentId: string): Promise<void> {
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: { strategyVersion: true },
    });

    if (!deployment) {
      this.logger.warn(`Deployment ${deploymentId} not found`);
      return;
    }

    // Extract config
    const config = this.extractConfig(deployment);

    // Validate connector credentials
    if (!this.validateCredentials(config.connector)) {
      throw new Error('Invalid connector credentials');
    }

    // Test connection before starting
    const connectionTest = await this.testConnection(config.connector);
    if (!connectionTest.ok) {
      throw new Error(`Connection test failed: ${connectionTest.detail}`);
    }

    // Create live account (syncs initial state from broker)
    await this.engine.initializeAccount(deploymentId, config);

    // Enqueue repeatable job
    await addLiveTradingJob(deploymentId, config.tickIntervalMs);

    this.logger.log(
      `Started live trading engine for ${deploymentId} (interval: ${config.tickIntervalMs}ms)`,
    );
  }

  /**
   * Pause the live trading engine.
   * Positions remain open on the broker, just stops monitoring.
   */
  async pauseEngine(deploymentId: string): Promise<void> {
    await removeLiveTradingJob(deploymentId);
    this.logger.log(`Paused live trading engine for ${deploymentId}`);
  }

  /**
   * Resume the live trading engine.
   */
  async resumeEngine(deploymentId: string): Promise<void> {
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: { strategyVersion: true },
    });

    if (!deployment) return;

    const config = this.extractConfig(deployment);
    await addLiveTradingJob(deploymentId, config.tickIntervalMs);
    this.logger.log(`Resumed live trading engine for ${deploymentId}`);
  }

  /**
   * Stop the live trading engine.
   * Closes all positions and removes the job.
   */
  async stopEngine(deploymentId: string): Promise<void> {
    // Close all open positions on broker
    await this.engine.closeAllPositions(deploymentId, 'manual');

    // Remove repeatable job
    await removeLiveTradingJob(deploymentId);

    this.logger.log(`Stopped live trading engine for ${deploymentId}`);
  }

  /**
   * Resume all active live deployments on server restart.
   */
  async resumeAllActive(): Promise<void> {
    const activeDeployments = await this.prisma.strategyDeployment.findMany({
      where: { status: 'running', mode: 'live' },
      include: { strategyVersion: true, liveAccount: true },
    });

    this.logger.log(
      `Found ${activeDeployments.length} active live deployments to resume`,
    );

    for (const deployment of activeDeployments) {
      if (!deployment.liveAccount) {
        this.logger.warn(
          `Deployment ${deployment.id} has no live account — skipping`,
        );
        continue;
      }

      const config = this.extractConfig(deployment);

      try {
        await addLiveTradingJob(deployment.id, config.tickIntervalMs);
        this.logger.log(`Resumed live deployment ${deployment.id}`);
      } catch (error) {
        this.logger.error(
          `Failed to resume live deployment ${deployment.id}: ${error}`,
        );
      }
    }
  }

  /**
   * Test connection to a broker without starting an engine.
   */
  async testConnection(
    credentials: ConnectorCredentials,
  ): Promise<{ ok: boolean; mode: string; detail: string }> {
    try {
      const connector = this.connectorFactory.createConnector(credentials);
      await connector.connect();
      const health = await connector.getHealth();
      await connector.disconnect();
      return health;
    } catch (error) {
      return {
        ok: false,
        mode: credentials.type,
        detail: error instanceof Error ? error.message : 'Connection failed',
      };
    }
  }

  /**
   * Get live account summary with risk metrics.
   */
  async getAccountSummary(deploymentId: string) {
    const account = await this.prisma.liveAccount.findUnique({
      where: { deploymentId },
    });

    if (!account) return null;

    // Get deployment config for risk controls
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: { strategyVersion: true },
    });

    if (!deployment) return account;

    const config = this.extractConfig(deployment);
    const riskStatus = this.riskControls.getRiskStatus(
      account,
      config.riskControls,
    );

    return {
      ...account,
      riskStatus: riskStatus.status,
      dailyLossPct: riskStatus.dailyLossPct,
      drawdownPct: riskStatus.drawdownPct,
      dailyLossWarning: riskStatus.dailyLossWarning,
      drawdownWarning: riskStatus.drawdownWarning,
      riskControls: config.riskControls,
    };
  }

  /**
   * Get live positions.
   */
  async getPositions(
    deploymentId: string,
    status?: 'open' | 'closed',
    limit = 50,
    offset = 0,
  ) {
    const account = await this.prisma.liveAccount.findUnique({
      where: { deploymentId },
    });
    if (!account) return [];

    return this.prisma.livePosition.findMany({
      where: {
        accountId: account.id,
        ...(status ? { status } : {}),
      },
      orderBy: { openedAt: 'desc' },
      take: limit,
      skip: offset,
    });
  }

  /**
   * Get equity curve data points.
   */
  async getEquityCurve(deploymentId: string, limit = 200) {
    const account = await this.prisma.liveAccount.findUnique({
      where: { deploymentId },
    });
    if (!account) return [];

    return this.prisma.liveEquityPoint.findMany({
      where: { accountId: account.id },
      orderBy: { timestamp: 'asc' },
      take: limit,
    });
  }

  // ─── Private Methods ────────────────────────────────────────────────────────

  private validateCredentials(credentials: ConnectorCredentials): boolean {
    if (credentials.type === 'metaapi') {
      return Boolean(
        credentials.metaApiToken && credentials.metaApiAccountId,
      );
    }
    if (credentials.type === 'rest_bridge') {
      return Boolean(credentials.restBridgeUrl);
    }
    return false;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private extractConfig(deployment: any): LiveTradingConfig {
    const versionConfig = deployment.strategyVersion?.config ?? {};
    const deployConfig = deployment.config ?? {};
    const merged = { ...versionConfig, ...deployConfig };

    return {
      pair: String(merged.pair ?? 'EURUSD'),
      timeframe: String(merged.timeframe ?? 'H1'),
      strategyType:
        (merged.strategyType as LiveTradingConfig['strategyType']) ??
        'sma_crossover',
      lotSize: Number(merged.lotSize ?? 0.01),
      takeProfitPips: merged.takeProfitPips
        ? Number(merged.takeProfitPips)
        : undefined,
      stopLossPips: merged.stopLossPips ? Number(merged.stopLossPips) : undefined,
      tickIntervalMs: Number(merged.tickIntervalMs ?? 60000),
      connector: merged.connector ?? {
        type: 'metaapi',
        metaApiToken: '',
        metaApiAccountId: '',
      },
      riskControls: merged.riskControls ?? {
        maxDailyLossPercent: 5,
        maxDrawdownPercent: 10,
        maxOpenPositions: 3,
      },
    };
  }
}
