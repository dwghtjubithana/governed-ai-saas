import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import {
  LlmGenerateInput,
  LlmGenerateResult,
  LlmProvider,
  LlmStreamChunk,
} from './llm-provider.interface';

@Injectable()
export class AnthropicProvider implements LlmProvider {
  private readonly logger = new Logger(AnthropicProvider.name);
  private readonly client: Anthropic | null;

  constructor() {
    const apiKey = process.env.CLAUDE_API_KEY;
    if (apiKey) {
      this.client = new Anthropic({ apiKey });
      this.logger.log('Anthropic client initialized');
    } else {
      this.client = null;
      this.logger.warn(
        'CLAUDE_API_KEY not set - Anthropic provider will use stub responses',
      );
    }
  }

  async generate(input: LlmGenerateInput): Promise<LlmGenerateResult> {
    const startedAt = Date.now();

    if (!this.client) {
      throw new Error(
        'Anthropic provider not configured: CLAUDE_API_KEY is missing. Set the API key via environment variable or admin settings.',
      );
    }

    const timeoutMs =
      input.timeoutMs ||
      parseInt(process.env.LLM_DEFAULT_TIMEOUT_MS || '90000', 10);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const model =
        input.model || process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514';

      const response = await this.client.messages.create(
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
    if (!this.client) {
      throw new Error(
        'Anthropic provider not configured: CLAUDE_API_KEY is missing. Set the API key via environment variable or admin settings.',
      );
    }

    try {
      const model =
        input.model || process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514';

      const stream = this.client.messages.stream({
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
    if (!this.client) {
      return this.estimateTokens(input.prompt);
    }

    try {
      const response = await this.client.messages.countTokens({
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
}
