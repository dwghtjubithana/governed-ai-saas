import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ActorType, Project, Turn, TurnStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateTurnDto } from './dto/create-turn.dto';
import { turnQueue } from './turns.queue';

type AuthUser = { id: string; email: string; name: string };

@Injectable()
export class TurnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async create(
    user: AuthUser,
    projectId: string,
    dto: CreateTurnDto,
  ): Promise<Turn> {
    const project = await this.requireProjectAccess(user, projectId);
    const nextTurnNumber = project.currentTurnNumber + 1;

    const turn = await this.prisma.$transaction(async (tx) => {
      const turn = await tx.turn.create({
        data: {
          projectId: project.id,
          turnNumber: nextTurnNumber,
          phase: project.currentPhase,
          objective: dto.objective,
          agentName: 'single-agent',
          status: TurnStatus.queued,
          createdById: user.id,
        },
      });

      await tx.project.update({
        where: { id: project.id },
        data: { currentTurnNumber: nextTurnNumber },
      });

      return turn;
    });

    await this.auditService.logEvent({
      organizationId: project.organizationId,
      projectId: project.id,
      action: 'turn:queued',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'turn',
      resourceId: turn.id,
      metadata: { turnNumber: turn.turnNumber },
    });

    this.notificationsService.emitTurnStatus({
      turnId: turn.id,
      projectId: project.id,
      status: turn.status,
      phase: turn.phase,
      updatedAt: new Date().toISOString(),
    });

    await turnQueue.add('execute', { turnId: turn.id });

    return turn;
  }

  async list(user: AuthUser, projectId: string): Promise<Turn[]> {
    await this.requireProjectAccess(user, projectId);
    return this.prisma.turn.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async get(user: AuthUser, projectId: string, turnId: string): Promise<Turn> {
    await this.requireProjectAccess(user, projectId);
    const turn = await this.prisma.turn.findFirst({
      where: { id: turnId, projectId },
    });

    if (!turn) {
      throw new NotFoundException('Turn not found');
    }

    return turn;
  }

  async status(
    user: AuthUser,
    turnId: string,
  ): Promise<{ id: string; status: TurnStatus }> {
    const turn = await this.prisma.turn.findFirst({
      where: {
        id: turnId,
        project: { organization: { members: { some: { userId: user.id } } } },
      },
      select: { id: true, status: true },
    });

    if (!turn) {
      throw new NotFoundException('Turn not found');
    }

    return turn;
  }

  async rollback(user: AuthUser, turnId: string): Promise<Turn> {
    const turn = await this.prisma.turn.findFirst({
      where: {
        id: turnId,
        project: { organization: { members: { some: { userId: user.id } } } },
      },
      include: { project: true },
    });

    if (!turn) {
      throw new NotFoundException('Turn not found');
    }

    if (turn.status === TurnStatus.rolled_back) {
      throw new ForbiddenException('Turn is already rolled back');
    }

    const updated = await this.prisma.turn.update({
      where: { id: turnId },
      data: { status: TurnStatus.rolled_back },
    });

    await this.auditService.logEvent({
      organizationId: turn.project.organizationId,
      projectId: turn.projectId,
      action: 'turn:rolled_back',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'turn',
      resourceId: turn.id,
      metadata: { previousStatus: turn.status },
    });

    this.notificationsService.emitTurnStatus({
      turnId: updated.id,
      projectId: updated.projectId,
      status: updated.status,
      phase: updated.phase,
      updatedAt: new Date().toISOString(),
    });

    return updated;
  }

  private async requireProjectAccess(
    user: AuthUser,
    projectId: string,
  ): Promise<Project> {
    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        organization: { members: { some: { userId: user.id } } },
      },
    });

    if (!project) {
      throw new ForbiddenException('Project access denied');
    }

    return project;
  }
}
