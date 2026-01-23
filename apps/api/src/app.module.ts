import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { TurnsModule } from './modules/turns/turns.module';
import { AuditModule } from './modules/audit/audit.module';
import { UsageModule } from './modules/usage/usage.module';
import { HealthModule } from './modules/health/health.module';
import { AgentsModule } from './modules/agents/agents.module';
import { GovernanceModule } from './modules/governance/governance.module';
import { ArtifactsModule } from './modules/artifacts/artifacts.module';
import { ValidationModule } from './modules/validation/validation.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ClassifierModule } from './modules/classifier/classifier.module';
import { OrchestratorModule } from './modules/orchestrator/orchestrator.module';
import { DebateModule } from './modules/debate/debate.module';
import { ResearchModule } from './modules/research/research.module';
import { FileGeneratorModule } from './modules/file-generator/file-generator.module';
// Phase 7: Learning & Adaptation
import { PreferencesModule } from './modules/preferences/preferences.module';
import { FeedbackModule } from './modules/feedback/feedback.module';
import { KnowledgeModule } from './modules/knowledge/knowledge.module';
import { ReflectionModule } from './modules/reflection/reflection.module';
// Security
import { SecurityModule } from './common/security';
// Common
import { CommonModule } from './common/common.module';
// Admin
import { AdminModule } from './modules/admin/admin.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    CommonModule,
    SecurityModule,
    // Rate limiting: 100 requests per minute per IP (general)
    // Auth endpoints have stricter limits applied via decorators
    ThrottlerModule.forRoot([
      {
        name: 'short',
        ttl: 1000, // 1 second
        limit: 10, // 10 requests per second
      },
      {
        name: 'medium',
        ttl: 60000, // 1 minute
        limit: 100, // 100 requests per minute
      },
      {
        name: 'long',
        ttl: 3600000, // 1 hour
        limit: 1000, // 1000 requests per hour
      },
    ]),
    PrismaModule,
    AuthModule,
    OrganizationsModule,
    ProjectsModule,
    TurnsModule,
    AgentsModule,
    GovernanceModule,
    ArtifactsModule,
    ValidationModule,
    NotificationsModule,
    AuditModule,
    UsageModule,
    HealthModule,
    ClassifierModule,
    OrchestratorModule,
    DebateModule,
    ResearchModule,
    FileGeneratorModule,
    // Phase 7: Learning & Adaptation
    PreferencesModule,
    FeedbackModule,
    KnowledgeModule,
    ReflectionModule,
    // Admin
    AdminModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Apply rate limiting globally
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
