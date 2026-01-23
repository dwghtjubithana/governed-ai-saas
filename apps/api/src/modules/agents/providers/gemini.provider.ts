import { Injectable, Logger } from '@nestjs/common';
import { GoogleGenerativeAI } from '@google/generative-ai';
import {
  LlmGenerateInput,
  LlmGenerateResult,
  LlmProvider,
  LlmStreamChunk,
} from './llm-provider.interface';

@Injectable()
export class GeminiProvider implements LlmProvider {
  private readonly logger = new Logger(GeminiProvider.name);
  private client: GoogleGenerativeAI | null;

  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      this.client = new GoogleGenerativeAI(apiKey);
      this.logger.log('Gemini client initialized');
    } else {
      this.client = null;
      this.logger.warn(
        'GEMINI_API_KEY not set - Gemini provider will use stub responses',
      );
    }
  }

  async generate(input: LlmGenerateInput): Promise<LlmGenerateResult> {
    const startedAt = Date.now();

    if (!this.client) {
      throw new Error(
        'Gemini provider not configured: GEMINI_API_KEY is missing. Set the API key via environment variable or admin settings.',
      );
    }

    const timeoutMs =
      input.timeoutMs ||
      parseInt(process.env.LLM_DEFAULT_TIMEOUT_MS || '90000', 10);

    try {
      const model = input.model || process.env.GEMINI_MODEL || 'gemini-2.0-flash';

      const genModel = this.client.getGenerativeModel({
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
    if (!this.client) {
      throw new Error(
        'Gemini provider not configured: GEMINI_API_KEY is missing. Set the API key via environment variable or admin settings.',
      );
    }

    try {
      const model = input.model || process.env.GEMINI_MODEL || 'gemini-2.0-flash';

      const genModel = this.client.getGenerativeModel({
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
    if (!this.client) {
      return this.estimateTokens(input.prompt);
    }

    try {
      const model = input.model || 'gemini-2.0-flash';
      const genModel = this.client.getGenerativeModel({ model });
      const result = await genModel.countTokens(input.prompt);
      return result.totalTokens;
    } catch {
      return this.estimateTokens(input.prompt);
    }
  }

  updateClient(apiKey: string): void {
    this.client = new GoogleGenerativeAI(apiKey);
    this.logger.log('Gemini client re-initialized with new API key');
  }

  private estimateTokens(text: string): number {
    return Math.max(1, Math.ceil(text.length / 4));
  }
}
