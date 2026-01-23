import { forwardRef, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../audit/audit.module';
import { ArtifactsModule } from '../artifacts/artifacts.module';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { AttachmentProcessorService } from './attachment-processor.service';

@Module({
  imports: [AuthModule, AuditModule, forwardRef(() => ArtifactsModule)],
  controllers: [ProjectsController],
  providers: [ProjectsService, AttachmentProcessorService],
  exports: [ProjectsService, AttachmentProcessorService],
})
export class ProjectsModule {}
