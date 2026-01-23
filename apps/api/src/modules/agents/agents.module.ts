import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ProjectsModule } from '../projects/projects.module';
import { PrismaModule } from '../../prisma/prisma.module';
import { AgentRegistryService } from './agent-registry.service';
import { AgentsController } from './agents.controller';
import { AgentsService } from './agents.service';
import { SupervisorService } from './supervisor.service';
import { AgentExecutorService } from './agent-executor.service';
import { CrossVerificationService } from './cross-verification.service';
import { RateLimitManagerService } from './rate-limit-manager.service';
import { ProviderKeyService } from './provider-key.service';
import { LoadBalancerService } from './load-balancer.service';
import { AnthropicProvider } from './providers/anthropic.provider';
import { OpenAiProvider } from './providers/openai.provider';
import { GeminiProvider } from './providers/gemini.provider';

@Module({
  imports: [AuthModule, ProjectsModule, PrismaModule],
  controllers: [AgentsController],
  providers: [
    AgentRegistryService,
    AgentsService,
    SupervisorService,
    AgentExecutorService,
    CrossVerificationService,
    RateLimitManagerService,
    ProviderKeyService,
    LoadBalancerService,
    AnthropicProvider,
    OpenAiProvider,
    GeminiProvider,
  ],
  exports: [
    AgentsService,
    AgentRegistryService,
    SupervisorService,
    AgentExecutorService,
    CrossVerificationService,
    RateLimitManagerService,
    ProviderKeyService,
    LoadBalancerService,
  ],
})
export class AgentsModule {}
