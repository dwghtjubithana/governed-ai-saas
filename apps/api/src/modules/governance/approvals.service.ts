import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Approval,
  ApprovalStatus,
  ApprovalType,
  ActorType,
  Role,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ProjectsService } from '../projects/projects.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateApprovalDto } from './dto/create-approval.dto';
import { ApprovalDecisionDto } from './dto/approval-decision.dto';

type AuthUser = { id: string; email: string; name: string };

type ApprovalFilters = {
  status?: ApprovalStatus;
  projectId?: string;
};

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly projectsService: ProjectsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async create(
    user: AuthUser,
    projectId: string,
    dto: CreateApprovalDto,
  ): Promise<Approval> {
    const project = await this.projectsService.get(user, projectId);

    const approval = await this.prisma.approval.create({
      data: {
        projectId,
        type: dto.type,
        status: ApprovalStatus.pending,
        requestedById: user.id,
        reason: dto.reason,
        metadata: (dto.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });

    await this.auditService.logEvent({
      organizationId: project.organizationId,
      projectId: project.id,
      action: 'approval:requested',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'approval',
      resourceId: approval.id,
      metadata: {
        type: approval.type,
        reason: approval.reason,
        metadata: approval.metadata,
      },
    });

    this.notificationsService.emitApprovalStatus({
      approvalId: approval.id,
      projectId: project.id,
      status: approval.status,
      decidedById: null,
      decidedAt: null,
    });

    return approval;
  }

  async list(user: AuthUser, filters: ApprovalFilters): Promise<Approval[]> {
    if (filters.projectId) {
      await this.projectsService.get(user, filters.projectId);
    }
    return this.prisma.approval.findMany({
      where: {
        status: filters.status,
        projectId: filters.projectId,
        project: { organization: { members: { some: { userId: user.id } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async get(user: AuthUser, id: string): Promise<Approval> {
    const approval = await this.prisma.approval.findFirst({
      where: {
        id,
        project: { organization: { members: { some: { userId: user.id } } } },
      },
      include: { project: true },
    });

    if (!approval) {
      throw new NotFoundException('Approval not found');
    }

    return approval;
  }

  async approve(
    user: AuthUser,
    id: string,
    dto: ApprovalDecisionDto,
  ): Promise<Approval> {
    const approval = await this.prisma.approval.findFirst({
      where: {
        id,
        project: { organization: { members: { some: { userId: user.id } } } },
      },
      include: { project: true },
    });

    if (!approval) {
      throw new NotFoundException('Approval not found');
    }

    await this.requireApproverRole(user, approval.project.organizationId);

    if (approval.status !== ApprovalStatus.pending) {
      throw new BadRequestException('Approval is already decided');
    }

    const updated = await this.prisma.approval.update({
      where: { id },
      data: {
        status: ApprovalStatus.approved,
        approverId: user.id,
        decidedAt: new Date(),
        reason: dto.reason ?? approval.reason,
      },
    });

    await this.auditService.logEvent({
      organizationId: approval.project.organizationId,
      projectId: approval.projectId,
      action: 'approval:approved',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'approval',
      resourceId: approval.id,
      metadata: { type: approval.type, reason: dto.reason },
    });

    this.notificationsService.emitApprovalStatus({
      approvalId: updated.id,
      projectId: updated.projectId,
      status: updated.status,
      decidedById: updated.approverId ?? null,
      decidedAt: updated.decidedAt?.toISOString() ?? null,
    });

    await this.applyPhaseTransition(approval, user);

    return updated;
  }

  async reject(
    user: AuthUser,
    id: string,
    dto: ApprovalDecisionDto,
  ): Promise<Approval> {
    const approval = await this.prisma.approval.findFirst({
      where: {
        id,
        project: { organization: { members: { some: { userId: user.id } } } },
      },
      include: { project: true },
    });

    if (!approval) {
      throw new NotFoundException('Approval not found');
    }

    await this.requireApproverRole(user, approval.project.organizationId);

    if (approval.status !== ApprovalStatus.pending) {
      throw new BadRequestException('Approval is already decided');
    }

    const updated = await this.prisma.approval.update({
      where: { id },
      data: {
        status: ApprovalStatus.rejected,
        approverId: user.id,
        decidedAt: new Date(),
        reason: dto.reason ?? approval.reason,
      },
    });

    await this.auditService.logEvent({
      organizationId: approval.project.organizationId,
      projectId: approval.projectId,
      action: 'approval:rejected',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'approval',
      resourceId: approval.id,
      metadata: { type: approval.type, reason: dto.reason },
    });

    this.notificationsService.emitApprovalStatus({
      approvalId: updated.id,
      projectId: updated.projectId,
      status: updated.status,
      decidedById: updated.approverId ?? null,
      decidedAt: updated.decidedAt?.toISOString() ?? null,
    });

    return updated;
  }

  private async applyPhaseTransition(
    approval: Approval,
    user: AuthUser,
  ): Promise<void> {
    if (approval.type !== ApprovalType.phase_transition) {
      return;
    }

    const metadata = approval.metadata as Record<string, unknown> | null;
    const toPhase =
      typeof metadata?.toPhase === 'number' ? metadata.toPhase : null;
    if (toPhase === null) {
      return;
    }

    const project = await this.prisma.project.update({
      where: { id: approval.projectId },
      data: { currentPhase: toPhase },
    });

    await this.auditService.logEvent({
      organizationId: project.organizationId,
      projectId: project.id,
      action: 'project:phase_changed',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'project',
      resourceId: project.id,
      metadata: { fromPhase: metadata?.fromPhase, toPhase },
    });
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
