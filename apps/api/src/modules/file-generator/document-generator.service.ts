import { Injectable, Logger } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  TableOfContents,
  PageNumber,
  NumberFormat,
  Footer,
  Header,
} from 'docx';
import ExcelJS from 'exceljs';
import {
  DocumentTemplate,
  TemplateType,
  getTemplateById,
  getTemplateForProjectType,
  getAllTemplates,
  DOCUMENT_TEMPLATES,
} from './document-templates';

export type DocumentType = 'pdf' | 'docx' | 'xlsx';
export type { TemplateType, DocumentTemplate };

export interface DocumentSection {
  title: string;
  content: string;
  level?: number;
}

export interface GeneratedDocument {
  filename: string;
  contentType: string;
  buffer: Buffer;
}

@Injectable()
export class DocumentGeneratorService {
  private readonly logger = new Logger(DocumentGeneratorService.name);

  /**
   * Remove markdown formatting from text for clean, copy-paste friendly output
   * Ensures summaries are readable without unnecessary symbols
   */
  stripMarkdown(text: string): string {
    return (
      text
        // Remove headers (keep content)
        .replace(/^#{1,6}\s+/gm, '')
        // Remove bold markers
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        // Remove italic markers
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/_([^_]+)_/g, '$1')
        // Remove strikethrough
        .replace(/~~([^~]+)~~/g, '$1')
        // Remove inline code backticks
        .replace(/`([^`]+)`/g, '$1')
        // Remove code blocks but keep content (with language specifier)
        .replace(/```[\w]*\n?([\s\S]*?)```/g, '$1')
        // Remove links but keep text
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        // Remove reference-style links
        .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
        // Remove images
        .replace(/!\[([^\]]*)\]\([^)]+\)/g, '')
        // Remove horizontal rules
        .replace(/^[-*_]{3,}\s*$/gm, '')
        // Remove blockquotes
        .replace(/^>\s*/gm, '')
        // Convert markdown list markers to simple dashes
        .replace(/^[\s]*[-*+]\s+/gm, '- ')
        // Keep numbered lists readable (1. becomes 1. )
        .replace(/^(\s*)(\d+)\.\s+/gm, '$1$2. ')
        // Replace unicode bullet characters with simple dash
        .replace(/^[\s]*[•‣⁃◦▪▸►]\s*/gm, '- ')
        // Replace arrow symbols with text equivalents for copy-paste
        .replace(/→/g, '->')
        .replace(/←/g, '<-')
        .replace(/↔/g, '<->')
        .replace(/⇒/g, '=>')
        .replace(/⇐/g, '<=')
        // Replace checkmarks and x marks
        .replace(/[✓✔☑]/g, '[done]')
        .replace(/[✗✘☒]/g, '[x]')
        // Remove HTML tags if any
        .replace(/<[^>]+>/g, '')
        // Remove markdown escape characters
        .replace(/\\([*_`#\[\]()~>+-])/g, '$1')
        // Clean up multiple spaces
        .replace(/[ \t]+/g, ' ')
        // Clean up excessive newlines (more than 2 becomes 2)
        .replace(/\n{3,}/g, '\n\n')
        // Trim whitespace from each line
        .split('\n')
        .map((line) => line.trim())
        .join('\n')
        // Final trim
        .trim()
    );
  }

  /**
   * Parse content into sections based on headers or structure
   */
  parseIntoSections(content: string): DocumentSection[] {
    const sections: DocumentSection[] = [];
    const lines = content.split('\n');
    let currentSection: DocumentSection | null = null;
    let currentContent: string[] = [];

    for (const line of lines) {
      // Check for markdown headers
      const headerMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (headerMatch) {
        // Save previous section
        if (currentSection) {
          currentSection.content = this.stripMarkdown(
            currentContent.join('\n'),
          );
          sections.push(currentSection);
        }
        currentSection = {
          title: headerMatch[2].trim(),
          content: '',
          level: headerMatch[1].length,
        };
        currentContent = [];
      } else {
        currentContent.push(line);
      }
    }

    // Save last section
    if (currentSection) {
      currentSection.content = this.stripMarkdown(currentContent.join('\n'));
      sections.push(currentSection);
    } else if (currentContent.length > 0) {
      // No headers found, create a single section
      sections.push({
        title: 'Content',
        content: this.stripMarkdown(currentContent.join('\n')),
        level: 1,
      });
    }

    return sections;
  }

  /**
   * Generate a PDF document
   */
  async generatePDF(
    title: string,
    content: string,
    metadata?: { author?: string; subject?: string },
  ): Promise<GeneratedDocument> {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({
          size: 'A4',
          margins: { top: 50, bottom: 50, left: 50, right: 50 },
          info: {
            Title: title,
            Author: metadata?.author || 'Governed AI',
            Subject: metadata?.subject || 'Generated Document',
          },
        });

        const chunks: Buffer[] = [];
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => {
          const buffer = Buffer.concat(chunks);
          resolve({
            filename: `${this.sanitizeFilename(title)}.pdf`,
            contentType: 'application/pdf',
            buffer,
          });
        });
        doc.on('error', reject);

        // Add title
        doc
          .fontSize(24)
          .font('Helvetica-Bold')
          .text(title, { align: 'center' });
        doc.moveDown(2);

        // Parse content into sections
        const sections = this.parseIntoSections(content);

        for (const section of sections) {
          // Add section title
          const fontSize =
            section.level === 1 ? 18 : section.level === 2 ? 14 : 12;
          doc.fontSize(fontSize).font('Helvetica-Bold').text(section.title);
          doc.moveDown(0.5);

          // Add section content
          doc.fontSize(11).font('Helvetica').text(section.content, {
            align: 'justify',
            lineGap: 2,
          });
          doc.moveDown(1.5);
        }

        // Add footer
        doc.fontSize(9).font('Helvetica-Oblique');
        doc.text(
          `Generated by Governed AI - ${new Date().toLocaleDateString()}`,
          {
            align: 'center',
          },
        );

        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Generate a DOCX document
   */
  async generateDOCX(
    title: string,
    content: string,
    metadata?: { author?: string; description?: string },
  ): Promise<GeneratedDocument> {
    const sections = this.parseIntoSections(content);
    const children: Paragraph[] = [];

    // Add title
    children.push(
      new Paragraph({
        text: title,
        heading: HeadingLevel.TITLE,
        alignment: AlignmentType.CENTER,
        spacing: { after: 400 },
      }),
    );

    // Add sections
    for (const section of sections) {
      // Section header
      const headingLevel =
        section.level === 1
          ? HeadingLevel.HEADING_1
          : section.level === 2
            ? HeadingLevel.HEADING_2
            : HeadingLevel.HEADING_3;

      children.push(
        new Paragraph({
          text: section.title,
          heading: headingLevel,
          spacing: { before: 400, after: 200 },
        }),
      );

      // Section content - split into paragraphs
      const paragraphs = section.content.split('\n\n').filter((p) => p.trim());
      for (const para of paragraphs) {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: para.replace(/\n/g, ' ').trim() })],
            spacing: { after: 200 },
          }),
        );
      }
    }

    // Add footer
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: `Generated by Governed AI - ${new Date().toLocaleDateString()}`,
            italics: true,
            size: 18,
          }),
        ],
        alignment: AlignmentType.CENTER,
        spacing: { before: 600 },
      }),
    );

    const doc = new Document({
      creator: metadata?.author || 'Governed AI',
      description: metadata?.description || 'Generated Document',
      title,
      sections: [{ children }],
    });

    const buffer = await Packer.toBuffer(doc);

    return {
      filename: `${this.sanitizeFilename(title)}.docx`,
      contentType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer,
    };
  }

  /**
   * Generate an Excel spreadsheet
   */
  async generateExcel(
    title: string,
    data: {
      sheets: Array<{
        name: string;
        columns: Array<{ header: string; key: string; width?: number }>;
        rows: Array<Record<string, unknown>>;
      }>;
    },
  ): Promise<GeneratedDocument> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Governed AI';
    workbook.created = new Date();

    for (const sheet of data.sheets) {
      const worksheet = workbook.addWorksheet(sheet.name);
      worksheet.columns = sheet.columns.map((col) => ({
        header: col.header,
        key: col.key,
        width: col.width || 20,
      }));

      // Style header row
      worksheet.getRow(1).font = { bold: true };
      worksheet.getRow(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE0E0E0' },
      };

      // Add data rows
      for (const row of sheet.rows) {
        worksheet.addRow(row);
      }
    }

    const buffer = await workbook.xlsx.writeBuffer();

    return {
      filename: `${this.sanitizeFilename(title)}.xlsx`,
      contentType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(buffer),
    };
  }

  /**
   * Generate Excel from text content (for research/legal data)
   */
  async generateExcelFromContent(
    title: string,
    content: string,
  ): Promise<GeneratedDocument> {
    const sections = this.parseIntoSections(content);
    const rows: Array<Record<string, unknown>> = [];

    for (const section of sections) {
      rows.push({
        section: section.title,
        content: section.content,
        level: section.level,
      });
    }

    return this.generateExcel(title, {
      sheets: [
        {
          name: 'Content',
          columns: [
            { header: 'Section', key: 'section', width: 30 },
            { header: 'Content', key: 'content', width: 80 },
            { header: 'Level', key: 'level', width: 10 },
          ],
          rows,
        },
      ],
    });
  }

  /**
   * Sanitize filename for safe file system usage
   */
  private sanitizeFilename(name: string): string {
    return name
      .replace(/[^a-zA-Z0-9\s-_]/g, '')
      .replace(/\s+/g, '_')
      .substring(0, 100)
      .toLowerCase();
  }

  /**
   * Determine the best document type based on project type
   */
  getRecommendedDocumentType(
    projectType: string,
    contentType?: string,
  ): DocumentType {
    // Data-heavy content works well in Excel
    if (contentType === 'data' || contentType === 'analysis') {
      return 'xlsx';
    }

    // Use template-based recommendation
    const template = getTemplateForProjectType(projectType);
    return template.primaryFormat;
  }

  /**
   * Get all available templates
   */
  getAvailableTemplates(): DocumentTemplate[] {
    return getAllTemplates();
  }

  /**
   * Get template by ID
   */
  getTemplate(id: TemplateType): DocumentTemplate | undefined {
    return getTemplateById(id);
  }

  /**
   * Get template recommendation for a project type
   */
  getTemplateForProject(projectType: string): DocumentTemplate {
    return getTemplateForProjectType(projectType);
  }

  /**
   * Generate PDF with template styling
   */
  async generatePDFWithTemplate(
    title: string,
    content: string,
    templateId: TemplateType,
    metadata?: { author?: string; subject?: string; version?: string },
  ): Promise<GeneratedDocument> {
    const template =
      DOCUMENT_TEMPLATES[templateId] || DOCUMENT_TEMPLATES.standard;

    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({
          size: 'A4',
          margins: { top: 72, bottom: 72, left: 72, right: 72 },
          info: {
            Title: title,
            Author: metadata?.author || 'Governed AI',
            Subject: metadata?.subject || template.description,
          },
        });

        const chunks: Buffer[] = [];
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => {
          const buffer = Buffer.concat(chunks);
          resolve({
            filename: `${this.sanitizeFilename(title)}.pdf`,
            contentType: 'application/pdf',
            buffer,
          });
        });
        doc.on('error', reject);

        // Add watermark if specified
        if (template.metadata.watermark) {
          doc
            .fontSize(60)
            .fillColor('#cccccc')
            .rotate(45, { origin: [300, 400] })
            .text(template.metadata.watermark, 200, 400, { opacity: 0.2 })
            .rotate(-45, { origin: [300, 400] })
            .fillColor('#000000');
        }

        // Add header with template styling
        doc
          .fontSize(template.styles.fontSize.title)
          .font('Helvetica-Bold')
          .fillColor(template.styles.headerColor)
          .text(title, { align: 'center' });

        doc.moveDown(0.5);

        // Add metadata line
        if (template.metadata.includeDate || template.metadata.includeVersion) {
          doc.fontSize(10).font('Helvetica').fillColor('#666666');
          const metaLine: string[] = [];
          if (template.metadata.includeDate) {
            metaLine.push(`Date: ${new Date().toLocaleDateString()}`);
          }
          if (template.metadata.includeVersion && metadata?.version) {
            metaLine.push(`Version: ${metadata.version}`);
          }
          doc.text(metaLine.join(' | '), { align: 'center' });
        }

        doc.moveDown(2);

        // Parse content into sections
        const sections = this.parseIntoSections(content);

        // Add table of contents if enabled
        if (template.metadata.includeTableOfContents && sections.length > 2) {
          doc
            .fontSize(template.styles.fontSize.heading)
            .font('Helvetica-Bold')
            .fillColor(template.styles.headerColor)
            .text('Table of Contents');
          doc.moveDown(0.5);

          for (const section of sections) {
            if (section.level && section.level <= 2) {
              const indent = (section.level - 1) * 20;
              doc
                .fontSize(10)
                .font('Helvetica')
                .fillColor(template.styles.accentColor)
                .text(`• ${section.title}`, { indent });
            }
          }
          doc.addPage();
        }

        // Add content sections
        for (const section of sections) {
          const fontSize =
            section.level === 1
              ? template.styles.fontSize.heading
              : section.level === 2
                ? template.styles.fontSize.heading - 2
                : template.styles.fontSize.body + 1;

          doc
            .fontSize(fontSize)
            .font('Helvetica-Bold')
            .fillColor(template.styles.headerColor)
            .text(section.title);
          doc.moveDown(0.5);

          doc
            .fontSize(template.styles.fontSize.body)
            .font('Helvetica')
            .fillColor('#333333')
            .text(section.content, {
              align: 'justify',
              lineGap: 3,
            });
          doc.moveDown(1.5);
        }

        // Add footer with page numbers if enabled
        if (template.metadata.includePageNumbers) {
          const range = doc.bufferedPageRange();
          for (let i = range.start; i < range.start + range.count; i++) {
            doc.switchToPage(i);
            doc
              .fontSize(9)
              .font('Helvetica')
              .fillColor('#999999')
              .text(
                `Page ${i + 1} of ${range.count}`,
                50,
                doc.page.height - 50,
                { align: 'center', width: doc.page.width - 100 },
              );
          }
        }

        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Generate DOCX with template styling
   */
  async generateDOCXWithTemplate(
    title: string,
    content: string,
    templateId: TemplateType,
    metadata?: { author?: string; description?: string; version?: string },
  ): Promise<GeneratedDocument> {
    const template =
      DOCUMENT_TEMPLATES[templateId] || DOCUMENT_TEMPLATES.standard;
    const sections = this.parseIntoSections(content);
    const children: Paragraph[] = [];

    // Add title
    children.push(
      new Paragraph({
        text: title,
        heading: HeadingLevel.TITLE,
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
      }),
    );

    // Add metadata
    if (template.metadata.includeDate || template.metadata.includeVersion) {
      const metaText: string[] = [];
      if (template.metadata.includeDate) {
        metaText.push(`Date: ${new Date().toLocaleDateString()}`);
      }
      if (template.metadata.includeVersion && metadata?.version) {
        metaText.push(`Version: ${metadata.version}`);
      }
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: metaText.join(' | '),
              italics: true,
              size: 20,
              color: '666666',
            }),
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 400 },
        }),
      );
    }

    // Add sections
    for (const section of sections) {
      const headingLevel =
        section.level === 1
          ? HeadingLevel.HEADING_1
          : section.level === 2
            ? HeadingLevel.HEADING_2
            : HeadingLevel.HEADING_3;

      children.push(
        new Paragraph({
          text: section.title,
          heading: headingLevel,
          spacing: { before: 400, after: 200 },
        }),
      );

      // Section content - split into paragraphs
      const paragraphs = section.content.split('\n\n').filter((p) => p.trim());
      for (const para of paragraphs) {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: para.replace(/\n/g, ' ').trim() })],
            spacing: { after: 200 },
          }),
        );
      }
    }

    // Add footer
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: `Generated by Governed AI - ${new Date().toLocaleDateString()}`,
            italics: true,
            size: 18,
            color: '999999',
          }),
        ],
        alignment: AlignmentType.CENTER,
        spacing: { before: 600 },
      }),
    );

    const doc = new Document({
      creator: metadata?.author || 'Governed AI',
      description: metadata?.description || template.description,
      title,
      sections: [{ children }],
    });

    const buffer = await Packer.toBuffer(doc);

    return {
      filename: `${this.sanitizeFilename(title)}.docx`,
      contentType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer,
    };
  }

  /**
   * Generate Excel with template styling
   */
  async generateExcelWithTemplate(
    title: string,
    content: string,
    templateId: TemplateType,
  ): Promise<GeneratedDocument> {
    const template =
      DOCUMENT_TEMPLATES[templateId] || DOCUMENT_TEMPLATES.standard;
    const sections = this.parseIntoSections(content);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Governed AI';
    workbook.created = new Date();

    // Create summary sheet
    const summarySheet = workbook.addWorksheet('Summary');
    summarySheet.columns = [
      { header: 'Property', key: 'property', width: 25 },
      { header: 'Value', key: 'value', width: 60 },
    ];

    // Style header row
    summarySheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    summarySheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: template.styles.accentColor.replace('#', 'FF') },
    };

    summarySheet.addRow({ property: 'Document Title', value: title });
    summarySheet.addRow({ property: 'Template', value: template.name });
    summarySheet.addRow({
      property: 'Generated',
      value: new Date().toLocaleDateString(),
    });
    summarySheet.addRow({ property: 'Sections', value: sections.length });

    // Create content sheet
    const contentSheet = workbook.addWorksheet('Content');
    contentSheet.columns = [
      { header: 'Section', key: 'section', width: 30 },
      { header: 'Content', key: 'content', width: 100 },
      { header: 'Level', key: 'level', width: 10 },
    ];

    // Style header row
    contentSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    contentSheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: template.styles.accentColor.replace('#', 'FF') },
    };

    for (const section of sections) {
      contentSheet.addRow({
        section: section.title,
        content: section.content,
        level: section.level,
      });
    }

    // Create template sections sheet if applicable
    if (template.sections.length > 0) {
      const templateSheet = workbook.addWorksheet('Template Structure');
      templateSheet.columns = [
        { header: 'Section ID', key: 'id', width: 25 },
        { header: 'Section Title', key: 'title', width: 35 },
        { header: 'Required', key: 'required', width: 12 },
        { header: 'Description', key: 'description', width: 60 },
      ];

      templateSheet.getRow(1).font = {
        bold: true,
        color: { argb: 'FFFFFFFF' },
      };
      templateSheet.getRow(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: template.styles.accentColor.replace('#', 'FF') },
      };

      for (const section of template.sections) {
        templateSheet.addRow({
          id: section.id,
          title: section.title,
          required: section.required ? 'Yes' : 'No',
          description: section.description,
        });
      }
    }

    const buffer = await workbook.xlsx.writeBuffer();

    return {
      filename: `${this.sanitizeFilename(title)}.xlsx`,
      contentType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(buffer),
    };
  }
}
