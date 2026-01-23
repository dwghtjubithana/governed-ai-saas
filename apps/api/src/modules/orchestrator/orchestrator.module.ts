import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { ClassifierModule } from '../classifier/classifier.module';
import { ClarificationModule } from '../clarification/clarification.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuditModule } from '../audit/audit.module';
import { DebateModule } from '../debate/debate.module';
import { ResearchModule } from '../research/research.module';
import { AgentsModule } from '../agents/agents.module';
import { FileGeneratorModule } from '../file-generator/file-generator.module';
import { ArtifactsModule } from '../artifacts/artifacts.module';
import { ReflectionModule } from '../reflection/reflection.module';
import { PreferencesModule } from '../preferences/preferences.module';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { UsageModule } from '../usage/usage.module';
import { ProjectsModule } from '../projects/projects.module';
import { OrchestratorController } from './orchestrator.controller';
import { OrchestratorService } from './orchestrator.service';
import { WorkflowOptimizerService } from './workflow-optimizer.service';
import { ChunkedExecutionService } from './chunked-execution.service';
import { QualityGateService } from './quality-gate.service';
import { HierarchicalDecompositionService } from './hierarchical-decomposition.service';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    ClassifierModule,
    ClarificationModule,
    NotificationsModule,
    AuditModule,
    DebateModule,
    ResearchModule,
    AgentsModule,
    FileGeneratorModule,
    ArtifactsModule,
    ReflectionModule,
    PreferencesModule,
    KnowledgeModule,
    UsageModule,
    ProjectsModule,
  ],
  controllers: [OrchestratorController],
  providers: [
    OrchestratorService,
    WorkflowOptimizerService,
    ChunkedExecutionService,
    QualityGateService,
    HierarchicalDecompositionService,
  ],
  exports: [
    OrchestratorService,
    WorkflowOptimizerService,
    ChunkedExecutionService,
    QualityGateService,
    HierarchicalDecompositionService,
  ],
})
export class OrchestratorModule {}
