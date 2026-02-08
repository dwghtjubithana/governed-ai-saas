import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { PaperTradingEngineService } from './paper-trading-engine.service';
import {
  addPaperTradingJob,
  removePaperTradingJob,
} from './paper-trading.queue';
import { PaperTradingConfig } from './paper-trading.types';

@Injectable()
export class PaperTradingService {
  private readonly logger = new Logger(PaperTradingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: PaperTradingEngineService,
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

    // Extract config to get tick interval and initial balance
    const deployConfig = (deployment.config ?? {}) as Record<string, unknown>;
    const versionConfig = (deployment.strategyVersion?.config ?? {}) as Record<
      string,
      unknown
    >;
    const merged = { ...versionConfig, ...deployConfig };

    const config: PaperTradingConfig = {
      pair: String(merged.pair ?? 'EURUSD'),
      timeframe: String(merged.timeframe ?? 'H1'),
      strategyType:
        (merged.strategyType as PaperTradingConfig['strategyType']) ??
        'sma_crossover',
      lotSize: Number(merged.lotSize ?? 0.01),
      initialBalance: Number(merged.initialBalance ?? 10000),
      tickIntervalMs: Number(merged.tickIntervalMs ?? 60000),
      maxOpenPositions: Number(merged.maxOpenPositions ?? 1),
    };

    // Create paper account
    await this.engine.initializeAccount(deploymentId, config);

    // Enqueue repeatable job
    await addPaperTradingJob(deploymentId, config.tickIntervalMs);

    this.logger.log(
      `Started paper trading engine for ${deploymentId} (interval: ${config.tickIntervalMs}ms)`,
    );
  }

  async pauseEngine(deploymentId: string): Promise<void> {
    await removePaperTradingJob(deploymentId);
    this.logger.log(`Paused paper trading engine for ${deploymentId}`);
  }

  async resumeEngine(deploymentId: string): Promise<void> {
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: { strategyVersion: true },
    });

    if (!deployment) return;

    const deployConfig = (deployment.config ?? {}) as Record<string, unknown>;
    const versionConfig = (deployment.strategyVersion?.config ?? {}) as Record<
      string,
      unknown
    >;
    const merged = { ...versionConfig, ...deployConfig };
    const tickIntervalMs = Number(merged.tickIntervalMs ?? 60000);

    await addPaperTradingJob(deploymentId, tickIntervalMs);
    this.logger.log(`Resumed paper trading engine for ${deploymentId}`);
  }

  async stopEngine(deploymentId: string): Promise<void> {
    // Close all open positions
    await this.engine.closeAllPositions(deploymentId);

    // Remove repeatable job
    await removePaperTradingJob(deploymentId);

    this.logger.log(`Stopped paper trading engine for ${deploymentId}`);
  }

  async resumeAllActive(): Promise<void> {
    const activeDeployments = await this.prisma.strategyDeployment.findMany({
      where: { status: 'running', mode: 'paper' },
      include: { strategyVersion: true, paperAccount: true },
    });

    this.logger.log(
      `Found ${activeDeployments.length} active paper deployments to resume`,
    );

    for (const deployment of activeDeployments) {
      if (!deployment.paperAccount) {
        this.logger.warn(
          `Deployment ${deployment.id} has no paper account — skipping`,
        );
        continue;
      }

      const deployConfig = (deployment.config ?? {}) as Record<string, unknown>;
      const versionConfig = (deployment.strategyVersion?.config ?? {}) as Record<
        string,
        unknown
      >;
      const merged = { ...versionConfig, ...deployConfig };
      const tickIntervalMs = Number(merged.tickIntervalMs ?? 60000);

      try {
        await addPaperTradingJob(deployment.id, tickIntervalMs);
        this.logger.log(`Resumed deployment ${deployment.id}`);
      } catch (error) {
        this.logger.error(
          `Failed to resume deployment ${deployment.id}: ${error}`,
        );
      }
    }
  }

  async getAccountSummary(deploymentId: string) {
    return this.prisma.paperAccount.findUnique({
      where: { deploymentId },
    });
  }

  async getPositions(
    deploymentId: string,
    status?: 'open' | 'closed',
    limit = 50,
    offset = 0,
  ) {
    const account = await this.prisma.paperAccount.findUnique({
      where: { deploymentId },
    });
    if (!account) return [];

    return this.prisma.paperPosition.findMany({
      where: {
        accountId: account.id,
        ...(status ? { status } : {}),
      },
      orderBy: { openedAt: 'desc' },
      take: limit,
      skip: offset,
    });
  }

  async getEquityCurve(deploymentId: string, limit = 200) {
    const account = await this.prisma.paperAccount.findUnique({
      where: { deploymentId },
    });
    if (!account) return [];

    return this.prisma.paperEquityPoint.findMany({
      where: { accountId: account.id },
      orderBy: { timestamp: 'asc' },
      take: limit,
    });
  }
}
