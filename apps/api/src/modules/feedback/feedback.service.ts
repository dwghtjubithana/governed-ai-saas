import {
  ForbiddenException,
  Injectable,
  NotFoundException,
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
    const workflow = await this.prisma.workflow.findUnique({
      where: { id: dto.workflowId },
      include: {
        project: {
          include: {
            organization: {
              include: {
                members: { where: { userId: user.id } },
              },
            },
          },
        },
      },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    if (workflow.project.organization.members.length === 0) {
      throw new ForbiddenException('Not authorized to provide feedback');
    }

    const feedback = await this.prisma.feedback.create({
      data: {
        userId: user.id,
        workflowId: dto.workflowId,
        rating: dto.rating,
        category: dto.category,
        comment: dto.comment,
        metadata: (dto.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });

    await this.processRatingForLearning(
      workflow.project.organizationId,
      dto.workflowId,
      dto.rating,
      dto.category,
      dto.comment,
    );

    return feedback;
  }

  async getByWorkflow(user: AuthUser, workflowId: string): Promise<Feedback[]> {
    const workflow = await this.prisma.workflow.findUnique({
      where: { id: workflowId },
      include: {
        project: {
          include: {
            organization: {
              include: {
                members: { where: { userId: user.id } },
              },
            },
          },
        },
      },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    if (workflow.project.organization.members.length === 0) {
      throw new ForbiddenException('Not authorized to view feedback');
    }

    return this.prisma.feedback.findMany({
      where: { workflowId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getAverageRating(workflowId: string): Promise<number | null> {
    const result = await this.prisma.feedback.aggregate({
      where: { workflowId },
      _avg: { rating: true },
    });

    return result._avg.rating;
  }

  async getOrganizationStats(organizationId: string): Promise<{
    totalFeedback: number;
    averageRating: number | null;
    categoryBreakdown: Record<string, number>;
  }> {
    const feedbackList = await this.prisma.feedback.findMany({
      where: {
        workflow: {
          project: { organizationId },
        },
      },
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
    workflowId: string,
    rating: number,
    category: string,
    comment?: string,
  ): Promise<void> {
    if (rating >= 4 && comment) {
      await this.prisma.learning.create({
        data: {
          organizationId,
          workflowId,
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
          workflowId,
          category: LearningCategory.anti_pattern,
          content: `Negative feedback (${category}): ${comment}`,
          sourceType: LearningSource.feedback_negative,
          confidence: 0.5 + (2 - rating) * 0.1,
        },
      });
    }

    await this.updateAgentConfidenceFromFeedback(workflowId, rating);
  }

  private async updateAgentConfidenceFromFeedback(
    workflowId: string,
    rating: number,
  ): Promise<void> {
    const workflow = await this.prisma.workflow.findUnique({
      where: { id: workflowId },
      include: {
        project: {
          include: {
            turns: {
              select: { agentName: true },
              distinct: ['agentName'],
            },
          },
        },
      },
    });

    if (!workflow) return;

    const agentNames = workflow.project.turns.map((t) => t.agentName);

    for (const agentName of agentNames) {
      const domain = workflow.type;
      const existing = await this.prisma.agentConfidence.findUnique({
        where: { agentName_domain: { agentName, domain } },
      });

      const isPositive = rating >= 4;
      const confidenceAdjustment = isPositive ? 0.03 : -0.05;

      if (existing) {
        await this.prisma.agentConfidence.update({
          where: { agentName_domain: { agentName, domain } },
          data: {
            confidence: Math.max(
              0,
              Math.min(1, existing.confidence + confidenceAdjustment),
            ),
            successCount: isPositive ? { increment: 1 } : existing.successCount,
            failureCount: isPositive ? existing.failureCount : { increment: 1 },
            updatedAt: new Date(),
          },
        });
      } else {
        await this.prisma.agentConfidence.create({
          data: {
            agentName,
            domain,
            confidence: Math.max(0, Math.min(1, 0.5 + confidenceAdjustment)),
            successCount: isPositive ? 1 : 0,
            failureCount: isPositive ? 0 : 1,
          },
        });
      }
    }
  }
}
