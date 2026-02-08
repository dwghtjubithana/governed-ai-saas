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
import { LoadBalancerService, ProviderAvailability, TaskType } from './load-balancer.service';

export type AgentExecutionResult = {
  agent: AgentDefinition;
  routing: RoutingResult;
  llmResult: LlmGenerateResult;
  output: string;
  usedFallbackProvider?: boolean;
  fallbackReason?: string;
  /** The actual provider used (may differ from agent.provider due to load balancing/fallback) */
  actualProvider: string;
  /** The actual model used (may differ from agent.model due to load balancing/fallback) */
  actualModel: string;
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
    objective: string,
    projectContext?: string,
  ): Promise<AgentExecutionResult> {
    // Step 1: Route to the best agent
    this.logger.log(`Routing with objective: "${objective}"`);
    const routing = await this.supervisorService.suggestAgent(objective);

    // Step 2: Get the agent definition
    const agent = this.registry.get(routing.agent);
    this.logger.log(
      `Selected agent: ${agent.name} (${agent.role}) via ${routing.usedLlm ? 'LLM' : 'rules'}`,
    );

    // Step 3: Build the execution prompt
    const executionPrompt = this.buildExecutionPrompt(
      agent,
      objective,
      projectContext,
    );

    // Step 4: Get the appropriate LLM provider
    const provider = this.agentsService.getProvider(agent.provider);

    // Step 5: Execute the agent
    this.logger.log(
      `Executing ${agent.name} with ${agent.provider}/${agent.model}`,
    );

    const llmResult = await provider.generate({
      prompt: executionPrompt,
      model: agent.model,
      temperature: agent.temperature,
      maxTokens: this.getMaxTokensForModel(agent.model),
      metadata: {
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
      actualProvider: agent.provider,
      actualModel: agent.model,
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

    // Build enabled providers list first
    const enabledProviders: ProviderName[] = [];
    for (const p of ['anthropic', 'openai', 'gemini'] as ProviderName[]) {
      const enabled = await this.providerKeyService.isProviderEnabled(p);
      if (enabled) enabledProviders.push(p);
    }

    // Log enabled providers for debugging load balancer
    if (enabledProviders.length === 1) {
      this.logger.debug(
        `Only ${enabledProviders[0]} is enabled. To use load balancing, configure API keys for other providers (OPENAI_API_KEY, GOOGLE_AI_API_KEY).`,
      );
    } else if (enabledProviders.length > 1) {
      this.logger.debug(
        `Load balancer has ${enabledProviders.length} providers available: ${enabledProviders.join(', ')}`,
      );
    }

    // Build availability from runtime stats
    const usageStats = this.rateLimitManager.getUsageStats();
    const availability: ProviderAvailability[] = usageStats.map((stat) => ({
      provider: stat.provider,
      available: stat.available,
      healthScore: stat.available
        ? Math.max(0, 1 - stat.consecutiveErrors * 0.33)
        : 0,
    }));

    const agentProvider = (agent.provider || 'anthropic') as ProviderName;
    let usedFallbackProvider = false;
    let fallbackReason: string | undefined;
    let actualProvider: ProviderName;
    let actualModel = agent.model;

    // If load balancing is enabled, select provider based on task type and weights
    // Task-aware routing prefers providers that are strongest for the current task
    if (this.loadBalancer.isEnabled() && enabledProviders.length > 1) {
      // Determine task type from agent role for intelligent routing
      const taskType = this.getTaskType(agent.role, metadata);

      // Debug: Log task type routing for visibility
      this.logger.debug(
        `Task routing: agent=${agent.name}, role=${agent.role} → taskType=${taskType}`,
      );

      // Load balancer selects based on task type, weights, and availability
      const lbResult = this.loadBalancer.selectProvider(
        agentProvider, // Only used as fallback if no candidates
        enabledProviders,
        availability,
        taskType, // Route to best provider for this task type
      );
      actualProvider = lbResult.provider;

      // Log the routing decision
      this.logger.log(
        `Provider selected: ${agent.name} (${taskType}) → ${actualProvider} (reason: ${lbResult.reason})`,
      );

      // Now check if selected provider has rate limit capacity
      const rateLimitCheck = this.rateLimitManager.checkRateLimit(
        actualProvider,
        estimatedTokens,
      );

      if (!rateLimitCheck.allowed) {
        // Selected provider at capacity - try others from enabled list
        const othersToTry = enabledProviders.filter((p) => p !== actualProvider);
        let foundAlternative = false;

        for (const altProvider of othersToTry) {
          const altCheck = this.rateLimitManager.checkRateLimit(
            altProvider,
            estimatedTokens,
          );
          if (altCheck.allowed) {
            actualProvider = altProvider;
            fallbackReason = `${lbResult.provider}_at_capacity`;
            usedFallbackProvider = true;
            foundAlternative = true;
            break;
          }
        }

        if (!foundAlternative) {
          // All providers at capacity - wait and retry
          const waitTime = rateLimitCheck.waitTimeMs || RATE_LIMIT_BASE_DELAY_MS;
          this.logger.warn(
            `All providers rate limited. Waiting ${waitTime}ms before retry...`,
          );
          await this.delay(waitTime);
        }
      }

      // If load balancer selected different from agent's default, note it
      if (actualProvider !== agentProvider && !usedFallbackProvider) {
        usedFallbackProvider = true;
        fallbackReason = lbResult.reason;
      }

      // Map to equivalent model if provider changed
      if (actualProvider !== agentProvider) {
        actualModel = this.getEquivalentModel(agent.model, actualProvider);
      }
    } else {
      // Load balancing disabled or only one provider - use agent's preferred provider
      actualProvider = agentProvider;

      const rateLimitCheck = this.rateLimitManager.checkRateLimit(
        actualProvider,
        estimatedTokens,
      );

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
        actualModel = this.getEquivalentModel(agent.model, actualProvider);

        this.logger.log(
          `Using fallback provider ${actualProvider}/${actualModel} (reason: ${fallbackReason})`,
        );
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
          ? `Direct invocation with fallback to ${result.actualProvider}`
          : 'Direct agent invocation',
        usedLlm: false,
      },
      llmResult: result.llmResult,
      output: result.llmResult.text,
      usedFallbackProvider: result.actualProvider !== agentProvider,
      fallbackReason: result.actualProvider !== agentProvider ? fallbackReason : undefined,
      actualProvider: result.actualProvider,
      actualModel: result.actualModel,
    };
  }

  /**
   * Phase 7.7: Execute with automatic retry on rate limit errors
   * Returns the actual provider/model used (may differ from input due to fallback)
   */
  private async executeWithRetry(
    agent: AgentDefinition,
    prompt: string,
    providerName: ProviderName,
    model: string,
    maxTokens: number,
    metadata: Record<string, string>,
    attempt = 1,
  ): Promise<{ llmResult: LlmGenerateResult; actualProvider: string; actualModel: string }> {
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

      return { llmResult, actualProvider: providerName, actualModel: model };
    } catch (error) {
      const errorMessage = (error as Error).message || String(error);
      this.logger.error(`Provider ${providerName} error: ${errorMessage.substring(0, 200)}`);

      const isRateLimit = this.rateLimitManager.isRateLimitError(
        error as Error,
      );
      const isAuthError = this.isAuthenticationError(error as Error);
      const isTimeout = this.isTimeoutError(error as Error);
      const isBilling = this.isBillingError(error as Error);

      // Record the error
      this.rateLimitManager.recordError(
        providerName,
        error as Error,
        isRateLimit || isTimeout,
      );

      // ANY error should trigger fallback attempt - be aggressive about trying other providers
      // Billing/auth errors mean the provider is definitely unusable, others might be transient
      const needsFallback = true; // Always try fallback on error
      const cannotRetry = isAuthError || isBilling; // Don't retry same provider for these
      const isKnownError = isRateLimit || isAuthError || isTimeout || isBilling;

      // Always try fallbacks on error - the attempt count only limits retrying the SAME provider
      if (needsFallback) {
        // Try fallback providers (uses rate-limit-manager's fallback order)
        const fallbackProviders: ProviderName[] =
          providerName === 'anthropic'
            ? ['openai', 'gemini']
            : providerName === 'openai'
            ? ['anthropic', 'gemini']
            : ['anthropic', 'openai'];

        const errorType = isBilling ? 'Billing error' : isTimeout ? 'Timeout' : isAuthError ? 'Auth error' : isRateLimit ? 'Rate limit' : 'API error';
        this.logger.warn(`${errorType} on ${providerName} (attempt ${attempt}): ${(error as Error).message?.substring(0, 150)}`);
        this.logger.log(`Attempting fallback from ${providerName}. Candidates: ${fallbackProviders.join(', ')}`);

        for (const fallbackProvider of fallbackProviders) {
          // Skip disabled providers
          const isEnabled = await this.providerKeyService.isProviderEnabled(fallbackProvider);
          if (!isEnabled) {
            this.logger.debug(`Fallback ${fallbackProvider}: SKIPPED - not enabled`);
            continue;
          }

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
              `✓ Fallback SUCCESS: ${providerName} → ${fallbackProvider}/${fallbackModel}`,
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
          } else {
            this.logger.debug(
              `Fallback ${fallbackProvider}: SKIPPED - rate limit (wait: ${fallbackCheck.waitTimeMs}ms)`,
            );
          }
        }

        this.logger.error(`No fallback providers available! All candidates exhausted.`);

        // No fallback available - wait and retry same provider (only if retryable error and we have retries left)
        if (!cannotRetry && attempt < RATE_LIMIT_MAX_RETRIES) {
          const delayMs = RATE_LIMIT_BASE_DELAY_MS * Math.pow(2, attempt - 1);
          this.logger.warn(
            `No fallback available. Waiting ${delayMs}ms before retry ${attempt + 1}/${RATE_LIMIT_MAX_RETRIES}...`,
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
        } else if (cannotRetry) {
          this.logger.error(
            `Cannot retry ${providerName} (billing/auth error). Error: ${(error as Error).message?.substring(0, 100)}`,
          );
        } else {
          this.logger.error(
            `Max retries (${RATE_LIMIT_MAX_RETRIES}) exceeded for ${providerName}. Error: ${(error as Error).message?.substring(0, 100)}`,
          );
        }
      }

      // Throw with more context
      const enhancedError = new Error(
        `LLM provider ${providerName} failed after ${attempt} attempt(s): ${(error as Error).message}`,
      );
      (enhancedError as any).originalError = error;
      (enhancedError as any).provider = providerName;
      (enhancedError as any).attempt = attempt;
      throw enhancedError;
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

  /**
   * Detect billing/quota errors that should trigger provider fallback
   * These are different from rate limits - they indicate the provider is unusable
   */
  private isBillingError(error: Error): boolean {
    const message = error.message?.toLowerCase() ?? '';
    const isBilling = (
      // Anthropic patterns
      message.includes('credit balance') ||
      message.includes('credit_balance') ||
      message.includes('your credit balance is too low') ||
      message.includes('overloaded') || // Anthropic overload error
      // OpenAI patterns
      message.includes('insufficient_quota') ||
      message.includes('quota exceeded') ||
      message.includes('exceeded your current quota') ||
      // Generic patterns
      message.includes('billing') ||
      message.includes('payment required') ||
      message.includes('account suspended') ||
      message.includes('organization has been disabled') ||
      // HTTP status codes often in error messages
      message.includes('402') || // Payment Required
      message.includes('insufficient funds') ||
      message.includes('out of credits')
    );

    if (isBilling) {
      this.logger.warn(`Detected billing/quota error: ${message.substring(0, 150)}`);
    }

    return isBilling;
  }

  /**
   * Determine the task type from agent role and metadata.
   * This enables task-aware provider routing.
   */
  private getTaskType(agentRole: string, metadata?: Record<string, string>): TaskType {
    // Check metadata for explicit phase/task hints
    const phase = metadata?.phase;
    const file = metadata?.file;

    // IMPORTANT: Agent role takes priority over file metadata
    // This allows Tester to route to OpenAI, Reviewer to route correctly, etc.
    // The file metadata is only used as a fallback for unknown roles

    // Map agent roles to task types
    switch (agentRole.toLowerCase()) {
      case 'delivery':
      case 'frontend':
      case 'backend':
      case 'implementer':
        return 'code_generation';

      case 'review':
      case 'critic':
        return 'code_review';

      case 'testing':
      case 'tester':
      case 'validation': // Skeptic uses 'validation' role - route to OpenAI for cross-verification
        return 'testing';

      case 'design':
      case 'creative':
      case 'visionary': // Visionary agent for brainstorming
        return 'creative';

      case 'research':
      case 'explorer':
        return 'research';

      case 'documentation':
      case 'writer':
        return 'documentation';

      case 'planning':
      case 'architect':
        return 'planning';

      default:
        // For unknown roles, use file metadata as a hint
        // If working with a file and role is unknown, assume code generation
        if (file) {
          return 'code_generation';
        }
        return 'general';
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Style normalization prompt ensures consistent output across different AI providers.
   * This maintains a unified "voice" even when load balancer routes to different providers.
   */
  private readonly STYLE_NORMALIZATION = `## Output Style Guidelines
You are part of a multi-agent system where different AI providers may handle different turns.
To maintain consistency, follow these style rules:

FORMATTING:
- Use clear, professional language without excessive enthusiasm or filler words
- Structure output with clear sections using ## headers when appropriate
- Use bullet points for lists, numbered lists for sequential steps
- Keep paragraphs concise (3-5 sentences max)

CODE OUTPUT:
- Include complete, runnable code without truncation
- Use consistent indentation (2 spaces for JS/TS, 4 for Python)
- Add brief inline comments only for non-obvious logic
- No placeholder comments like "// TODO" or "// implement this"

DOCUMENT OUTPUT:
- Use professional business language
- Include clear section headings
- Present data in tables when comparing multiple items
- State assumptions explicitly

CONSISTENCY:
- Match the tone and terminology used in previous turns (provided in context)
- If previous output used specific formatting, continue that pattern
- Do not contradict or repeat information already provided in context

`;

  private buildExecutionPrompt(
    agent: AgentDefinition,
    objective: string,
    projectContext?: string,
  ): string {
    // Start with style normalization for cross-provider consistency
    let prompt = this.STYLE_NORMALIZATION;

    // Add agent-specific system prompt
    prompt += agent.systemPrompt + '\n\n';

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
