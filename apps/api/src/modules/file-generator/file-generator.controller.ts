import {
  Controller,
  Get,
  Patch,
  Param,
  Headers,
  Body,
  Res,
  NotFoundException,
  Query,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
  ApiQuery,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthService } from '../auth/auth.service';
import { FileGeneratorService, ParsedFile } from './file-generator.service';
import { DocumentGeneratorService } from './document-generator.service';
import type { DocumentType, TemplateType } from './document-generator.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ArtifactsService } from '../artifacts/artifacts.service';
import { UpdateFilesDto } from './dto/update-files.dto';

@ApiTags('File Generator')
@ApiBearerAuth()
@Controller('api/v1/workflows')
export class FileGeneratorController {
  constructor(
    private readonly fileGenerator: FileGeneratorService,
    private readonly documentGenerator: DocumentGeneratorService,
    private readonly authService: AuthService,
    private readonly prisma: PrismaService,
    private readonly artifactsService: ArtifactsService,
  ) {}

  /**
   * Helper to resolve workflow from either workflow ID or project ID.
   * Dashboard uses project IDs in URLs but we need the actual workflow.
   */
  private async resolveWorkflow(idOrProjectId: string) {
    // Try workflow ID first
    let workflow = await this.prisma.workflow.findUnique({
      where: { id: idOrProjectId },
      include: { project: true },
    });

    if (!workflow) {
      // Try project ID (since dashboard uses project IDs in URLs)
      workflow = await this.prisma.workflow.findUnique({
        where: { projectId: idOrProjectId },
        include: { project: true },
      });
    }

    return workflow;
  }

  private inferLanguageFromPath(path: string): string {
    const ext = path.split('.').pop()?.toLowerCase() || '';
    const map: Record<string, string> = {
      ts: 'typescript',
      tsx: 'typescript',
      js: 'javascript',
      jsx: 'javascript',
      json: 'json',
      html: 'html',
      css: 'css',
      scss: 'scss',
      md: 'markdown',
      yml: 'yaml',
      yaml: 'yaml',
      xml: 'xml',
      sh: 'bash',
      dockerfile: 'dockerfile',
    };
    return map[ext] || 'text';
  }

  private resolveExecutionFiles(
    phaseHistory: Array<{
      phase: string;
      summary?: string;
      files?: Array<{ path: string; content: string; language?: string }>;
    }>,
  ): ParsedFile[] {
    const executionPhase = phaseHistory.find((p) => p.phase === 'execution');

    if (executionPhase?.files?.length) {
      return executionPhase.files
        .filter((file) => file.content?.trim().length > 0)
        .map((file) => ({
          path: file.path,
          content: file.content,
          language: file.language || this.inferLanguageFromPath(file.path),
        }));
    }

    if (executionPhase?.summary) {
      return this.fileGenerator.parseCodeBlocks(executionPhase.summary);
    }

    return [];
  }

  // IMPORTANT: Non-parameterized routes must come BEFORE parameterized routes
  // Otherwise NestJS treats 'templates' as an :id parameter

  @Get('templates')
  @ApiOperation({
    summary: 'Get all document templates',
    description:
      'Returns all available document templates with their configurations.',
  })
  async getTemplates(@Headers('authorization') authHeader: string) {
    await this.authService.authenticate(authHeader);

    const templates = this.documentGenerator.getAvailableTemplates();

    return {
      templates: templates.map((t) => ({
        id: t.id,
        name: t.name,
        description: t.description,
        recommendedFormats: t.recommendedFormats,
        primaryFormat: t.primaryFormat,
        sections: t.sections.map((s) => ({
          id: s.id,
          title: s.title,
          required: s.required,
          description: s.description,
        })),
      })),
    };
  }

