import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ActorType, AuditEvent, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

type AuthUser = { id: string; email: string; name: string };

type AuditEventInput = {
  organizationId: string;
  projectId?: string | null;
  action: string;
  actorId?: string | null;
  actorType: ActorType;
  resourceType?: string | null;
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
};

// Security-related actions that should be flagged
const SECURITY_ACTIONS = [
  'auth:login_failed',
  'auth:unauthorized_access',
  'auth:token_revoked',
  'security:rate_limit_exceeded',
  'security:prompt_injection_blocked',
  'security:suspicious_activity',
  'admin:role_changed',
  'admin:user_disabled',
];

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async logEvent(input: AuditEventInput): Promise<AuditEvent> {
    // Log security events to console for monitoring
    if (SECURITY_ACTIONS.includes(input.action)) {
      this.logger.warn(
        `SECURITY EVENT: ${input.action} | Actor: ${input.actorId || 'system'} | Resource: ${input.resourceType}:${input.resourceId}`,
      );
    }

    return this.prisma.auditEvent.create({
      data: {
        organizationId: input.organizationId,
        projectId: input.projectId ?? null,
        action: input.action,
        actorId: input.actorId ?? null,
        actorType: input.actorType,
        resourceType: input.resourceType ?? null,
        resourceId: input.resourceId ?? null,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  /**
   * Log a security-specific event with additional context
   */
  async logSecurityEvent(
    action: string,
    details: {
      actorId?: string;
      ip?: string;
      userAgent?: string;
      reason: string;
      severity: 'low' | 'medium' | 'high' | 'critical';
      metadata?: Record<string, unknown>;
    },
  ): Promise<AuditEvent> {
    const systemOrg = await this.getSystemOrganization();

    this.logger.warn(
      `SECURITY [${details.severity.toUpperCase()}]: ${action} - ${details.reason}`,
    );

    return this.logEvent({
      organizationId: systemOrg.id,
      action: `security:${action}`,
      actorId: details.actorId,
      actorType: details.actorId ? ActorType.user : ActorType.system,
      resourceType: 'security',
      metadata: {
        ip: details.ip,
        userAgent: details.userAgent,
        reason: details.reason,
        severity: details.severity,
        timestamp: new Date().toISOString(),
        ...details.metadata,
      },
    });
  }

  private async getSystemOrganization() {
    let systemOrg = await this.prisma.organization.findUnique({
      where: { slug: 'system' },
    });

    if (!systemOrg) {
      systemOrg = await this.prisma.organization.create({
        data: {
          name: 'System',
          slug: 'system',
          plan: 'free',
        },
      });
    }

    return systemOrg;
  }

  async list(
    user: AuthUser,
    filters: { organizationId?: string; projectId?: string },
  ): Promise<AuditEvent[]> {
    const orgIds = await this.getUserOrgIds(user);

    if (filters.organizationId && !orgIds.includes(filters.organizationId)) {
      throw new ForbiddenException('Organization access denied');
    }

    return this.prisma.auditEvent.findMany({
      where: {
        organizationId: filters.organizationId ?? { in: orgIds },
        projectId: filters.projectId,
      },
      orderBy: { timestamp: 'desc' },
    });
  }

  async get(user: AuthUser, id: string): Promise<AuditEvent> {
    const event = await this.prisma.auditEvent.findUnique({ where: { id } });
    if (!event) {
      throw new NotFoundException('Audit event not found');
    }

    const orgIds = await this.getUserOrgIds(user);
    if (!orgIds.includes(event.organizationId)) {
      throw new ForbiddenException('Organization access denied');
    }

    return event;
  }

  private async getUserOrgIds(user: AuthUser): Promise<string[]> {
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId: user.id },
      select: { organizationId: true },
    });

    return memberships.map((membership) => membership.organizationId);
  }
}
