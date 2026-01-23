import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../audit/audit.module';
import { ProjectsModule } from '../projects/projects.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ApprovalsController } from './approvals.controller';
import { ApprovalsService } from './approvals.service';
import { ProposalsController } from './proposals.controller';
import { ProposalsService } from './proposals.service';

@Module({
  imports: [AuthModule, AuditModule, ProjectsModule, NotificationsModule],
  controllers: [ApprovalsController, ProposalsController],
  providers: [ApprovalsService, ProposalsService],
  exports: [ApprovalsService, ProposalsService],
})
export class GovernanceModule {}