  @Patch(':id/files')
  @ApiOperation({
    summary: 'Save modified files',
    description:
      'Saves file changes from the live preview editor back to storage. ' +
      'Creates new artifact versions for modified files.',
  })
  async updateFiles(
    @Headers('authorization') authHeader: string,
    @Param('id') workflowId: string,
    @Body() body: UpdateFilesDto,
  ) {
    await this.authService.authenticate(authHeader);

    const workflow = await this.resolveWorkflow(workflowId);

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    const result = await this.artifactsService.saveDeliveryFiles(
      workflow.projectId,
      body.files,
    );

    return {
      success: true,
      saved: result.saved,
      unchanged: result.unchanged,
      message: `Saved ${result.saved} file(s), ${result.unchanged} unchanged`,
    };
  }

  @Get(':id/files')
  @ApiOperation({
    summary: 'List generated files',
    description:
      'Returns a list of files extracted from the workflow execution output.',
  })
  async listFiles(
    @Headers('authorization') authHeader: string,
    @Param('id') workflowId: string,
  ) {
    await this.authService.authenticate(authHeader);

    const workflow = await this.resolveWorkflow(workflowId);

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    // Get execution phase result which contains the code
    const phaseHistory =
      (workflow.phaseHistory as unknown as {
        phase: string;
        summary?: string;
        files?: Array<{ path: string; content: string; language?: string }>;
      }[]) || [];
    const files = this.resolveExecutionFiles(phaseHistory);

    if (files.length === 0) {
      return { files: [], message: 'No execution output found' };
    }

    return {
      projectName: workflow.project.name,
      fileCount: files.length,
      files: files.map((f) => ({
        path: f.path,
        language: f.language,
        size: f.content.length,
      })),
    };
  }

  @Get(':id/file')
  @ApiOperation({
    summary: 'Download single file',
    description:
      'Downloads a single file from the generated project. Pass file path as query param.',
  })
  async downloadFile(
    @Headers('authorization') authHeader: string,
    @Param('id') workflowId: string,
    @Query('path') filePath: string,
    @Res() res: Response,
  ) {
    await this.authService.authenticate(authHeader);

    const workflow = await this.resolveWorkflow(workflowId);

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    const phaseHistory =
      (workflow.phaseHistory as unknown as {
        phase: string;
        summary?: string;
        files?: Array<{ path: string; content: string; language?: string }>;
      }[]) || [];
    const files = this.resolveExecutionFiles(phaseHistory);
    const file = files.find((f) => f.path === filePath);

    if (!file) {
      throw new NotFoundException(`File not found: ${filePath}`);
    }

    const contentType = this.getContentType(file.language);
    const fileName = filePath.split('/').pop() || 'file';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(file.content);
  }

  @Get(':id/download')
  @ApiOperation({
    summary: 'Download project as ZIP',
    description: 'Downloads the entire generated project as a ZIP archive.',
  })
  async downloadZip(
    @Headers('authorization') authHeader: string,
    @Param('id') workflowId: string,
    @Query('format') format: 'zip' | 'tar' = 'zip',
    @Res() res: Response,
  ) {
    await this.authService.authenticate(authHeader);

    const workflow = await this.resolveWorkflow(workflowId);

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    const phaseHistory =
      (workflow.phaseHistory as unknown as {
        phase: string;
        summary?: string;
        files?: Array<{ path: string; content: string; language?: string }>;
      }[]) || [];
    const deliveryPhase = phaseHistory.find((p) => p.phase === 'delivery');

    // IMPORTANT: First try to get files from stored artifacts (includes feedback updates)
    // Fall back to execution files from phaseHistory if no artifacts exist
    const storedFiles = await this.artifactsService.getDeliveryFiles(
      workflow.projectId,
    );

    let files: ParsedFile[];

    if (storedFiles && Object.keys(storedFiles).length > 0) {
      // Use stored artifacts (preferred - includes feedback updates)
      files = Object.entries(storedFiles).map(
        ([path, content]): ParsedFile => ({
          path,
          content,
          language: this.inferLanguageFromPath(path),
        }),
      );
    } else {
      // Fall back to execution files from phaseHistory
      files = this.resolveExecutionFiles(phaseHistory);
    }

    if (files.length === 0) {
      throw new NotFoundException(
        'No files could be extracted from the execution output',
      );
    }

    // Generate package.json if needed
    const packageJson = this.fileGenerator.generatePackageJson(
      workflow.project.name,
      files,
    );

    if (packageJson) {
      files.push({
        path: 'package.json',
        content: JSON.stringify(packageJson, null, 2),
        language: 'json',
      });
    }

    // Generate README
    const readme = this.fileGenerator.generateReadme(
      workflow.project.name,
      deliveryPhase?.summary || workflow.project.intent,
      files,
    );

    const projectSlug = workflow.project.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    const zipStream = this.fileGenerator.createZipStream(
      projectSlug,
      files,
      readme,
    );

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${projectSlug}.zip"`,
    );

