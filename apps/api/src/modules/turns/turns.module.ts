import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { TurnsController } from './turns.controller';
import { TurnsService } from './turns.service';

@Module({
  imports: [AuthModule, AuditModule, NotificationsModule],
  controllers: [TurnsController],
  providers: [TurnsService],
})
export class TurnsModule {}
