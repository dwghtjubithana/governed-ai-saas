import {
  Controller,
  Get,
  Post,
  Body,
  Headers,
  Param,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { LiveBettingService } from './live-betting.service';
import type { BookmakerCredentials } from './live-betting.types';

@ApiTags('live-betting')
@ApiBearerAuth()
@Controller('api/v1/deployments/:deploymentId/live-betting')
export class LiveBettingController {
  constructor(
    private readonly liveBettingService: LiveBettingService,
    private readonly authService: AuthService,
  ) {}

  @Get('account')
  @ApiOperation({ summary: 'Get live betting account with risk metrics' })
  async getAccount(
    @Headers('authorization') authHeader: string,
    @Param('deploymentId') deploymentId: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.liveBettingService.getAccountSummary(deploymentId);
  }

  @Get('bets')
  @ApiOperation({ summary: 'List live bets' })
  async getBets(
    @Headers('authorization') authHeader: string,
    @Param('deploymentId') deploymentId: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.liveBettingService.getBets(
      deploymentId,
      status,
      limit ? Number(limit) : undefined,
      offset ? Number(offset) : undefined,
    );
  }

  @Get('bankroll-curve')
  @ApiOperation({ summary: 'Get bankroll curve data points' })
  async getBankrollCurve(
    @Headers('authorization') authHeader: string,
    @Param('deploymentId') deploymentId: string,
    @Query('limit') limit?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.liveBettingService.getBankrollCurve(
      deploymentId,
      limit ? Number(limit) : undefined,
    );
  }

  @Post('test-connection')
  @ApiOperation({ summary: 'Test bookmaker connection' })
  async testConnection(
    @Headers('authorization') authHeader: string,
    @Param('deploymentId') _deploymentId: string,
    @Body() credentials: BookmakerCredentials,
  ) {
    await this.authService.authenticate(authHeader);
    return this.liveBettingService.testConnection(credentials);
  }
}
