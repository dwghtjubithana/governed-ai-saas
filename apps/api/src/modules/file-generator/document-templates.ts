/**
 * Document Templates for different project types
 * Each template defines structure, styling, and sections for generated documents
 */

export type TemplateType =
  | 'standard'
  | 'legal'
  | 'finance'
  | 'research'
  | 'creative'
  | 'technical';

export interface TemplateSection {
  id: string;
  title: string;
  required: boolean;
  description: string;
  defaultContent?: string;
}

export interface DocumentTemplate {
  id: TemplateType;
  name: string;
  description: string;
  recommendedFormats: ('pdf' | 'docx' | 'xlsx')[];
  primaryFormat: 'pdf' | 'docx' | 'xlsx';
  sections: TemplateSection[];
  styles: {
    headerColor: string;
    accentColor: string;
    fontFamily: string;
    fontSize: {
      title: number;
      heading: number;
      body: number;
    };
  };
  metadata: {
    includeTableOfContents: boolean;
    includePageNumbers: boolean;
    includeDate: boolean;
    includeVersion: boolean;
    watermark?: string;
  };
}

export const DOCUMENT_TEMPLATES: Record<TemplateType, DocumentTemplate> = {
  standard: {
    id: 'standard',
    name: 'Standard Document',
    description: 'General purpose document template suitable for most projects',
    recommendedFormats: ['pdf', 'docx'],
    primaryFormat: 'pdf',
    sections: [
      {
        id: 'executive_summary',
        title: 'Executive Summary',
        required: true,
        description: 'High-level overview of the project',
      },
      {
        id: 'overview',
        title: 'Project Overview',
        required: true,
        description: 'Detailed project description and goals',
      },
      {
        id: 'methodology',
        title: 'Methodology',
        required: false,
        description: 'Approach and methods used',
      },
      {
        id: 'results',
        title: 'Results & Deliverables',
        required: true,
        description: 'Key outcomes and deliverables',
      },
      {
        id: 'recommendations',
        title: 'Recommendations',
        required: false,
        description: 'Suggested next steps',
      },
      {
        id: 'appendix',
        title: 'Appendix',
        required: false,
        description: 'Supporting materials and references',
      },
    ],
    styles: {
      headerColor: '#1e293b',
      accentColor: '#3B82F6',
      fontFamily: 'Helvetica',
      fontSize: { title: 24, heading: 16, body: 11 },
    },
    metadata: {
      includeTableOfContents: true,
      includePageNumbers: true,
      includeDate: true,
      includeVersion: true,
    },
  },

  legal: {
    id: 'legal',
    name: 'Legal Document',
    description:
      'Formal template for contracts, agreements, and legal documents',
    recommendedFormats: ['pdf', 'docx'],
    primaryFormat: 'docx',
    sections: [
      {
        id: 'parties',
        title: 'Parties',
        required: true,
        description: 'Identifying information for all parties involved',
      },
      {
        id: 'recitals',
        title: 'Recitals',
        required: false,
        description: 'Background and context (WHEREAS clauses)',
      },
      {
        id: 'definitions',
        title: 'Definitions',
        required: true,
        description: 'Defined terms used throughout the document',
      },
      {
        id: 'terms',
        title: 'Terms and Conditions',
        required: true,
        description: 'Main contractual provisions',
      },
      {
        id: 'representations',
        title: 'Representations and Warranties',
        required: false,
        description: 'Statements of fact by parties',
      },
      {
        id: 'indemnification',
        title: 'Indemnification',
        required: false,
        description: 'Liability and indemnity clauses',
      },
      {
        id: 'termination',
        title: 'Termination',
        required: false,
        description: 'Conditions for ending the agreement',
      },
      {
        id: 'miscellaneous',
        title: 'Miscellaneous Provisions',
        required: true,
        description: 'General provisions (governing law, notices, etc.)',
      },
      {
        id: 'signatures',
        title: 'Signatures',
        required: true,
        description: 'Signature blocks for all parties',
      },
      {
        id: 'exhibits',
        title: 'Exhibits',
        required: false,
        description: 'Attached schedules and exhibits',
      },
    ],
    styles: {
      headerColor: '#1a1a2e',
      accentColor: '#16213e',
      fontFamily: 'Times-Roman',
      fontSize: { title: 18, heading: 14, body: 12 },
    },
    metadata: {
      includeTableOfContents: true,
      includePageNumbers: true,
      includeDate: true,
      includeVersion: true,
      watermark: 'DRAFT',
    },
  },

  finance: {
    id: 'finance',
    name: 'Financial Report',
    description: 'Template for financial analysis, budgets, and reports',
    recommendedFormats: ['xlsx', 'pdf'],
    primaryFormat: 'xlsx',
    sections: [
      {
        id: 'executive_summary',
        title: 'Executive Summary',
        required: true,
        description: 'Key financial highlights',
      },
      {
        id: 'financial_overview',
        title: 'Financial Overview',
        required: true,
        description: 'Summary of financial position',
      },
      {
        id: 'revenue_analysis',
        title: 'Revenue Analysis',
        required: false,
        description: 'Breakdown of revenue streams',
      },
      {
        id: 'expense_breakdown',
        title: 'Expense Breakdown',
        required: false,
        description: 'Detailed expense categories',
      },
      {
        id: 'projections',
        title: 'Financial Projections',
        required: false,
        description: 'Future financial forecasts',
      },
      {
        id: 'cash_flow',
        title: 'Cash Flow Statement',
        required: false,
        description: 'Cash flow analysis',
      },
      {
        id: 'balance_sheet',
        title: 'Balance Sheet',
        required: false,
        description: 'Assets, liabilities, and equity',
      },
      {
        id: 'kpis',
        title: 'Key Performance Indicators',
        required: true,
        description: 'Critical financial metrics',
      },
      {
        id: 'risks',
        title: 'Risk Assessment',
        required: false,
        description: 'Financial risks and mitigation',
      },
      {
        id: 'recommendations',
        title: 'Recommendations',
        required: true,
        description: 'Financial recommendations',
      },
    ],
    styles: {
      headerColor: '#065f46',
      accentColor: '#10B981',
      fontFamily: 'Helvetica',
      fontSize: { title: 20, heading: 14, body: 10 },
    },
    metadata: {
      includeTableOfContents: true,
      includePageNumbers: true,
      includeDate: true,
      includeVersion: true,
    },
  },

  research: {
    id: 'research',
    name: 'Research Report',
    description: 'Academic and research-style document template',
    recommendedFormats: ['pdf', 'docx'],
    primaryFormat: 'pdf',
    sections: [
      {
        id: 'abstract',
        title: 'Abstract',
        required: true,
        description: 'Brief summary of the research',
      },
      {
        id: 'introduction',
        title: 'Introduction',
        required: true,
        description: 'Background and research questions',
      },
      {
        id: 'literature_review',
        title: 'Literature Review',
        required: false,
        description: 'Review of existing research',
      },
      {
        id: 'methodology',
        title: 'Methodology',
        required: true,
        description: 'Research methods and approach',
      },
      {
        id: 'results',
        title: 'Results',
        required: true,
        description: 'Research findings and data',
      },
      {
        id: 'discussion',
        title: 'Discussion',
        required: true,
        description: 'Interpretation of results',
      },
      {
        id: 'conclusion',
        title: 'Conclusion',
        required: true,
        description: 'Summary and implications',
      },
      {
        id: 'future_work',
        title: 'Future Work',
        required: false,
        description: 'Suggestions for further research',
      },
      {
        id: 'references',
        title: 'References',
        required: true,
        description: 'Citations and bibliography',
      },
      {
        id: 'appendices',
        title: 'Appendices',
        required: false,
        description: 'Supplementary materials',
      },
    ],
    styles: {
      headerColor: '#1e3a5f',
      accentColor: '#3B82F6',
      fontFamily: 'Times-Roman',
      fontSize: { title: 22, heading: 14, body: 11 },
    },
    metadata: {
      includeTableOfContents: true,
      includePageNumbers: true,
      includeDate: true,
      includeVersion: false,
    },
  },

  creative: {
    id: 'creative',
    name: 'Creative Brief',
    description:
      'Template for creative projects, marketing, and design documents',
    recommendedFormats: ['pdf', 'docx'],
    primaryFormat: 'pdf',
    sections: [
      {
        id: 'project_overview',
        title: 'Project Overview',
        required: true,
        description: 'Creative vision and goals',
      },
      {
        id: 'target_audience',
        title: 'Target Audience',
        required: true,
        description: 'Who the creative is for',
      },
      {
        id: 'key_messages',
        title: 'Key Messages',
        required: true,
        description: 'Core messages to communicate',
      },
      {
        id: 'tone_style',
        title: 'Tone & Style',
        required: true,
        description: 'Voice, tone, and visual style',
      },
      {
        id: 'deliverables',
        title: 'Deliverables',
        required: true,
        description: 'What will be produced',
      },
      {
        id: 'timeline',
        title: 'Timeline',
        required: false,
        description: 'Project milestones and deadlines',
      },
      {
        id: 'budget',
        title: 'Budget',
        required: false,
        description: 'Resource allocation',
      },
      {
        id: 'success_metrics',
        title: 'Success Metrics',
        required: false,
        description: 'How success will be measured',
      },
      {
        id: 'inspiration',
        title: 'Inspiration & References',
        required: false,
        description: 'Examples and mood boards',
      },
      {
        id: 'approval',
        title: 'Approval & Sign-off',
        required: true,
        description: 'Stakeholder approval',
      },
    ],
    styles: {
      headerColor: '#7c3aed',
      accentColor: '#8B5CF6',
      fontFamily: 'Helvetica',
      fontSize: { title: 28, heading: 18, body: 11 },
    },
    metadata: {
      includeTableOfContents: false,
      includePageNumbers: true,
      includeDate: true,
      includeVersion: true,
    },
  },

  technical: {
    id: 'technical',
    name: 'Technical Documentation',
    description:
      'Template for technical specs, API docs, and system documentation',
    recommendedFormats: ['pdf', 'docx'],
    primaryFormat: 'pdf',
    sections: [
      {
        id: 'overview',
        title: 'Overview',
        required: true,
        description: 'System/feature overview',
      },
      {
        id: 'architecture',
        title: 'Architecture',
        required: true,
        description: 'System architecture and design',
      },
      {
        id: 'requirements',
        title: 'Requirements',
        required: true,
        description: 'Functional and non-functional requirements',
      },
      {
        id: 'api_reference',
        title: 'API Reference',
        required: false,
        description: 'API endpoints and usage',
      },
      {
        id: 'data_models',
        title: 'Data Models',
        required: false,
        description: 'Database schemas and models',
      },
      {
        id: 'integration',
        title: 'Integration Guide',
        required: false,
        description: 'How to integrate with the system',
      },
      {
        id: 'security',
        title: 'Security Considerations',
        required: false,
        description: 'Security measures and best practices',
      },
      {
        id: 'deployment',
        title: 'Deployment',
        required: false,
        description: 'Deployment instructions',
      },
      {
        id: 'troubleshooting',
        title: 'Troubleshooting',
        required: false,
        description: 'Common issues and solutions',
      },
      {
        id: 'changelog',
        title: 'Changelog',
        required: false,
        description: 'Version history',
      },
    ],
    styles: {
      headerColor: '#0f172a',
      accentColor: '#06B6D4',
      fontFamily: 'Courier',
      fontSize: { title: 22, heading: 14, body: 10 },
    },
    metadata: {
      includeTableOfContents: true,
      includePageNumbers: true,
      includeDate: true,
      includeVersion: true,
    },
  },
};

/**
 * Get template based on project type
 */
export function getTemplateForProjectType(
  projectType: string,
): DocumentTemplate {
  const typeMapping: Record<string, TemplateType> = {
    software: 'technical',
    'web-app': 'technical',
    'mobile-app': 'technical',
    api: 'technical',
    legal: 'legal',
    contract: 'legal',
    agreement: 'legal',
    finance: 'finance',
    financial: 'finance',
    budget: 'finance',
    analysis: 'finance',
    research: 'research',
    academic: 'research',
    study: 'research',
    creative: 'creative',
    marketing: 'creative',
    design: 'creative',
    branding: 'creative',
  };

  const lowerType = projectType.toLowerCase();

  for (const [keyword, template] of Object.entries(typeMapping)) {
    if (lowerType.includes(keyword)) {
      return DOCUMENT_TEMPLATES[template];
    }
  }

  return DOCUMENT_TEMPLATES.standard;
}

/**
 * Get all available templates
 */
export function getAllTemplates(): DocumentTemplate[] {
  return Object.values(DOCUMENT_TEMPLATES);
}

/**
 * Get template by ID
 */
export function getTemplateById(
  id: TemplateType,
): DocumentTemplate | undefined {
  return DOCUMENT_TEMPLATES[id];
}
