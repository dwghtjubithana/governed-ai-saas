import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { WorkflowLane } from './lane.types';

@Injectable()
export class LaneProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveDomainContext(
    lane: WorkflowLane,
    organizationId: string,
    domainContext?: Record<string, unknown>,
  ): Promise<Record<string, unknown> | undefined> {
    if (!domainContext) {
      return undefined;
    }

    if (lane === 'trading') {
      return this.resolveTradingContext(organizationId, domainContext);
    }

    return this.resolveSportsContext(organizationId, domainContext);
  }

  private async resolveTradingContext(
    organizationId: string,
    domainContext: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const profileId = this.extractProfileId(domainContext, [
      'profileId',
      'brokerProfileId',
    ]);

    if (!profileId) {
      return domainContext;
    }

    const profile = await this.prisma.tradingBrokerProfile.findFirst({
      where: {
        id: profileId,
        organizationId,
        isActive: true,
      },
    });

    if (!profile) {
      throw new BadRequestException(
        `Trading broker profile "${profileId}" not found for organization`,
      );
    }

    return {
      ...domainContext,
      ...(profile.profile as Record<string, unknown>),
      profileId: profile.id,
      profileName: profile.name,
    };
  }

  private async resolveSportsContext(
    organizationId: string,
    domainContext: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const profileId = this.extractProfileId(domainContext, [
      'profileId',
      'bookmakerProfileId',
    ]);

    if (!profileId) {
      return domainContext;
    }

    const profile = await this.prisma.sportsBookmakerProfile.findFirst({
      where: {
        id: profileId,
        organizationId,
        isActive: true,
      },
    });

    if (!profile) {
      throw new BadRequestException(
        `Sports bookmaker profile "${profileId}" not found for organization`,
      );
    }

    return {
      ...domainContext,
      ...(profile.profile as Record<string, unknown>),
      profileId: profile.id,
      profileName: profile.name,
    };
  }

  private extractProfileId(
    domainContext: Record<string, unknown>,
    keys: string[],
  ): string | null {
    for (const key of keys) {
      const value = domainContext[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        return value;
      }
    }
    return null;
  }
}

