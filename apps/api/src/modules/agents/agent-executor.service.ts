import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AgentRegistryService,
  AgentDefinition,
} from './agent-registry.service';
import { AgentsService } from './agents.service';
import { SupervisorService, RoutingResult } from './supervisor.service';
import { LlmGenerateResult } from './providers/llm-provider.interface';
import {
  RateLimitManagerService,
  ProviderName,
} from './rate-limit-manager.service';
import { ProviderKeyService } from './provider-key.service';
import { LoadBalancerService, ProviderAvailability } from './load-balancer.service';

export type AgentExecutionResult = {
  agent: AgentDefinition;
  routing: RoutingResult;
  llmResult: LlmGenerateResult;
  output: string;
  usedFallbackProvider?: boolean;
  fallbackReason?: string;
};

// Phase 7.7: Rate limit retry configuration
const RATE_LIMIT_MAX_RETRIES = 3;
const RATE_LIMIT_BASE_DELAY_MS = 2000;

@Injectable()
export class AgentExecutorService {
  private readonly logger = new Logger(AgentExecutorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: AgentRegistryService,
    private readonly agentsService: AgentsService,
    private readonly supervisorService: SupervisorService,
    private readonly rateLimitManager: RateLimitManagerService,
    private readonly providerKeyService: ProviderKeyService,
    private readonly loadBalancer: LoadBalancerService,
  ) {}

  async executeTurn(
    turnId: string,
    objective: string,
    projectContext?: string,
  ): Promise<AgentExecutionResult> {
    // Step 1: Route to the best agent
    this.logger.log(`Routing turn ${turnId} with objective: "${objective}"`);
    const routing = await this.supervisorService.suggestAgent(objective);

    // Step 2: Get the agent definition
    const agent = this.registry.get(routing.agent);
    this.logger.log(
      `Selected agent: ${agent.name} (${agent.role}) via ${routing.usedLlm ? 'LLM' : 'rules'}`,
    );

    // Step 3: Store the routing decision
    await this.prisma.routingDecision.upsert({
      where: { turnId },
      create: {
        turnId,
        agent: agent.name,
        confidence: routing.confidence,
        rationale: routing.rationale,
        metadata: { usedLlm: routing.usedLlm },
      },
      update: {
        agent: agent.name,
        confidence: routing.confidence,
        rationale: routing.rationale,
        metadata: { usedLlm: routing.usedLlm },
      },
    });

    // Step 4: Build the execution prompt
    const executionPrompt = this.buildExecutionPrompt(
      agent,
      objective,
      projectContext,
    );

    // Step 5: Get the appropriate LLM provider
    const provider = this.agentsService.getProvider(agent.provider);

    // Step 6: Execute the agent
    this.logger.log(
      `Executing ${agent.name} with ${agent.provider}/${agent.model}`,
    );

    const llmResult = await provider.generate({
      prompt: executionPrompt,
      model: agent.model,
      temperature: agent.temperature,
      // Let models use their full output capacity - don't artificially limit
      // Claude models support 8192 output tokens, GPT-4o supports 16384
      maxTokens: this.getMaxTokensForModel(agent.model),
      metadata: {
        turnId,
        agent: agent.name,
        role: agent.role,
      },
    });

    this.logger.log(
      `${agent.name} completed: ${llmResult.usage.totalTokens} tokens, ${llmResult.usage.latencyMs}ms`,
    );

    return {
      agent,
      routing,
      llmResult,
      output: llmResult.text,
    };
  }

