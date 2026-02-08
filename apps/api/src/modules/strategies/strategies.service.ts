import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ActorType, Prisma, StrategyDeploymentMode } from '@prisma/client';
import { InputSanitizerService } from '../../common/security';
import { CreateStrategyDto } from './dto/create-strategy.dto';
import { CreateStrategyVersionDto } from './dto/create-strategy-version.dto';
import { CloneStrategyVersionDto } from './dto/clone-strategy-version.dto';
import { CreateBacktestRunDto } from './dto/create-backtest-run.dto';
import { CreateSimulationRunDto } from './dto/create-simulation-run.dto';
import { CreatePortfolioDto } from './dto/create-portfolio.dto';
import { UpdatePortfolioItemDto } from './dto/update-portfolio-item.dto';
import { CreateDeploymentDto } from './dto/create-deployment.dto';
import { UpdatePromotionPolicyDto } from './dto/update-promotion-policy.dto';
import { BacktestEngineService } from '../backtest/backtest-engine.service';
import { backtestQueue } from '../backtest/backtest.queue';
import { PaperTradingService } from '../paper-trading/paper-trading.service';
import { LiveTradingService } from '../live-trading/live-trading.service';
import { PaperBettingService } from '../paper-betting/paper-betting.service';
import { LiveBettingService } from '../live-betting/live-betting.service';

type AuthUser = { id: string; email: string; name: string };
type PromotionPolicy = {
  minSampleSize?: number;
  minWinRate?: number;
  maxDrawdown?: number;
  minRoi?: number;
};

