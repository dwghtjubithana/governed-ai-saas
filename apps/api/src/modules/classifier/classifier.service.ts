import { Injectable, Logger } from '@nestjs/common';
import { ProjectType } from '@prisma/client';
import { AgentsService } from '../agents/agents.service';
import {
  ClassificationResult,
  TeamType,
  ComplexityLevel,
  TeamConfig,
  TEAM_DEFINITIONS,
  BRAINSTORM_AGENTS,
  RESEARCH_AGENTS,
  PROJECT_TYPE_TO_TEAM,
  RiskAssessment,
  RiskFactor,
} from './classifier.types';

@Injectable()
export class ClassifierService {
  private readonly logger = new Logger(ClassifierService.name);

  constructor(private readonly agentsService: AgentsService) {}

  async classify(userIntent: string): Promise<ClassificationResult> {
    this.logger.log(
      `Classifying user intent: "${userIntent.substring(0, 100)}..."`,
    );

    const provider = this.agentsService.getProvider();

    const prompt = this.buildClassificationPrompt(userIntent);

    try {
      const result = await provider.generate({
        prompt,
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        temperature: 0.3, // Low temperature for consistent classification
        maxTokens: 2000,
        metadata: { task: 'classification' },
      });

      const classification = this.parseClassificationResponse(result.text);

      // Add risk assessment for the project
      classification.riskAssessment = this.assessProjectRisk(
        userIntent,
        classification,
      );

      this.logger.log(
        `Classification complete: type=${classification.projectType}, ` +
          `complexity=${classification.complexity}, confidence=${classification.confidence}, ` +
          `risk=${classification.riskAssessment.overallRisk}`,
      );

      return classification;
    } catch (error) {
      this.logger.error(`Classification failed: ${error}`);
      // Return a safe default classification
      return this.getDefaultClassification(userIntent);
    }
  }

  buildTeamConfig(classification: ClassificationResult): TeamConfig {
    const teamType = classification.teamType;

    // Get base team agents
    const baseAgents = TEAM_DEFINITIONS[teamType] || TEAM_DEFINITIONS.hybrid;

    // Add brainstorm agents for all projects
    const brainstormAgents = [...BRAINSTORM_AGENTS];

    // Add research agents for all projects
    const researchAgents = [...RESEARCH_AGENTS];

    return {
      teamType,
      agents: [...researchAgents, ...brainstormAgents, ...baseAgents],
      debateConfig: {
        maxRounds: 5,
        consensusThreshold: 0.8, // 80% agreement required
        tiebreakerAgent: 'Pragmatist',
      },
    };
  }

