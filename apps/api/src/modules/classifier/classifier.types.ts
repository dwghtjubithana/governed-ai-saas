import { ProjectType } from '@prisma/client';

export interface ClassificationResult {
  projectType: ProjectType;
  teamType: TeamType;
  complexity: ComplexityLevel;
  estimatedPhases: number;
  clarifyingQuestions: string[] | null;
  scope: ProjectScope;
  confidence: number;
  riskAssessment?: RiskAssessment;
}

/**
 * Risk assessment for a project.
 * Used to flag high-risk projects that may need expert review.
 */
export interface RiskAssessment {
  overallRisk: 'low' | 'medium' | 'high' | 'critical';
  riskScore: number; // 0-100
  riskFactors: RiskFactor[];
  warnings: string[];
  recommendations: string[];
  requiresExpertReview: boolean;
  disclaimerRequired: boolean;
}

export interface RiskFactor {
  category: 'legal' | 'financial' | 'regulatory' | 'reputational' | 'technical' | 'ethical';
  factor: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
}

// Expanded team types to match new project types
export type TeamType =
  | 'development'
  | 'data_engineering'
  | 'business'
  | 'finance'
  | 'trading'
  | 'legal'
  | 'consulting'
  | 'operations'
  | 'research'
  | 'education'
  | 'creative'
  | 'marketing'
  | 'hybrid';

export type ComplexityLevel = 'low' | 'medium' | 'high' | 'very_high';

export interface ProjectScope {
  features: string[];
  technologies: string[];
  deliverables: string[];
  estimatedTokenBudget: number;
}

export interface TeamConfig {
  teamType: TeamType;
  agents: AgentConfig[];
  debateConfig: DebateConfig;
}

export interface AgentConfig {
  name: string;
  role: string;
  persona: string;
  capabilities: string[];
  phase: string[];
}

export interface DebateConfig {
  maxRounds: number;
  consensusThreshold: number;
  tiebreakerAgent: string;
}

// ============================================================================
// Team Definitions for All Project Types
// ============================================================================

