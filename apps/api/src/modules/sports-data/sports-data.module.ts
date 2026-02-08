import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { SportsBacktestController } from './sports-backtest.controller';
import { SportsDataService } from './sports-data.service';
import { TheOddsApiProvider } from './providers/the-odds-api.provider';
import { EloModelService } from './models/elo-model.service';
import { PoissonModelService } from './models/poisson-model.service';
import { ValueFinderService } from './models/value-finder.service';
import { CompositeModelService } from './models/composite-model.service';
import { MarketModelService } from './models/market-model.service';
import { TeamStatsService } from './team-stats.service';
import { OddsTrackerService } from './odds-tracker.service';
import { SportsBacktestService } from './sports-backtest.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [SportsBacktestController],
  providers: [
    SportsDataService,
    TheOddsApiProvider,
    EloModelService,
    PoissonModelService,
    ValueFinderService,
    CompositeModelService,
    MarketModelService,
    TeamStatsService,
    OddsTrackerService,
    SportsBacktestService,
  ],
  exports: [
    SportsDataService,
    EloModelService,
    PoissonModelService,
    ValueFinderService,
    CompositeModelService,
    MarketModelService,
    TeamStatsService,
    OddsTrackerService,
    SportsBacktestService,
  ],
})
export class SportsDataModule {}
