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
import { LiveTradingService } from './live-trading.service';
import type { ConnectorCredentials } from './live-trading.types';

@ApiTags('live-trading')
@ApiBearerAuth()
@Controller('api/v1/deployments/:deploymentId/live')
export class LiveTradingController {
  constructor(
    private readonly liveTradingService: LiveTradingService,
    private readonly authService: AuthService,
  ) {}

  @Get('account')
  @ApiOperation({ summary: 'Get live account summary with risk metrics' })
  async getAccount(
    @Headers('authorization') authHeader: string,
    @Param('deploymentId') deploymentId: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.liveTradingService.getAccountSummary(deploymentId);
  }

  @Get('positions')
  @ApiOperation({ summary: 'List live positions' })
  async getPositions(
    @Headers('authorization') authHeader: string,
    @Param('deploymentId') deploymentId: string,
    @Query('status') status?: 'open' | 'closed',
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.liveTradingService.getPositions(
      deploymentId,
      status,
      limit ? Number(limit) : undefined,
      offset ? Number(offset) : undefined,
    );
  }

  @Get('equity-curve')
  @ApiOperation({ summary: 'Get equity curve data points' })
  async getEquityCurve(
    @Headers('authorization') authHeader: string,
    @Param('deploymentId') deploymentId: string,
    @Query('limit') limit?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.liveTradingService.getEquityCurve(
      deploymentId,
      limit ? Number(limit) : undefined,
    );
  }

  @Post('test-connection')
  @ApiOperation({ summary: 'Test connector connection' })
  async testConnection(
    @Headers('authorization') authHeader: string,
    @Param('deploymentId') _deploymentId: string,
    @Body() credentials: ConnectorCredentials,
  ) {
    await this.authService.authenticate(authHeader);
    return this.liveTradingService.testConnection(credentials);
  }
}