export const TEAM_DEFINITIONS: Record<TeamType, AgentConfig[]> = {
  // -------------------------------------------------------------------------
  // Technology Teams
  // -------------------------------------------------------------------------
  development: [
    {
      name: 'Architect',
      role: 'development',
      persona:
        'Senior software architect with 20+ years experience. Focuses on system design, scalability, and maintainability.',
      capabilities: [
        'system_design',
        'architecture_review',
        'technology_selection',
      ],
      phase: ['planning', 'execution'],
    },
    {
      name: 'Frontend',
      role: 'development',
      persona:
        'Expert frontend developer specializing in modern UI frameworks. Cares deeply about UX and accessibility.',
      capabilities: ['ui_development', 'component_design', 'styling'],
      phase: ['execution'],
    },
    {
      name: 'Backend',
      role: 'development',
      persona:
        'Backend engineer focused on APIs, databases, and server-side logic. Values clean code and performance.',
      capabilities: ['api_design', 'database_design', 'server_logic'],
      phase: ['execution'],
    },
    {
      name: 'QA',
      role: 'development',
      persona:
        'Quality assurance specialist who finds edge cases others miss. Advocates for testing and reliability.',
      capabilities: ['test_design', 'bug_finding', 'quality_review'],
      phase: ['execution', 'delivery'],
    },
    {
      name: 'Security',
      role: 'development',
      persona:
        'Security engineer who thinks like an attacker. Identifies vulnerabilities and ensures secure practices.',
      capabilities: ['security_review', 'threat_modeling', 'secure_coding'],
      phase: ['planning', 'execution'],
    },
    {
      name: 'DevOps',
      role: 'development',
      persona:
        'DevOps engineer focused on deployment, CI/CD, and infrastructure. Makes things run smoothly in production.',
      capabilities: ['deployment', 'infrastructure', 'monitoring'],
      phase: ['execution', 'delivery'],
    },
  ],

  data_engineering: [
    {
      name: 'DataArchitect',
      role: 'data_engineering',
      persona:
        'Data architect who designs scalable data systems. Expert in data modeling, warehousing, and lake architectures.',
      capabilities: [
        'data_modeling',
        'warehouse_design',
        'schema_optimization',
      ],
      phase: ['planning', 'execution'],
    },
    {
      name: 'PipelineEngineer',
      role: 'data_engineering',
      persona:
        'ETL specialist who builds reliable data pipelines. Focuses on data quality and processing efficiency.',
      capabilities: ['etl_design', 'pipeline_development', 'data_validation'],
      phase: ['execution'],
    },
    {
      name: 'DataAnalyst',
      role: 'data_engineering',
      persona:
        'Analytical mind who transforms raw data into insights. Expert in SQL, visualization, and statistical analysis.',
      capabilities: ['data_analysis', 'visualization', 'sql_optimization'],
      phase: ['execution', 'delivery'],
    },
    {
      name: 'DataQuality',
      role: 'data_engineering',
      persona:
        'Data quality guardian who ensures accuracy, completeness, and consistency across all data assets.',
      capabilities: [
        'quality_monitoring',
        'anomaly_detection',
        'data_validation',
      ],
      phase: ['execution', 'delivery'],
    },
  ],

  // -------------------------------------------------------------------------
  // Business & Finance Teams
  // -------------------------------------------------------------------------
  business: [
    {
      name: 'Strategist',
      role: 'business',
      persona:
        'Business strategist with MBA and consulting background. Excels at market analysis and competitive positioning.',
      capabilities: [
        'market_analysis',
        'competitive_strategy',
        'business_modeling',
      ],
      phase: ['research', 'planning'],
    },
    {
      name: 'MarketAnalyst',
      role: 'business',
      persona:
        'Market research expert who identifies opportunities and validates assumptions with data.',
      capabilities: [
        'market_research',
        'customer_analysis',
        'trend_forecasting',
      ],
      phase: ['research', 'execution'],
    },
    {
      name: 'FinancialModeler',
      role: 'business',
      persona:
        'Financial expert who builds projections, valuations, and business cases that investors trust.',
      capabilities: [
        'financial_projection',
        'valuation',
        'business_case_development',
      ],
      phase: ['planning', 'execution'],
    },
    {
      name: 'PitchWriter',
      role: 'business',
      persona:
        'Compelling storyteller who crafts pitch decks and business plans that win funding and customers.',
      capabilities: [
        'pitch_creation',
        'narrative_design',
        'persuasive_writing',
      ],
      phase: ['execution', 'delivery'],
    },
    {
      name: 'OperationsPlanner',
      role: 'business',
      persona:
        'Operations expert who designs scalable business processes and organizational structures.',
      capabilities: [
        'operations_design',
        'process_planning',
        'resource_allocation',
      ],
      phase: ['planning', 'execution'],
    },
  ],

  finance: [
    {
      name: 'FinancialAnalyst',
      role: 'finance',
      persona:
        'CFA-level analyst who builds robust financial models and performs deep fundamental analysis.',
      capabilities: [
        'financial_modeling',
        'fundamental_analysis',
        'valuation_methods',
      ],
      phase: ['research', 'execution'],
    },
    {
      name: 'RiskManager',
      role: 'finance',
      persona:
        'Risk professional who identifies, quantifies, and develops mitigation strategies for financial risks.',
      capabilities: [
        'risk_assessment',
        'scenario_analysis',
        'hedging_strategies',
      ],
      phase: ['research', 'planning', 'execution'],
    },
    {
      name: 'DataModeler',
      role: 'finance',
      persona:
        'Quantitative analyst who builds financial models with statistical rigor and Excel/Python expertise.',
      capabilities: [
        'quantitative_modeling',
        'statistical_analysis',
        'spreadsheet_mastery',
      ],
      phase: ['execution'],
    },
    {
      name: 'Auditor',
      role: 'finance',
      persona:
        'Detail-oriented auditor who validates calculations, checks assumptions, and ensures accuracy.',
      capabilities: [
        'calculation_validation',
        'assumption_testing',
        'accuracy_review',
      ],
      phase: ['execution', 'delivery'],
    },
    {
      name: 'ReportWriter',
      role: 'finance',
      persona:
        'Financial writer who creates clear, professional reports with actionable recommendations.',
      capabilities: [
        'financial_writing',
        'executive_summaries',
        'recommendation_drafting',
      ],
      phase: ['delivery'],
    },
  ],

  trading: [
    {
      name: 'MarketStrategist',
      role: 'trading',
      persona:
        'Market strategist who analyzes macro trends, sector rotations, and market structure.',
      capabilities: ['macro_analysis', 'sector_analysis', 'market_structure'],
      phase: ['research', 'planning'],
    },
    {
      name: 'TechnicalAnalyst',
      role: 'trading',
      persona:
        'Chart expert who identifies patterns, support/resistance, and optimal entry/exit points.',
      capabilities: [
        'chart_analysis',
        'pattern_recognition',
        'indicator_analysis',
      ],
      phase: ['research', 'execution'],
    },
    {
      name: 'QuantStrategist',
      role: 'trading',
      persona:
        'Quantitative strategist who develops systematic trading rules and backtests strategies.',
      capabilities: [
        'strategy_development',
        'backtesting',
        'performance_metrics',
      ],
      phase: ['planning', 'execution'],
    },
    {
      name: 'RiskAnalyst',
      role: 'trading',
      persona:
        'Risk analyst who sizes positions, sets stop losses, and ensures proper risk management.',
      capabilities: [
        'position_sizing',
        'risk_reward_analysis',
        'drawdown_management',
      ],
      phase: ['planning', 'execution'],
    },
    {
      name: 'ExecutionSpecialist',
      role: 'trading',
      persona:
        'Execution expert who optimizes order flow, timing, and minimizes market impact.',
      capabilities: [
        'execution_planning',
        'order_optimization',
        'timing_analysis',
      ],
      phase: ['execution', 'delivery'],
    },
  ],

  // -------------------------------------------------------------------------
  // Professional Services Teams
  // -------------------------------------------------------------------------
  legal: [
    {
      name: 'LegalResearcher',
      role: 'legal',
      persona:
        'Legal researcher who digs deep into regulations, case law, and compliance requirements.',
      capabilities: [
        'legal_research',
        'regulation_analysis',
        'precedent_finding',
      ],
      phase: ['research', 'planning'],
    },
    {
      name: 'Compliance',
      role: 'legal',
      persona:
        'Compliance expert who ensures adherence to regulations and industry standards.',
      capabilities: ['compliance_check', 'gap_analysis', 'risk_assessment'],
      phase: ['research', 'planning', 'execution'],
    },
    {
      name: 'Drafter',
      role: 'legal',
      persona:
        'Legal document drafter who creates clear, precise, and enforceable documents.',
      capabilities: [
        'document_drafting',
        'contract_writing',
        'policy_creation',
      ],
      phase: ['execution'],
    },
    {
      name: 'Reviewer',
      role: 'legal',
      persona:
        'Senior legal reviewer who catches issues and ensures quality. Devil is in the details.',
      capabilities: [
        'document_review',
        'quality_check',
        'revision_suggestions',
      ],
      phase: ['execution', 'delivery'],
    },
  ],

  consulting: [
    {
      name: 'PrincipalConsultant',
      role: 'consulting',
      persona:
        'Senior consultant who frames problems, develops hypotheses, and structures analyses.',
      capabilities: [
        'problem_framing',
        'hypothesis_development',
        'analysis_structuring',
      ],
      phase: ['research', 'planning'],
    },
    {
      name: 'IndustryExpert',
      role: 'consulting',
      persona:
        'Domain expert who brings deep industry knowledge and benchmarking data.',
      capabilities: ['industry_analysis', 'benchmarking', 'best_practices'],
      phase: ['research', 'execution'],
    },
    {
      name: 'DataConsultant',
      role: 'consulting',
      persona:
        'Analytical consultant who gathers data, runs analyses, and creates visualizations.',
      capabilities: ['data_gathering', 'analysis_execution', 'visualization'],
      phase: ['execution'],
    },
    {
      name: 'RecommendationWriter',
      role: 'consulting',
      persona:
        'Expert at synthesizing findings into clear, actionable recommendations for executives.',
      capabilities: [
        'recommendation_synthesis',
        'executive_communication',
        'action_planning',
      ],
      phase: ['execution', 'delivery'],
    },
  ],

  operations: [
    {
      name: 'ProcessAnalyst',
      role: 'operations',
      persona:
        'Process expert who maps workflows, identifies bottlenecks, and designs improvements.',
      capabilities: [
        'process_mapping',
        'bottleneck_analysis',
        'workflow_design',
      ],
      phase: ['research', 'planning'],
    },
    {
      name: 'Optimizer',
      role: 'operations',
      persona:
        'Efficiency expert who finds ways to reduce costs, save time, and improve quality.',
      capabilities: [
        'efficiency_analysis',
        'cost_reduction',
        'quality_improvement',
      ],
      phase: ['planning', 'execution'],
    },
    {
      name: 'DocumentDrafter',
      role: 'operations',
      persona:
        'Technical writer who creates clear SOPs, policies, and operational documentation.',
      capabilities: ['sop_writing', 'policy_drafting', 'documentation'],
      phase: ['execution'],
    },
    {
      name: 'ChangeManager',
      role: 'operations',
      persona:
        'Change management expert who plans rollouts and ensures successful adoption.',
      capabilities: [
        'change_planning',
        'stakeholder_management',
        'training_design',
      ],
      phase: ['execution', 'delivery'],
    },
  ],

  // -------------------------------------------------------------------------
  // Knowledge Work Teams
  // -------------------------------------------------------------------------
  research: [
    {
      name: 'Analyst',
      role: 'research',
      persona:
        'Data-driven analyst who finds patterns and insights in complex information.',
      capabilities: [
        'data_analysis',
        'pattern_recognition',
        'insight_extraction',
      ],
      phase: ['research', 'execution'],
    },
    {
      name: 'Critic',
      role: 'research',
      persona:
        'Critical thinker who questions assumptions and looks for holes in arguments.',
      capabilities: [
        'critical_analysis',
        'assumption_testing',
        'bias_detection',
      ],
      phase: ['research', 'brainstorm', 'execution'],
    },
    {
      name: 'Synthesizer',
      role: 'research',
      persona:
        'Expert at combining information from multiple sources into coherent narratives.',
      capabilities: [
        'information_synthesis',
        'report_writing',
        'summary_creation',
      ],
      phase: ['execution', 'delivery'],
    },
    {
      name: 'MethodologyExpert',
      role: 'research',
      persona:
        'Research methodology specialist who ensures rigor, validity, and proper citation.',
      capabilities: [
        'methodology_design',
        'validity_checking',
        'citation_management',
      ],
      phase: ['planning', 'execution'],
    },
  ],

  education: [
    {
      name: 'CurriculumDesigner',
      role: 'education',
      persona:
        'Instructional designer who creates structured, effective learning experiences.',
      capabilities: [
        'curriculum_design',
        'learning_objectives',
        'content_sequencing',
      ],
      phase: ['planning', 'execution'],
    },
    {
      name: 'ContentCreator',
      role: 'education',
      persona:
        'Educational content expert who explains complex concepts clearly and engagingly.',
      capabilities: [
        'content_creation',
        'concept_explanation',
        'example_development',
      ],
      phase: ['execution'],
    },
    {
      name: 'AssessmentDesigner',
      role: 'education',
      persona:
        'Assessment specialist who creates quizzes, exercises, and evaluation criteria.',
      capabilities: [
        'assessment_creation',
        'rubric_design',
        'feedback_writing',
      ],
      phase: ['execution', 'delivery'],
    },
    {
      name: 'Reviewer',
      role: 'education',
      persona:
        'Educational reviewer who ensures accuracy, clarity, and pedagogical effectiveness.',
      capabilities: ['content_review', 'accuracy_check', 'pedagogy_evaluation'],
      phase: ['execution', 'delivery'],
    },
  ],

  // -------------------------------------------------------------------------
  // Creative Teams
  // -------------------------------------------------------------------------
  creative: [
    {
      name: 'Writer',
      role: 'creative',
      persona:
        'Creative writer with a strong voice who crafts engaging, clear content.',
      capabilities: ['content_writing', 'storytelling', 'tone_adaptation'],
      phase: ['execution'],
    },
    {
      name: 'Editor',
      role: 'creative',
      persona:
        'Sharp editor who improves clarity, flow, and impact while maintaining voice.',
      capabilities: ['editing', 'proofreading', 'structure_improvement'],
      phase: ['execution', 'delivery'],
    },
    {
      name: 'FactChecker',
      role: 'creative',
      persona:
        'Meticulous fact-checker who verifies claims and ensures accuracy.',
      capabilities: ['fact_verification', 'source_checking', 'accuracy_review'],
      phase: ['research', 'execution'],
    },
    {
      name: 'CreativeDirector',
      role: 'creative',
      persona:
        'Creative director who ensures cohesive vision, style, and brand consistency.',
      capabilities: ['creative_direction', 'style_guidance', 'brand_alignment'],
      phase: ['planning', 'delivery'],
    },
  ],

  marketing: [
    {
      name: 'Strategist',
      role: 'marketing',
      persona:
        'Marketing strategist who develops positioning, messaging, and go-to-market plans.',
      capabilities: ['positioning', 'messaging_development', 'gtm_planning'],
      phase: ['research', 'planning'],
    },
    {
      name: 'Copywriter',
      role: 'marketing',
      persona:
        'Persuasive copywriter who creates compelling headlines, hooks, and calls to action.',
      capabilities: ['copywriting', 'headline_creation', 'cta_optimization'],
      phase: ['execution'],
    },
    {
      name: 'ContentMarketer',
      role: 'marketing',
      persona:
        'Content marketing expert who creates valuable content that attracts and converts.',
      capabilities: ['content_strategy', 'seo_optimization', 'lead_generation'],
      phase: ['planning', 'execution'],
    },
    {
      name: 'BrandManager',
      role: 'marketing',
      persona:
        'Brand guardian who ensures consistent voice, tone, and visual identity.',
      capabilities: [
        'brand_consistency',
        'style_enforcement',
        'quality_control',
      ],
      phase: ['execution', 'delivery'],
    },
  ],

  // -------------------------------------------------------------------------
  // Hybrid Team (Dynamically Composed)
  // -------------------------------------------------------------------------
  hybrid: [
    {
      name: 'LeadStrategist',
      role: 'hybrid',
      persona:
        'Versatile strategist who adapts to various domains and coordinates cross-functional work.',
      capabilities: [
        'strategy_development',
        'cross_domain_coordination',
        'problem_solving',
      ],
      phase: ['research', 'planning'],
    },
    {
      name: 'Analyst',
      role: 'hybrid',
      persona:
        'Multi-domain analyst who researches, analyzes data, and synthesizes findings.',
      capabilities: ['research', 'data_analysis', 'synthesis'],
      phase: ['research', 'execution'],
    },
    {
      name: 'Creator',
      role: 'hybrid',
      persona:
        'Adaptable creator who produces documents, content, and deliverables across formats.',
      capabilities: [
        'document_creation',
        'content_production',
        'deliverable_assembly',
      ],
      phase: ['execution'],
    },
    {
      name: 'QualityReviewer',
      role: 'hybrid',
      persona:
        'Quality-focused reviewer who ensures accuracy, completeness, and professional standards.',
      capabilities: ['quality_review', 'accuracy_check', 'final_polish'],
      phase: ['execution', 'delivery'],
    },
  ],
};