  async executeAgentByName(
    agentName: string,
    objective: string,
    projectContext?: string,
    metadata?: Record<string, string>,
  ): Promise<AgentExecutionResult> {
    const agent = this.registry.get(agentName);
    const executionPrompt = this.buildExecutionPrompt(
      agent,
      objective,
      projectContext,
    );

    // Allow callers to override maxTokens via metadata for optimization
    const maxTokensOverride = metadata?.maxTokens
      ? parseInt(metadata.maxTokens, 10)
      : null;
    const maxTokens =
      maxTokensOverride || this.getMaxTokensForModel(agent.model);

    // Estimate tokens for rate limiting (prompt + expected output)
    const estimatedTokens = Math.ceil(executionPrompt.length / 4) + maxTokens;

    // Phase 7.7: Check rate limits and get best available provider
    const preferredProvider = (agent.provider || 'anthropic') as ProviderName;
    const rateLimitCheck = this.rateLimitManager.checkRateLimit(
      preferredProvider,
      estimatedTokens,
    );

    let usedFallbackProvider = false;
    let fallbackReason: string | undefined;
    let actualProvider = preferredProvider;
    let actualModel = agent.model;

    if (!rateLimitCheck.allowed) {
      // All providers exhausted - wait and retry
      const waitTime = rateLimitCheck.waitTimeMs || RATE_LIMIT_BASE_DELAY_MS;
      this.logger.warn(
        `All providers rate limited. Waiting ${waitTime}ms before retry...`,
      );
      await this.delay(waitTime);
    } else if (rateLimitCheck.usedFallback) {
      // Use fallback provider
      usedFallbackProvider = true;
      fallbackReason = rateLimitCheck.fallbackReason;
      actualProvider = rateLimitCheck.provider;

      // Map to equivalent model on fallback provider
      actualModel = this.getEquivalentModel(agent.model, actualProvider);

      this.logger.log(
        `Using fallback provider ${actualProvider}/${actualModel} (reason: ${fallbackReason})`,
      );
    } else {
      // Rate limit OK - consult load balancer for distribution
      const enabledProviders: ProviderName[] = [];
      for (const p of ['anthropic', 'openai', 'gemini'] as ProviderName[]) {
        const enabled = await this.providerKeyService.isProviderEnabled(p);
        if (enabled) enabledProviders.push(p);
      }

      // Build availability from runtime stats for dynamic weight redistribution
      const usageStats = this.rateLimitManager.getUsageStats();
      const availability: ProviderAvailability[] = usageStats.map((stat) => ({
        provider: stat.provider,
        available: stat.available,
        healthScore: stat.available
          ? Math.max(0, 1 - stat.consecutiveErrors * 0.33)
          : 0,
      }));

      const lbResult = this.loadBalancer.selectProvider(
        actualProvider,
        enabledProviders,
        availability,
      );
      if (lbResult.provider !== actualProvider) {
        usedFallbackProvider = true;
        fallbackReason = lbResult.reason;
        actualProvider = lbResult.provider;
        actualModel = this.getEquivalentModel(agent.model, actualProvider);
      }
    }

    // Record request for load balancer tracking
    this.loadBalancer.recordRequest(actualProvider);

    // Execute with retry logic for rate limit errors
    const result = await this.executeWithRetry(
      agent,
      executionPrompt,
      actualProvider,
      actualModel,
      maxTokens,
      metadata || {},
    );

    return {
      agent,
      routing: {
        agent: agent.name,
        confidence: 1,
        rationale: usedFallbackProvider
          ? `Direct invocation with fallback to ${actualProvider}`
          : 'Direct agent invocation',
        usedLlm: false,
      },
      llmResult: result.llmResult,
      output: result.llmResult.text,
      usedFallbackProvider,
      fallbackReason,
    };
  }

  /**
   * Phase 7.7: Execute with automatic retry on rate limit errors
   */
  private async executeWithRetry(
    agent: AgentDefinition,
    prompt: string,
    providerName: ProviderName,
    model: string,
    maxTokens: number,
    metadata: Record<string, string>,
    attempt = 1,
  ): Promise<{ llmResult: LlmGenerateResult }> {
    const provider = this.agentsService.getProvider(providerName);

    this.logger.log(
      `Executing ${agent.name} with ${providerName}/${model}, maxTokens=${maxTokens} (attempt ${attempt})`,
    );

    try {
      // Determine timeout based on phase/task type
      const isCodeGen =
        metadata?.phase === 'execution' || metadata?.file !== undefined;
      const defaultTimeout = parseInt(
        process.env.LLM_DEFAULT_TIMEOUT_MS || '90000',
        10,
      );
      const codeGenTimeout = parseInt(
        process.env.LLM_CODEGEN_TIMEOUT_MS || '120000',
        10,
      );
      const timeoutMs = isCodeGen ? codeGenTimeout : defaultTimeout;

      const llmResult = await provider.generate({
        prompt,
        model,
        temperature: agent.temperature,
        maxTokens,
        timeoutMs,
        metadata: {
          agent: agent.name,
          role: agent.role,
          invocation: 'direct',
          provider: providerName,
          attempt: String(attempt),
          ...metadata,
        },
      });

      // Record successful usage
      this.rateLimitManager.recordUsage(
        providerName,
        llmResult.usage.totalTokens,
      );

      return { llmResult };
    } catch (error) {
      const isRateLimit = this.rateLimitManager.isRateLimitError(
        error as Error,
      );
      const isAuthError = this.isAuthenticationError(error as Error);
      const isTimeout = this.isTimeoutError(error as Error);

      // Record the error
      this.rateLimitManager.recordError(
        providerName,
        error as Error,
        isRateLimit || isTimeout,
      );

      if ((isRateLimit || isAuthError || isTimeout) && attempt < RATE_LIMIT_MAX_RETRIES) {
        // Try fallback providers (uses rate-limit-manager's fallback order)
        const fallbackProviders: ProviderName[] =
          providerName === 'anthropic'
            ? ['openai', 'gemini']
            : providerName === 'openai'
            ? ['anthropic', 'gemini']
            : ['anthropic', 'openai'];

        for (const fallbackProvider of fallbackProviders) {
          // Skip disabled providers
          const isEnabled = await this.providerKeyService.isProviderEnabled(fallbackProvider);
          if (!isEnabled) continue;

          const fallbackCheck = this.rateLimitManager.checkRateLimit(
            fallbackProvider,
            Math.ceil(prompt.length / 4) + maxTokens,
          );

          if (fallbackCheck.allowed) {
            const fallbackModel = this.getEquivalentModel(
              model,
              fallbackProvider,
            );
            this.logger.log(
              `${isTimeout ? 'Timeout' : isAuthError ? 'Auth error' : 'Rate limit hit'} on ${providerName}, trying ${fallbackProvider}/${fallbackModel}`,
            );

            return this.executeWithRetry(
              agent,
              prompt,
              fallbackProvider,
              fallbackModel,
              maxTokens,
              metadata,
              attempt + 1,
            );
          }
        }

        // No fallback available - wait and retry same provider (only if not an auth error)
        if (!isAuthError) {
          const delayMs = RATE_LIMIT_BASE_DELAY_MS * Math.pow(2, attempt - 1);
          this.logger.warn(
            `No fallback available. Waiting ${delayMs}ms before retry ${attempt + 1}...`,
          );
          await this.delay(delayMs);

          return this.executeWithRetry(
            agent,
            prompt,
            providerName,
            model,
            maxTokens,
            metadata,
            attempt + 1,
          );
        }
      }

      // Not a recoverable error or max retries exceeded
      throw error;
    }
  }

