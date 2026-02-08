import { Injectable, Logger, NotFoundException, Inject, forwardRef } from '@nestjs/common';
import { AgentRegistryService } from './agent-registry.service';
import { AnthropicProvider } from './providers/anthropic.provider';
import { OpenAiProvider } from './providers/openai.provider';
import { GeminiProvider } from './providers/gemini.provider';
import { LlmProvider, LlmGenerateInput, LlmGenerateResult } from './providers/llm-provider.interface';
import { ProviderKeyService } from './provider-key.service';
import { LoadBalancerService, TaskType } from './load-balancer.service';

type ProviderName = 'anthropic' | 'openai' | 'gemini';

@Injectable()
export class AgentsService {
  private readonly logger = new Logger(AgentsService.name);

  constructor(
    private readonly registry: AgentRegistryService,
    private readonly anthropicProvider: AnthropicProvider,
    private readonly openAiProvider: OpenAiProvider,
    private readonly geminiProvider: GeminiProvider,
    private readonly providerKeyService: ProviderKeyService,
    @Inject(forwardRef(() => LoadBalancerService))
    private readonly loadBalancer: LoadBalancerService,
  ) {}

  listAgents() {
    return this.registry.list();
  }

  getAgent(name: string) {
    return this.registry.get(name);
  }

  getProvider(providerName?: string): LlmProvider {
    const normalized = (
      providerName ||
      process.env.LLM_PROVIDER ||
      'anthropic'
    ).toLowerCase();
    if (normalized === 'anthropic' || normalized === 'claude') {
      return this.anthropicProvider;
    }
    if (normalized === 'openai') {
      return this.openAiProvider;
    }
    if (normalized === 'gemini' || normalized === 'google') {
      return this.geminiProvider;
    }
    throw new NotFoundException('LLM provider not supported');
  }

  /**
   * Generate with load balancing and automatic fallback to other providers on error.
   * When load balancing is enabled and all providers are healthy, distributes requests
   * based on configured weights (default: Anthropic 50%, OpenAI 40%, Gemini 10%).
   * When a provider fails, automatically falls back to the next available provider.
   */
  async generateWithFallback(
    input: LlmGenerateInput,
    preferredProvider: ProviderName = 'anthropic',
    taskType?: TaskType,
  ): Promise<LlmGenerateResult & { actualProvider: string; actualModel: string }> {
    // Get list of enabled providers
    const enabledProviders: ProviderName[] = [];
    for (const p of ['anthropic', 'openai', 'gemini'] as ProviderName[]) {
      if (await this.providerKeyService.isProviderEnabled(p)) {
        enabledProviders.push(p);
      }
    }

    if (enabledProviders.length === 0) {
      throw new Error('No LLM providers are enabled');
    }

    // Use load balancer to select initial provider (respects weights and task type)
    const lbResult = this.loadBalancer.selectProvider(
      preferredProvider,
      enabledProviders,
      undefined, // No availability info - will use weights only
      taskType,
    );

    // Build fallback order: selected provider first, then others
    const selectedProvider = lbResult.provider;
    const fallbackOrder = [selectedProvider, ...enabledProviders.filter(p => p !== selectedProvider)];

    this.logger.debug(
      `Load balancer selected ${selectedProvider} (reason: ${lbResult.reason}), fallback order: ${fallbackOrder.join(' -> ')}`
    );

    let lastError: Error | null = null;

    for (const providerName of fallbackOrder) {
      const provider = this.getProvider(providerName);
      const mappedModel = this.mapModelToProvider(input.model || 'claude-sonnet-4-20250514', providerName);

      try {
        this.logger.debug(`Trying ${providerName}/${mappedModel}...`);

        const result = await provider.generate({
          ...input,
          model: mappedModel,
        });

        // Record the request with load balancer for tracking
        this.loadBalancer.recordRequest(providerName);

        // Log if we used a fallback
        if (providerName !== selectedProvider) {
          this.logger.log(`Fallback SUCCESS: ${selectedProvider} -> ${providerName}/${mappedModel}`);
        }

        return {
          ...result,
          actualProvider: providerName,
          actualModel: mappedModel,
        };
      } catch (error) {
        lastError = error as Error;
        const errorMessage = (error as Error).message || String(error);

        // Check if this is a billing/auth error
        const isFatal = this.isFatalProviderError(errorMessage);

        this.logger.warn(
          `${providerName} failed${isFatal ? ' (fatal)' : ''}: ${errorMessage.substring(0, 150)}`
        );

        // Continue to next provider
      }
    }

    // All providers failed
    throw lastError || new Error('All LLM providers failed');
  }

  /**
   * Get the fallback order for providers
   */
  private getFallbackOrder(preferred: ProviderName): ProviderName[] {
    const all: ProviderName[] = ['anthropic', 'openai', 'gemini'];
    // Put preferred first, then the others
    return [preferred, ...all.filter(p => p !== preferred)];
  }

  /**
   * Map a model to an equivalent on a different provider
   */
  private mapModelToProvider(model: string, targetProvider: ProviderName): string {
    // Model mapping table
    const mappings: Record<string, Record<ProviderName, string>> = {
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
        anthropic: 'claude-sonnet-4-20250514',
        openai: 'gpt-4o-mini',
        gemini: 'gemini-2.0-flash',
      },
      'gemini-2.0-flash': {
        anthropic: 'claude-sonnet-4-20250514',
        openai: 'gpt-4o',
        gemini: 'gemini-2.0-flash',
      },
    };

    const mapping = mappings[model];
    if (mapping) {
      return mapping[targetProvider];
    }

    // Default mappings for unknown models
    const defaults: Record<ProviderName, string> = {
      anthropic: 'claude-sonnet-4-20250514',
      openai: 'gpt-4o',
      gemini: 'gemini-2.0-flash',
    };
    return defaults[targetProvider];
  }

  /**
   * Check if an error indicates a fatal provider issue (billing, auth)
   * that means we should definitely try fallback providers
   */
  private isFatalProviderError(message: string): boolean {
    const lowerMessage = message.toLowerCase();
    return (
      lowerMessage.includes('credit balance') ||
      lowerMessage.includes('insufficient_quota') ||
      lowerMessage.includes('quota exceeded') ||
      lowerMessage.includes('billing') ||
      lowerMessage.includes('payment required') ||
      lowerMessage.includes('invalid_api_key') ||
      lowerMessage.includes('401') ||
      lowerMessage.includes('403') ||
      lowerMessage.includes('account suspended') ||
      lowerMessage.includes('organization has been disabled')
    );
  }
}
