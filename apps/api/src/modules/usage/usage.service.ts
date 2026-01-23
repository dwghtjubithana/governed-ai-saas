import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma, UsageRecord, UsageType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

type AuthUser = { id: string; email: string; name: string };

export interface ProviderUsageSummary {
  provider: string;
  totalTokens: number;
  requestCount: number;
  estimatedCostUsd: number;
}

@Injectable()
export class UsageService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: {
    organizationId: string;
    projectId?: string | null;
    turnId?: string | null;
    type: UsageType;
    quantity: number;
    provider?: string | null;
    model?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<UsageRecord> {
    return this.prisma.usageRecord.create({
      data: {
        organizationId: input.organizationId,
        projectId: input.projectId ?? null,
        turnId: input.turnId ?? null,
        type: input.type,
        quantity: input.quantity,
        provider: input.provider ?? null,
        model: input.model ?? null,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  async list(
    user: AuthUser,
    filters: { organizationId?: string; projectId?: string },
  ): Promise<UsageRecord[]> {
    const orgIds = await this.getUserOrgIds(user);

    if (filters.organizationId && !orgIds.includes(filters.organizationId)) {
      throw new ForbiddenException('Organization access denied');
    }

    return this.prisma.usageRecord.findMany({
      where: {
        organizationId: filters.organizationId ?? { in: orgIds },
        projectId: filters.projectId,
      },
      orderBy: { timestamp: 'desc' },
    });
  }

  async summary(
    user: AuthUser,
    filters: { organizationId?: string; projectId?: string },
  ): Promise<Record<string, number>> {
    const orgIds = await this.getUserOrgIds(user);

    if (filters.organizationId && !orgIds.includes(filters.organizationId)) {
      throw new ForbiddenException('Organization access denied');
    }

    const rows = await this.prisma.usageRecord.groupBy({
      by: ['type'],
      where: {
        organizationId: filters.organizationId ?? { in: orgIds },
        projectId: filters.projectId,
      },
      _sum: { quantity: true },
    });

    const summary = rows.reduce<Record<string, number>>((acc, row) => {
      acc[row.type] = row._sum.quantity ?? 0;
      return acc;
    }, {});

    for (const type of Object.values(UsageType)) {
      if (summary[type] === undefined) {
        summary[type] = 0;
      }
    }

    return summary;
  }

  async providerSummary(filters?: {
    since?: Date;
  }): Promise<ProviderUsageSummary[]> {
    const where: Prisma.UsageRecordWhereInput = {
      type: 'token',
      provider: { not: null },
      ...(filters?.since && { timestamp: { gte: filters.since } }),
    };

    const rows = await this.prisma.usageRecord.groupBy({
      by: ['provider'] as const,
      where,
      _sum: { quantity: true },
      _count: true,
    });

    return rows
      .filter((row): row is typeof row & { provider: string } => row.provider !== null)
      .map((row) => {
        const totalTokens = row._sum?.quantity ?? 0;
        return {
          provider: row.provider,
          totalTokens,
          requestCount: row._count,
          estimatedCostUsd: this.estimateCost(row.provider, totalTokens),
        };
      });
  }

  private estimateCost(provider: string, tokens: number): number {
    // Rough average cost per token (blended input/output)
    const costPerMillionTokens: Record<string, number> = {
      anthropic: 9.0, // ~$3 input + $15 output averaged
      openai: 0.375, // ~$0.15 input + $0.60 output averaged (gpt-4o-mini)
      gemini: 0.1875, // ~$0.075 input + $0.30 output averaged
    };

    const rate = costPerMillionTokens[provider] ?? 1.0;
    return (tokens * rate) / 1_000_000;
  }

  private async getUserOrgIds(user: AuthUser): Promise<string[]> {
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId: user.id },
      select: { organizationId: true },
    });

    return memberships.map((membership) => membership.organizationId);
  }
}
