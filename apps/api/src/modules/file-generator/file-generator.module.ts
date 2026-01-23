import { Module } from '@nestjs/common';
import { FileGeneratorService } from './file-generator.service';
import { DocumentGeneratorService } from './document-generator.service';
import { FileGeneratorController } from './file-generator.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { ArtifactsModule } from '../artifacts/artifacts.module';

@Module({
  imports: [PrismaModule, AuthModule, ArtifactsModule],
  controllers: [FileGeneratorController],
  providers: [FileGeneratorService, DocumentGeneratorService],
  exports: [FileGeneratorService, DocumentGeneratorService],
})
export class FileGeneratorModule {}
