import { Injectable, Logger } from '@nestjs/common';
import { AnthropicProvider } from './providers/anthropic.provider';
import { OpenAiProvider } from './providers/openai.provider';

export type VerificationResult = {
  isConsistent: boolean;
  confidence: number;
  discrepancies: string[];
  anthropicAssessment: string;
  openaiAssessment: string;
  recommendation: string;
  tokensUsed: number;
};

@Injectable()
export class CrossVerificationService {
  private readonly logger = new Logger(CrossVerificationService.name);

  constructor(
    private readonly anthropicProvider: AnthropicProvider,
    private readonly openAiProvider: OpenAiProvider,
  ) {}

  /**
   * Verifies output by having both providers independently assess it.
   * This catches hallucinations that one provider might miss.
   */
  async verifyOutput(
    originalPrompt: string,
    generatedOutput: string,
    context?: string,
  ): Promise<VerificationResult> {
    const verificationPrompt = this.buildVerificationPrompt(
      originalPrompt,
      generatedOutput,
      context,
    );

    // Run both providers in parallel for speed
    const [anthropicResult, openaiResult] = await Promise.all([
      this.getAnthropicAssessment(verificationPrompt),
      this.getOpenAIAssessment(verificationPrompt),
    ]);

    // Compare assessments
    const comparison = this.compareAssessments(
      anthropicResult.assessment,
      openaiResult.assessment,
    );

    const tokensUsed = anthropicResult.tokensUsed + openaiResult.tokensUsed;

    this.logger.log(
      `Cross-verification complete: consistent=${comparison.isConsistent}, confidence=${comparison.confidence}`,
    );

    return {
      isConsistent: comparison.isConsistent,
      confidence: comparison.confidence,
      discrepancies: comparison.discrepancies,
      anthropicAssessment: anthropicResult.assessment.summary,
      openaiAssessment: openaiResult.assessment.summary,
      recommendation: comparison.recommendation,
      tokensUsed,
    };
  }

  /**
   * Specifically checks for hallucinations by asking both providers
   * to identify claims that aren't grounded in the provided context.
   */
  async detectHallucinations(
    output: string,
    groundingContext: string,
  ): Promise<{
    hasHallucinations: boolean;
    ungroundedClaims: string[];
    confidence: number;
    tokensUsed: number;
  }> {
    // Truncate output to avoid rate limits - focus on first ~15k chars (roughly 4k tokens)
    // Code outputs can be very large, but hallucination detection mainly needs the explanations
    const MAX_OUTPUT_LENGTH = 15000;
    const MAX_CONTEXT_LENGTH = 5000;

    const truncatedOutput =
      output.length > MAX_OUTPUT_LENGTH
        ? output.slice(0, MAX_OUTPUT_LENGTH) +
          '\n\n[... truncated for analysis ...]'
        : output;

    const truncatedContext =
      groundingContext.length > MAX_CONTEXT_LENGTH
        ? groundingContext.slice(0, MAX_CONTEXT_LENGTH) +
          '\n\n[... truncated ...]'
        : groundingContext;

    const prompt = `You are a fact-checker. Analyze this output and identify any claims that are NOT supported by the provided context.

CONTEXT (source of truth):
${truncatedContext}

OUTPUT TO CHECK:
${truncatedOutput}

Identify claims that:
1. State facts not present in the context
2. Make assumptions presented as facts
3. Include specific numbers, dates, or details not in context
4. Reference external knowledge not grounded in context

Respond with JSON only:
{
  "ungroundedClaims": ["claim 1", "claim 2", ...],
  "confidence": 0.0-1.0,
  "summary": "brief assessment"
}`;

    // Run both providers in parallel, but use gpt-4o-mini for OpenAI to avoid rate limits
    const [anthropicResult, openaiResult] = await Promise.all([
      this.anthropicProvider.generate({
        prompt,
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        temperature: 0.0,
        maxTokens: 1000,
        metadata: { task: 'hallucination_detection' },
      }),
      this.openAiProvider.generate({
        prompt,
        model: 'gpt-4o-mini', // Use mini to avoid TPM rate limits
        temperature: 0.0,
        maxTokens: 1000,
        metadata: { task: 'hallucination_detection' },
      }),
    ]);

    const anthropicClaims = this.parseHallucinationResult(anthropicResult.text);
    const openaiClaims = this.parseHallucinationResult(openaiResult.text);

    // Union of both providers' findings (conservative approach)
    const allClaims = new Set([
      ...anthropicClaims.ungroundedClaims,
      ...openaiClaims.ungroundedClaims,
    ]);

    // Higher confidence if both providers agree
    const agreement =
      anthropicClaims.ungroundedClaims.filter((c) =>
        openaiClaims.ungroundedClaims.some((oc) =>
          c.toLowerCase().includes(oc.toLowerCase().slice(0, 20)),
        ),
      ).length /
      Math.max(
        anthropicClaims.ungroundedClaims.length,
        openaiClaims.ungroundedClaims.length,
        1,
      );

    const confidence =
      (anthropicClaims.confidence + openaiClaims.confidence) / 2;

    return {
      hasHallucinations: allClaims.size > 0,
      ungroundedClaims: Array.from(allClaims),
      confidence: agreement > 0.5 ? confidence : confidence * 0.7,
      tokensUsed:
        anthropicResult.usage.totalTokens + openaiResult.usage.totalTokens,
    };
  }

