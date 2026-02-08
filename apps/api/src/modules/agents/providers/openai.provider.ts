import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import OpenAI from 'openai';
import {
  LlmGenerateInput,
  LlmGenerateResult,
  LlmProvider,
  LlmStreamChunk,
} from './llm-provider.interface';
import { ProviderKeyService } from '../provider-key.service';

@Injectable()
export class OpenAiProvider implements LlmProvider {
  private readonly logger = new Logger(OpenAiProvider.name);
  private client: OpenAI | null = null;
  private cachedKeyHash: string | null = null;

  constructor(
    @Inject(forwardRef(() => ProviderKeyService))
    private readonly providerKeyService: ProviderKeyService,
  ) {
    this.logger.log('OpenAiProvider initialized (will fetch key on first use)');
  }

  /**
   * Get or create the OpenAI client.
   * Fetches the API key from database (via ProviderKeyService) or falls back to env var.
   * Re-creates the client if the key changes.
   */
  private async getClient(): Promise<OpenAI> {
    // Try to get key from database first
    let apiKey = await this.providerKeyService.getKey('openai');

    // Fall back to environment variable for backward compatibility
    if (!apiKey) {
      apiKey = process.env.OPENAI_API_KEY || null;
    }

    if (!apiKey) {
      throw new Error(
        'OpenAI provider not configured: No API key found in database or OPENAI_API_KEY environment variable.',
      );
    }

    // Simple hash to detect key changes (just use first/last chars + length)
    const keyHash = `${apiKey.substring(0, 4)}...${apiKey.substring(apiKey.length - 4)}:${apiKey.length}`;

    // Re-create client if key changed or doesn't exist
    if (!this.client || this.cachedKeyHash !== keyHash) {
      this.client = new OpenAI({ apiKey });
      this.cachedKeyHash = keyHash;
      this.logger.log('OpenAI client initialized/updated with API key');
    }

    return this.client;
  }

  async generate(input: LlmGenerateInput): Promise<LlmGenerateResult> {
    const startedAt = Date.now();
    const client = await this.getClient();

    const timeoutMs =
      input.timeoutMs ||
      parseInt(process.env.LLM_DEFAULT_TIMEOUT_MS || '90000', 10);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const model = input.model || process.env.OPENAI_MODEL || 'gpt-4o-mini';

      const response = await client.chat.completions.create(
        {
          model,
          max_tokens: input.maxTokens ?? 4096,
          temperature: input.temperature,
          messages: [{ role: 'user', content: input.prompt }],
        },
        { signal: controller.signal },
      );

      const latencyMs = Date.now() - startedAt;

      // Extract text from response
      const text = response.choices[0]?.message?.content ?? '';

      const usage = response.usage;
      const promptTokens = usage?.prompt_tokens ?? 0;
      const completionTokens = usage?.completion_tokens ?? 0;

      // Estimate cost (GPT-4o-mini pricing as of Jan 2025)
      // Input: $0.15/1M tokens, Output: $0.60/1M tokens
      const costEstimateUsd =
        (promptTokens * 0.15) / 1_000_000 +
        (completionTokens * 0.6) / 1_000_000;

      this.logger.debug(
        `OpenAI generation completed: ${promptTokens} prompt tokens, ${completionTokens} completion tokens, ${latencyMs}ms`,
      );

      return {
        text,
        usage: {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
          latencyMs,
          costEstimateUsd,
        },
        raw: {
          provider: 'openai',
          model: response.model,
          finishReason: response.choices[0]?.finish_reason,
          metadata: input.metadata ?? {},
        },
      };
    } catch (error) {
      if ((error as Error).name === 'AbortError' || (error as Error).message?.includes('aborted')) {
        this.logger.error(`OpenAI API timeout after ${timeoutMs}ms`);
        throw new Error(`LLM_TIMEOUT: OpenAI API call timed out after ${timeoutMs}ms`);
      }
      this.logger.error(`OpenAI API error: ${error}`);
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async *stream(input: LlmGenerateInput): AsyncIterable<LlmStreamChunk> {
    const client = await this.getClient();

    try {
      const model = input.model || process.env.OPENAI_MODEL || 'gpt-4o-mini';

      const stream = await client.chat.completions.create({
        model,
        max_tokens: input.maxTokens ?? 4096,
        temperature: input.temperature,
        messages: [{ role: 'user', content: input.prompt }],
        stream: true,
      });

      for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta?.content ?? '';
        const done = chunk.choices[0]?.finish_reason !== null;
        if (delta || done) {
          yield { delta, done };
        }
      }
    } catch (error) {
      this.logger.error(`OpenAI streaming error: ${error}`);
      throw error;
    }
  }

  countTokens(input: { prompt: string; model: string }): Promise<number> {
    // OpenAI doesn't have a direct token counting API in the SDK
    // We use tiktoken estimation or a simple heuristic
    // For accurate counts, consider adding tiktoken package
    return Promise.resolve(this.estimateTokens(input.prompt));
  }

  private estimateTokens(text: string): number {
    // Rough estimate: ~4 characters per token for English text
    // For more accurate counting, consider using tiktoken
    return Math.max(1, Math.ceil(text.length / 4));
  }

  /**
   * Test the API connection by making a minimal API call.
   * Uses models.list() which is free and validates the key.
   */
  async testConnection(): Promise<{ success: boolean; message: string; latencyMs: number }> {
    const startedAt = Date.now();
    try {
      const client = await this.getClient();

      // Use models.list as a free way to verify the key works
      await client.models.list();

      const latencyMs = Date.now() - startedAt;
      return {
        success: true,
        message: 'API key is valid and working',
        latencyMs,
      };
    } catch (error) {
      const latencyMs = Date.now() - startedAt;
      const errorMessage = error instanceof Error ? error.message : String(error);

      // Parse common error types
      let message = errorMessage;
      if (errorMessage.includes('401') || errorMessage.includes('invalid_api_key') || errorMessage.includes('Incorrect API key')) {
        message = 'Invalid API key';
      } else if (errorMessage.includes('403') || errorMessage.includes('permission')) {
        message = 'API key lacks required permissions';
      } else if (errorMessage.includes('rate_limit') || errorMessage.includes('429')) {
        message = 'Rate limited - but key appears valid';
      } else if (errorMessage.includes('not configured')) {
        message = 'No API key configured';
      } else if (errorMessage.includes('insufficient_quota')) {
        message = 'Insufficient quota - check billing';
      }

      return {
        success: false,
        message,
        latencyMs,
      };
    }
  }
}
