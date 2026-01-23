import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  private readonly enabled: boolean;
  private readonly provider: string;

  constructor(private readonly configService: ConfigService) {
    this.enabled =
      this.configService.get<string>('PGVECTOR_ENABLED') === 'true';
    this.provider =
      this.configService.get<string>('EMBEDDING_PROVIDER') || 'openai';
  }

  async generateEmbedding(text: string): Promise<number[] | null> {
    if (!this.enabled) {
      this.logger.debug('Embedding generation disabled');
      return null;
    }

    try {
      if (this.provider === 'openai') {
        return this.generateOpenAIEmbedding(text);
      }

      this.logger.warn(`Unknown embedding provider: ${this.provider}`);
      return null;
    } catch (error) {
      this.logger.error('Failed to generate embedding', error);
      return null;
    }
  }

  private async generateOpenAIEmbedding(text: string): Promise<number[]> {
    const apiKey = this.configService.get<string>('OPENAI_API_KEY');
    if (!apiKey) {
      this.logger.warn('OpenAI API key not configured');
      return [];
    }

    const response = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'text-embedding-3-small',
        input: text.slice(0, 8000),
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`OpenAI API error: ${error}`);
    }

    const data = (await response.json()) as {
      data: Array<{ embedding: number[] }>;
    };
    return data.data[0].embedding;
  }

  formatVectorForPg(embedding: number[]): string {
    return `[${embedding.join(',')}]`;
  }
}
