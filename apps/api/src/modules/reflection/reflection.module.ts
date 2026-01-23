import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { ReflectionService } from './reflection.service';

@Module({
  imports: [KnowledgeModule, ConfigModule],
  providers: [ReflectionService],
  exports: [ReflectionService],
})
export class ReflectionModule {}