  /**
   * Get equivalent model on a different provider
   */
  private getEquivalentModel(
    model: string,
    targetProvider: ProviderName,
  ): string {
    // Map between Claude and OpenAI models
    const modelMapping: Record<string, Record<ProviderName, string>> = {
      'claude-sonnet-4-20250514': {
        anthropic: 'claude-sonnet-4-20250514',
        openai: 'gpt-4o',
        gemini: 'gemini-2.0-flash',
      },
      'claude-3-5-sonnet-20241022': {
        anthropic: 'claude-3-5-sonnet-20241022',
        openai: 'gpt-4o',
        gemini: 'gemini-2.0-flash',
      },
      'gpt-4o': {
        anthropic: 'claude-sonnet-4-20250514',
        openai: 'gpt-4o',
        gemini: 'gemini-2.0-flash',
      },
      'gpt-4o-mini': {
        anthropic: 'claude-3-haiku-20240307',
        openai: 'gpt-4o-mini',
        gemini: 'gemini-2.0-flash',
      },
      'gemini-2.0-flash': {
        anthropic: 'claude-sonnet-4-20250514',
        openai: 'gpt-4o',
        gemini: 'gemini-2.0-flash',
      },
    };

    const mapping = modelMapping[model];
    if (mapping) {
      return mapping[targetProvider];
    }

    // Default fallback models
    if (targetProvider === 'anthropic') return 'claude-sonnet-4-20250514';
    if (targetProvider === 'gemini') return 'gemini-2.0-flash';
    return 'gpt-4o';
  }

  private isTimeoutError(error: Error): boolean {
    const message = error.message ?? '';
    return (
      message.includes('LLM_TIMEOUT') ||
      message.includes('timed out') ||
      message.includes('aborted') ||
      error.name === 'AbortError'
    );
  }

  private isAuthenticationError(error: Error): boolean {
    const message = error.message?.toLowerCase() ?? '';
    const status = (error as any)?.status ?? (error as any)?.statusCode;
    return (
      status === 401 ||
      status === 403 ||
      message.includes('invalid api key') ||
      message.includes('authentication') ||
      message.includes('unauthorized') ||
      message.includes('permission denied') ||
      message.includes('api key not valid') ||
      message.includes('not configured')
    );
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private buildExecutionPrompt(
    agent: AgentDefinition,
    objective: string,
    projectContext?: string,
  ): string {
    let prompt = agent.systemPrompt + '\n\n';

    if (projectContext) {
      prompt += `## Project Context\n${projectContext}\n\n`;
    }

    prompt += `## Your Objective\n${objective}\n\n`;
    prompt += `## Instructions\nComplete the objective above according to your role as ${agent.name}. `;
    prompt += `Provide a thorough, well-structured response that demonstrates your ${agent.role} capabilities.`;

    return prompt;
  }

  /**
   * Returns the maximum output tokens supported by each model.
   * Using full capacity ensures agents can generate complete code without truncation.
   */
  private getMaxTokensForModel(model: string): number {
    // Model output token limits (as of Jan 2025)
    const modelLimits: Record<string, number> = {
      // Claude models - 8192 max output
      'claude-sonnet-4-20250514': 16000,
      'claude-3-5-sonnet-20241022': 8192,
      'claude-3-opus-20240229': 4096,
      'claude-3-sonnet-20240229': 4096,
      'claude-3-haiku-20240307': 4096,
      // GPT models - 16384 max output for GPT-4o
      'gpt-4o': 16384,
      'gpt-4o-mini': 16384,
      'gpt-4-turbo': 4096,
      'gpt-4': 8192,
      'gpt-3.5-turbo': 4096,
    };

    // Return model-specific limit or a generous default
    return modelLimits[model] || 8192;
  }
}
