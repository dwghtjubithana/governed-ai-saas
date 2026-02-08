import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { GoogleGenerativeAI } from '@google/generative-ai';
import {
  LlmGenerateInput,
  LlmGenerateResult,
  LlmProvider,
  LlmStreamChunk,
} from './llm-provider.interface';
import { ProviderKeyService } from '../provider-key.service';

@Injectable()
export class GeminiProvider implements LlmProvider {
  private readonly logger = new Logger(GeminiProvider.name);
  private client: GoogleGenerativeAI | null = null;
  private cachedKeyHash: string | null = null;

  constructor(
    @Inject(forwardRef(() => ProviderKeyService))
    private readonly providerKeyService: ProviderKeyService,
  ) {
    this.logger.log('GeminiProvider initialized (will fetch key on first use)');
  }

  /**
   * Get or create the Gemini client.
   * Fetches the API key from database (via ProviderKeyService) or falls back to env var.
   * Re-creates the client if the key changes.
   */
  private async getClient(): Promise<GoogleGenerativeAI> {
    // Try to get key from database first
    let apiKey = await this.providerKeyService.getKey('gemini');

    // Fall back to environment variable for backward compatibility
    if (!apiKey) {
      apiKey = process.env.GEMINI_API_KEY || null;
    }

    if (!apiKey) {
      throw new Error(
        'Gemini provider not configured: No API key found in database or GEMINI_API_KEY environment variable.',
      );
    }

    // Simple hash to detect key changes (just use first/last chars + length)
    const keyHash = `${apiKey.substring(0, 4)}...${apiKey.substring(apiKey.length - 4)}:${apiKey.length}`;

    // Re-create client if key changed or doesn't exist
    if (!this.client || this.cachedKeyHash !== keyHash) {
      this.client = new GoogleGenerativeAI(apiKey);
      this.cachedKeyHash = keyHash;
      this.logger.log('Gemini client initialized/updated with API key');
    }

    return this.client;
  }

  async generate(input: LlmGenerateInput): Promise<LlmGenerateResult> {
    const startedAt = Date.now();
    const client = await this.getClient();

    const timeoutMs =
      input.timeoutMs ||
      parseInt(process.env.LLM_DEFAULT_TIMEOUT_MS || '90000', 10);

    try {
      const model = input.model || process.env.GEMINI_MODEL || 'gemini-2.0-flash';

      const genModel = client.getGenerativeModel({
        model,
        generationConfig: {
          maxOutputTokens: input.maxTokens ?? 4096,
          temperature: input.temperature,
        },
      });

      const result = await Promise.race([
        genModel.generateContent(input.prompt),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error(`LLM_TIMEOUT: Gemini API call timed out after ${timeoutMs}ms`)),
            timeoutMs,
          ),
        ),
      ]);
      const response = result.response;
      const latencyMs = Date.now() - startedAt;

      const text = response.text();

      const usage = response.usageMetadata;
      const promptTokens = usage?.promptTokenCount ?? 0;
      const completionTokens = usage?.candidatesTokenCount ?? 0;

      // Gemini 2.0 Flash pricing: $0.075/1M input, $0.30/1M output
      const costEstimateUsd =
        (promptTokens * 0.075) / 1_000_000 +
        (completionTokens * 0.3) / 1_000_000;

      this.logger.debug(
        `Gemini generation completed: ${promptTokens} prompt tokens, ${completionTokens} completion tokens, ${latencyMs}ms`,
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
          provider: 'gemini',
          model,
          finishReason: response.candidates?.[0]?.finishReason,
          metadata: input.metadata ?? {},
        },
      };
    } catch (error) {
      if ((error as Error).message?.includes('LLM_TIMEOUT')) {
        this.logger.error(`Gemini API timeout after ${timeoutMs}ms`);
        throw error;
      }
      this.logger.error(`Gemini API error: ${error}`);
      throw error;
    }
  }

  async *stream(input: LlmGenerateInput): AsyncIterable<LlmStreamChunk> {
    const client = await this.getClient();

    try {
      const model = input.model || process.env.GEMINI_MODEL || 'gemini-2.0-flash';

      const genModel = client.getGenerativeModel({
        model,
        generationConfig: {
          maxOutputTokens: input.maxTokens ?? 4096,
          temperature: input.temperature,
        },
      });

      const result = await genModel.generateContentStream(input.prompt);

      for await (const chunk of result.stream) {
        const text = chunk.text();
        if (text) {
          yield { delta: text, done: false };
        }
      }
      yield { delta: '', done: true };
    } catch (error) {
      this.logger.error(`Gemini streaming error: ${error}`);
      throw error;
    }
  }

  async countTokens(input: { prompt: string; model: string }): Promise<number> {
    try {
      const client = await this.getClient();
      const model = input.model || 'gemini-2.0-flash';
      const genModel = client.getGenerativeModel({ model });
      const result = await genModel.countTokens(input.prompt);
      return result.totalTokens;
    } catch {
      return this.estimateTokens(input.prompt);
    }
  }

  private estimateTokens(text: string): number {
    return Math.max(1, Math.ceil(text.length / 4));
  }

  /**
   * Test the API connection by making a minimal API call.
   * Uses countTokens which is free and validates the key.
   */
  async testConnection(): Promise<{ success: boolean; message: string; latencyMs: number }> {
    const startedAt = Date.now();
    try {
      const client = await this.getClient();

      // Use countTokens as a free way to verify the key works
      const genModel = client.getGenerativeModel({ model: 'gemini-2.0-flash' });
      await genModel.countTokens('test');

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
      if (errorMessage.includes('API_KEY_INVALID') || errorMessage.includes('invalid')) {
        message = 'Invalid API key';
      } else if (errorMessage.includes('403') || errorMessage.includes('permission') || errorMessage.includes('PERMISSION_DENIED')) {
        message = 'API key lacks required permissions';
      } else if (errorMessage.includes('RATE_LIMIT') || errorMessage.includes('429') || errorMessage.includes('quota')) {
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