  private buildVerificationPrompt(
    originalPrompt: string,
    generatedOutput: string,
    context?: string,
  ): string {
    // Truncate inputs to avoid hitting rate limits
    // For code verification, we focus on the structure and key parts
    const MAX_OUTPUT_LENGTH = 12000;
    const MAX_PROMPT_LENGTH = 3000;
    const MAX_CONTEXT_LENGTH = 3000;

    const truncatedPrompt =
      originalPrompt.length > MAX_PROMPT_LENGTH
        ? originalPrompt.slice(0, MAX_PROMPT_LENGTH) + '\n[... truncated ...]'
        : originalPrompt;

    const truncatedOutput =
      generatedOutput.length > MAX_OUTPUT_LENGTH
        ? generatedOutput.slice(0, MAX_OUTPUT_LENGTH) +
          '\n\n[... truncated for analysis ...]'
        : generatedOutput;

    const truncatedContext =
      context && context.length > MAX_CONTEXT_LENGTH
        ? context.slice(0, MAX_CONTEXT_LENGTH) + '\n[... truncated ...]'
        : context;

    return `You are a quality assurance reviewer. Assess this AI-generated output for accuracy and completeness.

ORIGINAL REQUEST:
${truncatedPrompt}

${truncatedContext ? `CONTEXT PROVIDED:\n${truncatedContext}\n` : ''}

GENERATED OUTPUT:
${truncatedOutput}

Evaluate:
1. Does the output correctly address the request?
2. Are there any factual errors or inconsistencies?
3. Is anything important missing?
4. Are there signs of hallucination (made-up facts)?
5. Is the code (if any) syntactically correct?

Respond with JSON only:
{
  "addressesRequest": true/false,
  "factualErrors": ["error 1", ...],
  "missingElements": ["missing 1", ...],
  "hallucinationRisk": "low" | "medium" | "high",
  "codeIssues": ["issue 1", ...],
  "overallQuality": 0.0-1.0,
  "summary": "2-3 sentence assessment"
}`;
  }

  private async getAnthropicAssessment(prompt: string): Promise<{
    assessment: AssessmentResult;
    tokensUsed: number;
  }> {
    try {
      const result = await this.anthropicProvider.generate({
        prompt,
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        temperature: 0.0,
        maxTokens: 1000,
        metadata: { task: 'cross_verification' },
      });

      return {
        assessment: this.parseAssessment(result.text),
        tokensUsed: result.usage.totalTokens,
      };
    } catch (error) {
      this.logger.error(`Anthropic assessment failed: ${error}`);
      return {
        assessment: this.getDefaultAssessment(),
        tokensUsed: 0,
      };
    }
  }

  private async getOpenAIAssessment(prompt: string): Promise<{
    assessment: AssessmentResult;
    tokensUsed: number;
  }> {
    try {
      const result = await this.openAiProvider.generate({
        prompt,
        model: 'gpt-4o-mini', // Use mini to avoid TPM rate limits on gpt-4o
        temperature: 0.0,
        maxTokens: 1000,
        metadata: { task: 'cross_verification' },
      });

      return {
        assessment: this.parseAssessment(result.text),
        tokensUsed: result.usage.totalTokens,
      };
    } catch (error) {
      this.logger.error(`OpenAI assessment failed: ${error}`);
      return {
        assessment: this.getDefaultAssessment(),
        tokensUsed: 0,
      };
    }
  }