@Injectable()
export class StrategiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly inputSanitizer: InputSanitizerService,
    private readonly backtestEngine: BacktestEngineService,
    private readonly paperTradingService: PaperTradingService,
    private readonly liveTradingService: LiveTradingService,
    private readonly paperBettingService: PaperBettingService,
    private readonly liveBettingService: LiveBettingService,
  ) {}

  private async requireMembership(userId: string, organizationId: string) {
    const membership = await this.prisma.organizationMember.findFirst({
      where: { userId, organizationId },
      select: { id: true },
    });
    if (!membership) {
      throw new ForbiddenException('Not a member of this organization');
    }
  }

  async createStrategy(user: AuthUser, dto: CreateStrategyDto) {
    await this.requireMembership(user.id, dto.organizationId);

    const sanitizedName = this.inputSanitizer.sanitize(dto.name, 'name');
    const sanitizedDescription = dto.description
      ? this.inputSanitizer.sanitize(dto.description, 'description')
      : undefined;

    const created = await this.prisma.$transaction(async (tx) => {
      const strategy = await tx.strategy.create({
        data: {
          organizationId: dto.organizationId,
          name: sanitizedName,
          description: sanitizedDescription,
          lane: dto.lane,
          createdById: user.id,
          currentVersion: 1,
        },
      });

      const version = await tx.strategyVersion.create({
        data: {
          strategyId: strategy.id,
          version: 1,
          label: 'v1',
          summary: 'Initial version',
          config: (dto.config ?? {}) as Prisma.InputJsonValue,
          metrics: (dto.metrics ?? {}) as Prisma.InputJsonValue,
          createdById: user.id,
          isPromoted: true,
          promotedAt: new Date(),
        },
      });

      await tx.strategy.update({
        where: { id: strategy.id },
        data: { currentVersion: version.version },
      });

      return { strategy, version };
    });

    await this.auditService.logEvent({
      organizationId: dto.organizationId,

      action: 'strategy:created',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'strategy',
      resourceId: created.strategy.id,
      metadata: {
        name: created.strategy.name,
        lane: created.strategy.lane,
        version: created.version.version,
      },
    });

    return created;
  }

  async listStrategies(user: AuthUser, organizationId: string) {
    if (!organizationId) {
      throw new BadRequestException('organizationId is required');
    }
    await this.requireMembership(user.id, organizationId);
    return this.prisma.strategy.findMany({
      where: { organizationId },
      orderBy: { updatedAt: 'desc' },
      include: {
        versions: {
          orderBy: { version: 'desc' },
          take: 1,
        },
      },
    });
  }

  async getStrategy(user: AuthUser, id: string) {
    const strategy = await this.prisma.strategy.findFirst({
      where: { id, organization: { members: { some: { userId: user.id } } } },
      include: {
        versions: {
          orderBy: { version: 'desc' },
          include: {
            backtests: { orderBy: { createdAt: 'desc' } },
            simulations: { orderBy: { createdAt: 'desc' } },
            deployments: { orderBy: { createdAt: 'desc' } },
          },
        },
      },
    });
    if (!strategy) {
      throw new NotFoundException('Strategy not found');
    }
    return strategy;
  }

  async listVersions(user: AuthUser, strategyId: string) {
    await this.getStrategy(user, strategyId);
    return this.prisma.strategyVersion.findMany({
      where: { strategyId },
      orderBy: { version: 'desc' },
    });
  }

  async createVersion(
    user: AuthUser,
    strategyId: string,
    dto: CreateStrategyVersionDto,
  ) {
    const strategy = await this.getStrategy(user, strategyId);

    const nextVersion = (strategy.currentVersion ?? 0) + 1;
    const version = await this.prisma.strategyVersion.create({
      data: {
        strategyId,
        version: nextVersion,
        label: dto.label ?? `v${nextVersion}`,
        summary: dto.summary,
        config: (dto.config ?? {}) as Prisma.InputJsonValue,
        metrics: (dto.metrics ?? {}) as Prisma.InputJsonValue,
        createdById: user.id,
      },
    });

    await this.prisma.strategy.update({
      where: { id: strategyId },
      data: { currentVersion: nextVersion },
    });

    await this.auditService.logEvent({
      organizationId: strategy.organizationId,

      action: 'strategy.version.created',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'strategy_version',
      resourceId: version.id,
      metadata: { strategyId, version: version.version },
    });

    return version;
  }

  async cloneVersion(
    user: AuthUser,
    strategyId: string,
    versionId: string,
    dto: CloneStrategyVersionDto,
  ) {
    const strategy = await this.getStrategy(user, strategyId);
    const source = await this.prisma.strategyVersion.findFirst({
      where: { id: versionId, strategyId },
    });
    if (!source) {
      throw new NotFoundException('Strategy version not found');
    }

    const nextVersion = (strategy.currentVersion ?? 0) + 1;
    const version = await this.prisma.strategyVersion.create({
      data: {
        strategyId,
        version: nextVersion,
        label: dto.label ?? `v${nextVersion}`,
        summary: dto.summary ?? `Cloned from v${source.version}`,
        config: (source.config ?? {}) as Prisma.InputJsonValue,
        metrics: (source.metrics ?? {}) as Prisma.InputJsonValue,
        createdById: user.id,
      },
    });

    await this.prisma.strategy.update({
      where: { id: strategyId },
      data: { currentVersion: nextVersion },
    });

    await this.auditService.logEvent({
      organizationId: strategy.organizationId,

      action: 'strategy.version.cloned',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'strategy_version',
      resourceId: version.id,
      metadata: { strategyId, sourceVersionId: source.id, version: version.version },
    });

    return version;
  }

  async promoteVersion(user: AuthUser, strategyId: string, versionId: string) {
    const strategy = await this.getStrategy(user, strategyId);
    const target = await this.prisma.strategyVersion.findFirst({
      where: { id: versionId, strategyId },
    });
    if (!target) {
      throw new NotFoundException('Strategy version not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.strategyVersion.updateMany({
        where: { strategyId },
        data: { isPromoted: false },
      });
      await tx.strategyVersion.update({
        where: { id: versionId },
        data: { isPromoted: true, promotedAt: new Date() },
      });
      await tx.strategy.update({
        where: { id: strategyId },
        data: { currentVersion: target.version },
      });
    });

    await this.auditService.logEvent({
      organizationId: strategy.organizationId,

      action: 'strategy.version.promoted',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'strategy_version',
      resourceId: target.id,
      metadata: { strategyId, version: target.version },
    });

    return { promoted: true, version: target.version };
  }

  async rollbackToVersion(user: AuthUser, strategyId: string, versionId: string) {
    const result = await this.promoteVersion(user, strategyId, versionId);
    await this.auditService.logEvent({
      organizationId: (await this.getStrategy(user, strategyId)).organizationId,

      action: 'strategy.version.rolled_back',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'strategy_version',
      resourceId: versionId,
      metadata: { strategyId, version: result.version },
    });
    return result;
  }

  async updatePromotionPolicy(
    user: AuthUser,
    strategyId: string,
    dto: UpdatePromotionPolicyDto,
  ) {
    const strategy = await this.getStrategy(user, strategyId);
    const policy = (dto.policy ?? {}) as Prisma.InputJsonValue;
    const updated = await this.prisma.strategy.update({
      where: { id: strategyId },
      data: { promotionPolicy: policy },
    });

    await this.auditService.logEvent({
      organizationId: strategy.organizationId,

      action: 'strategy.promotion_policy.updated',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'strategy',
      resourceId: strategyId,
      metadata: { strategyId },
    });

    return updated;
  }

  private getPromotionPolicy(strategy: { promotionPolicy?: unknown }): PromotionPolicy {
    const raw = (strategy.promotionPolicy || {}) as PromotionPolicy;
    return {
      minSampleSize: raw.minSampleSize ?? 30,
      minWinRate: raw.minWinRate ?? 0.52,
      maxDrawdown: raw.maxDrawdown ?? 0.2,
      minRoi: raw.minRoi ?? 0.01,
    };
  }

  async evaluateAndPromote(user: AuthUser, strategyId: string) {
    const strategy = await this.getStrategy(user, strategyId);
    const policy = this.getPromotionPolicy(strategy);
    const versions = await this.prisma.strategyVersion.findMany({
      where: { strategyId },
      orderBy: { version: 'desc' },
    });

    const scored = versions.map((version) => {
      const metrics = (version.metrics || {}) as Record<string, unknown>;
      const sampleSize = Number(metrics.sampleSize ?? metrics.trades ?? 0);
      const winRate = Number(metrics.winRate ?? 0);
      const maxDrawdown = Number(metrics.maxDrawdown ?? metrics.drawdown ?? 1);
      const roi = Number(metrics.roi ?? metrics.return ?? 0);
      const meets =
        sampleSize >= (policy.minSampleSize ?? 0) &&
        winRate >= (policy.minWinRate ?? 0) &&
        maxDrawdown <= (policy.maxDrawdown ?? 1) &&
        roi >= (policy.minRoi ?? -1);
      const score =
        winRate * 100 +
        roi * 100 -
        maxDrawdown * 100 +
        Math.min(sampleSize, 200) / 10;

      return {
        version,
        metrics: { sampleSize, winRate, maxDrawdown, roi },
        meets,
        score,
      };
    });

    const eligible = scored.filter((s) => s.meets).sort((a, b) => b.score - a.score);
    if (eligible.length === 0) {
      return {
        promoted: false,
        reason: 'No versions meet promotion policy',
        policy,
        evaluated: scored.map((s) => ({
          versionId: s.version.id,
          version: s.version.version,
          meets: s.meets,
          score: s.score,
          metrics: s.metrics,
        })),
      };
    }

    const target = eligible[0].version;
    await this.promoteVersion(user, strategyId, target.id);

    await this.auditService.logEvent({
      organizationId: strategy.organizationId,

      action: 'strategy.version.auto_promoted',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'strategy_version',
      resourceId: target.id,
      metadata: { strategyId, version: target.version, policy },
    });

    return {
      promoted: true,
      version: target.version,
      versionId: target.id,
      policy,
    };
  }

  async createBacktestRun(
    user: AuthUser,
    strategyId: string,
    versionId: string,
    dto: CreateBacktestRunDto,
  ) {
    const strategy = await this.getStrategy(user, strategyId);
    const version = await this.prisma.strategyVersion.findFirst({
      where: { id: versionId, strategyId },
    });
    if (!version) {
      throw new NotFoundException('Strategy version not found');
    }

    const backtest = await this.prisma.backtestRun.create({
      data: {
        strategyVersionId: version.id,
        status: dto.status ?? 'queued',
        summary: dto.summary,
        metrics: (dto.metrics ?? {}) as Prisma.InputJsonValue,
      },
    });

    await this.auditService.logEvent({
      organizationId: strategy.organizationId,

      action: 'strategy.backtest.created',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'backtest_run',
      resourceId: backtest.id,
      metadata: { strategyId, versionId },
    });

    return backtest;
  }

  async createSimulationRun(
    user: AuthUser,
    strategyId: string,
    versionId: string,
    dto: CreateSimulationRunDto,
  ) {
    const strategy = await this.getStrategy(user, strategyId);
    const version = await this.prisma.strategyVersion.findFirst({
      where: { id: versionId, strategyId },
    });
    if (!version) {
      throw new NotFoundException('Strategy version not found');
    }

    const simulation = await this.prisma.simulationRun.create({
      data: {
        strategyVersionId: version.id,
        status: dto.status ?? 'queued',
        summary: dto.summary,
        metrics: (dto.metrics ?? {}) as Prisma.InputJsonValue,
      },
    });

    await this.auditService.logEvent({
      organizationId: strategy.organizationId,

      action: 'strategy.simulation.created',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'simulation_run',
      resourceId: simulation.id,
      metadata: { strategyId, versionId },
    });

    return simulation;
  }

  async triggerBacktest(
    user: AuthUser,
    strategyId: string,
    versionId: string,
    runConfig?: Record<string, unknown>,
  ) {
    const strategy = await this.getStrategy(user, strategyId);
    const version = await this.prisma.strategyVersion.findFirst({
      where: { id: versionId, strategyId },
    });
    if (!version) {
      throw new NotFoundException('Strategy version not found');
    }

    // Merge version config with run-time overrides
    const versionConfig = (version.config ?? {}) as Record<string, unknown>;
    const mergedConfig = { ...versionConfig, ...(runConfig ?? {}) };

    // Create the backtest run
    const backtestRun = await this.prisma.backtestRun.create({
      data: {
        strategyVersionId: version.id,
        status: 'queued',
        config: mergedConfig as Prisma.InputJsonValue,
        progress: 0,
      },
    });

    // Enqueue the BullMQ job
    await backtestQueue.add('run-backtest', {
      backtestId: backtestRun.id,
    });

    await this.auditService.logEvent({
      organizationId: strategy.organizationId,

      action: 'strategy.backtest.triggered',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'backtest_run',
      resourceId: backtestRun.id,
      metadata: { strategyId, versionId, config: mergedConfig },
    });

    return backtestRun;
  }

  async getBacktestRun(
    user: AuthUser,
    strategyId: string,
    versionId: string,
    backtestId: string,
  ) {
    await this.getStrategy(user, strategyId);
    const backtest = await this.prisma.backtestRun.findFirst({
      where: {
        id: backtestId,
        strategyVersionId: versionId,
        strategyVersion: { strategyId },
      },
    });
    if (!backtest) {
      throw new NotFoundException('Backtest run not found');
    }
    return backtest;
  }

  /**
   * Run backtest synchronously (for smaller datasets or testing).
   * Skips the queue and runs the engine directly.
   */
  async runBacktestSync(
    user: AuthUser,
    strategyId: string,
    versionId: string,
    runConfig?: Record<string, unknown>,
  ) {
    const backtestRun = await this.triggerBacktest(
      user,
      strategyId,
      versionId,
      runConfig,
    );

    // Run synchronously instead of via queue
    await this.backtestEngine.runBacktest(backtestRun.id);

    // Return the updated run
    return this.prisma.backtestRun.findUnique({
      where: { id: backtestRun.id },
    });
  }

  async createPortfolio(user: AuthUser, dto: CreatePortfolioDto) {
    await this.requireMembership(user.id, dto.organizationId);

    const sanitizedName = this.inputSanitizer.sanitize(dto.name, 'name');
    const sanitizedDescription = dto.description
      ? this.inputSanitizer.sanitize(dto.description, 'description')
      : undefined;

    const portfolio = await this.prisma.strategyPortfolio.create({
      data: {
        organizationId: dto.organizationId,
        name: sanitizedName,
        description: sanitizedDescription,
        lane: dto.lane,
        createdById: user.id,
      },
    });

    await this.auditService.logEvent({
      organizationId: dto.organizationId,

      action: 'portfolio.created',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'strategy_portfolio',
      resourceId: portfolio.id,
      metadata: { name: portfolio.name, lane: portfolio.lane },
    });

    return portfolio;
  }

  async listPortfolios(user: AuthUser, organizationId: string) {
    if (!organizationId) {
      throw new BadRequestException('organizationId is required');
    }
    await this.requireMembership(user.id, organizationId);
    return this.prisma.strategyPortfolio.findMany({
      where: { organizationId },
      orderBy: { updatedAt: 'desc' },
      include: {
        items: {
          include: {
            strategyVersion: {
              include: { strategy: true },
            },
          },
        },
      },
    });
  }

  async getPortfolio(user: AuthUser, id: string) {
    const portfolio = await this.prisma.strategyPortfolio.findFirst({
      where: { id, organization: { members: { some: { userId: user.id } } } },
      include: {
        items: {
          include: {
            strategyVersion: {
              include: { strategy: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!portfolio) {
      throw new NotFoundException('Portfolio not found');
    }
    return portfolio;
  }

  async addPortfolioItem(
    user: AuthUser,
    portfolioId: string,
    dto: UpdatePortfolioItemDto,
  ) {
    if (!dto.strategyVersionId) {
      throw new BadRequestException('strategyVersionId is required');
    }
    const portfolio = await this.getPortfolio(user, portfolioId);
    const version = await this.prisma.strategyVersion.findFirst({
      where: { id: dto.strategyVersionId },
      include: { strategy: true },
    });
    if (!version) {
      throw new NotFoundException('Strategy version not found');
    }
    if (version.strategy.organizationId !== portfolio.organizationId) {
      throw new ForbiddenException('Strategy is not in this organization');
    }
    if (version.strategy.lane !== portfolio.lane) {
      throw new BadRequestException('Strategy lane does not match portfolio lane');
    }

    const item = await this.prisma.strategyPortfolioItem.upsert({
      where: {
        portfolioId_strategyVersionId: {
          portfolioId,
          strategyVersionId: version.id,
        },
      },
      update: {
        weight: dto.weight ?? 1,
        rules: (dto.rules ?? {}) as Prisma.InputJsonValue,
        isActive: dto.isActive ?? true,
      },
      create: {
        portfolioId,
        strategyVersionId: version.id,
        weight: dto.weight ?? 1,
        rules: (dto.rules ?? {}) as Prisma.InputJsonValue,
        isActive: dto.isActive ?? true,
      },
    });

    await this.auditService.logEvent({
      organizationId: portfolio.organizationId,

      action: 'portfolio.item.added',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'strategy_portfolio_item',
      resourceId: item.id,
      metadata: { portfolioId, strategyVersionId: version.id },
    });

    return item;
  }

  async updatePortfolioItem(
    user: AuthUser,
    portfolioId: string,
    itemId: string,
    dto: UpdatePortfolioItemDto,
  ) {
    await this.getPortfolio(user, portfolioId);
    const item = await this.prisma.strategyPortfolioItem.findFirst({
      where: { id: itemId, portfolioId },
    });
    if (!item) {
      throw new NotFoundException('Portfolio item not found');
    }

    const updated = await this.prisma.strategyPortfolioItem.update({
      where: { id: itemId },
      data: {
        weight: dto.weight ?? item.weight,
        rules: (dto.rules ?? item.rules ?? {}) as Prisma.InputJsonValue,
        isActive: dto.isActive ?? item.isActive,
      },
    });

    return updated;
  }

  async removePortfolioItem(
    user: AuthUser,
    portfolioId: string,
    itemId: string,
  ) {
    await this.getPortfolio(user, portfolioId);
    const result = await this.prisma.strategyPortfolioItem.deleteMany({
      where: { id: itemId, portfolioId },
    });
    if (result.count === 0) {
      throw new NotFoundException('Portfolio item not found');
    }
    return { deleted: true };
  }

  private normalizeDeploymentMode(mode?: string): StrategyDeploymentMode {
    const normalized = mode?.toLowerCase().trim() || 'paper';
    if (!['paper', 'live'].includes(normalized)) {
      throw new BadRequestException('Deployment mode must be "paper" or "live"');
    }
    return normalized as StrategyDeploymentMode;
  }

  async createDeploymentForStrategyVersion(
    user: AuthUser,
    versionId: string,
    dto: CreateDeploymentDto,
  ) {
    const version = await this.prisma.strategyVersion.findFirst({
      where: { id: versionId, strategy: { organization: { members: { some: { userId: user.id } } } } },
      include: { strategy: true },
    });
    if (!version) {
      throw new NotFoundException('Strategy version not found');
    }

    const deployment = await this.prisma.strategyDeployment.create({
      data: {
        strategyVersionId: version.id,
        mode: this.normalizeDeploymentMode(dto.mode),
        status: 'running',
        config: (dto.config ?? {}) as Prisma.InputJsonValue,
      },
    });

    await this.auditService.logEvent({
      organizationId: version.strategy.organizationId,

      action: 'deployment.created',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'strategy_deployment',
      resourceId: deployment.id,
      metadata: { strategyVersionId: version.id, mode: deployment.mode },
    });

    // Start engine based on lane + mode
    const lane = version.strategy.lane;
    let startFailed = false;
    const markFailed = async (error: unknown) => {
      startFailed = true;
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Failed to start ${lane} ${deployment.mode} engine: ${message}`);
      await this.prisma.strategyDeployment.update({
        where: { id: deployment.id },
        data: { status: 'failed', stoppedAt: new Date() },
      });
      await this.auditService.logEvent({
        organizationId: version.strategy.organizationId,
  
        action: 'deployment.failed',
        actorId: user.id,
        actorType: ActorType.user,
        resourceType: 'strategy_deployment',
        resourceId: deployment.id,
        metadata: { strategyVersionId: version.id, mode: deployment.mode, error: message },
      });
    };
    if (lane === 'sports') {
      if (deployment.mode === 'paper') {
        try {
          await this.paperBettingService.startEngine(deployment.id);
        } catch (error) {
          await markFailed(error);
        }
      } else if (deployment.mode === 'live') {
        try {
          await this.liveBettingService.startEngine(deployment.id);
        } catch (error) {
          await markFailed(error);
        }
      }
    } else {
      if (deployment.mode === 'paper') {
        try {
          await this.paperTradingService.startEngine(deployment.id);
        } catch (error) {
          await markFailed(error);
        }
      } else if (deployment.mode === 'live') {
        try {
          await this.liveTradingService.startEngine(deployment.id);
        } catch (error) {
          await markFailed(error);
        }
      }
    }

    if (startFailed) {
      return this.prisma.strategyDeployment.findUniqueOrThrow({
        where: { id: deployment.id },
      });
    }

    return deployment;
  }

  async createDeploymentForPortfolio(
    user: AuthUser,
    portfolioId: string,
    dto: CreateDeploymentDto,
  ) {
    const portfolio = await this.getPortfolio(user, portfolioId);
    const deployment = await this.prisma.strategyDeployment.create({
      data: {
        portfolioId: portfolio.id,
        mode: this.normalizeDeploymentMode(dto.mode),
        status: 'running',
        config: (dto.config ?? {}) as Prisma.InputJsonValue,
      },
    });

    await this.auditService.logEvent({
      organizationId: portfolio.organizationId,

      action: 'deployment.created',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'strategy_deployment',
      resourceId: deployment.id,
      metadata: { portfolioId: portfolio.id, mode: deployment.mode },
    });

    return deployment;
  }

  async getDeployment(user: AuthUser, deploymentId: string) {
    const deployment = await this.prisma.strategyDeployment.findFirst({
      where: {
        id: deploymentId,
        OR: [
          { portfolio: { organization: { members: { some: { userId: user.id } } } } },
          { strategyVersion: { strategy: { organization: { members: { some: { userId: user.id } } } } } },
        ],
      },
      include: {
        portfolio: true,
        strategyVersion: { include: { strategy: true } },
      },
    });
    if (!deployment) {
      throw new NotFoundException('Deployment not found');
    }
    return deployment;
  }

  async listDeploymentsForStrategy(user: AuthUser, strategyId: string) {
    await this.getStrategy(user, strategyId);
    return this.prisma.strategyDeployment.findMany({
      where: { strategyVersion: { strategyId } },
      orderBy: { createdAt: 'desc' },
      include: {
        strategyVersion: { include: { strategy: true } },
      },
    });
  }

  async listDeploymentsForPortfolio(user: AuthUser, portfolioId: string) {
    await this.getPortfolio(user, portfolioId);
    return this.prisma.strategyDeployment.findMany({
      where: { portfolioId },
      orderBy: { createdAt: 'desc' },
      include: {
        portfolio: true,
      },
    });
  }

  async updateDeploymentStatus(
    user: AuthUser,
    deploymentId: string,
    status: 'running' | 'paused' | 'stopped',
  ) {
    const deployment = await this.getDeployment(user, deploymentId);
    const data: Prisma.StrategyDeploymentUpdateInput = {
      status,
    };
    if (status === 'stopped') {
      data.stoppedAt = new Date();
    }
    if (status === 'running') {
      data.stoppedAt = null;
    }
    const updated = await this.prisma.strategyDeployment.update({
      where: { id: deploymentId },
      data,
    });

    // Hook into engine lifecycle based on lane + mode
    const isSports = deployment.strategyVersion?.strategy?.lane === 'sports';
    if (isSports) {
      if (deployment.mode === 'paper') {
        try {
          if (status === 'paused') {
            await this.paperBettingService.pauseEngine(deploymentId);
          } else if (status === 'running') {
            await this.paperBettingService.resumeEngine(deploymentId);
          } else if (status === 'stopped') {
            await this.paperBettingService.stopEngine(deploymentId);
          }
        } catch (error) {
          console.error(`Paper betting lifecycle error: ${error}`);
        }
      } else if (deployment.mode === 'live') {
        try {
          if (status === 'paused') {
            await this.liveBettingService.pauseEngine(deploymentId);
          } else if (status === 'running') {
            await this.liveBettingService.resumeEngine(deploymentId);
          } else if (status === 'stopped') {
            await this.liveBettingService.stopEngine(deploymentId);
          }
        } catch (error) {
          console.error(`Live betting lifecycle error: ${error}`);
        }
      }
    } else {
      if (deployment.mode === 'paper') {
        try {
          if (status === 'paused') {
            await this.paperTradingService.pauseEngine(deploymentId);
          } else if (status === 'running') {
            await this.paperTradingService.resumeEngine(deploymentId);
          } else if (status === 'stopped') {
            await this.paperTradingService.stopEngine(deploymentId);
          }
        } catch (error) {
          console.error(`Paper trading lifecycle error: ${error}`);
        }
      } else if (deployment.mode === 'live') {
        try {
          if (status === 'paused') {
            await this.liveTradingService.pauseEngine(deploymentId);
          } else if (status === 'running') {
            await this.liveTradingService.resumeEngine(deploymentId);
          } else if (status === 'stopped') {
            await this.liveTradingService.stopEngine(deploymentId);
          }
        } catch (error) {
          console.error(`Live trading lifecycle error: ${error}`);
        }
      }
    }

    return updated;
  }

  async updateDeploymentHeartbeat(user: AuthUser, deploymentId: string) {
    await this.getDeployment(user, deploymentId);
    return this.prisma.strategyDeployment.update({
      where: { id: deploymentId },
      data: { lastHeartbeat: new Date() },
    });
  }
}
