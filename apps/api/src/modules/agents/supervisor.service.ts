import { Injectable, Logger } from '@nestjs/common';
import { AgentRegistryService } from './agent-registry.service';
import { AgentsService } from './agents.service';

export type RoutingResult = {
  agent: string;
  confidence: number;
  rationale: string;
  usedLlm: boolean;
};

const ROUTING_PROMPT = `You are a routing supervisor in a governed AI workflow system. Your job is to select the best agent to handle a given objective.

Available agents:
{agents}

Given the objective below, select the single best agent to handle it. Consider:
1. The nature of the task (research, implementation, review, validation)
2. Which agent's capabilities best match the objective
3. The expected output quality from each agent

Respond with ONLY valid JSON in this exact format:
{
  "agent": "<agent name>",
  "confidence": <number between 0 and 1>,
  "rationale": "<brief explanation of why this agent was selected>"
}

Objective: {objective}`;

// Fallback keyword rules for when LLM is unavailable
const ROUTING_RULES: Array<{
  agent: string;
  keywords: string[];
  rationale: string;
}> = [
  {
    agent: 'Explorer',
    keywords: [
      'explore',
      'investigate',
      'research',
      'compare',
      'options',
      'evaluate',
      'find',
      'discover',
      'learn',
    ],
    rationale: 'Objective emphasizes exploration and research.',
  },
  {
    agent: 'Implementer',
    keywords: [
      'implement',
      'build',
      'create',
      'code',
      'deliver',
      'execute',
      'write',
      'develop',
      'produce',
    ],
    rationale: 'Objective requires execution or building deliverables.',
  },
  {
    agent: 'Critic',
    keywords: [
      'review',
      'critique',
      'assess',
      'audit',
      'analyze',
      'check',
      'examine',
      'inspect',
    ],
    rationale: 'Objective focuses on review and assessment.',
  },
  {
    agent: 'Skeptic',
    keywords: [
      'challenge',
      'risk',
      'assumption',
      'gap',
      'evidence',
      'grounding',
      'validate',
      'verify',
      'question',
    ],
    rationale: 'Objective suggests challenging assumptions and validation.',
  },
];

@Injectable()
export class SupervisorService {
  private readonly logger = new Logger(SupervisorService.name);

  constructor(
    private readonly registry: AgentRegistryService,
    private readonly agentsService: AgentsService,
  ) {}

  async suggestAgent(objective: string): Promise<RoutingResult> {
    // Try LLM-based routing first
    try {
      const result = await this.suggestAgentWithLlm(objective);
      if (result) {
        return result;
      }
    } catch (error) {
      this.logger.warn(`LLM routing failed, falling back to rules: ${error}`);
    }

    // Fall back to keyword-based routing
    return this.suggestAgentWithRules(objective);
  }

  private async suggestAgentWithLlm(
    objective: string,
  ): Promise<RoutingResult | null> {
    const provider = this.agentsService.getProvider('anthropic');

    // Build the prompt with agent information
    const agentsSummary = this.registry.getAgentsSummary();
    const prompt = ROUTING_PROMPT.replace('{agents}', agentsSummary).replace(
      '{objective}',
      objective,
    );

    this.logger.debug('Executing LLM-based routing');

    const result = await provider.generate({
      prompt,
      model: 'claude-sonnet-4-20250514',
      temperature: 0.1, // Low temperature for consistent routing
      maxTokens: 256,
    });

    // Parse the JSON response
    try {
      // Extract JSON from the response (handle markdown code blocks)
      let jsonText = result.text.trim();
      if (jsonText.startsWith('```')) {
        jsonText = jsonText.replace(/```json?\n?/g, '').replace(/```/g, '');
      }

      const parsed = JSON.parse(jsonText) as {
        agent: string;
        confidence: number;
        rationale: string;
      };

      // Validate the agent exists
      this.registry.get(parsed.agent);

      this.logger.log(
        `LLM routing selected "${parsed.agent}" with confidence ${parsed.confidence}`,
      );

      return {
        agent: parsed.agent,
        confidence: Math.min(1, Math.max(0, parsed.confidence)),
        rationale: parsed.rationale,
        usedLlm: true,
      };
    } catch (parseError) {
      this.logger.warn(`Failed to parse LLM routing response: ${parseError}`);
      this.logger.debug(`Raw response: ${result.text}`);
      return null;
    }
  }

  private suggestAgentWithRules(objective: string): RoutingResult {
    const normalized = objective.toLowerCase();

    for (const rule of ROUTING_RULES) {
      if (rule.keywords.some((keyword) => normalized.includes(keyword))) {
        this.logger.log(
          `Rule-based routing selected "${rule.agent}" based on keyword match`,
        );
        return {
          agent: rule.agent,
          confidence: 0.65,
          rationale: rule.rationale,
          usedLlm: false,
        };
      }
    }

    this.logger.log('Rule-based routing defaulted to Explorer');
    return {
      agent: 'Explorer',
      confidence: 0.4,
      rationale: 'Defaulted to Explorer when no routing keyword matched.',
      usedLlm: false,
    };
  }
}
