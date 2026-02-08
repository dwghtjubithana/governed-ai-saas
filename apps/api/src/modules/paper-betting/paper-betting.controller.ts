import {
  Controller,
  Get,
  Headers,
  Param,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { PaperBettingService } from './paper-betting.service';

@ApiTags('paper-betting')
@ApiBearerAuth()
@Controller('api/v1/deployments/:deploymentId/paper-betting')
export class PaperBettingController {
  constructor(
    private readonly paperBettingService: PaperBettingService,
    private readonly authService: AuthService,
  ) {}

  @Get('account')
  @ApiOperation({ summary: 'Get paper betting account summary' })
  async getAccount(
    @Headers('authorization') authHeader: string,
    @Param('deploymentId') deploymentId: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.paperBettingService.getAccountSummary(deploymentId);
  }

  @Get('bets')
  @ApiOperation({ summary: 'List paper bets' })
  async getBets(
    @Headers('authorization') authHeader: string,
    @Param('deploymentId') deploymentId: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.paperBettingService.getBets(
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
    return this.paperBettingService.getBankrollCurve(
      deploymentId,
      limit ? Number(limit) : undefined,
    );
  }
}
