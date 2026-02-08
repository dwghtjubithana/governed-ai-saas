import { Controller, Get, Param, Query, Headers, UnauthorizedException } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { AnalyticsService } from './analytics.service';
import { ComparisonService } from './comparison.service';
import { BettingAnalyticsService } from './betting-analytics.service';
import { PortfolioAnalyticsService } from './portfolio-analytics.service';

@Controller('api/v1/analytics')
export class AnalyticsController {
  constructor(
    private readonly authService: AuthService,
    private readonly analyticsService: AnalyticsService,
    private readonly comparisonService: ComparisonService,
    private readonly bettingAnalyticsService: BettingAnalyticsService,
    private readonly portfolioAnalyticsService: PortfolioAnalyticsService,
  ) {}

  @Get('deployments/:id/performance')
  async getPerformance(
    @Param('id') deploymentId: string,
    @Headers('authorization') authHeader?: string,
  ) {
    await this.authService.authenticate(authHeader);
    const summary = await this.analyticsService.getPerformanceSummary(deploymentId);
    if (!summary) return { error: 'Deployment not found' };
    return summary;
  }

  @Get('deployments/:id/drawdowns')
  async getDrawdowns(
    @Param('id') deploymentId: string,
    @Headers('authorization') authHeader?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.analyticsService.getDrawdownAnalysis(deploymentId);
  }

  @Get('deployments/:id/time-analysis')
  async getTimeAnalysis(
    @Param('id') deploymentId: string,
    @Headers('authorization') authHeader?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.analyticsService.getTimeAnalysis(deploymentId);
  }

  @Get('deployments/:id/risk')
  async getRiskMetrics(
    @Param('id') deploymentId: string,
    @Headers('authorization') authHeader?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.analyticsService.getRiskMetrics(deploymentId);
  }

  @Get('deployments/:id/betting/leagues')
  async getBettingLeagueROI(
    @Param('id') deploymentId: string,
    @Headers('authorization') authHeader?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.bettingAnalyticsService.getROIByLeague(deploymentId);
  }

  @Get('deployments/:id/betting/odds-ranges')
  async getBettingOddsROI(
    @Param('id') deploymentId: string,
    @Headers('authorization') authHeader?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.bettingAnalyticsService.getROIByOddsRange(deploymentId);
  }

  @Get('deployments/:id/betting/model-accuracy')
  async getModelAccuracy(
    @Param('id') deploymentId: string,
    @Headers('authorization') authHeader?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.bettingAnalyticsService.getModelAccuracy(deploymentId);
  }

  @Get('strategies/:id/compare-versions')
  async compareVersions(
    @Param('id') strategyId: string,
    @Query('metric') metric: string,
    @Headers('authorization') authHeader?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.comparisonService.rankVersions(strategyId, metric || 'sharpeRatio');
  }

  @Get('versions/:id/hints')
  async getOptimizationHints(
    @Param('id') versionId: string,
    @Headers('authorization') authHeader?: string,
  ) {
    await this.authService.authenticate(authHeader);
    const version = await this.comparisonService.compareVersions([versionId]);
    if (version.length === 0) return [];
    return this.comparisonService.getOptimizationHints(version[0].metrics);
  }

  // ─── Portfolio Analytics ────────────────────────────────────────────

  @Get('portfolios/:id/performance')
  async getPortfolioPerformance(
    @Param('id') portfolioId: string,
    @Headers('authorization') authHeader?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.portfolioAnalyticsService.getPortfolioPerformance(portfolioId);
  }

  @Get('portfolios/:id/correlations')
  async getPortfolioCorrelations(
    @Param('id') portfolioId: string,
    @Headers('authorization') authHeader?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.portfolioAnalyticsService.getStrategyCorrelations(portfolioId);
  }

  @Get('portfolios/:id/weights')
  async getPortfolioWeights(
    @Param('id') portfolioId: string,
    @Headers('authorization') authHeader?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.portfolioAnalyticsService.getWeightOptimization(portfolioId);
  }

  @Get('portfolios/:id/drawdown')
  async getPortfolioDrawdown(
    @Param('id') portfolioId: string,
    @Headers('authorization') authHeader?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.portfolioAnalyticsService.getPortfolioDrawdown(portfolioId);
  }
}
