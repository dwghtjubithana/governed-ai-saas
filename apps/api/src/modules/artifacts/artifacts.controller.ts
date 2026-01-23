import {
  Controller,
  Get,
  Headers,
  Param,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthService } from '../auth/auth.service';
import { ArtifactsService } from './artifacts.service';
import { StorageService } from './storage.service';

@ApiTags('artifacts')
@ApiBearerAuth()
@Controller('api/v1')
export class ArtifactsController {
  constructor(
    private readonly authService: AuthService,
    private readonly artifactsService: ArtifactsService,
    private readonly storageService: StorageService,
  ) {}

  @Get('projects/:projectId/artifacts')
  @ApiOperation({ summary: 'List artifacts for a project' })
  async list(
    @Headers('authorization') authHeader: string,
    @Param('projectId') projectId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.artifactsService.list(user, projectId);
  }

  @Get('artifacts/:id')
  @ApiOperation({ summary: 'Get artifact by id' })
  async get(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.artifactsService.get(user, id);
  }

  @Get('artifacts/:id/download')
  @ApiOperation({ summary: 'Download artifact content or get signed URL' })
  @ApiQuery({
    name: 'version',
    required: false,
    description: 'Specific version to download (defaults to latest)',
  })
  @ApiQuery({
    name: 'url',
    required: false,
    description: 'Set to "true" to get a signed URL instead of content',
  })
  async download(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Query('version') versionParam?: string,
    @Query('url') urlMode?: string,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const user = await this.authService.authenticate(authHeader);
    const version = versionParam ? parseInt(versionParam, 10) : undefined;

    // Check if S3 storage is enabled
    if (!this.storageService.isEnabled()) {
      return {
        artifactId: id,
        downloadUrl: null,
        message:
          'Artifact storage not configured. Set S3 environment variables to enable.',
      };
    }

    // Return signed URL if requested
    if (urlMode === 'true') {
      const result = await this.artifactsService.getDownloadUrl(
        user,
        id,
        version,
      );
      return {
        artifactId: id,
        versionId: result.version.id,
        version: result.version.version,
        path: result.artifact.path,
        downloadUrl: result.url,
        expiresIn: 3600,
      };
    }

    // Stream the content directly
    const result = await this.artifactsService.downloadContent(
      user,
      id,
      version,
    );

    // Set appropriate headers
    const filename = result.artifact.path.split('/').pop() || 'artifact';
    res?.set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': result.content.length,
      'X-Artifact-Version': result.version.version.toString(),
      'X-Artifact-Checksum': result.version.checksum,
    });

    return new StreamableFile(result.content);
  }
}
