import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ActorType,
  Organization,
  OrganizationMember,
  Plan,
  Role,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AddMemberDto } from './dto/add-member.dto';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';

type AuthUser = { id: string; email: string; name: string };

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async create(
    user: AuthUser,
    dto: CreateOrganizationDto,
  ): Promise<Organization> {
    const slug = dto.slug
      ? this.normalizeSlug(dto.slug)
      : this.slugify(dto.name);

    const existing = await this.prisma.organization.findUnique({
      where: { slug },
    });
    if (existing) {
      throw new ConflictException('Organization slug already exists');
    }

    const organization = await this.prisma.organization.create({
      data: {
        name: dto.name,
        slug,
        plan: Plan.free,
        members: {
          create: {
            userId: user.id,
            role: Role.owner,
          },
        },
      },
    });

    await this.auditService.logEvent({
      organizationId: organization.id,
      action: 'organization:created',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'organization',
      resourceId: organization.id,
      metadata: { name: organization.name },
    });

    return organization;
  }

  async list(user: AuthUser) {
    let memberships = await this.prisma.organizationMember.findMany({
      where: { userId: user.id },
      include: {
        organization: {
          include: {
            _count: {
              select: {
                members: true,
              },
            },
          },
        },
      },
      orderBy: { organization: { createdAt: 'desc' } },
    });

    // If user has no organizations, create a personal one for them
    if (memberships.length === 0) {
      const userData = await this.prisma.user.findUnique({
        where: { id: user.id },
        select: { name: true },
      });

      const orgSlug = `personal-${user.id.slice(0, 8)}`;
      const orgName = userData?.name
        ? `${userData.name}'s Workspace`
        : 'My Workspace';

      const personalOrg = await this.prisma.organization.create({
        data: {
          name: orgName,
          slug: orgSlug,
          plan: Plan.free,
          members: {
            create: {
              userId: user.id,
              role: Role.owner,
            },
          },
        },
        include: {
          _count: {
            select: {
              members: true,
            },
          },
        },
      });

      await this.auditService.logEvent({
        organizationId: personalOrg.id,
        action: 'organization:auto_created',
        actorId: user.id,
        actorType: ActorType.user,
        resourceType: 'organization',
        resourceId: personalOrg.id,
        metadata: { name: personalOrg.name, reason: 'user_had_no_organizations' },
      });

      return [{ ...personalOrg, role: Role.owner }];
    }

    return memberships.map((m) => ({
      ...m.organization,
      role: m.role,
    }));
  }

  async get(user: AuthUser, id: string) {
    const org = await this.prisma.organization.findFirst({
      where: { id, members: { some: { userId: user.id } } },
      include: {
        _count: {
          select: {
            members: true,
          },
        },
      },
    });

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    return org;
  }

  async listMembers(user: AuthUser, organizationId: string) {
    // Verify user is a member of this organization
    const membership = await this.prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: { organizationId, userId: user.id },
      },
    });

    if (!membership) {
      throw new NotFoundException('Organization not found');
    }

    const members = await this.prisma.organizationMember.findMany({
      where: { organizationId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    });

    return { members };
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateOrganizationDto,
  ): Promise<Organization> {
    await this.requireRole(user, id, [Role.owner, Role.admin]);

    const data: { name?: string; slug?: string } = {};
    if (dto.name) {
      data.name = dto.name;
    }
    if (dto.slug) {
      data.slug = this.normalizeSlug(dto.slug);
      const existing = await this.prisma.organization.findUnique({
        where: { slug: data.slug },
      });
      if (existing && existing.id !== id) {
        throw new ConflictException('Organization slug already exists');
      }
    }

    const updated = await this.prisma.organization.update({
      where: { id },
      data,
    });

    await this.auditService.logEvent({
      organizationId: updated.id,
      action: 'organization:updated',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'organization',
      resourceId: updated.id,
      metadata: { name: updated.name },
    });

    return updated;
  }

  async remove(user: AuthUser, id: string): Promise<{ deleted: boolean }> {
    await this.requireRole(user, id, [Role.owner]);
    const memberCount = await this.prisma.organizationMember.count({
      where: { organizationId: id },
    });

    if (memberCount > 1) {
      throw new ConflictException(
        'Organization has other members and cannot be deleted',
      );
    }

    await this.prisma.organization.delete({ where: { id } });
    await this.auditService.logEvent({
      organizationId: id,
      action: 'organization:deleted',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'organization',
      resourceId: id,
    });
    return { deleted: true };
  }

  async addMember(
    user: AuthUser,
    organizationId: string,
    dto: AddMemberDto,
  ): Promise<OrganizationMember> {
    await this.requireRole(user, organizationId, [Role.owner, Role.admin]);

    const memberUser = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (!memberUser) {
      throw new NotFoundException('User not found');
    }

    const membership = await this.prisma.organizationMember.create({
      data: {
        organizationId,
        userId: memberUser.id,
        role: dto.role ?? Role.member,
      },
    });

    await this.auditService.logEvent({
      organizationId,
      action: 'organization:member_added',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'organization_member',
      resourceId: membership.id,
      metadata: { userId: memberUser.id, role: membership.role },
    });

    return membership;
  }

  async removeMember(
    user: AuthUser,
    organizationId: string,
    memberUserId: string,
  ): Promise<{ deleted: boolean }> {
    await this.requireRole(user, organizationId, [Role.owner, Role.admin]);

    await this.prisma.organizationMember.delete({
      where: {
        organizationId_userId: { organizationId, userId: memberUserId },
      },
    });

    await this.auditService.logEvent({
      organizationId,
      action: 'organization:member_removed',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'organization_member',
      resourceId: memberUserId,
      metadata: { userId: memberUserId },
    });

    return { deleted: true };
  }

  private async requireRole(
    user: AuthUser,
    organizationId: string,
    roles: Role[],
  ): Promise<void> {
    const membership = await this.prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: { organizationId, userId: user.id },
      },
    });

    if (!membership) {
      throw new NotFoundException('Organization not found');
    }

    if (!roles.includes(membership.role)) {
      throw new ForbiddenException('Insufficient permissions');
    }
  }

  private slugify(input: string): string {
    return input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');
  }

  private normalizeSlug(input: string): string {
    return this.slugify(input);
  }
}