  private buildClassificationPrompt(userIntent: string): string {
    return `You are a project classifier for an autonomous AI team orchestration system.

Analyze the following user request and classify it into the appropriate project type.

USER REQUEST:
"${userIntent}"

Respond with a JSON object (and nothing else) with the following structure:
{
  "projectType": "<project_type>",
  "teamType": "<team_type>",
  "complexity": "low" | "medium" | "high" | "very_high",
  "estimatedPhases": <number 3-7>,
  "clarifyingQuestions": [<questions if the request is too vague>] | null,
  "scope": {
    "features": [<list of main features/components to build>],
    "technologies": [<relevant technologies, frameworks, or domains>],
    "deliverables": [<what the user will receive>]
  },
  "confidence": <0.0-1.0 confidence in this classification>
}

PROJECT TYPES (choose the most specific match):

Technology:
- "software_development": Building apps, websites, APIs, tools, automation, SaaS
- "data_engineering": Data pipelines, ETL, analytics infrastructure, data warehouses

Business & Finance:
- "business_strategy": Business plans, market analysis, go-to-market, startup planning
- "finance_analysis": Financial modeling, investment analysis, forecasting, valuation
- "trading_analysis": Market analysis, trading strategies, portfolio analysis, risk assessment

Professional Services:
- "legal": Contracts, compliance, audits, regulations, policies, terms of service
- "consulting": Advisory, assessments, recommendations, strategic advice
- "operations": Process improvement, SOPs, administration, workflow optimization

Knowledge Work:
- "research": Academic research, investigation, reports, literature reviews, data analysis
- "education": Courses, training materials, curricula, tutorials, learning content

Creative:
- "creative": Writing, books, articles, stories, scripts, content creation
- "marketing": Campaigns, branding, copywriting, go-to-market content, ads

Catch-all:
- "hybrid": Projects spanning multiple categories (use sparingly)

TEAM TYPES (must match project type):
- software_development → "development"
- data_engineering → "data_engineering"
- business_strategy → "business"
- finance_analysis → "finance"
- trading_analysis → "trading"
- legal → "legal"
- consulting → "consulting"
- operations → "operations"
- research → "research"
- education → "education"
- creative → "creative"
- marketing → "marketing"
- hybrid → "hybrid"

COMPLEXITY GUIDELINES:
- "low": Single-purpose, straightforward task (1-2 hours equivalent)
  Examples: simple landing page, basic contract, short article, simple analysis
- "medium": Multiple components, some integration (1-2 days equivalent)
  Examples: multi-page website, business plan, research report, trading analysis
- "high": Complex system, many features, significant planning needed (1-2 weeks equivalent)
  Examples: full web app, comprehensive financial model, course curriculum
- "very_high": Large-scale project, enterprise features, extensive research (1+ months equivalent)
  Examples: enterprise SaaS, complex trading system, comprehensive market study

IMPORTANT:
- Choose the MOST SPECIFIC project type that fits the request
- Default to "hybrid" only if the project truly spans multiple unrelated domains
- Only ask clarifying questions if the request is genuinely ambiguous about core deliverables
- Most requests should be actionable without clarification`;
  }

