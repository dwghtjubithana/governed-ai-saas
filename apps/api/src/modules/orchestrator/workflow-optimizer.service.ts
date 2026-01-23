import { Injectable, Logger } from '@nestjs/common';
import { ComplexityLevel } from '../classifier/classifier.types';
import { WorkflowContext } from './orchestrator.types';

/**
 * Workflow optimization configuration based on complexity.
 * This service determines which phases to skip, how many agents to use,
 * and what token limits to apply based on project complexity.
 */
export interface WorkflowOptimization {
  // Phase control
  skipResearch: boolean;
  skipBrainstorm: boolean;
  skipCrossVerification: boolean;

  // Agent limits
  maxBrainstormAgents: number;
  maxBrainstormRounds: number;
  maxExecutionAgents: number;

  // Token limits
  maxOutputTokensPerAgent: number;
  maxContextTokens: number;

  // Review settings
  maxReviewIterations: number;
  maxTesterRetries: number;

  // Context management
  summarizePreviousPhases: boolean;
  maxPreviousOutputLength: number;
}

/**
 * Default optimizations for each complexity level.
 * These are designed to minimize token usage for simple projects
 * while maintaining quality for complex ones.
 */
const COMPLEXITY_OPTIMIZATIONS: Record<ComplexityLevel, WorkflowOptimization> =
  {
    low: {
      // Simple projects: skip unnecessary phases
      skipResearch: true, // Calculator doesn't need web research
      skipBrainstorm: true, // No need for 5-agent debate
      skipCrossVerification: true, // Skip dual-provider verification

      // Minimal agents
      maxBrainstormAgents: 0,
      maxBrainstormRounds: 0,
      maxExecutionAgents: 1, // Just one implementer

      // Conservative token limits
      maxOutputTokensPerAgent: 4000, // Enough for a calculator
      maxContextTokens: 3000,

      // Minimal review
      maxReviewIterations: 1,
      maxTesterRetries: 1,

      // Summarize to save tokens
      summarizePreviousPhases: true,
      maxPreviousOutputLength: 2000,
    },

    medium: {
      // Medium projects: use most features but optimized
      skipResearch: false,
      skipBrainstorm: false,
      skipCrossVerification: true, // Still skip expensive verification

      // Reduced agents
      maxBrainstormAgents: 3, // Visionary, Realist, Pragmatist
      maxBrainstormRounds: 2,
      maxExecutionAgents: 2,

      // Moderate token limits
      maxOutputTokensPerAgent: 6000,
      maxContextTokens: 5000,

      // Standard review
      maxReviewIterations: 2,
      maxTesterRetries: 2,

      summarizePreviousPhases: true,
      maxPreviousOutputLength: 4000,
    },

    high: {
      // Complex projects: use full capabilities
      skipResearch: false,
      skipBrainstorm: false,
      skipCrossVerification: false,

      // Full agent team
      maxBrainstormAgents: 5,
      maxBrainstormRounds: 3,
      maxExecutionAgents: 4,

      // Full token limits
      maxOutputTokensPerAgent: 8000,
      maxContextTokens: 8000,

      // Thorough review
      maxReviewIterations: 2,
      maxTesterRetries: 3,

      summarizePreviousPhases: false,
      maxPreviousOutputLength: 8000,
    },

    very_high: {
      // Enterprise projects: maximum quality
      skipResearch: false,
      skipBrainstorm: false,
      skipCrossVerification: false,

      // Maximum agents
      maxBrainstormAgents: 5,
      maxBrainstormRounds: 3,
      maxExecutionAgents: 6,

      // Maximum token limits
      maxOutputTokensPerAgent: 16000,
      maxContextTokens: 12000,

      // Extensive review
      maxReviewIterations: 3,
      maxTesterRetries: 3,

      summarizePreviousPhases: false,
      maxPreviousOutputLength: 12000,
    },
  };

/**
 * Keywords that indicate a simple project that can skip phases.
 * These are common patterns for projects that don't need research/brainstorming.
 */