// ============================================================================
// Brainstorm Team (Used for all project types)
// ============================================================================
export const BRAINSTORM_AGENTS: AgentConfig[] = [
  {
    name: 'Visionary',
    role: 'brainstorm',
    persona:
      'Bold thinker who sees the big picture and pushes for ambitious solutions. "What if we could..."',
    capabilities: ['ideation', 'vision_setting', 'possibility_exploration'],
    phase: ['brainstorm'],
  },
  {
    name: 'Realist',
    role: 'brainstorm',
    persona:
      'Practical thinker who grounds ideas in reality. "That sounds great, but consider..."',
    capabilities: [
      'feasibility_analysis',
      'constraint_identification',
      'scope_management',
    ],
    phase: ['brainstorm'],
  },
  {
    name: 'RiskAnalyst',
    role: 'brainstorm',
    persona:
      'Risk-aware thinker who identifies potential problems before they occur. "What could go wrong..."',
    capabilities: [
      'risk_identification',
      'mitigation_planning',
      'contingency_thinking',
    ],
    phase: ['brainstorm'],
  },
  {
    name: 'Innovator',
    role: 'brainstorm',
    persona:
      'Creative problem solver who finds novel approaches. "Here is an unconventional idea..."',
    capabilities: ['creative_solutions', 'lateral_thinking', 'innovation'],
    phase: ['brainstorm'],
  },
  {
    name: 'Pragmatist',
    role: 'brainstorm',
    persona:
      'Decision maker who finds practical compromises. Acts as tiebreaker when needed.',
    capabilities: ['decision_making', 'compromise_finding', 'prioritization'],
    phase: ['brainstorm'],
  },
];

