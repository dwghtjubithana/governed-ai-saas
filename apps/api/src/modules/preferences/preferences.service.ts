import { Injectable } from '@nestjs/common';
import {
  DocumentationLevel,
  ExplanationDetail,
  UserPreferences,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';

type AuthUser = { id: string; email: string; name: string };

export interface PreferencesContext {
  explanationDetail: ExplanationDetail;
  preferredLanguages: string[];
  preferredFrameworks: string[];
  qualityVsSpeed: number;
  documentationLevel: DocumentationLevel;
}

@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async get(user: AuthUser): Promise<UserPreferences> {
    let preferences = await this.prisma.userPreferences.findUnique({
      where: { userId: user.id },
    });

    if (!preferences) {
      preferences = await this.prisma.userPreferences.create({
        data: {
          userId: user.id,
          explanationDetail: ExplanationDetail.detailed,
          preferredLanguages: [],
          preferredFrameworks: [],
          qualityVsSpeed: 0.7,
          documentationLevel: DocumentationLevel.standard,
        },
      });
    }

    return preferences;
  }

  async update(
    user: AuthUser,
    dto: UpdatePreferencesDto,
  ): Promise<UserPreferences> {
    const existing = await this.prisma.userPreferences.findUnique({
      where: { userId: user.id },
    });

    if (!existing) {
      return this.prisma.userPreferences.create({
        data: {
          userId: user.id,
          explanationDetail:
            dto.explanationDetail ?? ExplanationDetail.detailed,
          preferredLanguages: dto.preferredLanguages ?? [],
          preferredFrameworks: dto.preferredFrameworks ?? [],
          qualityVsSpeed: dto.qualityVsSpeed ?? 0.7,
          documentationLevel:
            dto.documentationLevel ?? DocumentationLevel.standard,
        },
      });
    }

    return this.prisma.userPreferences.update({
      where: { userId: user.id },
      data: {
        ...(dto.explanationDetail !== undefined && {
          explanationDetail: dto.explanationDetail,
        }),
        ...(dto.preferredLanguages !== undefined && {
          preferredLanguages: dto.preferredLanguages,
        }),
        ...(dto.preferredFrameworks !== undefined && {
          preferredFrameworks: dto.preferredFrameworks,
        }),
        ...(dto.qualityVsSpeed !== undefined && {
          qualityVsSpeed: dto.qualityVsSpeed,
        }),
        ...(dto.documentationLevel !== undefined && {
          documentationLevel: dto.documentationLevel,
        }),
      },
    });
  }

  async getPreferencesContext(userId: string): Promise<PreferencesContext> {
    const preferences = await this.prisma.userPreferences.findUnique({
      where: { userId },
    });

    return {
      explanationDetail:
        preferences?.explanationDetail ?? ExplanationDetail.detailed,
      preferredLanguages: preferences?.preferredLanguages ?? [],
      preferredFrameworks: preferences?.preferredFrameworks ?? [],
      qualityVsSpeed: preferences?.qualityVsSpeed ?? 0.7,
      documentationLevel:
        preferences?.documentationLevel ?? DocumentationLevel.standard,
    };
  }

  formatForPrompt(context: PreferencesContext): string {
    const parts: string[] = [];

    parts.push(
      `Explanation style: ${context.explanationDetail === 'brief' ? 'Keep explanations concise and to the point' : 'Provide detailed explanations with examples'}`,
    );

    if (context.preferredLanguages.length > 0) {
      parts.push(
        `Preferred languages: ${context.preferredLanguages.join(', ')}`,
      );
    }

    if (context.preferredFrameworks.length > 0) {
      parts.push(
        `Preferred frameworks: ${context.preferredFrameworks.join(', ')}`,
      );
    }

    const qualityLabel =
      context.qualityVsSpeed >= 0.7
        ? 'Focus on quality and thoroughness'
        : context.qualityVsSpeed <= 0.3
          ? 'Prioritize speed and efficiency'
          : 'Balance quality and speed';
    parts.push(qualityLabel);

    const docLabel =
      context.documentationLevel === 'minimal'
        ? 'Minimal documentation - only essential comments'
        : context.documentationLevel === 'comprehensive'
          ? 'Comprehensive documentation with detailed comments and explanations'
          : 'Standard documentation level';
    parts.push(docLabel);

    return parts.join('\n');
  }
}
