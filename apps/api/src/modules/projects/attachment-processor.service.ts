import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../artifacts/storage.service';

@Injectable()
export class AttachmentProcessorService {
  private readonly logger = new Logger(AttachmentProcessorService.name);
  private readonly anthropic: Anthropic | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {
    const apiKey = process.env.CLAUDE_API_KEY;
    this.anthropic = apiKey ? new Anthropic({ apiKey }) : null;
  }

  /**
   * Process all attachments for a project and return formatted descriptions
   */
  async processAttachments(
    projectId: string,
    attachmentIds?: string[],
  ): Promise<string> {
    const attachments = await this.prisma.projectAttachment.findMany({
      where: {
        projectId,
        ...(attachmentIds && attachmentIds.length > 0
          ? { id: { in: attachmentIds } }
          : {}),
      },
    });

    if (attachments.length === 0) {
      return '';
    }

    const storageEnabled = this.storage.isEnabled();
    const descriptions: string[] = [];

    for (const attachment of attachments) {
      try {
        // If already described, use cached description
        if (attachment.description) {
          descriptions.push(
            `- ${attachment.filename}: ${attachment.description}`,
          );
          continue;
        }

        let description: string;

        if (!storageEnabled) {
          description = '[File stored without blob - storage disabled]';
        } else if (attachment.mimeType.startsWith('image/')) {
          description = await this.describeImage(attachment.storageKey, attachment.mimeType);
        } else if (attachment.mimeType === 'application/pdf') {
          description = await this.extractPdfText(attachment.storageKey);
        } else if (
          attachment.mimeType.includes('spreadsheet') ||
          attachment.mimeType.includes('excel') ||
          attachment.mimeType === 'text/csv'
        ) {
          description = await this.extractSpreadsheetPreview(
            attachment.storageKey,
            attachment.mimeType,
          );
        } else {
          description = `[${attachment.mimeType} file - content not extracted]`;
        }

        // Cache the description
        await this.prisma.projectAttachment.update({
          where: { id: attachment.id },
          data: { description },
        });

        descriptions.push(`- ${attachment.filename}: ${description}`);
      } catch (error) {
        this.logger.error(
          `Failed to process attachment ${attachment.filename}: ${error}`,
        );
        descriptions.push(
          `- ${attachment.filename}: [Processing failed - ${attachment.mimeType} file]`,
        );
      }
    }

    return `\n\nAttached Reference Files:\n${descriptions.join('\n')}`;
  }

  /**
   * Describe an image using Claude Vision
   */
  private async describeImage(storageKey: string, mimeType: string): Promise<string> {
    const { content } = await this.storage.download(storageKey);

    if (!this.anthropic) {
      return '[Image file - Claude API not configured for vision analysis]';
    }

    const base64 = content.toString('base64');
    const mediaType = mimeType as 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';

    try {
      const response = await this.anthropic.messages.create({
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        max_tokens: 1024,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: mediaType,
                  data: base64,
                },
              },
              {
                type: 'text',
                text: 'Describe this image in detail. If it appears to be a UI mockup, wireframe, or design, describe the layout, components, and functionality shown. If it contains text, include the key text content. Keep the description concise but informative (max 300 words).',
              },
            ],
          },
        ],
      });

      const text = response.content
        .filter((block): block is Anthropic.TextBlock => block.type === 'text')
        .map((block) => block.text)
        .join('');

      return text || '[Image description unavailable]';
    } catch (error) {
      this.logger.error(`Vision API error: ${error}`);
      return '[Image file - vision analysis failed]';
    }
  }

  /**
   * Extract text content from a PDF file
   */
  private async extractPdfText(storageKey: string): Promise<string> {
    const { content } = await this.storage.download(storageKey);

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const pdfParse = require('pdf-parse');
      const result = await pdfParse(content);
      const text = (result.text || '').trim();

      if (!text) {
        return '[PDF file with no extractable text - may contain images/scans]';
      }

      // Limit to first ~2000 characters for context
      const truncated =
        text.length > 2000 ? text.substring(0, 2000) + '...' : text;
      return `[PDF content] ${truncated}`;
    } catch (error) {
      this.logger.error(`PDF extraction error: ${error}`);
      return '[PDF file - text extraction failed]';
    }
  }

  /**
   * Extract a preview of spreadsheet data (headers + first rows)
   */
  private async extractSpreadsheetPreview(
    storageKey: string,
    mimeType: string,
  ): Promise<string> {
    const { content } = await this.storage.download(storageKey);

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const XLSX = require('xlsx');

      let workbook;
      if (mimeType === 'text/csv') {
        workbook = XLSX.read(content.toString('utf8'), { type: 'string' });
      } else {
        workbook = XLSX.read(content, { type: 'buffer' });
      }

      const sheetNames = workbook.SheetNames;
      const previews: string[] = [];

      for (const sheetName of sheetNames.slice(0, 3)) {
        const sheet = workbook.Sheets[sheetName];
        const data: string[][] = XLSX.utils.sheet_to_json(sheet, {
          header: 1,
          defval: '',
        });

        if (data.length === 0) continue;

        // Take headers + first 5 rows
        const previewRows = data.slice(0, 6);
        const csv = previewRows
          .map((row: string[]) => row.join(', '))
          .join('\n');

        previews.push(
          sheetNames.length > 1
            ? `[Sheet "${sheetName}"]\n${csv}`
            : csv,
        );
      }

      if (previews.length === 0) {
        return '[Empty spreadsheet]';
      }

      const result = previews.join('\n\n');
      const truncated =
        result.length > 2000 ? result.substring(0, 2000) + '...' : result;
      return `[Spreadsheet data]\n${truncated}`;
    } catch (error) {
      this.logger.error(`Spreadsheet extraction error: ${error}`);
      return '[Spreadsheet file - data extraction failed]';
    }
  }
}