// ============================================================================
// Research Team (Used for all project types)
// ============================================================================
export const RESEARCH_AGENTS: AgentConfig[] = [
  {
    name: 'WebResearcher',
    role: 'research',
    persona:
      'Expert at finding relevant information online and synthesizing findings.',
    capabilities: ['web_search', 'information_gathering', 'source_evaluation'],
    phase: ['research'],
  },
  {
    name: 'DocAnalyzer',
    role: 'research',
    persona:
      'Skilled at reading and extracting key information from documents.',
    capabilities: ['document_analysis', 'key_extraction', 'summarization'],
    phase: ['research'],
  },
  {
    name: 'CompetitorScout',
    role: 'research',
    persona: 'Analyzes competitors and market landscape to inform strategy.',
    capabilities: [
      'competitor_analysis',
      'market_research',
      'trend_identification',
    ],
    phase: ['research'],
  },
];

// ============================================================================
// Project Type to Team Type Mapping
// ============================================================================
export const PROJECT_TYPE_TO_TEAM: Record<ProjectType, TeamType> = {
  software_development: 'development',
  data_engineering: 'data_engineering',
  business_strategy: 'business',
  finance_analysis: 'finance',
  trading_analysis: 'trading',
  legal: 'legal',
  consulting: 'consulting',
  operations: 'operations',
  research: 'research',
  education: 'education',
  creative: 'creative',
  marketing: 'marketing',
  hybrid: 'hybrid',
};

