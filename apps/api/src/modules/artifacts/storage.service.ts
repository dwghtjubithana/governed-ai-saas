import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHash } from 'crypto';

export type UploadResult = {
  key: string;
  checksum: string;
  sizeBytes: number;
};

export type DownloadResult = {
  content: Buffer;
  checksum: string;
  sizeBytes: number;
};

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client | null;
  private readonly bucket: string;
  private readonly enabled: boolean;

  constructor() {
    const endpoint = process.env.S3_ENDPOINT;
    const accessKeyId = process.env.S3_ACCESS_KEY_ID;
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
    const region = process.env.S3_REGION || 'us-east-1';
    this.bucket = process.env.S3_BUCKET || 'governed-artifacts';

    if (endpoint && accessKeyId && secretAccessKey) {
      this.client = new S3Client({
        endpoint,
        region,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
        forcePathStyle: true, // Required for MinIO
      });
      this.enabled = true;
      this.logger.log(`S3 storage configured with endpoint: ${endpoint}`);
    } else if (accessKeyId && secretAccessKey) {
      // AWS S3 (no custom endpoint)
      this.client = new S3Client({
        region,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      });
      this.enabled = true;
      this.logger.log(`AWS S3 storage configured in region: ${region}`);
    } else {
      this.client = null;
      this.enabled = false;
      this.logger.warn(
        'S3 storage not configured - artifacts will use database storage',
      );
    }
  }

  async onModuleInit(): Promise<void> {
    if (!this.client) return;

    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      this.logger.log(`Bucket "${this.bucket}" exists and is accessible`);
    } catch (error: unknown) {
      const err = error as { name?: string };
      if (err.name === 'NotFound' || err.name === 'NoSuchBucket') {
        this.logger.log(`Creating bucket "${this.bucket}"...`);
        await this.client.send(
          new CreateBucketCommand({ Bucket: this.bucket }),
        );
        this.logger.log(`Bucket "${this.bucket}" created successfully`);
      } else {
        this.logger.error(`Failed to access bucket: ${err.name}`);
        throw error;
      }
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Upload content to S3/MinIO storage
   */
  async upload(
    key: string,
    content: Buffer | string,
    contentType?: string,
  ): Promise<UploadResult> {
    if (!this.client) {
      throw new Error('S3 storage is not configured');
    }

    const buffer = typeof content === 'string' ? Buffer.from(content) : content;
    const checksum = createHash('sha256').update(buffer).digest('hex');

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType || 'application/octet-stream',
        Metadata: {
          checksum,
        },
      }),
    );

    this.logger.debug(`Uploaded ${key} (${buffer.length} bytes)`);

    return {
      key,
      checksum,
      sizeBytes: buffer.length,
    };
  }

  /**
   * Download content from S3/MinIO storage
   */
  async download(key: string): Promise<DownloadResult> {
    if (!this.client) {
      throw new Error('S3 storage is not configured');
    }

    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );

    const body = response.Body;
    if (!body) {
      throw new Error(`No content found for key: ${key}`);
    }

    // Convert stream to buffer
    const chunks: Uint8Array[] = [];
    for await (const chunk of body as AsyncIterable<Uint8Array>) {
      chunks.push(chunk);
    }
    const buffer = Buffer.concat(chunks);
    const checksum = createHash('sha256').update(buffer).digest('hex');

    this.logger.debug(`Downloaded ${key} (${buffer.length} bytes)`);

    return {
      content: buffer,
      checksum,
      sizeBytes: buffer.length,
    };
  }

  /**
   * Generate a presigned URL for downloading an artifact
   */
  async getSignedDownloadUrl(key: string, expiresIn = 3600): Promise<string> {
    if (!this.client) {
      throw new Error('S3 storage is not configured');
    }

    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });

    return getSignedUrl(this.client, command, { expiresIn });
  }

  /**
   * Generate a presigned URL for uploading an artifact
   */
  async getSignedUploadUrl(
    key: string,
    contentType: string,
    expiresIn = 3600,
  ): Promise<string> {
    if (!this.client) {
      throw new Error('S3 storage is not configured');
    }

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });

    return getSignedUrl(this.client, command, { expiresIn });
  }

  /**
   * Build a storage key for an artifact version
   */
  buildKey(projectId: string, artifactId: string, version: number): string {
    return `projects/${projectId}/artifacts/${artifactId}/v${version}`;
  }
}
