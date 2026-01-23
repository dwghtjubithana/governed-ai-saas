import {
  DOCUMENT_TEMPLATES,
  TemplateType,
  DocumentTemplate,
  getTemplateForProjectType,
  getAllTemplates,
  getTemplateById,
} from './document-templates';

describe('DocumentTemplates', () => {
  describe('DOCUMENT_TEMPLATES', () => {
    it('should have all 6 template types defined', () => {
      const templateTypes: TemplateType[] = [
        'standard',
        'legal',
        'finance',
        'research',
        'creative',
        'technical',
      ];

      templateTypes.forEach((type) => {
        expect(DOCUMENT_TEMPLATES[type]).toBeDefined();
      });
    });

    it('should have valid structure for each template', () => {
      Object.values(DOCUMENT_TEMPLATES).forEach((template) => {
        expect(template.id).toBeDefined();
        expect(template.name).toBeDefined();
        expect(template.description).toBeDefined();
        expect(template.recommendedFormats).toBeInstanceOf(Array);
        expect(template.recommendedFormats.length).toBeGreaterThan(0);
        expect(['pdf', 'docx', 'xlsx']).toContain(template.primaryFormat);
        expect(template.sections).toBeInstanceOf(Array);
        expect(template.styles).toBeDefined();
        expect(template.styles.headerColor).toBeDefined();
        expect(template.styles.accentColor).toBeDefined();
        expect(template.styles.fontFamily).toBeDefined();
        expect(template.styles.fontSize).toBeDefined();
        expect(template.metadata).toBeDefined();
      });
    });

    describe('standard template', () => {
      const template = DOCUMENT_TEMPLATES.standard;

      it('should have correct id and name', () => {
        expect(template.id).toBe('standard');
        expect(template.name).toBe('Standard Document');
      });

      it('should recommend pdf as primary format', () => {
        expect(template.primaryFormat).toBe('pdf');
      });

      it('should have required sections', () => {
        const requiredSections = template.sections.filter((s) => s.required);
        expect(requiredSections.length).toBeGreaterThan(0);
        expect(requiredSections.map((s) => s.id)).toContain(
          'executive_summary',
        );
      });

      it('should include TOC in metadata', () => {
        expect(template.metadata.includeTableOfContents).toBe(true);
        expect(template.metadata.includePageNumbers).toBe(true);
      });
    });

    describe('legal template', () => {
      const template = DOCUMENT_TEMPLATES.legal;

      it('should have correct id and name', () => {
        expect(template.id).toBe('legal');
        expect(template.name).toBe('Legal Document');
      });

      it('should recommend docx as primary format', () => {
        expect(template.primaryFormat).toBe('docx');
      });

      it('should have legal-specific sections', () => {
        const sectionIds = template.sections.map((s) => s.id);
        expect(sectionIds).toContain('parties');
        expect(sectionIds).toContain('terms');
        expect(sectionIds).toContain('signatures');
      });

      it('should have DRAFT watermark', () => {
        expect(template.metadata.watermark).toBe('DRAFT');
      });

      it('should use Times-Roman font', () => {
        expect(template.styles.fontFamily).toBe('Times-Roman');
      });
    });

    describe('finance template', () => {
      const template = DOCUMENT_TEMPLATES.finance;

      it('should have correct id and name', () => {
        expect(template.id).toBe('finance');
        expect(template.name).toBe('Financial Report');
      });

      it('should recommend xlsx as primary format', () => {
        expect(template.primaryFormat).toBe('xlsx');
      });

      it('should have finance-specific sections', () => {
        const sectionIds = template.sections.map((s) => s.id);
        expect(sectionIds).toContain('financial_overview');
        expect(sectionIds).toContain('kpis');
        expect(sectionIds).toContain('recommendations');
      });
    });

    describe('research template', () => {
      const template = DOCUMENT_TEMPLATES.research;

      it('should have correct id and name', () => {
        expect(template.id).toBe('research');
        expect(template.name).toBe('Research Report');
      });

      it('should recommend pdf as primary format', () => {
        expect(template.primaryFormat).toBe('pdf');
      });

      it('should have academic sections', () => {
        const sectionIds = template.sections.map((s) => s.id);
        expect(sectionIds).toContain('abstract');
        expect(sectionIds).toContain('methodology');
        expect(sectionIds).toContain('references');
      });

      it('should not include version number', () => {
        expect(template.metadata.includeVersion).toBe(false);
      });
    });

    describe('creative template', () => {
      const template = DOCUMENT_TEMPLATES.creative;

      it('should have correct id and name', () => {
        expect(template.id).toBe('creative');
        expect(template.name).toBe('Creative Brief');
      });

      it('should have creative-specific sections', () => {
        const sectionIds = template.sections.map((s) => s.id);
        expect(sectionIds).toContain('target_audience');
        expect(sectionIds).toContain('key_messages');
        expect(sectionIds).toContain('tone_style');
      });

      it('should not include TOC', () => {
        expect(template.metadata.includeTableOfContents).toBe(false);
      });

      it('should have larger title font', () => {
        expect(template.styles.fontSize.title).toBe(28);
      });
    });

    describe('technical template', () => {
      const template = DOCUMENT_TEMPLATES.technical;

      it('should have correct id and name', () => {
        expect(template.id).toBe('technical');
        expect(template.name).toBe('Technical Documentation');
      });

      it('should have technical sections', () => {
        const sectionIds = template.sections.map((s) => s.id);
        expect(sectionIds).toContain('architecture');
        expect(sectionIds).toContain('requirements');
        expect(sectionIds).toContain('api_reference');
      });

      it('should use Courier font for code-like appearance', () => {
        expect(template.styles.fontFamily).toBe('Courier');
      });
    });
  });

  describe('getTemplateForProjectType', () => {
    it('should return technical template for software projects', () => {
      expect(getTemplateForProjectType('software').id).toBe('technical');
      expect(getTemplateForProjectType('web-app').id).toBe('technical');
      expect(getTemplateForProjectType('mobile-app').id).toBe('technical');
      expect(getTemplateForProjectType('api').id).toBe('technical');
    });

    it('should return legal template for legal projects', () => {
      expect(getTemplateForProjectType('legal').id).toBe('legal');
      expect(getTemplateForProjectType('contract').id).toBe('legal');
      expect(getTemplateForProjectType('agreement').id).toBe('legal');
    });

    it('should return finance template for financial projects', () => {
      expect(getTemplateForProjectType('finance').id).toBe('finance');
      expect(getTemplateForProjectType('financial').id).toBe('finance');
      expect(getTemplateForProjectType('budget').id).toBe('finance');
      expect(getTemplateForProjectType('analysis').id).toBe('finance');
    });

    it('should return research template for research projects', () => {
      expect(getTemplateForProjectType('research').id).toBe('research');
      expect(getTemplateForProjectType('academic').id).toBe('research');
      expect(getTemplateForProjectType('study').id).toBe('research');
    });

    it('should return creative template for creative projects', () => {
      expect(getTemplateForProjectType('creative').id).toBe('creative');
      expect(getTemplateForProjectType('marketing').id).toBe('creative');
      expect(getTemplateForProjectType('design').id).toBe('creative');
      expect(getTemplateForProjectType('branding').id).toBe('creative');
    });

    it('should return standard template for unknown project types', () => {
      expect(getTemplateForProjectType('unknown').id).toBe('standard');
      expect(getTemplateForProjectType('random').id).toBe('standard');
      expect(getTemplateForProjectType('').id).toBe('standard');
    });

    it('should be case-insensitive', () => {
      expect(getTemplateForProjectType('SOFTWARE').id).toBe('technical');
      expect(getTemplateForProjectType('Legal').id).toBe('legal');
      expect(getTemplateForProjectType('FINANCE').id).toBe('finance');
    });

    it('should match partial project type names', () => {
      expect(getTemplateForProjectType('my-software-project').id).toBe(
        'technical',
      );
      expect(getTemplateForProjectType('legal-document-review').id).toBe(
        'legal',
      );
      expect(getTemplateForProjectType('financial-report-q4').id).toBe(
        'finance',
      );
    });
  });

  describe('getAllTemplates', () => {
    it('should return all 6 templates', () => {
      const templates = getAllTemplates();
      expect(templates).toHaveLength(6);
    });

    it('should return an array of DocumentTemplate objects', () => {
      const templates = getAllTemplates();
      templates.forEach((template) => {
        expect(template.id).toBeDefined();
        expect(template.name).toBeDefined();
        expect(template.sections).toBeDefined();
      });
    });

    it('should include all template types', () => {
      const templates = getAllTemplates();
      const ids = templates.map((t) => t.id);
      expect(ids).toContain('standard');
      expect(ids).toContain('legal');
      expect(ids).toContain('finance');
      expect(ids).toContain('research');
      expect(ids).toContain('creative');
      expect(ids).toContain('technical');
    });
  });

  describe('getTemplateById', () => {
    it('should return correct template for valid ids', () => {
      expect(getTemplateById('standard')?.id).toBe('standard');
      expect(getTemplateById('legal')?.id).toBe('legal');
      expect(getTemplateById('finance')?.id).toBe('finance');
      expect(getTemplateById('research')?.id).toBe('research');
      expect(getTemplateById('creative')?.id).toBe('creative');
      expect(getTemplateById('technical')?.id).toBe('technical');
    });

    it('should return undefined for invalid ids', () => {
      expect(getTemplateById('invalid' as TemplateType)).toBeUndefined();
      expect(getTemplateById('' as TemplateType)).toBeUndefined();
    });

    it('should return full template object', () => {
      const template = getTemplateById('legal');
      expect(template).toBeDefined();
      expect(template?.name).toBe('Legal Document');
      expect(template?.primaryFormat).toBe('docx');
      expect(template?.sections.length).toBeGreaterThan(0);
    });
  });
});
