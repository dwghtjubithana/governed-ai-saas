import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { SportsBacktestService } from './sports-backtest.service';
import type { SportsBacktestConfig } from './sports-backtest.service';

@ApiTags('sports-backtest')
@ApiBearerAuth()
@Controller('api/v1/sports-backtest')
export class SportsBacktestController {
  constructor(
    private readonly authService: AuthService,
    private readonly sportsBacktest: SportsBacktestService,
  ) {}

  @Post('run')
  async runSportsBacktest(
    @Headers('authorization') auth: string,
    @Body() body: SportsBacktestConfig,
  ) {
    await this.authService.authenticate(auth);
    return this.sportsBacktest.runSportsBacktest(body);
  }

  @Post('runs')
  async createSportsBacktestRun(
    @Headers('authorization') auth: string,
    @Body() body: { strategyVersionId: string; config: SportsBacktestConfig },
  ) {
    await this.authService.authenticate(auth);
    return this.sportsBacktest.runSportsBacktestRun(
      body.strategyVersionId,
      body.config,
    );
  }

  @Get('runs/:id')
  async getSportsBacktestRun(
    @Headers('authorization') auth: string,
    @Param('id') id: string,
  ) {
    await this.authService.authenticate(auth);
    return this.sportsBacktest.getSportsBacktestRun(id);
  }
}
