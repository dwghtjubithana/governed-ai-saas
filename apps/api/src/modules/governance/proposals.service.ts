import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ActorType,
  Prisma,
  Proposal,
  ProposalStatus,
  Role,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ProjectsService } from '../projects/projects.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateProposalDto } from './dto/create-proposal.dto';
import { ReviewProposalDto } from './dto/review-proposal.dto';

type AuthUser = { id: string; email: string; name: string };

@Injectable()
export class ProposalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly projectsService: ProjectsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async create(
    user: AuthUser,
    projectId: string,
    dto: CreateProposalDto,
  ): Promise<Proposal> {
    const project = await this.projectsService.get(user, projectId);

    const proposal = await this.prisma.proposal.create({
      data: {
        projectId,
        title: dto.title,
        summary: dto.summary,
        content: (dto.content ?? {}) as Prisma.InputJsonValue,
        status: ProposalStatus.pending_review,
        createdById: user.id,
      },
    });

    await this.auditService.logEvent({
      organizationId: project.organizationId,
      projectId: project.id,
      action: 'proposal:created',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'proposal',
      resourceId: proposal.id,
      metadata: { title: proposal.title },
    });

    this.notificationsService.emitProposalStatus({
      proposalId: proposal.id,
      projectId: proposal.projectId,
      status: proposal.status,
      reviewedById: null,
      reviewedAt: null,
    });

    return proposal;
  }

  async list(user: AuthUser, projectId?: string): Promise<Proposal[]> {
    if (projectId) {
      await this.projectsService.get(user, projectId);
    }

    return this.prisma.proposal.findMany({
      where: {
        projectId: projectId ?? undefined,
        project: { organization: { members: { some: { userId: user.id } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async get(user: AuthUser, id: string): Promise<Proposal> {
    const proposal = await this.prisma.proposal.findFirst({
      where: {
        id,
        project: { organization: { members: { some: { userId: user.id } } } },
      },
    });

    if (!proposal) {
      throw new NotFoundException('Proposal not found');
    }

    return proposal;
  }

  async review(
    user: AuthUser,
    id: string,
    dto: ReviewProposalDto,
  ): Promise<Proposal> {
    const proposal = await this.prisma.proposal.findFirst({
      where: {
        id,
        project: { organization: { members: { some: { userId: user.id } } } },
      },
      include: { project: true },
    });

    if (!proposal) {
      throw new NotFoundException('Proposal not found');
    }

    await this.requireApproverRole(user, proposal.project.organizationId);

    if (proposal.status !== ProposalStatus.pending_review) {
      throw new BadRequestException('Proposal is already reviewed');
    }

    if (
      dto.status !== ProposalStatus.accepted &&
      dto.status !== ProposalStatus.rejected
    ) {
      throw new BadRequestException('Invalid proposal review status');
    }

    const updated = await this.prisma.proposal.update({
      where: { id },
      data: {
        status: dto.status,
        reviewedById: user.id,
        reviewedAt: new Date(),
      },
    });

    await this.auditService.logEvent({
      organizationId: proposal.project.organizationId,
      projectId: proposal.projectId,
      action: 'proposal:reviewed',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'proposal',
      resourceId: proposal.id,
      metadata: { status: dto.status, reason: dto.reason },
    });

    this.notificationsService.emitProposalStatus({
      proposalId: updated.id,
      projectId: updated.projectId,
      status: updated.status,
      reviewedById: updated.reviewedById ?? null,
      reviewedAt: updated.reviewedAt?.toISOString() ?? null,
    });

    return updated;
  }

  private async requireApproverRole(
    user: AuthUser,
    organizationId: string,
  ): Promise<void> {
    const membership = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: user.id } },
    });

    if (!membership) {
      throw new ForbiddenException('Organization access denied');
    }

    if (membership.role !== Role.owner && membership.role !== Role.admin) {
      throw new ForbiddenException('Insufficient permissions');
    }
  }
}