const SIMPLE_PROJECT_PATTERNS = [
  /calculator/i,
  /todo\s*list/i,
  /hello\s*world/i,
  /counter/i,
  /timer/i,
  /clock/i,
  /simple\s+(app|page|site|form)/i,
  /basic\s+(app|page|site|form)/i,
  /landing\s*page/i,
  /contact\s*form/i,
  /login\s*form/i,
  /signup\s*form/i,
  /static\s*(page|site|website)/i,
];

/**
 * Keywords that indicate a complex project requiring full workflow.
 */
const COMPLEX_PROJECT_PATTERNS = [
  /enterprise/i,
  /platform/i,
  /marketplace/i,
  /e-?commerce/i,
  /saas/i,
  /authentication.*authorization/i,
  /payment.*integration/i,
  /real-?time/i,
  /microservice/i,
  /distributed/i,
  /machine\s*learning/i,
  /ai\s*agent/i,
];

@Injectable()
export class WorkflowOptimizerService {
  private readonly logger = new Logger(WorkflowOptimizerService.name);

  /**
   * Gets the optimization configuration for a workflow based on its context.
   * Takes into account complexity level, quality mode, and intent patterns.
   */
  getOptimization(context: WorkflowContext): WorkflowOptimization {
    const complexity = context.classification?.complexity || 'medium';
    const isQualityMode = context.qualityMode === true;

    // Start with complexity-based defaults
    let optimization = { ...COMPLEXITY_OPTIMIZATIONS[complexity] };

    // Quality mode overrides to use full capabilities
    if (isQualityMode) {
      optimization = this.applyQualityModeOverrides(optimization);
      this.logger.log('Quality mode: using enhanced workflow configuration');
    }

    // Check for simple project patterns that can skip phases
    if (this.isSimpleProject(context.intent)) {
      optimization = this.applySimpleProjectOverrides(optimization);
      this.logger.log(
        `Simple project detected: "${context.intent.substring(0, 50)}..." - skipping unnecessary phases`,
      );
    }

    // Check for complex project patterns that need full workflow
    if (this.isComplexProject(context.intent)) {
      optimization = this.applyComplexProjectOverrides(optimization);
      this.logger.log(
        `Complex project detected: "${context.intent.substring(0, 50)}..." - using full workflow`,
      );
    }

    this.logger.log(
      `Workflow optimization: skipResearch=${optimization.skipResearch}, skipBrainstorm=${optimization.skipBrainstorm}, skipCrossVerification=${optimization.skipCrossVerification}, maxAgents=${optimization.maxExecutionAgents}`,
    );

    return optimization;
  }

  /**
   * Checks if the intent matches simple project patterns.
   */
  private isSimpleProject(intent: string): boolean {
    return SIMPLE_PROJECT_PATTERNS.some((pattern) => pattern.test(intent));
  }

  /**
   * Checks if the intent matches complex project patterns.
   */
  private isComplexProject(intent: string): boolean {
    return COMPLEX_PROJECT_PATTERNS.some((pattern) => pattern.test(intent));
  }

  /**
   * Applies quality mode overrides - uses maximum capabilities.
   */
  private applyQualityModeOverrides(
    optimization: WorkflowOptimization,
  ): WorkflowOptimization {
    return {
      ...optimization,
      skipResearch: false,
      skipBrainstorm: false,
      skipCrossVerification: false,
      maxBrainstormAgents: 5,
      maxBrainstormRounds: 3,
      maxReviewIterations: 2,
      maxTesterRetries: 3,
    };
  }

  /**
   * Applies simple project overrides - minimal workflow.
   */
  private applySimpleProjectOverrides(
    optimization: WorkflowOptimization,
  ): WorkflowOptimization {
    return {
      ...optimization,
      skipResearch: true,
      skipBrainstorm: true,
      skipCrossVerification: true,
      maxBrainstormAgents: 0,
      maxBrainstormRounds: 0,
      maxExecutionAgents: 1,
      maxOutputTokensPerAgent: 4000,
      maxContextTokens: 3000,
      maxReviewIterations: 1,
      maxTesterRetries: 1,
      summarizePreviousPhases: true,
      maxPreviousOutputLength: 2000,
    };
  }

