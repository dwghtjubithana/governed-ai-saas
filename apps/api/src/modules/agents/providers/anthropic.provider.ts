import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import {
  LlmGenerateInput,
  LlmGenerateResult,
  LlmProvider,
  LlmStreamChunk,
} from './llm-provider.interface';
import { ProviderKeyService } from '../provider-key.service';

@Injectable()
export class AnthropicProvider implements LlmProvider {
  private readonly logger = new Logger(AnthropicProvider.name);
  private client: Anthropic | null = null;
  private cachedKeyHash: string | null = null;

  constructor(
    @Inject(forwardRef(() => ProviderKeyService))
    private readonly providerKeyService: ProviderKeyService,
  ) {
    this.logger.log('AnthropicProvider initialized (will fetch key on first use)');
  }

  /**
   * Get or create the Anthropic client.
   * Fetches the API key from database (via ProviderKeyService) or falls back to env var.
   * Re-creates the client if the key changes.
   */
  private async getClient(): Promise<Anthropic> {
    // Try to get key from database first
    let apiKey = await this.providerKeyService.getKey('anthropic');

    // Fall back to environment variable for backward compatibility
    if (!apiKey) {
      apiKey = process.env.CLAUDE_API_KEY || null;
    }

    if (!apiKey) {
      throw new Error(
        'Anthropic provider not configured: No API key found in database or CLAUDE_API_KEY environment variable.',
      );
    }

    // Simple hash to detect key changes (just use first/last chars + length)
    const keyHash = `${apiKey.substring(0, 4)}...${apiKey.substring(apiKey.length - 4)}:${apiKey.length}`;

    // Re-create client if key changed or doesn't exist
    if (!this.client || this.cachedKeyHash !== keyHash) {
      this.client = new Anthropic({ apiKey });
      this.cachedKeyHash = keyHash;
      this.logger.log('Anthropic client initialized/updated with API key');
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
      const model =
        input.model || process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514';

      const response = await client.messages.create(
        {
          model,
          max_tokens: input.maxTokens ?? 4096,
          messages: [{ role: 'user', content: input.prompt }],
        },
        { signal: controller.signal },
      );

      const latencyMs = Date.now() - startedAt;

      // Extract text from response
      const text = response.content
        .filter((block): block is Anthropic.TextBlock => block.type === 'text')
        .map((block) => block.text)
        .join('');

      const usage = response.usage;
      const promptTokens = usage.input_tokens;
      const completionTokens = usage.output_tokens;

      // Estimate cost (Claude 3.5 Sonnet pricing as of Jan 2025)
      // Input: $3/1M tokens, Output: $15/1M tokens
      const costEstimateUsd =
        (promptTokens * 3) / 1_000_000 + (completionTokens * 15) / 1_000_000;

      this.logger.debug(
        `Anthropic generation completed: ${promptTokens} prompt tokens, ${completionTokens} completion tokens, ${latencyMs}ms`,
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
          provider: 'anthropic',
          model: response.model,
          stopReason: response.stop_reason,
          metadata: input.metadata ?? {},
        },
      };
    } catch (error) {
      if ((error as Error).name === 'AbortError' || (error as Error).message?.includes('aborted')) {
        this.logger.error(`Anthropic API timeout after ${timeoutMs}ms`);
        throw new Error(`LLM_TIMEOUT: Anthropic API call timed out after ${timeoutMs}ms`);
      }
      this.logger.error(`Anthropic API error: ${error}`);
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async *stream(input: LlmGenerateInput): AsyncIterable<LlmStreamChunk> {
    const client = await this.getClient();

    try {
      const model =
        input.model || process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514';

      const stream = client.messages.stream({
        model,
        max_tokens: input.maxTokens ?? 4096,
        messages: [{ role: 'user', content: input.prompt }],
      });

      for await (const event of stream) {
        if (
          event.type === 'content_block_delta' &&
          event.delta.type === 'text_delta'
        ) {
          yield { delta: event.delta.text, done: false };
        }
      }

      yield { delta: '', done: true };
    } catch (error) {
      this.logger.error(`Anthropic streaming error: ${error}`);
      throw error;
    }
  }

  async countTokens(input: { prompt: string; model: string }): Promise<number> {
    try {
      const client = await this.getClient();
      const response = await client.messages.countTokens({
        model:
          input.model || process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        messages: [{ role: 'user', content: input.prompt }],
      });
      return response.input_tokens;
    } catch (error) {
      this.logger.warn(`Token counting failed, using estimate: ${error}`);
      return this.estimateTokens(input.prompt);
    }
  }

  private estimateTokens(text: string): number {
    // Rough estimate: ~4 characters per token for English text
    return Math.max(1, Math.ceil(text.length / 4));
  }

  /**
   * Test the API connection by making a minimal API call.
   * Uses countTokens which is cheap/free and validates the key.
   */
  async testConnection(): Promise<{ success: boolean; message: string; latencyMs: number }> {
    const startedAt = Date.now();
    try {
      const client = await this.getClient();

      // Use countTokens as a cheap way to verify the key works
      await client.messages.countTokens({
        model: 'claude-sonnet-4-20250514',
        messages: [{ role: 'user', content: 'test' }],
      });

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
      if (errorMessage.includes('401') || errorMessage.includes('invalid_api_key')) {
        message = 'Invalid API key';
      } else if (errorMessage.includes('403') || errorMessage.includes('permission')) {
        message = 'API key lacks required permissions';
      } else if (errorMessage.includes('rate_limit') || errorMessage.includes('429')) {
        message = 'Rate limited - but key appears valid';
      } else if (errorMessage.includes('not configured')) {
        message = 'No API key configured';
      }

      return {
        success: false,
        message,
        latencyMs,
      };
    }
  }
}
