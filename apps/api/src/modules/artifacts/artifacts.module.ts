import { forwardRef, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ProjectsModule } from '../projects/projects.module';
import { ArtifactsController } from './artifacts.controller';
import { ArtifactsService } from './artifacts.service';
import { StorageService } from './storage.service';

@Module({
  imports: [AuthModule, forwardRef(() => ProjectsModule)],
  controllers: [ArtifactsController],
  providers: [ArtifactsService, StorageService],
  exports: [ArtifactsService, StorageService],
})
export class ArtifactsModule {}
