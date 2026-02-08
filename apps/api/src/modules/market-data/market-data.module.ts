import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { MarketDataService } from './market-data.service';

@Module({
  imports: [PrismaModule],
  providers: [MarketDataService],
  exports: [MarketDataService],
})
export class MarketDataModule {}
