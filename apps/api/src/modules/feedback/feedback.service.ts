import {
  Injectable,
} from '@nestjs/common';
import {
  Feedback,
  LearningCategory,
  LearningSource,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateFeedbackDto } from './dto/create-feedback.dto';

type AuthUser = { id: string; email: string; name: string };

@Injectable()
export class FeedbackService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthUser, dto: CreateFeedbackDto): Promise<Feedback> {
    const feedback = await this.prisma.feedback.create({
      data: {
        userId: user.id,
        rating: dto.rating,
        category: dto.category,
        comment: dto.comment,
        metadata: (dto.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });

    // Get user's organization for learning
    const membership = await this.prisma.organizationMember.findFirst({
      where: { userId: user.id },
      select: { organizationId: true },
    });

    if (membership) {
      await this.processRatingForLearning(
        membership.organizationId,
        dto.rating,
        dto.category,
        dto.comment,
      );
    }

    return feedback;
  }

  async getMyFeedback(user: AuthUser): Promise<Feedback[]> {
    return this.prisma.feedback.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getOrganizationStats(organizationId: string): Promise<{
    totalFeedback: number;
    averageRating: number | null;
    categoryBreakdown: Record<string, number>;
  }> {
    // Get feedback from users in this organization
    const orgMembers = await this.prisma.organizationMember.findMany({
      where: { organizationId },
      select: { userId: true },
    });
    const memberIds = orgMembers.map((m) => m.userId);

    const feedbackList = await this.prisma.feedback.findMany({
      where: { userId: { in: memberIds } },
    });

    const totalFeedback = feedbackList.length;
    const averageRating =
      totalFeedback > 0
        ? feedbackList.reduce((sum, f) => sum + f.rating, 0) / totalFeedback
        : null;

    const categoryBreakdown: Record<string, number> = {};
    for (const feedback of feedbackList) {
      categoryBreakdown[feedback.category] =
        (categoryBreakdown[feedback.category] || 0) + 1;
    }

    return {
      totalFeedback,
      averageRating,
      categoryBreakdown,
    };
  }

  private async processRatingForLearning(
    organizationId: string,
    rating: number,
    category: string,
    comment?: string,
  ): Promise<void> {
    if (rating >= 4 && comment) {
      await this.prisma.learning.create({
        data: {
          organizationId,
          category: LearningCategory.best_practice,
          content: `Positive feedback (${category}): ${comment}`,
          sourceType: LearningSource.feedback_positive,
          confidence: 0.6 + (rating - 4) * 0.1,
        },
      });
    } else if (rating <= 2 && comment) {
      await this.prisma.learning.create({
        data: {
          organizationId,
          category: LearningCategory.anti_pattern,
          content: `Negative feedback (${category}): ${comment}`,
          sourceType: LearningSource.feedback_negative,
          confidence: 0.5 + (2 - rating) * 0.1,
        },
      });
    }
  }
}
