import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { StrategiesService } from './strategies.service';
import { CreateStrategyDto } from './dto/create-strategy.dto';
import { CreateStrategyVersionDto } from './dto/create-strategy-version.dto';
import { CloneStrategyVersionDto } from './dto/clone-strategy-version.dto';
import { CreateBacktestRunDto } from './dto/create-backtest-run.dto';
import { CreateSimulationRunDto } from './dto/create-simulation-run.dto';
import { UpdatePromotionPolicyDto } from './dto/update-promotion-policy.dto';

@ApiTags('strategies')
@ApiBearerAuth()
@Controller('api/v1/strategies')
export class StrategiesController {
  constructor(
    private readonly strategiesService: StrategiesService,
    private readonly authService: AuthService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a strategy with an initial version' })
  async create(
    @Headers('authorization') authHeader: string,
    @Body() dto: CreateStrategyDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.createStrategy(user, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List strategies for an organization' })
  async list(
    @Headers('authorization') authHeader: string,
    @Query('organizationId') organizationId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.listStrategies(user, organizationId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a strategy with all versions' })
  async get(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.getStrategy(user, id);
  }

  @Get(':id/versions')
  @ApiOperation({ summary: 'List strategy versions' })
  async listVersions(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.listVersions(user, id);
  }

  @Post(':id/versions')
  @ApiOperation({ summary: 'Create a new strategy version' })
  async createVersion(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Body() dto: CreateStrategyVersionDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.createVersion(user, id, dto);
  }

  @Post(':id/versions/:versionId/clone')
  @ApiOperation({ summary: 'Clone a strategy version into a new variant' })
  async cloneVersion(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: CloneStrategyVersionDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.cloneVersion(user, id, versionId, dto);
  }

  @Post(':id/versions/:versionId/promote')
  @ApiOperation({ summary: 'Promote a strategy version to active' })
  async promoteVersion(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.promoteVersion(user, id, versionId);
  }

  @Post(':id/versions/:versionId/rollback')
  @ApiOperation({ summary: 'Rollback to a previous strategy version' })
  async rollbackVersion(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.rollbackToVersion(user, id, versionId);
  }

  @Post(':id/promotion-policy')
  @ApiOperation({ summary: 'Update promotion policy for a strategy' })
  async updatePromotionPolicy(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Body() dto: UpdatePromotionPolicyDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.updatePromotionPolicy(user, id, dto);
  }

  @Post(':id/evaluate')
  @ApiOperation({ summary: 'Evaluate strategy versions and auto-promote best' })
  async evaluateStrategy(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.evaluateAndPromote(user, id);
  }

  @Get(':id/deployments')
  @ApiOperation({ summary: 'List deployments for a strategy' })
  async listDeployments(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.listDeploymentsForStrategy(user, id);
  }

  @Post(':id/versions/:versionId/backtests')
  @ApiOperation({ summary: 'Create a backtest run for a strategy version' })
  async createBacktest(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: CreateBacktestRunDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.createBacktestRun(user, id, versionId, dto);
  }

  @Post(':id/versions/:versionId/simulations')
  @ApiOperation({ summary: 'Create a simulation run for a strategy version' })
  async createSimulation(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() dto: CreateSimulationRunDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.createSimulationRun(user, id, versionId, dto);
  }

  @Post(':id/versions/:versionId/backtests/run')
  @ApiOperation({ summary: 'Trigger a real backtest execution for a strategy version' })
  async triggerBacktest(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() body: { config?: Record<string, unknown>; sync?: boolean },
  ) {
    const user = await this.authService.authenticate(authHeader);
    if (body?.sync) {
      return this.strategiesService.runBacktestSync(user, id, versionId, body.config);
    }
    return this.strategiesService.triggerBacktest(user, id, versionId, body?.config);
  }

  @Get(':id/versions/:versionId/backtests/:backtestId')
  @ApiOperation({ summary: 'Get a single backtest run (for polling progress)' })
  async getBacktestRun(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Param('backtestId') backtestId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.getBacktestRun(user, id, versionId, backtestId);
  }
}
