import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { PaperBettingEngineService } from './paper-betting-engine.service';
import {
  addPaperBettingJob,
  removePaperBettingJob,
} from './paper-betting.queue';
import { PaperBettingConfig, DEFAULT_PAPER_BETTING_CONFIG } from './paper-betting.types';

@Injectable()
export class PaperBettingService {
  private readonly logger = new Logger(PaperBettingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: PaperBettingEngineService,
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

    await this.engine.initializeAccount(deploymentId, config);
    await addPaperBettingJob(deploymentId, config.tickIntervalMs);

    this.logger.log(
      `Started paper betting engine for ${deploymentId} (interval: ${config.tickIntervalMs}ms)`,
    );
  }

  async pauseEngine(deploymentId: string): Promise<void> {
    await removePaperBettingJob(deploymentId);
    this.logger.log(`Paused paper betting engine for ${deploymentId}`);
  }

  async resumeEngine(deploymentId: string): Promise<void> {
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: { strategyVersion: true },
    });

    if (!deployment) return;

    const config = this.extractConfig(deployment);
    await addPaperBettingJob(deploymentId, config.tickIntervalMs);
    this.logger.log(`Resumed paper betting engine for ${deploymentId}`);
  }

  async stopEngine(deploymentId: string): Promise<void> {
    await this.engine.settleAllBets(deploymentId);
    await removePaperBettingJob(deploymentId);
    this.logger.log(`Stopped paper betting engine for ${deploymentId}`);
  }

  async resumeAllActive(): Promise<void> {
    // Find all running paper-mode deployments that have a betting account
    // (sports lane deployments)
    const activeDeployments = await this.prisma.strategyDeployment.findMany({
      where: { status: 'running', mode: 'paper' },
      include: {
        strategyVersion: { include: { strategy: true } },
        bettingAccount: true,
      },
    });

    // Filter to only sports lane deployments with betting accounts
    const sportsDeployments = activeDeployments.filter(
      (d) =>
        d.bettingAccount !== null &&
        d.strategyVersion?.strategy?.lane === 'sports',
    );

    this.logger.log(
      `Found ${sportsDeployments.length} active paper betting deployments to resume`,
    );

    for (const deployment of sportsDeployments) {
      const config = this.extractConfig(deployment);
      try {
        await addPaperBettingJob(deployment.id, config.tickIntervalMs);
        this.logger.log(`Resumed betting deployment ${deployment.id}`);
      } catch (error) {
        this.logger.error(
          `Failed to resume betting deployment ${deployment.id}: ${error}`,
        );
      }
    }
  }

  async getAccountSummary(deploymentId: string) {
    return this.prisma.bettingAccount.findUnique({
      where: { deploymentId },
    });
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

  private extractConfig(deployment: {
    config: unknown;
    strategyVersion?: { config: unknown } | null;
  }): PaperBettingConfig {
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
    };
  }
}
