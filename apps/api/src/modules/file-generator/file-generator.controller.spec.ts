import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { FileGeneratorController } from './file-generator.controller';
import { FileGeneratorService } from './file-generator.service';
import { DocumentGeneratorService } from './document-generator.service';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../../prisma/prisma.service';
import { DOCUMENT_TEMPLATES } from './document-templates';

describe('FileGeneratorController', () => {
  let controller: FileGeneratorController;
  let fileGeneratorService: jest.Mocked<FileGeneratorService>;
  let documentGeneratorService: jest.Mocked<DocumentGeneratorService>;
  let authService: jest.Mocked<AuthService>;
  let prismaService: jest.Mocked<PrismaService>;

  const mockWorkflow = {
    id: 'workflow-123',
    type: 'software_development',
    phaseHistory: [
      { phase: 'research', summary: 'Research findings here' },
      { phase: 'planning', summary: 'Planning summary' },
      {
        phase: 'execution',
        summary: '```typescript\n// src/index.ts\nconsole.log("hello");\n```',
      },
      { phase: 'delivery', summary: 'Delivery summary' },
    ],
    project: {
      id: 'project-123',
      name: 'Test Project',
      intent: 'Build a test application',
    },
  };

  const mockResponse = () => {
    const res: any = {};
    res.setHeader = jest.fn().mockReturnValue(res);
    res.send = jest.fn().mockReturnValue(res);
    res.pipe = jest.fn().mockReturnValue(res);
    return res;
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [FileGeneratorController],
      providers: [
        {
          provide: FileGeneratorService,
          useValue: {
            parseCodeBlocks: jest.fn(),
            generatePackageJson: jest.fn(),
            generateReadme: jest.fn(),
            createZipStream: jest.fn(),
          },
        },
        {
          provide: DocumentGeneratorService,
          useValue: {
            generatePDF: jest.fn(),
            generateDOCX: jest.fn(),
            generateExcelFromContent: jest.fn(),
            generatePDFWithTemplate: jest.fn(),
            generateDOCXWithTemplate: jest.fn(),
            generateExcelWithTemplate: jest.fn(),
            getAvailableTemplates: jest.fn(),
            getTemplate: jest.fn(),
            getTemplateForProject: jest.fn(),
          },
        },
        {
          provide: AuthService,
          useValue: {
            authenticate: jest.fn(),
          },
        },
        {
          provide: PrismaService,
          useValue: {
            workflow: {
              findUnique: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    controller = module.get<FileGeneratorController>(FileGeneratorController);
    fileGeneratorService = module.get(FileGeneratorService);
    documentGeneratorService = module.get(DocumentGeneratorService);
    authService = module.get(AuthService);
    prismaService = module.get(PrismaService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('listFiles', () => {
    it('should return list of files', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      fileGeneratorService.parseCodeBlocks.mockReturnValue([
        {
          path: 'src/index.ts',
          content: 'console.log("hello")',
          language: 'typescript',
        },
      ]);

      const result = await controller.listFiles('Bearer token', 'workflow-123');

      expect(result.fileCount).toBe(1);
      expect(result.files).toHaveLength(1);
      expect(result.files[0].path).toBe('src/index.ts');
    });

    it('should throw NotFoundException when workflow not found', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        controller.listFiles('Bearer token', 'invalid-id'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should return empty files when no execution phase', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue({
        ...mockWorkflow,
        phaseHistory: [],
      });

      const result = await controller.listFiles('Bearer token', 'workflow-123');

      expect(result.files).toEqual([]);
      expect(result.message).toBe('No execution output found');
    });
  });

  describe('downloadFile', () => {
    it('should download a single file', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      fileGeneratorService.parseCodeBlocks.mockReturnValue([
        {
          path: 'src/index.ts',
          content: 'console.log("hello")',
          language: 'typescript',
        },
      ]);

      const res = mockResponse();
      await controller.downloadFile(
        'Bearer token',
        'workflow-123',
        'src/index.ts',
        res,
      );

      expect(res.setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'text/typescript',
      );
      expect(res.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        'attachment; filename="index.ts"',
      );
      expect(res.send).toHaveBeenCalledWith('console.log("hello")');
    });

    it('should throw NotFoundException when file not found', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      fileGeneratorService.parseCodeBlocks.mockReturnValue([]);

      const res = mockResponse();
      await expect(
        controller.downloadFile(
          'Bearer token',
          'workflow-123',
          'nonexistent.ts',
          res,
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('downloadZip', () => {
    it('should download project as zip', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      fileGeneratorService.parseCodeBlocks.mockReturnValue([
        { path: 'src/index.ts', content: 'code', language: 'typescript' },
      ]);
      fileGeneratorService.generatePackageJson.mockReturnValue({
        name: 'test-project',
        dependencies: {},
      });
      fileGeneratorService.generateReadme.mockReturnValue('# README');

      const mockZipStream = { pipe: jest.fn() };
      fileGeneratorService.createZipStream.mockReturnValue(
        mockZipStream as any,
      );

      const res = mockResponse();
      await controller.downloadZip('Bearer token', 'workflow-123', 'zip', res);

      expect(res.setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'application/zip',
      );
      expect(mockZipStream.pipe).toHaveBeenCalledWith(res);
    });

    it('should throw NotFoundException when no files extracted', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      fileGeneratorService.parseCodeBlocks.mockReturnValue([]);

      const res = mockResponse();
      await expect(
        controller.downloadZip('Bearer token', 'workflow-123', 'zip', res),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getPreviewData', () => {
    it('should return preview data for StackBlitz', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      fileGeneratorService.parseCodeBlocks.mockReturnValue([
        { path: 'src/index.ts', content: 'code', language: 'typescript' },
      ]);
      fileGeneratorService.generatePackageJson.mockReturnValue({
        name: 'test',
        dependencies: { react: '^18.0.0' },
        devDependencies: {},
      });

      const result = await controller.getPreviewData(
        'Bearer token',
        'workflow-123',
      );

      expect(result.files['src/index.ts']).toBeDefined();
      expect(result.template).toBe('react');
    });

    it('should detect nextjs template', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      fileGeneratorService.parseCodeBlocks.mockReturnValue([]);
      fileGeneratorService.generatePackageJson.mockReturnValue({
        name: 'test',
        dependencies: { next: '^14.0.0' },
        devDependencies: {},
      });

      const result = await controller.getPreviewData(
        'Bearer token',
        'workflow-123',
      );

      expect(result.template).toBe('nextjs');
    });
  });

  describe('downloadDocument', () => {
    it('should download PDF document', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      documentGeneratorService.generatePDF.mockResolvedValue({
        filename: 'test.pdf',
        contentType: 'application/pdf',
        buffer: Buffer.from('pdf content'),
      });

      const res = mockResponse();
      await controller.downloadDocument(
        'Bearer token',
        'workflow-123',
        'pdf',
        res,
      );

      expect(documentGeneratorService.generatePDF).toHaveBeenCalled();
      expect(res.setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'application/pdf',
      );
    });

    it('should download DOCX document', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      documentGeneratorService.generateDOCX.mockResolvedValue({
        filename: 'test.docx',
        contentType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: Buffer.from('docx content'),
      });

      const res = mockResponse();
      await controller.downloadDocument(
        'Bearer token',
        'workflow-123',
        'docx',
        res,
      );

      expect(documentGeneratorService.generateDOCX).toHaveBeenCalled();
    });

    it('should download XLSX document', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      documentGeneratorService.generateExcelFromContent.mockResolvedValue({
        filename: 'test.xlsx',
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: Buffer.from('xlsx content'),
      });

      const res = mockResponse();
      await controller.downloadDocument(
        'Bearer token',
        'workflow-123',
        'xlsx',
        res,
      );

      expect(
        documentGeneratorService.generateExcelFromContent,
      ).toHaveBeenCalled();
    });

    it('should throw BadRequestException for invalid format', async () => {
      const res = mockResponse();
      await expect(
        controller.downloadDocument(
          'Bearer token',
          'workflow-123',
          'invalid' as any,
          res,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException when no content available', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue({
        ...mockWorkflow,
        phaseHistory: [],
      });

      const res = mockResponse();
      await expect(
        controller.downloadDocument('Bearer token', 'workflow-123', 'pdf', res),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getDocumentFormats', () => {
    it('should return available formats with recommendations', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      documentGeneratorService.getTemplateForProject.mockReturnValue(
        DOCUMENT_TEMPLATES.technical,
      );

      const result = await controller.getDocumentFormats(
        'Bearer token',
        'workflow-123',
      );

      expect(result.available).toBe(true);
      expect(result.formats).toHaveLength(3);
      expect(result.template).toBeDefined();
    });

    it('should return available=false when no content', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue({
        ...mockWorkflow,
        phaseHistory: [],
      });
      documentGeneratorService.getTemplateForProject.mockReturnValue(
        DOCUMENT_TEMPLATES.standard,
      );

      const result = await controller.getDocumentFormats(
        'Bearer token',
        'workflow-123',
      );

      expect(result.available).toBe(false);
    });
  });

  describe('getTemplates', () => {
    it('should return all available templates', async () => {
      documentGeneratorService.getAvailableTemplates.mockReturnValue(
        Object.values(DOCUMENT_TEMPLATES),
      );

      const result = await controller.getTemplates('Bearer token');

      expect(result.templates).toHaveLength(6);
      expect(result.templates[0]).toHaveProperty('id');
      expect(result.templates[0]).toHaveProperty('name');
      expect(result.templates[0]).toHaveProperty('sections');
    });
  });

  describe('downloadDocumentWithTemplate', () => {
    it('should download PDF with specified template', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      documentGeneratorService.getTemplate.mockReturnValue(
        DOCUMENT_TEMPLATES.legal,
      );
      documentGeneratorService.generatePDFWithTemplate.mockResolvedValue({
        filename: 'test.pdf',
        contentType: 'application/pdf',
        buffer: Buffer.from('pdf content'),
      });

      const res = mockResponse();
      await controller.downloadDocumentWithTemplate(
        'Bearer token',
        'workflow-123',
        'pdf',
        'legal',
        res,
      );

      expect(
        documentGeneratorService.generatePDFWithTemplate,
      ).toHaveBeenCalledWith(
        'Test Project',
        expect.any(String),
        'legal',
        expect.any(Object),
      );
    });

    it('should use auto-detected template when not specified', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      documentGeneratorService.getTemplateForProject.mockReturnValue(
        DOCUMENT_TEMPLATES.technical,
      );
      documentGeneratorService.generatePDFWithTemplate.mockResolvedValue({
        filename: 'test.pdf',
        contentType: 'application/pdf',
        buffer: Buffer.from('pdf content'),
      });

      const res = mockResponse();
      await controller.downloadDocumentWithTemplate(
        'Bearer token',
        'workflow-123',
        'pdf',
        undefined,
        res,
      );

      expect(documentGeneratorService.getTemplateForProject).toHaveBeenCalled();
    });

    it('should download DOCX with template', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      documentGeneratorService.getTemplate.mockReturnValue(
        DOCUMENT_TEMPLATES.creative,
      );
      documentGeneratorService.generateDOCXWithTemplate.mockResolvedValue({
        filename: 'test.docx',
        contentType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: Buffer.from('docx content'),
      });

      const res = mockResponse();
      await controller.downloadDocumentWithTemplate(
        'Bearer token',
        'workflow-123',
        'docx',
        'creative',
        res,
      );

      expect(
        documentGeneratorService.generateDOCXWithTemplate,
      ).toHaveBeenCalled();
    });

    it('should download XLSX with template', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      documentGeneratorService.getTemplate.mockReturnValue(
        DOCUMENT_TEMPLATES.finance,
      );
      documentGeneratorService.generateExcelWithTemplate.mockResolvedValue({
        filename: 'test.xlsx',
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: Buffer.from('xlsx content'),
      });

      const res = mockResponse();
      await controller.downloadDocumentWithTemplate(
        'Bearer token',
        'workflow-123',
        'xlsx',
        'finance',
        res,
      );

      expect(
        documentGeneratorService.generateExcelWithTemplate,
      ).toHaveBeenCalled();
    });

    it('should throw BadRequestException for invalid template', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      documentGeneratorService.getTemplate.mockReturnValue(undefined);

      const res = mockResponse();
      await expect(
        controller.downloadDocumentWithTemplate(
          'Bearer token',
          'workflow-123',
          'pdf',
          'invalid' as any,
          res,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Authentication', () => {
    it('should call authenticate for all endpoints', async () => {
      (prismaService.workflow.findUnique as jest.Mock).mockResolvedValue(
        mockWorkflow,
      );
      fileGeneratorService.parseCodeBlocks.mockReturnValue([]);

      await controller.listFiles('Bearer token', 'workflow-123');

      expect(authService.authenticate).toHaveBeenCalledWith('Bearer token');
    });
  });
});
