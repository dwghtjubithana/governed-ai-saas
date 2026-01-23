import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../audit/audit.module';
import { ProjectsModule } from '../projects/projects.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ValidationController } from './validation.controller';
import { ValidationService } from './validation.service';
import { GroundingAnalyzerService } from './grounding-analyzer.service';

@Module({
  imports: [AuthModule, AuditModule, ProjectsModule, NotificationsModule],
  controllers: [ValidationController],
  providers: [ValidationService, GroundingAnalyzerService],
  exports: [ValidationService, GroundingAnalyzerService],
})
export class ValidationModule {}
