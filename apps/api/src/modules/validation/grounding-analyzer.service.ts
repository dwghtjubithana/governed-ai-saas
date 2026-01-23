import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';

export type GroundingClaim = {
  claim: string;
  evidence: string | null;
  status: 'supported' | 'unsupported' | 'partial';
  confidence: number;
  explanation: string;
};

export type GroundingAnalysisResult = {
  overallStatus: 'pass' | 'fail';
  overallScore: number;
  claims: GroundingClaim[];
  summary: string;
  artifactsAnalyzed: number;
  tokensUsed: number;
  latencyMs: number;
  usedLlm: boolean;
  provider?: string;
};

type LlmProvider = 'anthropic' | 'openai' | null;

@Injectable()
export class GroundingAnalyzerService {
  private readonly logger = new Logger(GroundingAnalyzerService.name);
  private readonly anthropicClient: Anthropic | null;
  private readonly openaiClient: OpenAI | null;
  private readonly preferredProvider: LlmProvider;

  constructor() {
    // Initialize Anthropic client
    const claudeApiKey = process.env.CLAUDE_API_KEY;
    if (claudeApiKey) {
      this.anthropicClient = new Anthropic({ apiKey: claudeApiKey });
      this.logger.log('Grounding analyzer: Anthropic Claude available');
    } else {
      this.anthropicClient = null;
    }

    // Initialize OpenAI client
    const openaiApiKey = process.env.OPENAI_API_KEY;
    if (openaiApiKey) {
      this.openaiClient = new OpenAI({ apiKey: openaiApiKey });
      this.logger.log('Grounding analyzer: OpenAI available');
    } else {
      this.openaiClient = null;
    }

    // Determine preferred provider (respect LLM_PROVIDER env, default to whichever is available)
    const configuredProvider = process.env.LLM_PROVIDER?.toLowerCase();
    if (configuredProvider === 'openai' && this.openaiClient) {
      this.preferredProvider = 'openai';
    } else if (configuredProvider === 'claude' && this.anthropicClient) {
      this.preferredProvider = 'anthropic';
    } else if (this.anthropicClient) {
      this.preferredProvider = 'anthropic';
    } else if (this.openaiClient) {
      this.preferredProvider = 'openai';
    } else {
      this.preferredProvider = null;
      this.logger.warn(
        'Grounding analyzer: No LLM API keys configured, using basic validation',
      );
    }

    if (this.preferredProvider) {
      this.logger.log(
        `Grounding analyzer: Using ${this.preferredProvider} as primary provider`,
      );
    }
  }

  /**
   * Analyze artifacts to validate claims and grounding
   */
  async analyzeGrounding(
    objective: string,
    agentOutput: string,
    artifacts: Array<{ path: string; content: string }>,
  ): Promise<GroundingAnalysisResult> {
    const startTime = Date.now();

    if (!this.preferredProvider) {
      return this.basicAnalysis(objective, agentOutput, artifacts, startTime);
    }

    const prompt = this.buildAnalysisPrompt(objective, agentOutput, artifacts);

    // Try preferred provider first, then fallback
    if (this.preferredProvider === 'anthropic') {
      const result = await this.analyzeWithAnthropic(
        prompt,
        artifacts.length,
        startTime,
      );
      if (result) return result;

      // Fallback to OpenAI
      if (this.openaiClient) {
        const fallbackResult = await this.analyzeWithOpenAI(
          prompt,
          artifacts.length,
          startTime,
        );
        if (fallbackResult) return fallbackResult;
      }
    } else if (this.preferredProvider === 'openai') {
      const result = await this.analyzeWithOpenAI(
        prompt,
        artifacts.length,
        startTime,
      );
      if (result) return result;

      // Fallback to Anthropic
      if (this.anthropicClient) {
        const fallbackResult = await this.analyzeWithAnthropic(
          prompt,
          artifacts.length,
          startTime,
        );
        if (fallbackResult) return fallbackResult;
      }
    }

    // All LLM attempts failed, use basic analysis
    return this.basicAnalysis(objective, agentOutput, artifacts, startTime);
  }

