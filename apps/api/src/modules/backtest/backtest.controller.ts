import { Body, Controller, Headers, Post } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { BacktestEngineService } from './backtest-engine.service';
import { WalkForwardService } from './walk-forward.service';
import { MarketDataService } from '../market-data/market-data.service';
import type { BacktestConfig } from './backtest.types';
import type { WalkForwardConfig } from './walk-forward.types';

@ApiTags('backtest')
@ApiBearerAuth()
@Controller('api/v1/backtest')
export class BacktestController {
  constructor(
    private readonly authService: AuthService,
    private readonly backtestEngine: BacktestEngineService,
    private readonly walkForwardService: WalkForwardService,
    private readonly marketData: MarketDataService,
  ) {}

  @Post('run')
  async runBacktest(
    @Headers('authorization') auth: string,
    @Body() body: { backtestId: string },
  ) {
    await this.authService.authenticate(auth);
    return this.backtestEngine.runBacktest(body.backtestId);
  }

  @Post('walk-forward')
  async runWalkForward(
    @Headers('authorization') auth: string,
    @Body() body: { config: BacktestConfig; walkConfig: WalkForwardConfig },
  ) {
    await this.authService.authenticate(auth);
    const candles = await this.marketData.getCandles(
      body.config.pair,
      body.config.timeframe,
      body.config.startDate ? new Date(body.config.startDate) : undefined,
      body.config.endDate ? new Date(body.config.endDate) : undefined,
    );
    return this.walkForwardService.runWalkForward(
      body.config,
      body.walkConfig,
      candles,
    );
  }
}
