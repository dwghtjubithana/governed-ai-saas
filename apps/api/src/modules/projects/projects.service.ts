import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ActorType, Project, ProjectStatus, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { InputSanitizerService } from '../../common/security';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';

type AuthUser = { id: string; email: string; name: string };

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly inputSanitizer: InputSanitizerService,
  ) {}

  async create(user: AuthUser, dto: CreateProjectDto): Promise<Project> {
    await this.requireMembership(user, dto.organizationId);

    // Sanitize user inputs to prevent prompt injection
    const sanitizedName = this.inputSanitizer.sanitize(dto.name, 'name');
    const sanitizedDescription = dto.description
      ? this.inputSanitizer.sanitize(dto.description, 'description')
      : undefined;
    const sanitizedIntent = this.inputSanitizer.sanitize(dto.intent, 'intent');

    const project = await this.prisma.project.create({
      data: {
        organizationId: dto.organizationId,
        name: sanitizedName,
        description: sanitizedDescription,
        intent: sanitizedIntent,
        currentPhase: 0,
        currentTurnNumber: 0,
        status: ProjectStatus.active,
        createdById: user.id,
      },
    });

    await this.auditService.logEvent({
      organizationId: dto.organizationId,
      projectId: project.id,
      action: 'project:created',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'project',
      resourceId: project.id,
      metadata: { name: project.name },
    });

    return project;
  }

  async list(user: AuthUser, organizationId?: string): Promise<Project[]> {
    if (organizationId) {
      await this.requireMembership(user, organizationId);
    }

    const orgFilter = organizationId
      ? { organizationId }
      : { organization: { members: { some: { userId: user.id } } } };

    return this.prisma.project.findMany({
      where: orgFilter,
      orderBy: { createdAt: 'desc' },
    });
  }

  async get(user: AuthUser, id: string): Promise<Project> {
    const project = await this.prisma.project.findFirst({
      where: { id, organization: { members: { some: { userId: user.id } } } },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    return project;
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateProjectDto,
  ): Promise<Project> {
    const project = await this.prisma.project.findFirst({
      where: { id, organization: { members: { some: { userId: user.id } } } },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    const updated = await this.prisma.project.update({
      where: { id },
      data: dto,
    });

    await this.auditService.logEvent({
      organizationId: updated.organizationId,
      projectId: updated.id,
      action: 'project:updated',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'project',
      resourceId: updated.id,
      metadata: { status: updated.status },
    });

    return updated;
  }

  async remove(user: AuthUser, id: string): Promise<{ deleted: boolean }> {
    const project = await this.prisma.project.findFirst({
      where: { id, organization: { members: { some: { userId: user.id } } } },
      include: { organization: true },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    await this.requireOrgRole(user, project.organizationId, [
      Role.owner,
      Role.admin,
    ]);

    const orgId = project.organizationId;
    const projectName = project.name;

    // Delete all related records in a transaction
    await this.prisma.$transaction(async (tx) => {
      // Get all turns for this project
      const turns = await tx.turn.findMany({
        where: { projectId: id },
        select: { id: true },
      });
      const turnIds = turns.map((t) => t.id);

      // Delete workflows and their related data (has onDelete: Cascade but we'll be explicit)
      const workflows = await tx.workflow.findMany({
        where: { projectId: id },
        select: { id: true },
      });
      const workflowIds = workflows.map((w) => w.id);

      if (workflowIds.length > 0) {
        // Get debates for these workflows
        const debates = await tx.debate.findMany({
          where: { workflowId: { in: workflowIds } },
          select: { id: true },
        });
        const debateIds = debates.map((d) => d.id);

        // Delete agent messages (for debates)
        if (debateIds.length > 0) {
          await tx.agentMessage.deleteMany({
            where: { debateId: { in: debateIds } },
          });
        }

        // Delete debates
        await tx.debate.deleteMany({
          where: { workflowId: { in: workflowIds } },
        });

        // Delete checkpoints
        await tx.checkpoint.deleteMany({
          where: { workflowId: { in: workflowIds } },
        });

        // Delete workflows
        await tx.workflow.deleteMany({
          where: { projectId: id },
        });
      }

      // Delete turn-related records before deleting turns
      if (turnIds.length > 0) {
        // Delete agent messages linked to turns
        await tx.agentMessage.deleteMany({
          where: { turnId: { in: turnIds } },
        });

        // Delete routing decisions
        await tx.routingDecision.deleteMany({
          where: { turnId: { in: turnIds } },
        });

        // Delete grounding validations (both project and turn linked)
        await tx.groundingValidation.deleteMany({
          where: { projectId: id },
        });

        // Delete usage records linked to turns
        await tx.usageRecord.deleteMany({
          where: { turnId: { in: turnIds } },
        });

        // Delete artifact versions linked to turns
        await tx.artifactVersion.deleteMany({
          where: { turnId: { in: turnIds } },
        });
      }

      // Delete artifact versions first, then artifacts
      const artifacts = await tx.artifact.findMany({
        where: { projectId: id },
        select: { id: true },
      });
      const artifactIds = artifacts.map((a) => a.id);
      if (artifactIds.length > 0) {
        await tx.artifactVersion.deleteMany({
          where: { artifactId: { in: artifactIds } },
        });
        await tx.artifact.deleteMany({
          where: { projectId: id },
        });
      }

      // Delete turns
      await tx.turn.deleteMany({
        where: { projectId: id },
      });

      // Delete proposals and approvals
      await tx.proposal.deleteMany({
        where: { projectId: id },
      });
      await tx.approval.deleteMany({
        where: { projectId: id },
      });

      // Delete usage records linked to project
      await tx.usageRecord.deleteMany({
        where: { projectId: id },
      });

      // Delete audit events for this project
      await tx.auditEvent.deleteMany({
        where: { projectId: id },
      });

      // Finally delete the project
      await tx.project.delete({ where: { id } });
    });

    // Log the deletion after the transaction (project no longer exists)
    await this.auditService.logEvent({
      organizationId: orgId,
      projectId: null,
      action: 'project:deleted',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'project',
      resourceId: id,
      metadata: { name: projectName },
    });
    return { deleted: true };
  }

  private async requireMembership(
    user: AuthUser,
    organizationId: string,
  ): Promise<void> {
    const membership = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: user.id } },
    });

    if (!membership) {
      throw new ForbiddenException('Organization access denied');
    }
  }

  private async requireOrgRole(
    user: AuthUser,
    organizationId: string,
    roles: Role[],
  ): Promise<void> {
    const membership = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: user.id } },
    });

    if (!membership) {
      throw new ForbiddenException('Organization access denied');
    }

    if (!roles.includes(membership.role)) {
      throw new ForbiddenException('Insufficient permissions');
    }
  }
}