  private buildAnalysisPrompt(
    objective: string,
    agentOutput: string,
    artifacts: Array<{ path: string; content: string }>,
  ): string {
    const artifactSummary =
      artifacts.length > 0
        ? artifacts
            .map((a) => `### ${a.path}\n${a.content.slice(0, 2000)}`)
            .join('\n\n')
        : 'No artifacts available.';

    return `You are a grounding validation expert. Your job is to analyze whether an AI agent's output is well-grounded in evidence and properly addresses the objective.

## Objective Given to Agent
${objective}

## Agent's Output
${agentOutput}

## Available Artifacts/Evidence
${artifactSummary}

## Your Task
Analyze the agent's output and identify:
1. Key claims or assertions made
2. Whether each claim is supported by evidence
3. Whether the output properly addresses the objective

Respond with ONLY valid JSON in this exact format:
{
  "overallStatus": "pass" or "fail",
  "overallScore": <0.0-1.0>,
  "claims": [
    {
      "claim": "<specific claim from the output>",
      "evidence": "<quote or reference supporting it, or null if none>",
      "status": "supported" | "unsupported" | "partial",
      "confidence": <0.0-1.0>,
      "explanation": "<brief explanation>"
    }
  ],
  "summary": "<2-3 sentence summary of grounding quality>"
}

Rules:
- "pass" requires overallScore >= 0.7 and no critical unsupported claims
- Extract 3-8 key claims from the output
- Be rigorous but fair - speculation clearly labeled as such is acceptable
- Consider whether the objective was actually addressed`;
  }

