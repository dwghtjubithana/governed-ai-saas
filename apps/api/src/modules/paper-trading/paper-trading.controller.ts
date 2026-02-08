import {
  Controller,
  Get,
  Headers,
  Param,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { PaperTradingService } from './paper-trading.service';

@ApiTags('paper-trading')
@ApiBearerAuth()
@Controller('api/v1/deployments/:deploymentId/paper')
export class PaperTradingController {
  constructor(
    private readonly paperTradingService: PaperTradingService,
    private readonly authService: AuthService,
  ) {}

  @Get('account')
  @ApiOperation({ summary: 'Get paper account summary' })
  async getAccount(
    @Headers('authorization') authHeader: string,
    @Param('deploymentId') deploymentId: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.paperTradingService.getAccountSummary(deploymentId);
  }

  @Get('positions')
  @ApiOperation({ summary: 'List paper positions' })
  async getPositions(
    @Headers('authorization') authHeader: string,
    @Param('deploymentId') deploymentId: string,
    @Query('status') status?: 'open' | 'closed',
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.paperTradingService.getPositions(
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
    return this.paperTradingService.getEquityCurve(
      deploymentId,
      limit ? Number(limit) : undefined,
    );
  }
}
