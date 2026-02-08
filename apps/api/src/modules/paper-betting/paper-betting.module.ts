import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { SportsDataModule } from '../sports-data/sports-data.module';
import { AlertsModule } from '../alerts/alerts.module';
import { PaperBettingController } from './paper-betting.controller';
import { PaperBettingService } from './paper-betting.service';
import { PaperBettingEngineService } from './paper-betting-engine.service';

@Module({
  imports: [PrismaModule, AuthModule, SportsDataModule, AlertsModule],
  controllers: [PaperBettingController],
  providers: [PaperBettingService, PaperBettingEngineService],
  exports: [PaperBettingService],
})
export class PaperBettingModule implements OnModuleInit {
  private readonly logger = new Logger(PaperBettingModule.name);

  constructor(private readonly paperBettingService: PaperBettingService) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.paperBettingService.resumeAllActive();
    } catch (error) {
      this.logger.error(`Failed to resume active paper betting deployments: ${error}`);
    }
  }
}