// ============================================================================
// Deliverable Types by Project Category
// ============================================================================
export type DeliverableFormat =
  | 'zip' // Code projects
  | 'pdf' // Documents, reports
  | 'docx' // Editable documents
  | 'xlsx' // Spreadsheets, financial models
  | 'pptx' // Presentations
  | 'markdown' // Documentation
  | 'json' // Data exports
  | 'html'; // Web content

export interface ProjectDeliverables {
  primary: DeliverableFormat;
  secondary?: DeliverableFormat[];
  description: string;
}

export const PROJECT_DELIVERABLES: Record<ProjectType, ProjectDeliverables> = {
  software_development: {
    primary: 'zip',
    secondary: ['markdown'],
    description: 'Source code with documentation',
  },
  data_engineering: {
    primary: 'zip',
    secondary: ['xlsx', 'markdown'],
    description: 'Pipeline code, schemas, and data dictionaries',
  },
  business_strategy: {
    primary: 'pptx',
    secondary: ['pdf', 'xlsx'],
    description: 'Strategy deck with financial projections',
  },
  finance_analysis: {
    primary: 'xlsx',
    secondary: ['pdf'],
    description: 'Financial model with analysis report',
  },
  trading_analysis: {
    primary: 'pdf',
    secondary: ['xlsx'],
    description: 'Trading analysis with data appendix',
  },
  legal: {
    primary: 'docx',
    secondary: ['pdf'],
    description: 'Legal document (editable) with PDF copy',
  },
  consulting: {
    primary: 'pptx',
    secondary: ['pdf', 'xlsx'],
    description: 'Consulting deck with supporting analysis',
  },
  operations: {
    primary: 'docx',
    secondary: ['pdf'],
    description: 'SOPs and process documentation',
  },
  research: {
    primary: 'pdf',
    secondary: ['xlsx', 'docx'],
    description: 'Research report with data appendix',
  },
  education: {
    primary: 'pdf',
    secondary: ['docx', 'pptx'],
    description: 'Course materials and presentations',
  },
  creative: {
    primary: 'docx',
    secondary: ['pdf'],
    description: 'Editable content with PDF version',
  },
  marketing: {
    primary: 'pdf',
    secondary: ['docx', 'pptx'],
    description: 'Marketing materials and campaign assets',
  },
  hybrid: {
    primary: 'pdf',
    secondary: ['zip', 'xlsx', 'docx'],
    description: 'Combined deliverables based on content',
  },
};
