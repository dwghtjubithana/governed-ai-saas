import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module';
import { ClassifierModule } from '../classifier/classifier.module';
import { ClarificationService } from './clarification.service';

@Module({
  imports: [AgentsModule, ClassifierModule],
  providers: [ClarificationService],
  exports: [ClarificationService],
})
export class ClarificationModule {}
