import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { StorageService } from '../artifacts/storage.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { ProjectsService } from './projects.service';

const ALLOWED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

@ApiTags('projects')
@ApiBearerAuth()
@Controller('api/v1/projects')
export class ProjectsController {
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly authService: AuthService,
    private readonly storage: StorageService,
    private readonly prisma: PrismaService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a project' })
  async create(
    @Headers('authorization') authHeader: string,
    @Body() dto: CreateProjectDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.projectsService.create(user, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List projects (optionally by organization)' })
  async list(
    @Headers('authorization') authHeader: string,
    @Query('organizationId') organizationId?: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.projectsService.list(user, organizationId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a project by id' })
  async get(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.projectsService.get(user, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a project' })
  async update(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Body() dto: UpdateProjectDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.projectsService.update(user, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a project' })
  async remove(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.projectsService.remove(user, id);
  }

  @Post(':id/attachments')
  @ApiOperation({ summary: 'Upload file attachments to a project' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('files', 5))
  async uploadAttachments(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    const user = await this.authService.authenticate(authHeader);

    // Verify project exists and user has access
    await this.projectsService.get(user, id);

    if (!files || files.length === 0) {
      throw new HttpException('No files provided', HttpStatus.BAD_REQUEST);
    }

    const results: { id: string; filename: string; mimeType: string; sizeBytes: number }[] = [];

    for (const file of files) {
      // Validate MIME type
      if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
        throw new HttpException(
          `File type "${file.mimetype}" is not allowed. Allowed types: images, PDF, Excel, CSV, Word documents.`,
          HttpStatus.BAD_REQUEST,
        );
      }

      // Validate file size
      if (file.size > MAX_FILE_SIZE) {
        throw new HttpException(
          `File "${file.originalname}" exceeds the maximum size of 10MB.`,
          HttpStatus.BAD_REQUEST,
        );
      }

      const storageKey = `attachments/${id}/${Date.now()}-${file.originalname}`;

      // Upload to storage (S3/MinIO) or fall back to DB-only record
      if (this.storage.isEnabled()) {
        await this.storage.upload(storageKey, file.buffer, file.mimetype);
      }

      // Create attachment record
      const attachment = await this.prisma.projectAttachment.create({
        data: {
          projectId: id,
          filename: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          storageKey,
        },
      });

      results.push({
        id: attachment.id,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
      });
    }

    return results;
  }

  @Get(':id/attachments')
  @ApiOperation({ summary: 'List attachments for a project' })
  async listAttachments(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    await this.projectsService.get(user, id);

    return this.prisma.projectAttachment.findMany({
      where: { projectId: id },
      select: {
        id: true,
        filename: true,
        mimeType: true,
        sizeBytes: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  @Delete(':id/attachments/:attachmentId')
  @ApiOperation({ summary: 'Delete an attachment' })
  async deleteAttachment(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    await this.projectsService.get(user, id);

    const result = await this.prisma.projectAttachment.deleteMany({
      where: { id: attachmentId, projectId: id },
    });

    if (result.count === 0) {
      throw new NotFoundException('Attachment not found');
    }

    return { deleted: true };
  }
}
