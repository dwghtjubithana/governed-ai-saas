import { Injectable, NotFoundException } from '@nestjs/common';
import { AgentRegistryService } from './agent-registry.service';
import { AnthropicProvider } from './providers/anthropic.provider';
import { OpenAiProvider } from './providers/openai.provider';
import { GeminiProvider } from './providers/gemini.provider';
import { LlmProvider } from './providers/llm-provider.interface';

@Injectable()
export class AgentsService {
  constructor(
    private readonly registry: AgentRegistryService,
    private readonly anthropicProvider: AnthropicProvider,
    private readonly openAiProvider: OpenAiProvider,
    private readonly geminiProvider: GeminiProvider,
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
}