  private parseAssessment(text: string): AssessmentResult {
    try {
      let jsonText = text.trim();
      if (jsonText.startsWith('```')) {
        jsonText = jsonText.replace(/```json?\n?/g, '').replace(/```/g, '');
      }
      const start = jsonText.indexOf('{');
      const end = jsonText.lastIndexOf('}');
      if (start !== -1 && end !== -1) {
        jsonText = jsonText.slice(start, end + 1);
      }
      return JSON.parse(jsonText) as AssessmentResult;
    } catch {
      return this.getDefaultAssessment();
    }
  }

  private parseHallucinationResult(text: string): {
    ungroundedClaims: string[];
    confidence: number;
  } {
    try {
      let jsonText = text.trim();
      if (jsonText.startsWith('```')) {
        jsonText = jsonText.replace(/```json?\n?/g, '').replace(/```/g, '');
      }
      const start = jsonText.indexOf('{');
      const end = jsonText.lastIndexOf('}');
      if (start !== -1 && end !== -1) {
        jsonText = jsonText.slice(start, end + 1);
      }
      const parsed = JSON.parse(jsonText) as {
        ungroundedClaims?: string[];
        confidence?: number;
      };
      return {
        ungroundedClaims: parsed.ungroundedClaims || [],
        confidence: parsed.confidence || 0.5,
      };
    } catch {
      return { ungroundedClaims: [], confidence: 0.5 };
    }
  }

  private getDefaultAssessment(): AssessmentResult {
    return {
      addressesRequest: true,
      factualErrors: [],
      missingElements: [],
      hallucinationRisk: 'medium',
      codeIssues: [],
      overallQuality: 0.5,
      summary: 'Unable to perform detailed assessment',
    };
  }

  private compareAssessments(
    anthropic: AssessmentResult,
    openai: AssessmentResult,
  ): {
    isConsistent: boolean;
    confidence: number;
    discrepancies: string[];
    recommendation: string;
  } {
    const discrepancies: string[] = [];

    // Check for major disagreements
    if (anthropic.addressesRequest !== openai.addressesRequest) {
      discrepancies.push('Providers disagree on whether request was addressed');
    }

    if (Math.abs(anthropic.overallQuality - openai.overallQuality) > 0.3) {
      discrepancies.push(
        `Quality score mismatch: Anthropic=${anthropic.overallQuality.toFixed(2)}, OpenAI=${openai.overallQuality.toFixed(2)}`,
      );
    }

    if (anthropic.hallucinationRisk !== openai.hallucinationRisk) {
      discrepancies.push(
        `Hallucination risk: Anthropic=${anthropic.hallucinationRisk}, OpenAI=${openai.hallucinationRisk}`,
      );
    }

    // Collect all identified issues
    const allFactualErrors = new Set([
      ...anthropic.factualErrors,
      ...openai.factualErrors,
    ]);
    const allCodeIssues = new Set([
      ...anthropic.codeIssues,
      ...openai.codeIssues,
    ]);

    if (allFactualErrors.size > 0) {
      discrepancies.push(
        `Factual errors identified: ${Array.from(allFactualErrors).join('; ')}`,
      );
    }

    if (allCodeIssues.size > 0) {
      discrepancies.push(
        `Code issues identified: ${Array.from(allCodeIssues).join('; ')}`,
      );
    }

    const isConsistent = discrepancies.length === 0;
    const avgQuality = (anthropic.overallQuality + openai.overallQuality) / 2;

    let recommendation: string;
    if (isConsistent && avgQuality >= 0.8) {
      recommendation =
        'Output is high quality and consistent across providers.';
    } else if (isConsistent && avgQuality >= 0.6) {
      recommendation = 'Output is acceptable but could be improved.';
    } else if (!isConsistent) {
      recommendation =
        'Providers disagree - manual review recommended before using this output.';
    } else {
      recommendation = 'Output quality is low - consider regenerating.';
    }

    return {
      isConsistent,
      confidence: avgQuality,
      discrepancies,
      recommendation,
    };
  }
}

type AssessmentResult = {
  addressesRequest: boolean;
  factualErrors: string[];
  missingElements: string[];
  hallucinationRisk: 'low' | 'medium' | 'high';
  codeIssues: string[];
  overallQuality: number;
  summary: string;
};
