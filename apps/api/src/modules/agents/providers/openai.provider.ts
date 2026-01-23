import { Injectable, Logger } from '@nestjs/common';
import OpenAI from 'openai';
import {
  LlmGenerateInput,
  LlmGenerateResult,
  LlmProvider,
  LlmStreamChunk,
} from './llm-provider.interface';

@Injectable()
export class OpenAiProvider implements LlmProvider {
  private readonly logger = new Logger(OpenAiProvider.name);
  private readonly client: OpenAI | null;

  constructor() {
    const apiKey = process.env.OPENAI_API_KEY;
    if (apiKey) {
      this.client = new OpenAI({ apiKey });
      this.logger.log('OpenAI client initialized');
    } else {
      this.client = null;
      this.logger.warn(
        'OPENAI_API_KEY not set - OpenAI provider will use stub responses',
      );
    }
  }

  async generate(input: LlmGenerateInput): Promise<LlmGenerateResult> {
    const startedAt = Date.now();

    if (!this.client) {
      throw new Error(
        'OpenAI provider not configured: OPENAI_API_KEY is missing. Set the API key via environment variable or admin settings.',
      );
    }

    const timeoutMs =
      input.timeoutMs ||
      parseInt(process.env.LLM_DEFAULT_TIMEOUT_MS || '90000', 10);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const model = input.model || process.env.OPENAI_MODEL || 'gpt-4o-mini';

      const response = await this.client.chat.completions.create(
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
    if (!this.client) {
      throw new Error(
        'OpenAI provider not configured: OPENAI_API_KEY is missing. Set the API key via environment variable or admin settings.',
      );
    }

    try {
      const model = input.model || process.env.OPENAI_MODEL || 'gpt-4o-mini';

      const stream = await this.client.chat.completions.create({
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
}