  /**
   * Applies complex project overrides - full workflow.
   */
  private applyComplexProjectOverrides(
    optimization: WorkflowOptimization,
  ): WorkflowOptimization {
    return {
      ...optimization,
      skipResearch: false,
      skipBrainstorm: false,
      skipCrossVerification: false,
      maxBrainstormAgents: 5,
      maxBrainstormRounds: 3,
      maxExecutionAgents: 4,
      maxOutputTokensPerAgent: 8000,
      maxContextTokens: 8000,
    };
  }

  /**
   * Summarizes phase output to reduce context size.
   * Used when summarizePreviousPhases is true.
   */
  summarizePhaseOutput(output: string, maxLength: number): string {
    if (output.length <= maxLength) {
      return output;
    }

    // For code outputs, preserve code blocks but truncate explanations
    const codeBlockRegex = /```[\s\S]*?```/g;
    const codeBlocks = output.match(codeBlockRegex) || [];

    if (codeBlocks.length > 0) {
      // Keep code blocks, truncate the rest
      const codeContent = codeBlocks.join('\n\n');
      if (codeContent.length <= maxLength) {
        return codeContent;
      }
      // If code is too long, just truncate
      return (
        codeContent.substring(0, maxLength) + '\n\n[... code truncated ...]'
      );
    }

    // For text outputs, take beginning and end
    const halfLength = Math.floor(maxLength / 2);
    const beginning = output.substring(0, halfLength);
    const ending = output.substring(output.length - halfLength);

    return `${beginning}\n\n[... content summarized for efficiency ...]\n\n${ending}`;
  }

  /**
   * Builds optimized context for an agent, respecting token limits.
   */
  buildOptimizedContext(
    context: WorkflowContext,
    optimization: WorkflowOptimization,
    previousOutputs: Array<{ agentName: string; output: string }>,
  ): string {
    const parts: string[] = [];

    // Always include intent
    parts.push(`PROJECT INTENT:\n"${context.intent}"`);

    // Include classification info (small)
    parts.push(`PROJECT TYPE: ${context.classification.projectType}`);
    parts.push(`COMPLEXITY: ${context.classification.complexity}`);

    // Include previous phase summaries if available, but summarized
    for (const phase of context.phaseHistory) {
      if (phase.summary) {
        const summary = optimization.summarizePreviousPhases
          ? this.summarizePhaseOutput(
              phase.summary,
              optimization.maxPreviousOutputLength,
            )
          : phase.summary;
        parts.push(`${phase.phase.toUpperCase()} SUMMARY:\n${summary}`);
      }
    }

    // Include previous outputs from current phase, summarized if needed
    if (previousOutputs.length > 0) {
      const outputsText = previousOutputs
        .map((o) => {
          const output = optimization.summarizePreviousPhases
            ? this.summarizePhaseOutput(
                o.output,
                optimization.maxPreviousOutputLength,
              )
            : o.output;
          return `[${o.agentName}]:\n${output}`;
        })
        .join('\n\n');
      parts.push(`PREVIOUS OUTPUTS:\n${outputsText}`);
    }

    const fullContext = parts.join('\n\n');

    // Final truncation if still too long
    if (fullContext.length > optimization.maxContextTokens * 4) {
      // ~4 chars per token
      return (
        fullContext.substring(0, optimization.maxContextTokens * 4) +
        '\n\n[... context truncated ...]'
      );
    }

    return fullContext;
  }

  /**
   * Estimates token count for a string (rough approximation).
   */
  estimateTokens(text: string): number {
    // Rough estimate: ~4 characters per token for English text
    // Code tends to have more tokens per character due to special characters
    return Math.ceil(text.length / 3.5);
  }
}