  private parseClassificationResponse(response: string): ClassificationResult {
    try {
      // Extract JSON from response (handle markdown code blocks)
      let jsonStr = response;
      const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        jsonStr = jsonMatch[1];
      }

      const parsed = JSON.parse(jsonStr.trim());

      // Validate and normalize the response
      return {
        projectType: this.normalizeProjectType(parsed.projectType),
        teamType: this.normalizeTeamType(parsed.teamType, parsed.projectType),
        complexity: this.normalizeComplexity(parsed.complexity),
        estimatedPhases: Math.min(Math.max(parsed.estimatedPhases || 5, 3), 7),
        clarifyingQuestions: parsed.clarifyingQuestions || null,
        scope: {
          features: parsed.scope?.features || [],
          technologies: parsed.scope?.technologies || [],
          deliverables: parsed.scope?.deliverables || [],
          estimatedTokenBudget: this.estimateTokenBudget(parsed.complexity),
        },
        confidence: Math.min(Math.max(parsed.confidence || 0.5, 0), 1),
      };
    } catch (error) {
      this.logger.warn(`Failed to parse classification response: ${error}`);
      throw error;
    }
  }

  private normalizeProjectType(type: string): ProjectType {
    const normalized = type?.toLowerCase().replace(/[^a-z_]/g, '');
    const validTypes: ProjectType[] = [
      'software_development',
      'data_engineering',
      'business_strategy',
      'finance_analysis',
      'trading_analysis',
      'legal',
      'consulting',
      'operations',
      'research',
      'education',
      'creative',
      'marketing',
      'hybrid',
    ];
    return validTypes.includes(normalized as ProjectType)
      ? (normalized as ProjectType)
      : 'hybrid';
  }

  private normalizeTeamType(type: string, projectType?: string): TeamType {
    // If we have a valid project type, use the mapping
    if (projectType) {
      const normalizedProject = this.normalizeProjectType(projectType);
      const mappedTeam = PROJECT_TYPE_TO_TEAM[normalizedProject];
      if (mappedTeam) {
        return mappedTeam;
      }
    }

    // Otherwise validate the team type directly
    const normalized = type?.toLowerCase().replace(/[^a-z_]/g, '');
    const validTypes: TeamType[] = [
      'development',
      'data_engineering',
      'business',
      'finance',
      'trading',
      'legal',
      'consulting',
      'operations',
      'research',
      'education',
      'creative',
      'marketing',
      'hybrid',
    ];
    return validTypes.includes(normalized as TeamType)
      ? (normalized as TeamType)
      : 'hybrid';
  }

  private normalizeComplexity(complexity: string): ComplexityLevel {
    const normalized = complexity?.toLowerCase();
    const validLevels: ComplexityLevel[] = [
      'low',
      'medium',
      'high',
      'very_high',
    ];
    return validLevels.includes(normalized as ComplexityLevel)
      ? (normalized as ComplexityLevel)
      : 'medium';
  }

  private estimateTokenBudget(complexity: ComplexityLevel): number {
    // Token budgets increased to account for multi-phase workflows
    // Each phase (research, brainstorm, planning, execution, delivery) needs tokens
    // Brainstorm debates alone can use 50k+ tokens with multiple agents
    const budgets: Record<ComplexityLevel, number> = {
      low: 150000, // Simple projects still need full workflow
      medium: 250000,
      high: 400000,
      very_high: 600000,
    };
    return budgets[complexity] || 250000;
  }

  private getDefaultClassification(userIntent: string): ClassificationResult {
    // Keyword-based fallback classification with expanded types
    const intentLower = userIntent.toLowerCase();

    let projectType: ProjectType = 'hybrid';
    let teamType: TeamType = 'hybrid';

    // Technology
    if (
      intentLower.includes('build') ||
      intentLower.includes('create app') ||
      intentLower.includes('website') ||
      intentLower.includes('api') ||
      intentLower.includes('software') ||
      intentLower.includes('saas') ||
      intentLower.includes('application')
    ) {
      projectType = 'software_development';
      teamType = 'development';
    } else if (
      intentLower.includes('data pipeline') ||
      intentLower.includes('etl') ||
      intentLower.includes('data warehouse') ||
      intentLower.includes('analytics')
    ) {
      projectType = 'data_engineering';
      teamType = 'data_engineering';
    }
    // Business & Finance
    else if (
      intentLower.includes('business plan') ||
      intentLower.includes('startup') ||
      intentLower.includes('go-to-market') ||
      intentLower.includes('market analysis') ||
      intentLower.includes('pitch deck')
    ) {
      projectType = 'business_strategy';
      teamType = 'business';
    } else if (
      intentLower.includes('financial model') ||
      intentLower.includes('investment') ||
      intentLower.includes('valuation') ||
      intentLower.includes('forecast') ||
      intentLower.includes('budget')
    ) {
      projectType = 'finance_analysis';
      teamType = 'finance';
    } else if (
      intentLower.includes('trading') ||
      intentLower.includes('stock') ||
      intentLower.includes('portfolio') ||
      intentLower.includes('market strategy') ||
      intentLower.includes('forex') ||
      intentLower.includes('crypto')
    ) {
      projectType = 'trading_analysis';
      teamType = 'trading';
    }
    // Professional Services
    else if (
      intentLower.includes('contract') ||
      intentLower.includes('legal') ||
      intentLower.includes('compliance') ||
      intentLower.includes('audit') ||
      intentLower.includes('regulation') ||
      intentLower.includes('terms of service')
    ) {
      projectType = 'legal';
      teamType = 'legal';
    } else if (
      intentLower.includes('consulting') ||
      intentLower.includes('advisory') ||
      intentLower.includes('assessment') ||
      intentLower.includes('recommendation')
    ) {
      projectType = 'consulting';
      teamType = 'consulting';
    } else if (
      intentLower.includes('process') ||
      intentLower.includes('sop') ||
      intentLower.includes('workflow') ||
      intentLower.includes('operations') ||
      intentLower.includes('administration')
    ) {
      projectType = 'operations';
      teamType = 'operations';
    }
    // Knowledge Work
    else if (
      intentLower.includes('research') ||
      intentLower.includes('analyze') ||
      intentLower.includes('investigate') ||
      intentLower.includes('report') ||
      intentLower.includes('study')
    ) {
      projectType = 'research';
      teamType = 'research';
    } else if (
      intentLower.includes('course') ||
      intentLower.includes('curriculum') ||
      intentLower.includes('training') ||
      intentLower.includes('tutorial') ||
      intentLower.includes('teach')
    ) {
      projectType = 'education';
      teamType = 'education';
    }
    // Creative
    else if (
      intentLower.includes('write') ||
      intentLower.includes('content') ||
      intentLower.includes('article') ||
      intentLower.includes('book') ||
      intentLower.includes('story') ||
      intentLower.includes('script')
    ) {
      projectType = 'creative';
      teamType = 'creative';
    } else if (
      intentLower.includes('marketing') ||
      intentLower.includes('campaign') ||
      intentLower.includes('branding') ||
      intentLower.includes('copywriting') ||
      intentLower.includes('advertisement')
    ) {
      projectType = 'marketing';
      teamType = 'marketing';
    }

    return {
      projectType,
      teamType,
      complexity: 'medium',
      estimatedPhases: 5,
      clarifyingQuestions: null,
      scope: {
        features: ['Main deliverable'],
        technologies: [],
        deliverables: ['Final output'],
        estimatedTokenBudget: 250000,
      },
      confidence: 0.3, // Low confidence for fallback
    };
  }

  /**
   * Assesses the risk level of a project based on its type and content.
   * High-risk projects (legal, financial) are flagged for extra caution.
   */
  private assessProjectRisk(
    userIntent: string,
    classification: ClassificationResult,
  ): RiskAssessment {
    const riskFactors: RiskFactor[] = [];
    const warnings: string[] = [];
    const recommendations: string[] = [];
    const intentLower = userIntent.toLowerCase();

    // === CATEGORY-BASED RISK ASSESSMENT ===

    // High-risk project types
    const highRiskTypes: ProjectType[] = ['legal', 'finance_analysis', 'trading_analysis'];
    const mediumRiskTypes: ProjectType[] = ['consulting', 'business_strategy', 'operations'];

    if (highRiskTypes.includes(classification.projectType)) {
      riskFactors.push({
        category: 'legal',
        factor: 'High-risk project type',
        severity: 'high',
        description: `${classification.projectType.replace(/_/g, ' ')} projects may have legal or financial implications`,
      });
      warnings.push('This project type may produce content with legal or financial implications.');
      recommendations.push('Have a qualified professional review all outputs before use.');
    }

    if (mediumRiskTypes.includes(classification.projectType)) {
      riskFactors.push({
        category: 'reputational',
        factor: 'Business-critical content',
        severity: 'medium',
        description: 'Business advisory content should be validated by domain experts',
      });
      recommendations.push('Consider having outputs reviewed by relevant stakeholders.');
    }

    // === CONTENT-BASED RISK DETECTION ===

    // Legal risk keywords
    const legalKeywords = [
      'contract', 'agreement', 'liability', 'indemnify', 'warranty',
      'legal', 'lawsuit', 'litigation', 'compliance', 'regulation',
      'terms of service', 'privacy policy', 'gdpr', 'hipaa', 'pci',
      'copyright', 'trademark', 'patent', 'intellectual property',
    ];
    const foundLegalKeywords = legalKeywords.filter(k => intentLower.includes(k));
    if (foundLegalKeywords.length > 0) {
      riskFactors.push({
        category: 'legal',
        factor: 'Legal content detected',
        severity: foundLegalKeywords.length > 2 ? 'high' : 'medium',
        description: `Request contains legal terms: ${foundLegalKeywords.slice(0, 3).join(', ')}`,
      });
      warnings.push('AI-generated legal content should not be used as legal advice.');
      recommendations.push('Consult with a licensed attorney before using any legal documents.');
    }

    // Financial risk keywords
    const financialKeywords = [
      'investment', 'trading', 'stock', 'crypto', 'forex', 'portfolio',
      'financial advice', 'tax', 'accounting', 'audit', 'budget',
      'roi', 'profit', 'loss', 'revenue', 'valuation', 'securities',
    ];
    const foundFinancialKeywords = financialKeywords.filter(k => intentLower.includes(k));
    if (foundFinancialKeywords.length > 0) {
      riskFactors.push({
        category: 'financial',
        factor: 'Financial content detected',
        severity: foundFinancialKeywords.length > 2 ? 'high' : 'medium',
        description: `Request contains financial terms: ${foundFinancialKeywords.slice(0, 3).join(', ')}`,
      });
      warnings.push('AI-generated financial content should not be used as financial advice.');
      recommendations.push('Consult with a qualified financial advisor before making financial decisions.');
    }

    // Medical/health risk keywords
    const medicalKeywords = [
      'medical', 'health', 'diagnosis', 'treatment', 'prescription',
      'symptoms', 'disease', 'medication', 'therapy', 'clinical',
    ];
    const foundMedicalKeywords = medicalKeywords.filter(k => intentLower.includes(k));
    if (foundMedicalKeywords.length > 0) {
      riskFactors.push({
        category: 'ethical',
        factor: 'Medical/health content detected',
        severity: 'critical',
        description: `Request contains medical terms: ${foundMedicalKeywords.slice(0, 3).join(', ')}`,
      });
      warnings.push('AI-generated medical content must not be used for diagnosis or treatment.');
      recommendations.push('Always consult with qualified healthcare professionals for medical advice.');
    }

    // Regulatory compliance keywords
    const regulatoryKeywords = [
      'gdpr', 'hipaa', 'sox', 'pci', 'ferpa', 'ccpa',
      'compliance', 'regulatory', 'audit', 'certification',
    ];
    const foundRegulatoryKeywords = regulatoryKeywords.filter(k => intentLower.includes(k));
    if (foundRegulatoryKeywords.length > 0) {
      riskFactors.push({
        category: 'regulatory',
        factor: 'Regulatory compliance content detected',
        severity: 'high',
        description: `Request involves regulatory frameworks: ${foundRegulatoryKeywords.slice(0, 3).join(', ')}`,
      });
      warnings.push('Compliance requirements should be verified by qualified compliance officers.');
      recommendations.push('Ensure all compliance-related outputs are reviewed by certified professionals.');
    }

    // === CALCULATE OVERALL RISK SCORE ===

    let riskScore = 0;
    for (const factor of riskFactors) {
      switch (factor.severity) {
        case 'critical':
          riskScore += 40;
          break;
        case 'high':
          riskScore += 25;
          break;
        case 'medium':
          riskScore += 15;
          break;
        case 'low':
          riskScore += 5;
          break;
      }
    }

    // Cap at 100
    riskScore = Math.min(100, riskScore);

    // Determine overall risk level
    let overallRisk: 'low' | 'medium' | 'high' | 'critical';
    if (riskScore >= 70) {
      overallRisk = 'critical';
    } else if (riskScore >= 45) {
      overallRisk = 'high';
    } else if (riskScore >= 20) {
      overallRisk = 'medium';
    } else {
      overallRisk = 'low';
    }

    // Add standard recommendations based on risk level
    if (overallRisk === 'critical' || overallRisk === 'high') {
      recommendations.push('All outputs should be thoroughly reviewed before any real-world application.');
      if (!warnings.some(w => w.includes('AI-generated'))) {
        warnings.push('AI-generated content may contain errors or inaccuracies.');
      }
    }

    return {
      overallRisk,
      riskScore,
      riskFactors,
      warnings: [...new Set(warnings)], // Remove duplicates
      recommendations: [...new Set(recommendations)],
      requiresExpertReview: overallRisk === 'critical' || overallRisk === 'high',
      disclaimerRequired: riskScore >= 30,
    };
  }
}
