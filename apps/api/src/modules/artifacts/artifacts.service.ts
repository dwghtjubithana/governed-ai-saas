import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Artifact, ArtifactVersion, ArtifactStorageType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ProjectsService } from '../projects/projects.service';
import { StorageService } from './storage.service';
import { createHash } from 'crypto';

type AuthUser = { id: string; email: string; name: string };
type ArtifactWithVersions = Artifact & { versions: ArtifactVersion[] };

export type CreateArtifactInput = {
  projectId: string;
  path: string;
  content: string | Buffer;
  contentType?: string;
  turnId?: string;
};

export type CreateArtifactResult = {
  artifact: Artifact;
  version: ArtifactVersion;
  storageType: ArtifactStorageType;
};

@Injectable()
export class ArtifactsService {
  private readonly logger = new Logger(ArtifactsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly projectsService: ProjectsService,
    private readonly storageService: StorageService,
  ) {}

  async list(user: AuthUser, projectId: string): Promise<Artifact[]> {
    await this.projectsService.get(user, projectId);
    return this.prisma.artifact.findMany({
      where: { projectId },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async get(user: AuthUser, id: string): Promise<ArtifactWithVersions> {
    const artifact = await this.prisma.artifact.findFirst({
      where: {
        id,
        project: { organization: { members: { some: { userId: user.id } } } },
      },
      include: { versions: { orderBy: { version: 'desc' } } },
    });

    if (!artifact) {
      throw new NotFoundException('Artifact not found');
    }

    return artifact;
  }

  async getLatestVersion(user: AuthUser, id: string): Promise<ArtifactVersion> {
    const artifact = await this.get(user, id);
    const [latest] = artifact.versions;
    if (!latest) {
      throw new NotFoundException('Artifact has no versions');
    }
    return latest;
  }

  /**
   * Create a new artifact or add a new version to an existing artifact
   */
  async createOrUpdate(
    input: CreateArtifactInput,
  ): Promise<CreateArtifactResult> {
    const { projectId, path, content, contentType, turnId } = input;
    const buffer = typeof content === 'string' ? Buffer.from(content) : content;
    const checksum = createHash('sha256').update(buffer).digest('hex');
    const sizeBytes = buffer.length;

    // Check if artifact already exists
    let artifact = await this.prisma.artifact.findUnique({
      where: { projectId_path: { projectId, path } },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
    });

    const useS3 = this.storageService.isEnabled();
    const storageType = useS3 ? ArtifactStorageType.s3 : ArtifactStorageType.db;

    if (!artifact) {
      // Create new artifact
      artifact = await this.prisma.artifact.create({
        data: {
          projectId,
          path,
          storageType,
        },
        include: { versions: true },
      });
      this.logger.log(`Created artifact: ${artifact.id} (${path})`);
    }

    // Determine next version number
    const latestVersion = artifact.versions[0];
    const nextVersion = latestVersion ? latestVersion.version + 1 : 1;

    // Skip if content hasn't changed
    if (latestVersion && latestVersion.checksum === checksum) {
      this.logger.debug(
        `Artifact ${path} unchanged, skipping version creation`,
      );
      return {
        artifact,
        version: latestVersion,
        storageType: artifact.storageType,
      };
    }

    // Upload to S3 if enabled, otherwise store in DB
    if (useS3) {
      const key = this.storageService.buildKey(
        projectId,
        artifact.id,
        nextVersion,
      );
      await this.storageService.upload(key, buffer, contentType);
      this.logger.log(`Uploaded artifact to S3: ${key}`);
    }

    // Create new version (store content in DB if not using S3)
    const version = await this.prisma.artifactVersion.create({
      data: {
        artifactId: artifact.id,
        turnId,
        checksum,
        sizeBytes,
        version: nextVersion,
        content: useS3 ? null : new Uint8Array(buffer), // Store content in DB when not using S3
      },
    });

    this.logger.log(
      `Created artifact version: ${artifact.path} v${nextVersion} (${sizeBytes} bytes)`,
    );

    return {
      artifact,
      version,
      storageType,
    };
  }

  /**
   * Download artifact content
   */
  async downloadContent(
    user: AuthUser,
    artifactId: string,
    versionNum?: number,
  ): Promise<{
    content: Buffer;
    version: ArtifactVersion;
    artifact: Artifact;
  }> {
    const artifact = await this.get(user, artifactId);

    // Find the requested version or latest
    let version: ArtifactVersion | undefined;
    if (versionNum !== undefined) {
      version = artifact.versions.find((v) => v.version === versionNum);
      if (!version) {
        throw new NotFoundException(`Version ${versionNum} not found`);
      }
    } else {
      version = artifact.versions[0];
      if (!version) {
        throw new NotFoundException('Artifact has no versions');
      }
    }

    // Download from S3 if that's where it's stored
    if (artifact.storageType === ArtifactStorageType.s3) {
      const key = this.storageService.buildKey(
        artifact.projectId,
        artifact.id,
        version.version,
      );
      const result = await this.storageService.download(key);
      return { content: result.content, version, artifact };
    }

    // For DB storage, fetch the version with content
    const versionWithContent = await this.prisma.artifactVersion.findUnique({
      where: { id: version.id },
      select: { content: true },
    });

    if (!versionWithContent?.content) {
      throw new NotFoundException('Artifact content not found in database');
    }

    return {
      content: Buffer.from(versionWithContent.content),
      version,
      artifact,
    };
  }

  /**
   * Get a signed URL for downloading an artifact
   */
  async getDownloadUrl(
    user: AuthUser,
    artifactId: string,
    versionNum?: number,
  ): Promise<{ url: string; version: ArtifactVersion; artifact: Artifact }> {
    const artifact = await this.get(user, artifactId);

    if (artifact.storageType !== ArtifactStorageType.s3) {
      throw new Error('Signed URLs only available for S3 storage');
    }

    // Find the requested version or latest
    let version: ArtifactVersion | undefined;
    if (versionNum !== undefined) {
      version = artifact.versions.find((v) => v.version === versionNum);
      if (!version) {
        throw new NotFoundException(`Version ${versionNum} not found`);
      }
    } else {
      version = artifact.versions[0];
      if (!version) {
        throw new NotFoundException('Artifact has no versions');
      }
    }

    const key = this.storageService.buildKey(
      artifact.projectId,
      artifact.id,
      version.version,
    );
    const url = await this.storageService.getSignedDownloadUrl(key);

    return { url, version, artifact };
  }

  /**
   * Get delivery files for a project (for StackBlitz preview)
   * Returns files under delivery/files/ path with their content
   */
  async getDeliveryFiles(projectId: string): Promise<Record<string, string>> {
    const artifacts = await this.prisma.artifact.findMany({
      where: {
        projectId,
        path: { startsWith: 'delivery/files/' },
      },
      include: {
        versions: {
          orderBy: { version: 'desc' },
          take: 1,
          select: { id: true, content: true },
        },
      },
    });

    const files: Record<string, string> = {};

    for (const artifact of artifacts) {
      const version = artifact.versions[0];
      if (!version?.content) continue;

      // Remove the 'delivery/files/' prefix for preview
      const path = artifact.path.replace('delivery/files/', '');
      files[path] = Buffer.from(version.content).toString('utf-8');
    }

    return files;
  }

  /**
   * Save delivery files for a project (from live preview editor)
   * Creates or updates artifacts under delivery/files/ path
   * @param projectId The project ID
   * @param files Map of file paths to content
   * @returns Stats about saved/unchanged files
   */
  async saveDeliveryFiles(
    projectId: string,
    files: Record<string, string>,
  ): Promise<{ saved: number; unchanged: number }> {
    let saved = 0;
    let unchanged = 0;

    for (const [path, content] of Object.entries(files)) {
      // Skip empty content
      if (!content && content !== '') continue;

      const result = await this.createOrUpdate({
        projectId,
        path: `delivery/files/${path}`,
        content,
      });

      // Check if a new version was created (version > 1 means it was updated)
      // If the checksum matched, no new version was created
      const isUnchanged =
        (await this.prisma.artifactVersion.count({
          where: { artifactId: result.artifact.id },
        })) === 1 && result.version.version === 1;

      // Actually we need to check if content changed - if checksum same, unchanged
      if (result.version.version === 1) {
        // New artifact created
        saved++;
      } else {
        // Existing artifact - check if actually updated
        const versions = await this.prisma.artifactVersion.findMany({
          where: { artifactId: result.artifact.id },
          orderBy: { version: 'desc' },
          take: 2,
        });

        if (
          versions.length >= 2 &&
          versions[0].checksum !== versions[1].checksum
        ) {
          saved++;
        } else {
          unchanged++;
        }
      }
    }

    this.logger.log(
      `Saved delivery files for project ${projectId}: ${saved} saved, ${unchanged} unchanged`,
    );

    return { saved, unchanged };
  }
}