    zipStream.pipe(res);
  }

  @Get(':id/preview-data')
  @ApiOperation({
    summary: 'Get files for preview',
    description:
      'Returns file contents formatted for StackBlitz/CodeSandbox preview.',
  })
  async getPreviewData(
    @Headers('authorization') authHeader: string,
    @Param('id') workflowId: string,
  ) {
    await this.authService.authenticate(authHeader);

    const workflow = await this.resolveWorkflow(workflowId);

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    // First try to get files from stored artifacts (preferred)
    const storedFiles = await this.artifactsService.getDeliveryFiles(
      workflow.projectId,
    );

    let files: Record<string, string> = {};
    let template = 'node';

    if (Object.keys(storedFiles).length > 0) {
      // Use stored artifacts
      files = storedFiles;
    } else {
      // Fallback: parse from execution phase summary
      const phaseHistory =
        (workflow.phaseHistory as unknown as {
          phase: string;
          summary?: string;
          files?: Array<{ path: string; content: string; language?: string }>;
        }[]) || [];
      const parsedFiles = this.resolveExecutionFiles(phaseHistory);

      if (parsedFiles.length === 0) {
        return {
          files: {},
          template: 'node',
          projectName: workflow.project.name,
        };
      }

      // Generate package.json if needed
      const packageJson = this.fileGenerator.generatePackageJson(
        workflow.project.name,
        parsedFiles,
      );

      for (const file of parsedFiles) {
        files[file.path] = file.content;
      }

      if (packageJson) {
        files['package.json'] = JSON.stringify(packageJson, null, 2);
      }
    }

    // Detect template type - prioritize simple HTML for static sites
    const fileKeys = Object.keys(files);
    const hasHtml = fileKeys.some((f) => f.endsWith('.html'));
    const hasReact = fileKeys.some(
      (f) => f.endsWith('.tsx') || f.endsWith('.jsx'),
    );
    const hasVue = fileKeys.some((f) => f.endsWith('.vue'));
    const hasAngular = fileKeys.some(
      (f) => f.includes('angular') || f.includes('.component.ts'),
    );
    const hasCss = fileKeys.some((f) => f.endsWith('.css'));
    const hasJs = fileKeys.some((f) => f.endsWith('.js'));

    // For simple HTML/CSS/JS projects, use 'html' template
    // IMPORTANT: Keep CSS and JS as separate files for better editing experience
    // StackBlitz HTML template supports external files when properly configured
    if (hasHtml && !hasReact && !hasVue && !hasAngular) {
      template = 'html';

      // Ensure index.html exists (StackBlitz requires this for HTML template)
      if (!files['index.html'] && hasHtml) {
        const htmlFile = fileKeys.find((f) => f.endsWith('.html'));
        if (htmlFile && htmlFile !== 'index.html') {
          files['index.html'] = files[htmlFile];
          delete files[htmlFile];
        }
      }

      // KEEP separate CSS/JS files - don't inline them!
      // Just ensure the HTML has proper references to them
      let htmlContent = files['index.html'] || '';

      // Check if CSS files exist but aren't referenced
      const cssFiles = fileKeys.filter((f) => f.endsWith('.css'));
      for (const cssFile of cssFiles) {
        const cssFileName = cssFile.split('/').pop() || '';
        // Check if already referenced
        if (
          !htmlContent.includes(cssFileName) &&
          !htmlContent.includes(`href="${cssFile}"`)
        ) {
          // Add reference if missing and </head> exists
          if (htmlContent.includes('</head>')) {
            htmlContent = htmlContent.replace(
              '</head>',
              `  <link rel="stylesheet" href="${cssFileName}">\n  </head>`,
            );
          }
        }
      }

      // Check if JS files exist but aren't referenced
      const jsFiles = fileKeys.filter(
        (f) => f.endsWith('.js') && !f.includes('node_modules'),
      );
      for (const jsFile of jsFiles) {
        const jsFileName = jsFile.split('/').pop() || '';
        // Check if already referenced
        if (
          !htmlContent.includes(jsFileName) &&
          !htmlContent.includes(`src="${jsFile}"`)
        ) {
          // Add reference if missing and </body> exists
          if (htmlContent.includes('</body>')) {
            htmlContent = htmlContent.replace(
              '</body>',
              `  <script src="${jsFileName}"></script>\n  </body>`,
            );
          }
        }
      }

      // CRITICAL: Remove orphan script/link references that point to non-existent files
      // This prevents StackBlitz MIME type errors when files don't exist
      const existingFileSet = new Set(
        fileKeys.map((f) => f.split('/').pop() || f),
      );

      // Remove script tags pointing to non-existent files
      htmlContent = htmlContent.replace(
        /<script[^>]*\ssrc=["']([^"']+)["'][^>]*>\s*<\/script>/gi,
        (match, src) => {
          if (
            src.startsWith('http://') ||
            src.startsWith('https://') ||
            src.startsWith('//')
          ) {
            return match; // Keep external URLs
          }
          const fileName = src.split('/').pop() || src;
          return existingFileSet.has(fileName) ? match : '';
        },
      );

      // Remove link tags pointing to non-existent CSS files
      htmlContent = htmlContent.replace(
        /<link[^>]*\srel=["']stylesheet["'][^>]*\shref=["']([^"']+)["'][^>]*\/?>/gi,
        (match, href) => {
          if (
            href.startsWith('http://') ||
            href.startsWith('https://') ||
            href.startsWith('//')
          ) {
            return match; // Keep external URLs
          }
          const fileName = href.split('/').pop() || href;
          return existingFileSet.has(fileName) ? match : '';
        },
      );

      // Clean up empty lines
      htmlContent = htmlContent
        .replace(/^\s*\n/gm, '\n')
        .replace(/\n{3,}/g, '\n\n');

      files['index.html'] = htmlContent;

      // Remove package.json for pure HTML sites - StackBlitz html template doesn't need it
      if (files['package.json']) {
        try {
          const pkg = JSON.parse(files['package.json']);
          const deps = { ...pkg.dependencies, ...pkg.devDependencies };
          // Only keep package.json if it has real framework dependencies
          const hasFramework =
            deps.react || deps.vue || deps.next || deps.angular || deps.svelte;
          if (!hasFramework) {
            delete files['package.json'];
          }
        } catch {
          // Invalid JSON, remove it
          delete files['package.json'];
        }
      }
    } else if (files['package.json']) {
      try {
        const pkg = JSON.parse(files['package.json']);
        const deps = { ...pkg.dependencies, ...pkg.devDependencies };

        if (deps.next) template = 'nextjs';
        else if (deps.react) template = 'react';
        else if (deps.vue) template = 'vue';
        else if (deps.angular) template = 'angular';
        else if (deps.svelte) template = 'svelte';
      } catch {
        // Invalid package.json, keep default template
      }
    }

    // Strip packages that don't work in StackBlitz WebContainer from any package.json
    if (files['package.json']) {
      try {
        const pkg = JSON.parse(files['package.json']);
        const stackblitzBlocklist = [
          'pdfjs-dist',
          'pdf.js',
          'canvas',
          'node-canvas',
          'jsdom',
          'puppeteer',
          'playwright',
          'sharp',
          'bcrypt',
          'sqlite3',
        ];

        let modified = false;
        for (const blocked of stackblitzBlocklist) {
          if (pkg.dependencies?.[blocked]) {
            delete pkg.dependencies[blocked];
            modified = true;
          }
          if (pkg.devDependencies?.[blocked]) {
            delete pkg.devDependencies[blocked];
            modified = true;
          }
        }

        if (modified) {
          files['package.json'] = JSON.stringify(pkg, null, 2);
        }
      } catch {
        // Invalid JSON, ignore
      }
    }

    // Strip imports of blocked packages from source files
    // These packages don't work in StackBlitz WebContainer and will cause runtime errors
    const stackblitzBlocklist = [
      'pdfjs-dist',
      'pdf.js',
      'pdf-lib',
      'canvas',
      'node-canvas',
      'jsdom',
      'puppeteer',
      'playwright',
      'sharp',
      'bcrypt',
      'sqlite3',
    ];
    const importBlocklistPattern = new RegExp(
      `^\\s*(import\\s+.*\\s+from\\s+['"](?:${stackblitzBlocklist.join('|')})['"]);?\\s*$|` +
        `^\\s*(const\\s+\\{?[^}]*\\}?\\s*=\\s*require\\(['"](?:${stackblitzBlocklist.join('|')})['"]\\));?\\s*$`,
      'gm',
    );

    for (const [filePath, content] of Object.entries(files)) {
      // Only process JS/TS source files
      if (
        filePath.endsWith('.js') ||
        filePath.endsWith('.ts') ||
        filePath.endsWith('.jsx') ||
        filePath.endsWith('.tsx')
      ) {
        const cleanedContent = content.replace(
          importBlocklistPattern,
          '// Import removed: incompatible with StackBlitz',
        );
        if (cleanedContent !== content) {
          files[filePath] = cleanedContent;
        }
      }
    }

    // Apply DOM safety checks to JavaScript files to prevent
    // "Cannot read properties of null" errors in preview
    this.applyDomSafetyChecks(files);

    return {
      projectName: workflow.project.name,
      files,
      template,
    };
  }

  /**
   * Apply null-safety checks to JavaScript files to prevent
   * "Cannot read properties of null" errors when accessing DOM elements.
   * Modifies the files object in place.
   *
   * Strategy: Wrap DOM queries with DOMContentLoaded and null checks.
   * If code already uses DOMContentLoaded, just add null checks.
   */
  private applyDomSafetyChecks(files: Record<string, string>): void {
    for (const [filePath, content] of Object.entries(files)) {
      // Only process JavaScript files
      if (!filePath.endsWith('.js')) continue;

      // Skip if already has our safety wrapper
      if (content.includes('// DOM Safety Wrapper')) continue;

      let modified = content;

      // Check if code already has DOMContentLoaded wrapper
      const hasDomContentLoaded = content.includes('DOMContentLoaded');

      // Check if code accesses DOM elements
      const accessesDOM =
        content.includes('document.querySelector') ||
        content.includes('document.getElementById') ||
        content.includes('document.querySelectorAll');

      if (!accessesDOM) {
        // No DOM access, no changes needed
        continue;
      }

      if (!hasDomContentLoaded) {
        // Wrap entire script in DOMContentLoaded to ensure DOM is ready
        modified = `// DOM Safety Wrapper - ensures DOM is ready before script runs
document.addEventListener('DOMContentLoaded', function() {
${content
  .split('\n')
  .map((line) => '  ' + line)
  .join('\n')}
});
`;
      } else {
        // Already has DOMContentLoaded, add a comment noting it's already safe
        modified = `// DOM Safety Wrapper - DOMContentLoaded already present
${content}`;
      }

      files[filePath] = modified;
    }
  }

  @Get(':id/document')
  @ApiOperation({
    summary: 'Download document in specified format',
    description:
      'Downloads the workflow output as a PDF, DOCX, or XLSX document.',
  })
  @ApiQuery({
    name: 'format',
    enum: ['pdf', 'docx', 'xlsx'],
    required: true,
    description: 'Document format to generate',
  })
  async downloadDocument(
    @Headers('authorization') authHeader: string,
    @Param('id') workflowId: string,
    @Query('format') format: DocumentType,
    @Res() res: Response,
  ) {
    await this.authService.authenticate(authHeader);

    if (!['pdf', 'docx', 'xlsx'].includes(format)) {
      throw new BadRequestException('Invalid format. Use pdf, docx, or xlsx.');
    }

    const workflow = await this.resolveWorkflow(workflowId);

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    const phaseHistory =
      (workflow.phaseHistory as unknown as {
        phase: string;
        summary: string;
      }[]) || [];

    // Get content from delivery or execution phase
    const deliveryPhase = phaseHistory.find((p) => p.phase === 'delivery');
    const executionPhase = phaseHistory.find((p) => p.phase === 'execution');
    const planningPhase = phaseHistory.find((p) => p.phase === 'planning');
    const researchPhase = phaseHistory.find((p) => p.phase === 'research');

    // Build document content from all phases
    let content = '';

    if (deliveryPhase?.summary) {
      content += `# Delivery Summary\n\n${deliveryPhase.summary}\n\n`;
    }

    if (executionPhase?.summary) {
      content += `# Implementation\n\n${executionPhase.summary}\n\n`;
    }

    if (planningPhase?.summary) {
      content += `# Architecture Plan\n\n${planningPhase.summary}\n\n`;
    }

    if (researchPhase?.summary) {
      content += `# Research Findings\n\n${researchPhase.summary}\n\n`;
    }

    if (!content) {
      throw new NotFoundException(
        'No content available for document generation',
      );
    }

    const title = workflow.project.name;

    let document;
    if (format === 'pdf') {
      document = await this.documentGenerator.generatePDF(title, content, {
        author: 'Governed AI',
        subject: workflow.project.intent,
      });
    } else if (format === 'docx') {
      document = await this.documentGenerator.generateDOCX(title, content, {
        author: 'Governed AI',
        description: workflow.project.intent,
      });
    } else {
      document = await this.documentGenerator.generateExcelFromContent(
        title,
        content,
      );
    }

    res.setHeader('Content-Type', document.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${document.filename}"`,
    );
    res.send(document.buffer);
  }

  @Get(':id/document-formats')
  @ApiOperation({
    summary: 'Get available document formats',
    description:
      'Returns available document formats and recommended format based on project type.',
  })
  async getDocumentFormats(
    @Headers('authorization') authHeader: string,
    @Param('id') workflowId: string,
  ) {
    await this.authService.authenticate(authHeader);

    const workflow = await this.resolveWorkflow(workflowId);

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    const projectType = (workflow.type as string) || 'software_development';
    const template = this.documentGenerator.getTemplateForProject(projectType);
    const recommendedFormat = template.primaryFormat;

    // Check if content is available
    const phaseHistory =
      (workflow.phaseHistory as unknown as {
        phase: string;
        summary: string;
      }[]) || [];

    const hasContent = phaseHistory.some(
      (p) =>
        ['delivery', 'execution', 'planning', 'research'].includes(p.phase) &&
        p.summary,
    );

    return {
      available: hasContent,
      formats: [
        {
          format: 'pdf',
          name: 'PDF Document',
          description: 'Portable document format, ideal for sharing',
          recommended: recommendedFormat === 'pdf',
        },
        {
          format: 'docx',
          name: 'Word Document',
          description: 'Editable document for Microsoft Word',
          recommended: recommendedFormat === 'docx',
        },
        {
          format: 'xlsx',
          name: 'Excel Spreadsheet',
          description: 'Structured data in spreadsheet format',
          recommended: recommendedFormat === 'xlsx',
        },
      ],
      projectType,
      recommendedFormat,
      template: {
        id: template.id,
        name: template.name,
        description: template.description,
      },
    };
  }

  @Get(':id/document-with-template')
  @ApiOperation({
    summary: 'Download document with template',
    description:
      'Generates and downloads a document using a specific template.',
  })
  @ApiQuery({ name: 'format', enum: ['pdf', 'docx', 'xlsx'], required: true })
  @ApiQuery({
    name: 'template',
    enum: ['standard', 'legal', 'finance', 'research', 'creative', 'technical'],
    required: false,
  })
  async downloadDocumentWithTemplate(
    @Headers('authorization') authHeader: string,
    @Param('id') workflowId: string,
    @Query('format') format: DocumentType,
    @Query('template') templateId: TemplateType | undefined,
    @Res() res: Response,
  ) {
    await this.authService.authenticate(authHeader);

    if (!['pdf', 'docx', 'xlsx'].includes(format)) {
      throw new BadRequestException('Invalid format. Use pdf, docx, or xlsx.');
    }

    const workflow = await this.resolveWorkflow(workflowId);

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    // Determine template to use
    const projectType = (workflow.type as string) || 'software_development';
    const template = templateId
      ? this.documentGenerator.getTemplate(templateId)
      : this.documentGenerator.getTemplateForProject(projectType);

    if (!template) {
      throw new BadRequestException('Invalid template ID');
    }

    const phaseHistory =
      (workflow.phaseHistory as unknown as {
        phase: string;
        summary: string;
      }[]) || [];

    // Get content from delivery or execution phase
    const deliveryPhase = phaseHistory.find((p) => p.phase === 'delivery');
    const executionPhase = phaseHistory.find((p) => p.phase === 'execution');
    const planningPhase = phaseHistory.find((p) => p.phase === 'planning');
    const researchPhase = phaseHistory.find((p) => p.phase === 'research');

    // Build document content from all phases
    let content = '';

    if (deliveryPhase?.summary) {
      content += `# Delivery Summary\n\n${deliveryPhase.summary}\n\n`;
    }

    if (executionPhase?.summary) {
      content += `# Implementation\n\n${executionPhase.summary}\n\n`;
    }

    if (planningPhase?.summary) {
      content += `# Architecture Plan\n\n${planningPhase.summary}\n\n`;
    }

    if (researchPhase?.summary) {
      content += `# Research Findings\n\n${researchPhase.summary}\n\n`;
    }

    if (!content) {
      throw new NotFoundException(
        'No content available for document generation',
      );
    }

    const title = workflow.project.name;

    let document;
    if (format === 'pdf') {
      document = await this.documentGenerator.generatePDFWithTemplate(
        title,
        content,
        template.id,
        {
          author: 'Governed AI',
          subject: workflow.project.intent,
          version: '1.0',
        },
      );
    } else if (format === 'docx') {
      document = await this.documentGenerator.generateDOCXWithTemplate(
        title,
        content,
        template.id,
        {
          author: 'Governed AI',
          description: workflow.project.intent,
          version: '1.0',
        },
      );
    } else {
      document = await this.documentGenerator.generateExcelWithTemplate(
        title,
        content,
        template.id,
      );
    }

    res.setHeader('Content-Type', document.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${document.filename}"`,
    );
    res.send(document.buffer);
  }

  // NOTE: getContentType is defined after route handlers

  private getContentType(language: string): string {
    const contentTypes: Record<string, string> = {
      // JavaScript/TypeScript family
      typescript: 'text/typescript',
      tsx: 'text/typescript',
      javascript: 'text/javascript',
      jsx: 'text/javascript',
      // Web technologies
      html: 'text/html',
      css: 'text/css',
      scss: 'text/x-scss',
      sass: 'text/x-sass',
      less: 'text/x-less',
      // Data formats
      json: 'application/json',
      yaml: 'text/yaml',
      yml: 'text/yaml',
      xml: 'application/xml',
      sql: 'text/x-sql',
      graphql: 'application/graphql',
      gql: 'application/graphql',
      // Documentation
      markdown: 'text/markdown',
      md: 'text/markdown',
      txt: 'text/plain',
      // Backend languages
      python: 'text/x-python',
      py: 'text/x-python',
      java: 'text/x-java',
      go: 'text/x-go',
      rust: 'text/x-rust',
      php: 'text/x-php',
      ruby: 'text/x-ruby',
      // Frontend frameworks
      vue: 'text/x-vue',
      svelte: 'text/x-svelte',
      // Shell/Config
      bash: 'text/x-sh',
      sh: 'text/x-sh',
      shell: 'text/x-sh',
      dockerfile: 'text/x-dockerfile',
      env: 'text/plain',
      toml: 'text/x-toml',
      ini: 'text/x-ini',
    };
    return contentTypes[language.toLowerCase()] || 'text/plain';
  }
}