  private async analyzeWithAnthropic(
    prompt: string,
    artifactsCount: number,
    startTime: number,
  ): Promise<GroundingAnalysisResult | null> {
    if (!this.anthropicClient) return null;

    try {
      const response = await this.anthropicClient.messages.create({
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        max_tokens: 2048,
        messages: [{ role: 'user', content: prompt }],
      });

      const text =
        response.content[0].type === 'text' ? response.content[0].text : '';
      const parsed = this.parseJsonResponse(text);

      if (!parsed) return null;

      const latencyMs = Date.now() - startTime;
      const tokensUsed =
        response.usage.input_tokens + response.usage.output_tokens;

      this.logger.log(
        `Grounding analysis (Anthropic): ${parsed.overallStatus} (score: ${parsed.overallScore}, ${parsed.claims.length} claims)`,
      );

      return {
        overallStatus: parsed.overallStatus,
        overallScore: Math.min(1, Math.max(0, parsed.overallScore)),
        claims: parsed.claims,
        summary: parsed.summary,
        artifactsAnalyzed: artifactsCount,
        tokensUsed,
        latencyMs,
        usedLlm: true,
        provider: 'anthropic',
      };
    } catch (error) {
      this.logger.error(
        `Anthropic grounding analysis failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private async analyzeWithOpenAI(
    prompt: string,
    artifactsCount: number,
    startTime: number,
  ): Promise<GroundingAnalysisResult | null> {
    if (!this.openaiClient) return null;

    try {
      const response = await this.openaiClient.chat.completions.create({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        max_tokens: 2048,
        temperature: 0,
        messages: [{ role: 'user', content: prompt }],
      });

      const text = response.choices[0]?.message?.content ?? '';
      const parsed = this.parseJsonResponse(text);

      if (!parsed) return null;

      const latencyMs = Date.now() - startTime;
      const tokensUsed =
        (response.usage?.prompt_tokens ?? 0) +
        (response.usage?.completion_tokens ?? 0);

      this.logger.log(
        `Grounding analysis (OpenAI): ${parsed.overallStatus} (score: ${parsed.overallScore}, ${parsed.claims.length} claims)`,
      );

      return {
        overallStatus: parsed.overallStatus,
        overallScore: Math.min(1, Math.max(0, parsed.overallScore)),
        claims: parsed.claims,
        summary: parsed.summary,
        artifactsAnalyzed: artifactsCount,
        tokensUsed,
        latencyMs,
        usedLlm: true,
        provider: 'openai',
      };
    } catch (error) {
      this.logger.error(
        `OpenAI grounding analysis failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private parseJsonResponse(text: string): {
    overallStatus: 'pass' | 'fail';
    overallScore: number;
    claims: GroundingClaim[];
    summary: string;
  } | null {
    try {
      let jsonText = text.trim();
      if (jsonText.startsWith('```')) {
        jsonText = jsonText.replace(/```json?\n?/g, '').replace(/```/g, '');
      }
      return JSON.parse(jsonText) as {
        overallStatus: 'pass' | 'fail';
        overallScore: number;
        claims: GroundingClaim[];
        summary: string;
      };
    } catch {
      this.logger.error('Failed to parse LLM response as JSON');
      return null;
    }
  }

  /**
   * Basic analysis fallback when LLM is unavailable
   */
  private basicAnalysis(
    objective: string,
    agentOutput: string,
    artifacts: Array<{ path: string; content: string }>,
    startTime: number,
  ): GroundingAnalysisResult {
    const hasOutput = agentOutput.length > 100;
    const hasArtifacts = artifacts.length > 0;
    const mentionsObjective = objective
      .toLowerCase()
      .split(' ')
      .filter((w) => w.length > 4)
      .some((keyword) => agentOutput.toLowerCase().includes(keyword));

    let score = 0;
    if (hasOutput) score += 0.3;
    if (hasArtifacts) score += 0.3;
    if (mentionsObjective) score += 0.4;

    const claims: GroundingClaim[] = [
      {
        claim: 'Agent produced substantive output',
        evidence: hasOutput
          ? `Output length: ${agentOutput.length} chars`
          : null,
        status: hasOutput ? 'supported' : 'unsupported',
        confidence: 0.8,
        explanation: hasOutput
          ? 'Output meets minimum length threshold'
          : 'Output too short or missing',
      },
      {
        claim: 'Agent addressed the objective',
        evidence: mentionsObjective
          ? 'Objective keywords found in output'
          : null,
        status: mentionsObjective ? 'supported' : 'partial',
        confidence: 0.6,
        explanation: mentionsObjective
          ? 'Output contains relevant keywords from objective'
          : 'Could not verify objective alignment (LLM required)',
      },
    ];

    if (hasArtifacts) {
      claims.push({
        claim: 'Artifacts were produced',
        evidence: `${artifacts.length} artifact(s) recorded`,
        status: 'supported',
        confidence: 0.9,
        explanation: 'Artifacts are present and linked to the turn',
      });
    }

    const latencyMs = Date.now() - startTime;

    return {
      overallStatus: score >= 0.7 ? 'pass' : 'fail',
      overallScore: score,
      claims,
      summary: `Basic validation: ${hasOutput ? 'Output present' : 'No output'}. ${hasArtifacts ? `${artifacts.length} artifact(s)` : 'No artifacts'}. ${mentionsObjective ? 'Objective addressed' : 'Objective alignment unclear'}. Configure CLAUDE_API_KEY or OPENAI_API_KEY for detailed analysis.`,
      artifactsAnalyzed: artifacts.length,
      tokensUsed: 0,
      latencyMs,
      usedLlm: false,
    };
  }

  /**
   * Validate a specific claim against evidence
   */
  async validateClaim(
    claim: string,
    evidence: string,
  ): Promise<{ isValid: boolean; confidence: number; explanation: string }> {
    const prompt = `Does this evidence support the claim?

Claim: ${claim}

Evidence: ${evidence}

Respond with ONLY valid JSON:
{
  "isValid": true/false,
  "confidence": <0.0-1.0>,
  "explanation": "<brief explanation>"
}`;

    // Try Anthropic first
    if (this.anthropicClient) {
      try {
        const response = await this.anthropicClient.messages.create({
          model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
          max_tokens: 256,
          messages: [{ role: 'user', content: prompt }],
        });

        const text =
          response.content[0].type === 'text' ? response.content[0].text : '';
        let jsonText = text.trim();
        if (jsonText.startsWith('```')) {
          jsonText = jsonText.replace(/```json?\n?/g, '').replace(/```/g, '');
        }

        const parsed = JSON.parse(jsonText) as {
          isValid: boolean;
          confidence: number;
          explanation: string;
        };

        this.logger.debug(`Claim validation (Anthropic): ${parsed.isValid}`);
        return parsed;
      } catch (error) {
        this.logger.error(
          `Anthropic claim validation failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    // Try OpenAI as fallback
    if (this.openaiClient) {
      try {
        const response = await this.openaiClient.chat.completions.create({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          max_tokens: 256,
          temperature: 0,
          messages: [{ role: 'user', content: prompt }],
        });

        const text = response.choices[0]?.message?.content ?? '';
        let jsonText = text.trim();
        if (jsonText.startsWith('```')) {
          jsonText = jsonText.replace(/```json?\n?/g, '').replace(/```/g, '');
        }

        const parsed = JSON.parse(jsonText) as {
          isValid: boolean;
          confidence: number;
          explanation: string;
        };

        this.logger.debug(`Claim validation (OpenAI): ${parsed.isValid}`);
        return parsed;
      } catch (error) {
        this.logger.error(
          `OpenAI claim validation failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    // Fallback to basic heuristic
    return {
      isValid: evidence.length > 0,
      confidence: 0.5,
      explanation: 'Basic validation only - LLM required for detailed analysis',
    };
  }
}
