import { Injectable, Logger } from '@nestjs/common';
import { Learning, LearningCategory, LearningSource } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EmbeddingService } from './embedding.service';

export interface LearningInput {
  organizationId: string;
  category: LearningCategory;
  content: string;
  sourceType: LearningSource;
  confidence?: number;
}

export interface SimilarLearning extends Learning {
  similarity?: number;
}

@Injectable()
export class KnowledgeService {
  private readonly logger = new Logger(KnowledgeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddingService: EmbeddingService,
  ) {}

  async addLearning(input: LearningInput): Promise<Learning> {
    const embedding = await this.embeddingService.generateEmbedding(
      input.content,
    );

    if (embedding && embedding.length > 0) {
      const vectorStr = this.embeddingService.formatVectorForPg(embedding);
      const result = await this.prisma.$queryRaw<Learning[]>`
        INSERT INTO "Learning" (
          id, "organizationId", category, content,
          embedding, "sourceType", confidence, "usageCount", "createdAt"
        )
        VALUES (
          gen_random_uuid(),
          ${input.organizationId},
          ${input.category}::"LearningCategory",
          ${input.content},
          ${vectorStr}::vector,
          ${input.sourceType}::"LearningSource",
          ${input.confidence ?? 0.5},
          0,
          NOW()
        )
        RETURNING *
      `;
      return result[0];
    }

    return this.prisma.learning.create({
      data: {
        organizationId: input.organizationId,
        category: input.category,
        content: input.content,
        sourceType: input.sourceType,
        confidence: input.confidence ?? 0.5,
      },
    });
  }

  async querySimilar(
    query: string,
    organizationId: string,
    limit: number = 5,
  ): Promise<SimilarLearning[]> {
    const embedding = await this.embeddingService.generateEmbedding(query);

    if (!embedding || embedding.length === 0) {
      return this.getFallbackLearnings(organizationId, limit);
    }

    const vectorStr = this.embeddingService.formatVectorForPg(embedding);

    try {
      const results = await this.prisma.$queryRaw<SimilarLearning[]>`
        SELECT
          id,
          "organizationId",
          category,
          content,
          "sourceType",
          confidence,
          "usageCount",
          "lastUsedAt",
          "createdAt",
          1 - (embedding <=> ${vectorStr}::vector) as similarity
        FROM "Learning"
        WHERE "organizationId" = ${organizationId}
          AND embedding IS NOT NULL
        ORDER BY embedding <=> ${vectorStr}::vector
        LIMIT ${limit}
      `;

      await this.incrementUsageCount(results.map((r) => r.id));
      return results;
    } catch (error) {
      this.logger.error('Vector search failed, using fallback', error);
      return this.getFallbackLearnings(organizationId, limit);
    }
  }

  async queryByCategory(
    organizationId: string,
    category: LearningCategory,
    limit: number = 10,
  ): Promise<Learning[]> {
    return this.prisma.learning.findMany({
      where: { organizationId, category },
      orderBy: [{ confidence: 'desc' }, { usageCount: 'desc' }],
      take: limit,
    });
  }

  async getRelevantContext(
    query: string,
    organizationId: string,
  ): Promise<string> {
    const learnings = await this.querySimilar(query, organizationId, 3);

    if (learnings.length === 0) {
      return '';
    }

    const contextParts = learnings.map((l, i) => {
      const categoryLabel = l.category.replace('_', ' ');
      return `${i + 1}. [${categoryLabel}] ${l.content}`;
    });

    return `Relevant prior learnings:\n${contextParts.join('\n')}`;
  }

  async updateConfidence(
    learningId: string,
    adjustment: number,
  ): Promise<Learning> {
    const learning = await this.prisma.learning.findUnique({
      where: { id: learningId },
    });

    if (!learning) {
      throw new Error('Learning not found');
    }

    const newConfidence = Math.max(
      0,
      Math.min(1, learning.confidence + adjustment),
    );

    return this.prisma.learning.update({
      where: { id: learningId },
      data: { confidence: newConfidence },
    });
  }

  private async getFallbackLearnings(
    organizationId: string,
    limit: number,
  ): Promise<Learning[]> {
    return this.prisma.learning.findMany({
      where: { organizationId },
      orderBy: [{ confidence: 'desc' }, { usageCount: 'desc' }],
      take: limit,
    });
  }

  private async incrementUsageCount(learningIds: string[]): Promise<void> {
    if (learningIds.length === 0) return;

    await this.prisma.learning.updateMany({
      where: { id: { in: learningIds } },
      data: {
        usageCount: { increment: 1 },
        lastUsedAt: new Date(),
      },
    });
  }
}
