import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { AgentsModule } from '../agents/agents.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ResearchService } from './research.service';

@Module({
  imports: [PrismaModule, AgentsModule, NotificationsModule],
  providers: [ResearchService],
  exports: [ResearchService],
})
export class ResearchModule {}
