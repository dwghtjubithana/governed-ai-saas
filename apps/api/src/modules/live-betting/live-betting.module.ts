import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { SportsDataModule } from '../sports-data/sports-data.module';
import { AlertsModule } from '../alerts/alerts.module';
import { LiveBettingController } from './live-betting.controller';
import { BookmakersInfoController } from './bookmakers-info.controller';
import { LiveBettingService } from './live-betting.service';
import { LiveBettingEngineService } from './live-betting-engine.service';
import { BookmakerFactoryService } from './bookmaker-factory.service';
import { BettingRiskControlsService } from './betting-risk-controls.service';

@Module({
  imports: [PrismaModule, AuthModule, SportsDataModule, AlertsModule],
  controllers: [LiveBettingController, BookmakersInfoController],
  providers: [
    LiveBettingService,
    LiveBettingEngineService,
    BookmakerFactoryService,
    BettingRiskControlsService,
  ],
  exports: [LiveBettingService],
})
export class LiveBettingModule implements OnModuleInit {
  private readonly logger = new Logger(LiveBettingModule.name);

  constructor(private readonly liveBettingService: LiveBettingService) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.liveBettingService.resumeAllActive();
    } catch (error) {
      this.logger.error(`Failed to resume active live betting deployments: ${error}`);
    }
  }
}
