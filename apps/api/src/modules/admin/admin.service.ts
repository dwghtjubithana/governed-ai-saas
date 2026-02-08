import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  UserRole,
  ActorType,
  Prisma,
  OrganizationStatus,
  FeatureFlagStatus,
  Plan,
  Role,
} from '@prisma/client';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EncryptionService } from '../../common/encryption.service';
import { UsageService, ProviderUsageSummary } from '../usage/usage.service';
import { ProviderKeyService, ProviderHealthStatus } from '../agents/provider-key.service';
import {
  AgentRegistryService,
  AgentDefinition,
  AgentConfidenceInfo,
} from '../agents/agent-registry.service';
import { LoadBalancerService, ProviderAvailability } from '../agents/load-balancer.service';
import { RateLimitManagerService, ProviderName } from '../agents/rate-limit-manager.service';
import { AnthropicProvider } from '../agents/providers/anthropic.provider';
import { OpenAiProvider } from '../agents/providers/openai.provider';
import { GeminiProvider } from '../agents/providers/gemini.provider';
import { ProfileSchemaValidatorService } from '../lanes/profile-schema-validator.service';

type AuthUser = { id: string; email: string; name: string; role: UserRole };

export interface SystemStats {
  users: {
    total: number;
    byRole: Record<string, number>;
    recentlyActive: number;
  };
  organizations: {
    total: number;
    byPlan: Record<string, number>;
  };
  security: {
    recentSecurityEvents: number;
    failedLogins24h: number;
    promptInjectionAttempts24h: number;
  };
}

export interface ErrorLog {
  id: string;
  timestamp: Date;
  level: 'error' | 'warn' | 'critical';
  source: string;
  message: string;
  metadata?: Record<string, unknown>;
  userId?: string;
  organizationId?: string;
}

export interface AgentStats {
  name: string;
  role: string;
  description: string;
  provider: string;
  model: string;
  temperature: number;
  totalTurns: number;
  successfulTurns: number;
  failedTurns: number;
  avgResponseTimeMs: number;
  totalTokensUsed: number;
  confidenceStats: AgentConfidenceInfo[];
}

export interface LLMProviderConfig {
  provider: string;
  enabled: boolean;
  models: string[];
  defaultModel: string;
  maxTokensPerRequest: number;
  rateLimit: number;
}

// Impersonation types
export interface ImpersonationSession {
  id: string;
  adminId: string;
  targetUserId: string;
  targetOrgId: string | null;
  reason: string;
  startedAt: Date;
  endedAt: Date | null;
  admin: { id: string; email: string; name: string };
  targetUser: { id: string; email: string; name: string };
}

export interface FeatureFlag {
  id: string;
  key: string;
  name: string;
  description: string | null;
  status: FeatureFlagStatus;
  percentage: number | null;
  enabledForPlans: Plan[];
  enabledForOrgs: string[];
  enabledForUsers: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface SystemSettings {
  id: string;
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
  maintenanceEndTime: Date | null;
  allowNewRegistrations: boolean;
  allowNewOrganizations: boolean;
}

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly agentRegistry: AgentRegistryService,
    private readonly jwtService: JwtService,
    private readonly encryption: EncryptionService,
    private readonly usageService: UsageService,
    private readonly providerKeyService: ProviderKeyService,
    private readonly loadBalancer: LoadBalancerService,
    private readonly rateLimitManager: RateLimitManagerService,
    private readonly anthropicProvider: AnthropicProvider,
    private readonly openaiProvider: OpenAiProvider,
    private readonly geminiProvider: GeminiProvider,
    private readonly profileSchemaValidator: ProfileSchemaValidatorService,
  ) {}

  /**
   * Verify user has admin privileges
   */
  private assertAdmin(user: AuthUser): void {
    if (user.role !== UserRole.admin && user.role !== UserRole.super_admin) {
      throw new ForbiddenException('Admin access required');
    }
  }

  /**
   * Verify user has super admin privileges
   */
  private assertSuperAdmin(user: AuthUser): void {
    if (user.role !== UserRole.super_admin) {
      throw new ForbiddenException('Super admin access required');
    }
  }

  /**
   * Get comprehensive system statistics
   */
  async getSystemStats(user: AuthUser): Promise<SystemStats> {
    this.assertAdmin(user);

    const [
      totalUsers,
      usersByRole,
      recentlyActiveUsers,
      totalOrgs,
      orgsByPlan,
      securityEvents24h,
      failedLogins24h,
      injectionAttempts24h,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.groupBy({
        by: ['role'],
        _count: true,
      }),
      this.prisma.user.count({
        where: {
          updatedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        },
      }),
      this.prisma.organization.count(),
      this.prisma.organization.groupBy({
        by: ['plan'],
        _count: true,
      }),
      this.prisma.auditEvent.count({
        where: {
          action: { startsWith: 'security:' },
          timestamp: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
      this.prisma.auditEvent.count({
        where: {
          action: 'auth:login_failed',
          timestamp: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
      this.prisma.auditEvent.count({
        where: {
          action: 'security:prompt_injection_blocked',
          timestamp: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
    ]);

    return {
      users: {
        total: totalUsers,
        byRole: usersByRole.reduce(
          (acc, item) => ({ ...acc, [item.role]: item._count }),
          {},
        ),
        recentlyActive: recentlyActiveUsers,
      },
      organizations: {
        total: totalOrgs,
        byPlan: orgsByPlan.reduce(
          (acc, item) => ({ ...acc, [item.plan]: item._count }),
          {},
        ),
      },
      security: {
        recentSecurityEvents: securityEvents24h,
        failedLogins24h: failedLogins24h,
        promptInjectionAttempts24h: injectionAttempts24h,
      },
    };
  }

  /**
   * List all users with pagination
   */
  async listUsers(
    user: AuthUser,
    options: { page?: number; limit?: number; search?: string },
  ) {
    this.assertAdmin(user);

    const page = options.page ?? 1;
    const limit = Math.min(options.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = options.search
      ? {
          OR: [
            { email: { contains: options.search, mode: 'insensitive' } },
            { name: { contains: options.search, mode: 'insensitive' } },
          ],
        }
      : {};

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: {
              memberships: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      users,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get detailed user information
   */
  async getUser(user: AuthUser, userId: string) {
    this.assertAdmin(user);

    const targetUser = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        memberships: {
          include: {
            organization: {
              select: { id: true, name: true, slug: true, plan: true },
            },
          },
        },
        preferences: true,
        _count: {
          select: {
            auditEvents: true,
            feedback: true,
          },
        },
      },
    });

    if (!targetUser) {
      throw new NotFoundException('User not found');
    }

    // Get recent activity
    const recentActivity = await this.prisma.auditEvent.findMany({
      where: { actorId: userId },
      orderBy: { timestamp: 'desc' },
      take: 10,
    });

    // Remove password hash before returning
    const { passwordHash: _, ...safeUser } = targetUser;

    return {
      ...safeUser,
      recentActivity,
    };
  }

  /**
   * Update user role (super_admin only)
   */
  async updateUserRole(user: AuthUser, userId: string, newRole: UserRole) {
    this.assertSuperAdmin(user);

    if (user.id === userId) {
      throw new ForbiddenException('Cannot change your own role');
    }

    // Defensive validation so callers without DTO validation still get a 400.
    if (!Object.values(UserRole).includes(newRole)) {
      throw new BadRequestException('Invalid role');
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!targetUser) {
      throw new NotFoundException('User not found');
    }

    const oldRole = targetUser.role;

    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: { role: newRole },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
      },
    });

    // Log the role change
    await this.auditService.logSecurityEvent('role_changed', {
      actorId: user.id,
      reason: `Role changed from ${oldRole} to ${newRole}`,
      severity: 'high',
      metadata: {
        targetUserId: userId,
        oldRole,
        newRole,
      },
    });

    this.logger.warn(
      `ADMIN: User ${userId} role changed from ${oldRole} to ${newRole} by ${user.id}`,
    );

    return updatedUser;
  }

  /**
   * Create a new user (admin only)
   */
  async createUser(
    admin: AuthUser,
    data: { email: string; name: string; password: string; role?: UserRole },
  ) {
    this.assertAdmin(admin);

    // Check if email already exists
    const existing = await this.prisma.user.findUnique({
      where: { email: data.email },
    });

    if (existing) {
      throw new BadRequestException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(data.password, 12);
    const role = data.role ?? UserRole.user;

    // Use transaction to create user and their personal organization
    const { user, personalOrg } = await this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: data.email,
          name: data.name,
          passwordHash,
          role,
        },
        select: { id: true, email: true, name: true, role: true, createdAt: true },
      });

      // Create personal organization
      const orgSlug = `personal-${newUser.id.slice(0, 8)}`;
      const orgName = data.name ? `${data.name}'s Workspace` : 'My Workspace';

      const org = await tx.organization.create({
        data: {
          name: orgName,
          slug: orgSlug,
          plan: Plan.free,
          members: {
            create: {
              userId: newUser.id,
              role: Role.owner,
            },
          },
        },
      });

      return { user: newUser, personalOrg: org };
    });

    await this.auditService.logSecurityEvent('user_created_by_admin', {
      actorId: admin.id,
      reason: `User ${data.email} created by admin`,
      severity: 'medium',
      metadata: { userId: user.id, email: data.email, role },
    });

    this.logger.log(`ADMIN: User ${user.id} created by ${admin.id}`);

    return {
      user,
      personalOrganization: {
        id: personalOrg.id,
        name: personalOrg.name,
        slug: personalOrg.slug,
      },
    };
  }

  /**
   * Disable/enable user (admin only)
   */
  async toggleUserStatus(user: AuthUser, userId: string, disabled: boolean) {
    this.assertAdmin(user);

    if (user.id === userId) {
      throw new ForbiddenException('Cannot disable yourself');
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!targetUser) {
      throw new NotFoundException('User not found');
    }

    // Revoke all refresh tokens if disabling
    if (disabled) {
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await this.auditService.logSecurityEvent('user_disabled', {
        actorId: user.id,
        reason: 'User account disabled by admin',
        severity: 'medium',
        metadata: { targetUserId: userId },
      });
    }

    return { success: true, disabled };
  }

  /**
   * Get security audit logs
   */
  async getSecurityLogs(
    user: AuthUser,
    options: {
      page?: number;
      limit?: number;
      severity?: 'low' | 'medium' | 'high' | 'critical';
      startDate?: Date;
      endDate?: Date;
    },
  ) {
    this.assertAdmin(user);

    const page = options.page ?? 1;
    const limit = Math.min(options.limit ?? 50, 100);
    const skip = (page - 1) * limit;

    const where: Prisma.AuditEventWhereInput = {
      action: { startsWith: 'security:' },
      ...(options.startDate && { timestamp: { gte: options.startDate } }),
      ...(options.endDate && { timestamp: { lte: options.endDate } }),
    };

    // Filter by severity if specified (stored in metadata)
    if (options.severity) {
      where.metadata = {
        path: ['severity'],
        equals: options.severity,
      };
    }

    const [logs, total] = await Promise.all([
      this.prisma.auditEvent.findMany({
        where,
        orderBy: { timestamp: 'desc' },
        skip,
        take: limit,
        include: {
          actor: {
            select: { id: true, email: true, name: true },
          },
        },
      }),
      this.prisma.auditEvent.count({ where }),
    ]);

    return {
      logs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get error/warning logs from audit events
   */
  async getErrorLogs(
    user: AuthUser,
    options: {
      page?: number;
      limit?: number;
      level?: 'error' | 'warn' | 'critical';
      startDate?: Date;
      endDate?: Date;
    },
  ): Promise<{
    logs: ErrorLog[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    this.assertAdmin(user);

    const page = options.page ?? 1;
    const limit = Math.min(options.limit ?? 50, 100);
    const skip = (page - 1) * limit;

    // Error-related actions
    const errorActions = [
      'agent:error',
      'security:prompt_injection_blocked',
      'security:rate_limit_exceeded',
      'auth:login_failed',
      'auth:unauthorized_access',
    ];

    const where: Prisma.AuditEventWhereInput = {
      action: { in: errorActions },
      ...(options.startDate && { timestamp: { gte: options.startDate } }),
      ...(options.endDate && { timestamp: { lte: options.endDate } }),
    };

    const [events, total] = await Promise.all([
      this.prisma.auditEvent.findMany({
        where,
        orderBy: { timestamp: 'desc' },
        skip,
        take: limit,
        include: {
          actor: {
            select: { id: true, email: true, name: true },
          },
          organization: {
            select: { id: true, name: true },
          },
        },
      }),
      this.prisma.auditEvent.count({ where }),
    ]);

    // Transform to ErrorLog format
    const logs: ErrorLog[] = events.map((event) => ({
      id: event.id,
      timestamp: event.timestamp,
      level: this.getErrorLevel(event.action),
      source: event.action.split(':')[0],
      message: this.formatErrorMessage(event),
      metadata: event.metadata as Record<string, unknown>,
      userId: event.actorId ?? undefined,
      organizationId: event.organizationId,
    }));

    return {
      logs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  private getErrorLevel(action: string): 'error' | 'warn' | 'critical' {
    if (action.includes('security:') || action.includes('unauthorized')) {
      return 'critical';
    }
    if (action.includes('failed') || action.includes('error')) {
      return 'error';
    }
    return 'warn';
  }

  private formatErrorMessage(event: {
    action: string;
    metadata: unknown;
    resourceType: string | null;
    resourceId: string | null;
  }): string {
    const metadata = event.metadata as Record<string, unknown>;
    const reason = metadata?.reason || metadata?.message || '';
    const resource = event.resourceType
      ? `[${event.resourceType}:${event.resourceId}]`
      : '';

    return `${event.action} ${resource} ${reason}`.trim();
  }

  /**
   * Get all organizations with stats
   */
  async listOrganizations(
    user: AuthUser,
    options: { page?: number; limit?: number; search?: string },
  ) {
    this.assertAdmin(user);

    const page = options.page ?? 1;
    const limit = Math.min(options.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const where: Prisma.OrganizationWhereInput = options.search
      ? {
          OR: [
            { name: { contains: options.search, mode: 'insensitive' } },
            { slug: { contains: options.search, mode: 'insensitive' } },
          ],
        }
      : {};

    const [orgs, total] = await Promise.all([
      this.prisma.organization.findMany({
        where,
        include: {
          _count: {
            select: {
              members: true,
              auditEvents: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.organization.count({ where }),
    ]);

    return {
      organizations: orgs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Create a new organization (admin only)
   */
  async createOrganization(
    admin: AuthUser,
    data: { name: string; slug: string; plan?: Plan; ownerId?: string },
  ) {
    this.assertAdmin(admin);

    // Check if slug already exists
    const existing = await this.prisma.organization.findUnique({
      where: { slug: data.slug },
    });

    if (existing) {
      throw new BadRequestException('Organization slug already exists');
    }

    // If ownerId is provided, verify user exists
    if (data.ownerId) {
      const owner = await this.prisma.user.findUnique({
        where: { id: data.ownerId },
      });
      if (!owner) {
        throw new NotFoundException('Owner user not found');
      }
    }

    const org = await this.prisma.organization.create({
      data: {
        name: data.name,
        slug: data.slug,
        plan: data.plan ?? Plan.free,
        ...(data.ownerId && {
          members: {
            create: {
              userId: data.ownerId,
              role: Role.owner,
            },
          },
        }),
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, email: true, name: true } },
          },
        },
        _count: {
          select: { members: true },
        },
      },
    });

    await this.auditService.logSecurityEvent('organization_created_by_admin', {
      actorId: admin.id,
      reason: `Organization ${data.name} created by admin`,
      severity: 'medium',
      metadata: { organizationId: org.id, name: data.name, slug: data.slug },
    });

    this.logger.log(`ADMIN: Organization ${org.id} created by ${admin.id}`);

    return org;
  }

  /**
   * Get real-time system health metrics
   */
  async getSystemHealth(user: AuthUser) {
    this.assertAdmin(user);

    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [
      eventsLastHour,
      securityEventsLastDay,
      activeStrategies,
      activeDeployments,
    ] = await Promise.all([
      this.prisma.auditEvent.count({
        where: { timestamp: { gte: oneHourAgo } },
      }),
      this.prisma.auditEvent.count({
        where: {
          action: { startsWith: 'security:' },
          timestamp: { gte: oneDayAgo },
        },
      }),
      this.prisma.strategy.count(),
      this.prisma.strategyDeployment.count({
        where: { status: 'running' },
      }),
    ]);

    return {
      status: 'healthy',
      timestamp: now.toISOString(),
      metrics: {
        activeStrategies,
        activeDeployments,
        eventsLastHour,
        securityEventsLastDay,
      },
    };
  }

  // ============================================================================
  // Agent Management
  // ============================================================================

  /**
   * Get all agents with their configurations and stats
   */
  async getAgents(user: AuthUser): Promise<AgentStats[]> {
    this.assertAdmin(user);

    const agents = this.agentRegistry.list();
    const allConfidence = await this.agentRegistry.getAllConfidenceStats();

    const agentStats = agents.map((agent) => {
      const confidenceStats = allConfidence.filter(
        (c) => c.agentName === agent.name,
      );

      return {
        name: agent.name,
        role: agent.role,
        description: agent.description,
        provider: agent.provider,
        model: agent.model,
        temperature: agent.temperature,
        totalTurns: 0,
        successfulTurns: 0,
        failedTurns: 0,
        avgResponseTimeMs: 0,
        totalTokensUsed: 0,
        confidenceStats,
      };
    });

    return agentStats;
  }

  /**
   * Get detailed stats for a specific agent
   */
  async getAgentDetails(
    user: AuthUser,
    agentName: string,
  ): Promise<AgentStats & { recentTurns: unknown[] }> {
    this.assertAdmin(user);

    const agent = this.agentRegistry.get(agentName);
    const confidenceStats =
      await this.agentRegistry.getAgentConfidenceStats(agentName);

    return {
      name: agent.name,
      role: agent.role,
      description: agent.description,
      provider: agent.provider,
      model: agent.model,
      temperature: agent.temperature,
      totalTurns: 0,
      successfulTurns: 0,
      failedTurns: 0,
      avgResponseTimeMs: 0,
      totalTokensUsed: 0,
      confidenceStats,
      recentTurns: [],
    };
  }

  /**
   * Update agent confidence threshold for a domain (super_admin only)
   */
  async updateAgentConfidence(
    user: AuthUser,
    agentName: string,
    domain: string,
    confidence: number,
  ): Promise<AgentConfidenceInfo> {
    this.assertSuperAdmin(user);

    // Validate confidence range
    if (confidence < 0 || confidence > 1) {
      throw new ForbiddenException('Confidence must be between 0 and 1');
    }

    // Verify agent exists
    this.agentRegistry.get(agentName);

    const existing = await this.prisma.agentConfidence.findUnique({
      where: { agentName_domain: { agentName, domain } },
    });

    let result;
    if (existing) {
      result = await this.prisma.agentConfidence.update({
        where: { agentName_domain: { agentName, domain } },
        data: { confidence, updatedAt: new Date() },
      });
    } else {
      result = await this.prisma.agentConfidence.create({
        data: {
          agentName,
          domain,
          confidence,
          successCount: 0,
          failureCount: 0,
        },
      });
    }

    await this.auditService.logSecurityEvent('agent_confidence_updated', {
      actorId: user.id,
      reason: `Agent ${agentName} confidence for ${domain} set to ${confidence}`,
      severity: 'medium',
      metadata: { agentName, domain, confidence },
    });

    this.logger.log(
      `ADMIN: Agent ${agentName} confidence for ${domain} updated to ${confidence} by ${user.id}`,
    );

    return {
      agentName: result.agentName,
      domain: result.domain,
      confidence: result.confidence,
      successCount: result.successCount,
      failureCount: result.failureCount,
    };
  }

  /**
   * Get LLM provider configurations
   */
  async getLLMSettings(user: AuthUser): Promise<LLMProviderConfig[]> {
    this.assertAdmin(user);

    return [
      {
        provider: 'anthropic',
        enabled: true,
        models: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-20241022'],
        defaultModel: 'claude-sonnet-4-20250514',
        maxTokensPerRequest: 4096,
        rateLimit: 100,
      },
      {
        provider: 'openai',
        enabled: true,
        models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo'],
        defaultModel: 'gpt-4o',
        maxTokensPerRequest: 4096,
        rateLimit: 100,
      },
      {
        provider: 'gemini',
        enabled: true,
        models: ['gemini-2.0-flash', 'gemini-1.5-pro', 'gemini-1.5-flash'],
        defaultModel: 'gemini-2.0-flash',
        maxTokensPerRequest: 4096,
        rateLimit: 1500,
      },
    ];
  }

  /**
   * Get actual provider usage statistics from UsageRecord
   * Shows which providers were ACTUALLY used (not just configured)
   */
  async getProviderUsageStats(user: AuthUser, days: number = 7) {
    this.assertAdmin(user);

    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    // Get usage grouped by provider
    const usageByProvider = await this.prisma.usageRecord.groupBy({
      by: ['provider'],
      where: {
        type: 'token',
        timestamp: { gte: since },
      },
      _sum: { quantity: true },
      _count: true,
    });

    // Get usage grouped by model for more detail
    const usageByModel = await this.prisma.usageRecord.groupBy({
      by: ['provider', 'model'],
      where: {
        type: 'token',
        timestamp: { gte: since },
        provider: { not: null },
      },
      _sum: { quantity: true },
      _count: true,
    });

    // Get total for percentage calculation
    const totalTokens = usageByProvider.reduce(
      (sum, p) => sum + (p._sum.quantity || 0),
      0,
    );
    const totalRequests = usageByProvider.reduce((sum, p) => sum + p._count, 0);

    // Get load balancer settings for comparison
    const settings = await this.prisma.systemSettings.findUnique({
      where: { id: 'singleton' },
      select: {
        loadBalancingEnabled: true,
        lbWeightAnthropic: true,
        lbWeightOpenai: true,
        lbWeightGemini: true,
      },
    });

    const providers = ['anthropic', 'openai', 'gemini'] as const;
    const configuredWeights: Record<string, number> = {
      anthropic: settings?.lbWeightAnthropic || 34,
      openai: settings?.lbWeightOpenai || 33,
      gemini: settings?.lbWeightGemini || 33,
    };

    const providerStats = providers.map((provider) => {
      const usage = usageByProvider.find((u) => u.provider === provider);
      const tokens = usage?._sum.quantity || 0;
      const requests = usage?._count || 0;
      const models = usageByModel
        .filter((u) => u.provider === provider)
        .map((u) => ({
          model: u.model || 'unknown',
          tokens: u._sum.quantity || 0,
          requests: u._count,
        }));

      return {
        provider,
        tokens,
        requests,
        percentage: totalTokens > 0 ? (tokens / totalTokens) * 100 : 0,
        requestPercentage: totalRequests > 0 ? (requests / totalRequests) * 100 : 0,
        configuredWeight: configuredWeights[provider],
        models,
      };
    });

    // Include records with null provider (legacy data)
    const nullUsage = usageByProvider.find((u) => u.provider === null);
    const legacyNote = nullUsage
      ? `Note: ${nullUsage._count} records (${nullUsage._sum.quantity || 0} tokens) from before provider tracking was added are not shown.`
      : undefined;

    return {
      providers: providerStats,
      period: {
        days,
        start: since.toISOString(),
        end: new Date().toISOString(),
      },
      totalTokens,
      totalRequests,
      loadBalancingEnabled: settings?.loadBalancingEnabled ?? false,
      note: legacyNote,
    };
  }

  /**
   * Get agent performance summary across all agents
   */
  async getAgentPerformanceSummary(user: AuthUser) {
    this.assertAdmin(user);

    const totalTokens = await this.prisma.usageRecord.aggregate({
      where: { type: 'token' },
      _sum: { quantity: true },
      _avg: { quantity: true },
    });

    return {
      totalTurns: 0,
      statusSummary: {},
      agentSummary: [],
      averages: {
        durationMs: 0,
        tokensPerTurn: Math.round(totalTokens._avg?.quantity ?? 0),
      },
      totalTokensUsed: totalTokens._sum?.quantity ?? 0,
    };
  }

  // ============================================================================
  // Tenant Impersonation
  // ============================================================================

  /**
   * Start impersonating a user (super_admin only)
   * Returns an access token that acts as the target user
   */
  async startImpersonation(
    admin: AuthUser,
    targetUserId: string,
    reason: string,
    targetOrgId?: string,
  ): Promise<{ accessToken: string; session: ImpersonationSession }> {
    this.assertSuperAdmin(admin);

    if (admin.id === targetUserId) {
      throw new BadRequestException('Cannot impersonate yourself');
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, email: true, name: true, role: true },
    });

    if (!targetUser) {
      throw new NotFoundException('Target user not found');
    }

    // Cannot impersonate another super_admin
    if (targetUser.role === UserRole.super_admin) {
      throw new ForbiddenException('Cannot impersonate a super admin');
    }

    // Create impersonation session
    const session = await this.prisma.impersonationSession.create({
      data: {
        adminId: admin.id,
        targetUserId,
        targetOrgId,
        reason,
      },
      include: {
        admin: { select: { id: true, email: true, name: true } },
        targetUser: { select: { id: true, email: true, name: true } },
      },
    });

    // Generate token with impersonation claim
    const accessToken = await this.jwtService.signAsync({
      sub: targetUserId,
      email: targetUser.email,
      impersonatedBy: admin.id,
      impersonationSessionId: session.id,
    });

    // Log the impersonation
    await this.auditService.logSecurityEvent('impersonation_started', {
      actorId: admin.id,
      reason,
      severity: 'high',
      metadata: {
        targetUserId,
        targetOrgId,
        sessionId: session.id,
      },
    });

    this.logger.warn(
      `IMPERSONATION: Admin ${admin.id} started impersonating user ${targetUserId}. Reason: ${reason}`,
    );

    return { accessToken, session };
  }

  /**
   * End an impersonation session
   */
  async endImpersonation(
    admin: AuthUser,
    sessionId: string,
  ): Promise<ImpersonationSession> {
    this.assertSuperAdmin(admin);

    const session = await this.prisma.impersonationSession.findUnique({
      where: { id: sessionId },
      include: {
        admin: { select: { id: true, email: true, name: true } },
        targetUser: { select: { id: true, email: true, name: true } },
      },
    });

    if (!session) {
      throw new NotFoundException('Impersonation session not found');
    }

    if (session.adminId !== admin.id) {
      throw new ForbiddenException(
        'Can only end your own impersonation sessions',
      );
    }

    if (session.endedAt) {
      throw new BadRequestException('Session already ended');
    }

    const updatedSession = await this.prisma.impersonationSession.update({
      where: { id: sessionId },
      data: { endedAt: new Date() },
      include: {
        admin: { select: { id: true, email: true, name: true } },
        targetUser: { select: { id: true, email: true, name: true } },
      },
    });

    await this.auditService.logSecurityEvent('impersonation_ended', {
      actorId: admin.id,
      reason: 'Session ended by admin',
      severity: 'medium',
      metadata: { sessionId, targetUserId: session.targetUserId },
    });

    this.logger.log(
      `IMPERSONATION: Session ${sessionId} ended by admin ${admin.id}`,
    );

    return updatedSession;
  }

  /**
   * Get active impersonation sessions
   */
  async getImpersonationSessions(
    admin: AuthUser,
    options: { active?: boolean; page?: number; limit?: number } = {},
  ) {
    this.assertSuperAdmin(admin);

    const page = options.page ?? 1;
    const limit = Math.min(options.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const where: Prisma.ImpersonationSessionWhereInput = options.active
      ? { endedAt: null }
      : {};

    const [sessions, total] = await Promise.all([
      this.prisma.impersonationSession.findMany({
        where,
        include: {
          admin: { select: { id: true, email: true, name: true } },
          targetUser: { select: { id: true, email: true, name: true } },
        },
        orderBy: { startedAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.impersonationSession.count({ where }),
    ]);

    return {
      sessions,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  // ============================================================================
  // Tenant Management (Suspend/Ban)
  // ============================================================================

  /**
   * Suspend an organization
   */
  async suspendOrganization(
    admin: AuthUser,
    organizationId: string,
    reason: string,
  ) {
    this.assertSuperAdmin(admin);

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    if (org.status === OrganizationStatus.suspended) {
      throw new BadRequestException('Organization is already suspended');
    }

    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        status: OrganizationStatus.suspended,
        suspendedAt: new Date(),
        suspendedBy: admin.id,
        suspensionReason: reason,
      },
      include: { _count: { select: { members: true } } },
    });

    await this.auditService.logSecurityEvent('organization_suspended', {
      actorId: admin.id,
      reason,
      severity: 'high',
      metadata: { organizationId, organizationName: org.name },
    });

    this.logger.warn(
      `ADMIN: Organization ${organizationId} suspended by ${admin.id}. Reason: ${reason}`,
    );

    return updated;
  }

  /**
   * Ban an organization (permanent)
   */
  async banOrganization(
    admin: AuthUser,
    organizationId: string,
    reason: string,
  ) {
    this.assertSuperAdmin(admin);

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    if (org.status === OrganizationStatus.banned) {
      throw new BadRequestException('Organization is already banned');
    }

    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        status: OrganizationStatus.banned,
        suspendedAt: new Date(),
        suspendedBy: admin.id,
        suspensionReason: reason,
      },
      include: { _count: { select: { members: true } } },
    });

    await this.auditService.logSecurityEvent('organization_banned', {
      actorId: admin.id,
      reason,
      severity: 'critical',
      metadata: { organizationId, organizationName: org.name },
    });

    this.logger.warn(
      `ADMIN: Organization ${organizationId} BANNED by ${admin.id}. Reason: ${reason}`,
    );

    return updated;
  }

  /**
   * Reactivate a suspended/banned organization
   */
  async reactivateOrganization(admin: AuthUser, organizationId: string) {
    this.assertSuperAdmin(admin);

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    if (org.status === OrganizationStatus.active) {
      throw new BadRequestException('Organization is already active');
    }

    const previousStatus = org.status;

    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        status: OrganizationStatus.active,
        suspendedAt: null,
        suspendedBy: null,
        suspensionReason: null,
      },
      include: { _count: { select: { members: true } } },
    });

    await this.auditService.logSecurityEvent('organization_reactivated', {
      actorId: admin.id,
      reason: `Reactivated from ${previousStatus}`,
      severity: 'medium',
      metadata: { organizationId, previousStatus },
    });

    this.logger.log(
      `ADMIN: Organization ${organizationId} reactivated by ${admin.id}`,
    );

    return updated;
  }

  /**
   * Get organization details including suspension info
   */
  async getOrganizationDetails(admin: AuthUser, organizationId: string) {
    this.assertAdmin(admin);

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        members: {
          include: {
            user: { select: { id: true, email: true, name: true, role: true } },
          },
        },
        _count: {
          select: { auditEvents: true, usage: true },
        },
      },
    });

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    return org;
  }

  // ============================================================================
  // Maintenance Mode
  // ============================================================================

  /**
   * Get system settings
   */
  async getSystemSettings(admin: AuthUser): Promise<SystemSettings> {
    this.assertAdmin(admin);

    let settings = await this.prisma.systemSettings.findUnique({
      where: { id: 'singleton' },
    });

    if (!settings) {
      settings = await this.prisma.systemSettings.create({
        data: { id: 'singleton' },
      });
    }

    return settings;
  }

  /**
   * Enable maintenance mode
   */
  async enableMaintenanceMode(
    admin: AuthUser,
    message?: string,
    endTime?: Date,
  ): Promise<SystemSettings> {
    this.assertSuperAdmin(admin);

    const settings = await this.prisma.systemSettings.upsert({
      where: { id: 'singleton' },
      update: {
        maintenanceMode: true,
        maintenanceMessage:
          message ?? 'System is under maintenance. Please try again later.',
        maintenanceEndTime: endTime,
      },
      create: {
        id: 'singleton',
        maintenanceMode: true,
        maintenanceMessage:
          message ?? 'System is under maintenance. Please try again later.',
        maintenanceEndTime: endTime,
      },
    });

    await this.auditService.logSecurityEvent('maintenance_mode_enabled', {
      actorId: admin.id,
      reason: message ?? 'Maintenance mode enabled',
      severity: 'high',
      metadata: { message, endTime },
    });

    this.logger.warn(`ADMIN: Maintenance mode ENABLED by ${admin.id}`);

    return settings;
  }

  /**
   * Disable maintenance mode
   */
  async disableMaintenanceMode(admin: AuthUser): Promise<SystemSettings> {
    this.assertSuperAdmin(admin);

    const settings = await this.prisma.systemSettings.upsert({
      where: { id: 'singleton' },
      update: {
        maintenanceMode: false,
        maintenanceMessage: null,
        maintenanceEndTime: null,
      },
      create: {
        id: 'singleton',
        maintenanceMode: false,
      },
    });

    await this.auditService.logSecurityEvent('maintenance_mode_disabled', {
      actorId: admin.id,
      reason: 'Maintenance mode disabled',
      severity: 'medium',
    });

    this.logger.log(`ADMIN: Maintenance mode DISABLED by ${admin.id}`);

    return settings;
  }

  /**
   * Update system settings
   */
  async updateSystemSettings(
    admin: AuthUser,
    updates: {
      allowNewRegistrations?: boolean;
      allowNewOrganizations?: boolean;
    },
  ): Promise<SystemSettings> {
    this.assertSuperAdmin(admin);

    const settings = await this.prisma.systemSettings.upsert({
      where: { id: 'singleton' },
      update: updates,
      create: { id: 'singleton', ...updates },
    });

    await this.auditService.logSecurityEvent('system_settings_updated', {
      actorId: admin.id,
      reason: 'System settings updated',
      severity: 'medium',
      metadata: updates,
    });

    return settings;
  }

  // ============================================================================
  // Feature Flags
  // ============================================================================

  /**
   * Get all feature flags
   */
  async getFeatureFlags(admin: AuthUser): Promise<FeatureFlag[]> {
    this.assertAdmin(admin);

    return this.prisma.featureFlag.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Create a new feature flag
   */
  async createFeatureFlag(
    admin: AuthUser,
    data: {
      key: string;
      name: string;
      description?: string;
      status?: FeatureFlagStatus;
      percentage?: number;
      enabledForPlans?: Plan[];
      enabledForOrgs?: string[];
      enabledForUsers?: string[];
    },
  ): Promise<FeatureFlag> {
    this.assertSuperAdmin(admin);

    // Validate key format
    if (!/^[a-z][a-z0-9_]*$/.test(data.key)) {
      throw new BadRequestException(
        'Key must be lowercase alphanumeric with underscores',
      );
    }

    const flag = await this.prisma.featureFlag.create({
      data: {
        key: data.key,
        name: data.name,
        description: data.description,
        status: data.status ?? FeatureFlagStatus.disabled,
        percentage: data.percentage,
        enabledForPlans: data.enabledForPlans ?? [],
        enabledForOrgs: data.enabledForOrgs ?? [],
        enabledForUsers: data.enabledForUsers ?? [],
      },
    });

    await this.auditService.logSecurityEvent('feature_flag_created', {
      actorId: admin.id,
      reason: `Feature flag ${data.key} created`,
      severity: 'medium',
      metadata: { flagId: flag.id, key: data.key },
    });

    return flag;
  }

  /**
   * Update a feature flag
   */
  async updateFeatureFlag(
    admin: AuthUser,
    flagId: string,
    updates: {
      name?: string;
      description?: string;
      status?: FeatureFlagStatus;
      percentage?: number;
      enabledForPlans?: Plan[];
      enabledForOrgs?: string[];
      enabledForUsers?: string[];
    },
  ): Promise<FeatureFlag> {
    this.assertSuperAdmin(admin);

    const flag = await this.prisma.featureFlag.findUnique({
      where: { id: flagId },
    });

    if (!flag) {
      throw new NotFoundException('Feature flag not found');
    }

    const updated = await this.prisma.featureFlag.update({
      where: { id: flagId },
      data: updates,
    });

    await this.auditService.logSecurityEvent('feature_flag_updated', {
      actorId: admin.id,
      reason: `Feature flag ${flag.key} updated`,
      severity: 'medium',
      metadata: { flagId, key: flag.key, updates },
    });

    return updated;
  }

  /**
   * Delete a feature flag
   */
  async deleteFeatureFlag(
    admin: AuthUser,
    flagId: string,
  ): Promise<{ deleted: boolean }> {
    this.assertSuperAdmin(admin);

    const flag = await this.prisma.featureFlag.findUnique({
      where: { id: flagId },
    });

    if (!flag) {
      throw new NotFoundException('Feature flag not found');
    }

    await this.prisma.featureFlag.delete({ where: { id: flagId } });

    await this.auditService.logSecurityEvent('feature_flag_deleted', {
      actorId: admin.id,
      reason: `Feature flag ${flag.key} deleted`,
      severity: 'high',
      metadata: { flagId, key: flag.key },
    });

    return { deleted: true };
  }

  /**
   * Check if a feature is enabled for a user/org
   */
  async isFeatureEnabled(
    flagKey: string,
    context: { userId?: string; orgId?: string; plan?: Plan },
  ): Promise<boolean> {
    const flag = await this.prisma.featureFlag.findUnique({
      where: { key: flagKey },
    });

    if (!flag) return false;

    // Disabled globally
    if (flag.status === FeatureFlagStatus.disabled) return false;

    // Enabled globally
    if (flag.status === FeatureFlagStatus.enabled) return true;

    // Percentage rollout
    if (flag.status === FeatureFlagStatus.percentage && flag.percentage) {
      // Use userId to get consistent results
      if (context.userId) {
        const hash = this.hashString(flagKey + context.userId);
        return hash % 100 < flag.percentage;
      }
      return Math.random() * 100 < flag.percentage;
    }

    // Check specific user targeting
    if (context.userId && flag.enabledForUsers.includes(context.userId)) {
      return true;
    }

    // Check specific org targeting
    if (context.orgId && flag.enabledForOrgs.includes(context.orgId)) {
      return true;
    }

    // Check plan targeting
    if (context.plan && flag.enabledForPlans.includes(context.plan)) {
      return true;
    }

    return false;
  }

  private hashString(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash;
    }
    return Math.abs(hash);
  }

  // ============================================================================
  // Provider Key Management
  // ============================================================================

  private readonly VALID_PROVIDERS = ['anthropic', 'openai', 'gemini'] as const;

  async getProviderKeys(user: AuthUser) {
    this.assertAdmin(user);

    const settings = await this.prisma.systemSettings.findUnique({
      where: { id: 'singleton' },
    });

    return this.VALID_PROVIDERS.map((provider) => ({
      provider,
      enabled: this.isProviderEnabled(settings, provider),
      isConfigured: this.isKeyConfigured(settings, provider),
      hasEnvKey: this.hasEnvKey(provider),
    }));
  }

  async toggleProvider(user: AuthUser, provider: string, enabled: boolean) {
    this.assertAdmin(user);

    if (!this.VALID_PROVIDERS.includes(provider as any)) {
      throw new BadRequestException(
        `Invalid provider. Must be one of: ${this.VALID_PROVIDERS.join(', ')}`,
      );
    }

    const enabledFieldMap: Record<string, string> = {
      anthropic: 'anthropicEnabled',
      openai: 'openaiEnabled',
      gemini: 'geminiEnabled',
    };

    await this.prisma.systemSettings.upsert({
      where: { id: 'singleton' },
      update: { [enabledFieldMap[provider]]: enabled },
      create: { id: 'singleton', [enabledFieldMap[provider]]: enabled },
    });

    await this.auditService.logSecurityEvent('provider_toggled', {
      actorId: user.id,
      reason: `Provider ${provider} ${enabled ? 'enabled' : 'disabled'}`,
      severity: 'medium',
      metadata: { provider, enabled },
    });

    this.logger.warn(
      `ADMIN: Provider ${provider} ${enabled ? 'enabled' : 'disabled'} by ${user.id}`,
    );

    return { provider, enabled };
  }

  async setProviderKey(user: AuthUser, provider: string, apiKey: string) {
    this.assertAdmin(user);

    if (!this.VALID_PROVIDERS.includes(provider as any)) {
      throw new BadRequestException(
        `Invalid provider. Must be one of: ${this.VALID_PROVIDERS.join(', ')}`,
      );
    }

    if (!apiKey || apiKey.trim().length < 10) {
      throw new BadRequestException('API key is too short');
    }

    const encryptedKey = this.encryption.encrypt(apiKey.trim());

    const fieldMap: Record<string, string> = {
      anthropic: 'anthropicApiKey',
      openai: 'openaiApiKey',
      gemini: 'geminiApiKey',
    };

    await this.prisma.systemSettings.upsert({
      where: { id: 'singleton' },
      update: { [fieldMap[provider]]: encryptedKey },
      create: { id: 'singleton', [fieldMap[provider]]: encryptedKey },
    });

    // Clear the cache so the key is picked up immediately
    this.providerKeyService.clearCache(provider as any);

    await this.auditService.logSecurityEvent('provider_key_updated', {
      actorId: user.id,
      reason: `API key updated for provider: ${provider}`,
      severity: 'high',
      metadata: { provider },
    });

    this.logger.warn(
      `ADMIN: Provider key for ${provider} updated by ${user.id}`,
    );

    return { provider, isConfigured: true };
  }

  async deleteProviderKey(user: AuthUser, provider: string) {
    this.assertAdmin(user);

    if (!this.VALID_PROVIDERS.includes(provider as any)) {
      throw new BadRequestException(
        `Invalid provider. Must be one of: ${this.VALID_PROVIDERS.join(', ')}`,
      );
    }

    const fieldMap: Record<string, string> = {
      anthropic: 'anthropicApiKey',
      openai: 'openaiApiKey',
      gemini: 'geminiApiKey',
    };

    await this.prisma.systemSettings.upsert({
      where: { id: 'singleton' },
      update: { [fieldMap[provider]]: null },
      create: { id: 'singleton' },
    });

    this.providerKeyService.clearCache(provider as any);

    await this.auditService.logSecurityEvent('provider_key_deleted', {
      actorId: user.id,
      reason: `API key removed for provider: ${provider}`,
      severity: 'high',
      metadata: { provider },
    });

    this.logger.warn(
      `ADMIN: Provider key for ${provider} removed by ${user.id}`,
    );

    return { provider, isConfigured: false };
  }

  async getProviderUsageSummary(
    user: AuthUser,
    days: number,
  ): Promise<ProviderUsageSummary[]> {
    this.assertAdmin(user);

    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    return this.usageService.providerSummary({ since });
  }

  /**
   * Get provider health status with warnings for admin UI
   */
  async getProviderHealthStatus(user: AuthUser): Promise<{
    providers: ProviderHealthStatus[];
    hasLegacyEnvKeys: boolean;
    migrationRequired: boolean;
  }> {
    this.assertAdmin(user);

    const providers = await this.providerKeyService.getAllProviderHealthStatus();
    const hasLegacyEnvKeys = providers.some(p => p.keySource === 'env_legacy');
    const migrationRequired = providers.some(p => p.isEnabled && p.keySource === 'env_legacy');

    return {
      providers,
      hasLegacyEnvKeys,
      migrationRequired,
    };
  }

  /**
   * Migrate environment variable keys to database
   */
  async migrateEnvKeysToDb(user: AuthUser): Promise<{
    migrated: string[];
    skipped: string[];
    errors: string[];
  }> {
    this.assertAdmin(user);

    const result = await this.providerKeyService.migrateEnvKeysToDb();

    if (result.migrated.length > 0) {
      await this.auditService.logSecurityEvent('provider_keys_migrated', {
        actorId: user.id,
        reason: `Migrated provider keys from environment to database: ${result.migrated.join(', ')}`,
        severity: 'high',
        metadata: result,
      });

      this.logger.log(
        `ADMIN: Provider keys migrated by ${user.id}: ${result.migrated.join(', ')}`,
      );
    }

    return result;
  }

  /**
   * Test an LLM provider API key by making a minimal API call
   */
  async testProviderKey(user: AuthUser, provider: string): Promise<{
    provider: string;
    success: boolean;
    message: string;
    latencyMs: number;
    testedAt: string;
  }> {
    this.assertAdmin(user);

    const validProviders = ['anthropic', 'openai', 'gemini'];
    if (!validProviders.includes(provider)) {
      throw new BadRequestException(`Invalid provider: ${provider}. Must be one of: ${validProviders.join(', ')}`);
    }

    this.logger.log(`ADMIN: Testing provider key for ${provider} by ${user.id}`);

    let result: { success: boolean; message: string; latencyMs: number };

    switch (provider) {
      case 'anthropic':
        result = await this.anthropicProvider.testConnection();
        break;
      case 'openai':
        result = await this.openaiProvider.testConnection();
        break;
      case 'gemini':
        result = await this.geminiProvider.testConnection();
        break;
      default:
        throw new BadRequestException(`Unknown provider: ${provider}`);
    }

    // Log the test result
    if (!result.success) {
      this.logger.warn(`ADMIN: Provider ${provider} test failed: ${result.message}`);
    } else {
      this.logger.log(`ADMIN: Provider ${provider} test passed in ${result.latencyMs}ms`);
    }

    return {
      provider,
      success: result.success,
      message: result.message,
      latencyMs: result.latencyMs,
      testedAt: new Date().toISOString(),
    };
  }

  private isProviderEnabled(
    settings: { anthropicEnabled?: boolean; openaiEnabled?: boolean; geminiEnabled?: boolean } | null,
    provider: string,
  ): boolean {
    if (!settings) {
      // Default: anthropic/openai enabled, gemini disabled
      return provider !== 'gemini';
    }
    switch (provider) {
      case 'anthropic':
        return settings.anthropicEnabled ?? true;
      case 'openai':
        return settings.openaiEnabled ?? true;
      case 'gemini':
        return settings.geminiEnabled ?? false;
      default:
        return false;
    }
  }

  private isKeyConfigured(
    settings: { anthropicApiKey?: string | null; openaiApiKey?: string | null; geminiApiKey?: string | null } | null,
    provider: string,
  ): boolean {
    if (!settings) return false;
    switch (provider) {
      case 'anthropic':
        return !!settings.anthropicApiKey;
      case 'openai':
        return !!settings.openaiApiKey;
      case 'gemini':
        return !!settings.geminiApiKey;
      default:
        return false;
    }
  }

  private hasEnvKey(provider: string): boolean {
    switch (provider) {
      case 'anthropic':
        return !!process.env.CLAUDE_API_KEY;
      case 'openai':
        return !!process.env.OPENAI_API_KEY;
      case 'gemini':
        return !!process.env.GEMINI_API_KEY;
      default:
        return false;
    }
  }

  // ============================================================================
  // Load Balancer Weights
  // ============================================================================

  async getLoadBalancerWeights(user: AuthUser) {
    this.assertAdmin(user);

    // Get enabled providers
    const enabledProviders: ProviderName[] = [];
    for (const p of ['anthropic', 'openai', 'gemini'] as ProviderName[]) {
      const enabled = await this.providerKeyService.isProviderEnabled(p);
      if (enabled) enabledProviders.push(p);
    }

    // Build availability from runtime stats
    const usageStats = this.rateLimitManager.getUsageStats();
    const availability: ProviderAvailability[] = usageStats.map((stat) => ({
      provider: stat.provider,
      available: stat.available,
      healthScore: stat.available
        ? Math.max(0, 1 - stat.consecutiveErrors * 0.33)
        : 0,
    }));

    const baseWeights = this.loadBalancer.getBaseWeights();
    const effectiveWeights = this.loadBalancer.getEffectiveWeights(
      enabledProviders,
      availability,
    );

    return {
      enabled: this.loadBalancer.isEnabled(),
      enabledProviders,
      baseWeights,
      effectiveWeights,
      availability,
      usageStats: usageStats.map((s) => ({
        provider: s.provider,
        available: s.available,
        consecutiveErrors: s.consecutiveErrors,
        requestsUsed: s.requestsUsed,
        tokensUsed: s.tokensUsed,
      })),
    };
  }

  async toggleLoadBalancing(user: AuthUser, enabled: boolean) {
    this.assertSuperAdmin(user);

    // Persist to DB
    await this.prisma.systemSettings.upsert({
      where: { id: 'singleton' },
      update: { loadBalancingEnabled: enabled },
      create: { id: 'singleton', loadBalancingEnabled: enabled },
    });

    // Update runtime state
    this.loadBalancer.setEnabled(enabled);

    await this.auditService.logSecurityEvent('load_balancing_toggled', {
      actorId: user.id,
      reason: `Load balancing ${enabled ? 'enabled' : 'disabled'} by ${user.email}`,
      severity: 'low',
      metadata: { enabled },
    });

    return { enabled };
  }

  async updateLoadBalancerWeights(
    user: AuthUser,
    weights: { anthropic: number; openai: number; gemini: number },
  ) {
    this.assertSuperAdmin(user);

    // Validate weights are positive integers
    const { anthropic, openai, gemini } = weights;
    if (
      !Number.isInteger(anthropic) || anthropic < 0 || anthropic > 100 ||
      !Number.isInteger(openai) || openai < 0 || openai > 100 ||
      !Number.isInteger(gemini) || gemini < 0 || gemini > 100
    ) {
      throw new BadRequestException('Weights must be integers between 0 and 100');
    }

    const total = anthropic + openai + gemini;
    if (total === 0) {
      throw new BadRequestException('At least one weight must be greater than 0');
    }

    // Persist to DB
    await this.prisma.systemSettings.upsert({
      where: { id: 'singleton' },
      update: {
        lbWeightAnthropic: anthropic,
        lbWeightOpenai: openai,
        lbWeightGemini: gemini,
      },
      create: {
        id: 'singleton',
        lbWeightAnthropic: anthropic,
        lbWeightOpenai: openai,
        lbWeightGemini: gemini,
      },
    });

    // Update runtime state
    this.loadBalancer.setWeights(anthropic, openai, gemini);

    await this.auditService.logSecurityEvent('load_balancer_weights_updated', {
      actorId: user.id,
      reason: `Weights updated to ${anthropic}/${openai}/${gemini} by ${user.email}`,
      severity: 'low',
      metadata: { anthropic, openai, gemini },
    });

    return { anthropic, openai, gemini };
  }

  /**
   * Get provider performance analytics - shows which AI performs best
   * for different types of tasks based on historical data
   */
  async getProviderPerformance(
    user: AuthUser,
    days: number = 7,
  ): Promise<{
    providers: ProviderPerformanceStats[];
    byAgent: AgentProviderStats[];
    period: { days: number; start: string; end: string };
  }> {
    if (user.role !== UserRole.admin && user.role !== UserRole.super_admin) {
      throw new ForbiddenException('Admin access required');
    }

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    // Get usage statistics grouped by provider from UsageRecord
    const providerUsage = await this.prisma.usageRecord.groupBy({
      by: ['provider'],
      where: {
        timestamp: { gte: startDate },
        provider: { not: null },
        type: 'token',
      },
      _count: { id: true },
      _sum: { quantity: true },
    });

    const providers: ProviderPerformanceStats[] = providerUsage.map((pu) => ({
      provider: pu.provider!,
      totalRequests: pu._count.id,
      successfulRequests: pu._count.id,
      failedRequests: 0,
      successRate: 100,
      fallbackCount: 0,
      fallbackRate: 0,
      totalInputTokens: 0,
      totalOutputTokens: 0,
      totalTokens: pu._sum.quantity || 0,
      avgLatencyMs: 0,
      avgDurationMs: 0,
    }));

    return {
      providers,
      byAgent: [],
      period: {
        days,
        start: startDate.toISOString(),
        end: new Date().toISOString(),
      },
    };
  }

  async createTradingBrokerProfile(
    user: AuthUser,
    input: {
      organizationId: string;
      name: string;
      description?: string;
      isDefault?: boolean;
      profile: Record<string, unknown>;
    },
  ) {
    this.assertAdmin(user);
    this.profileSchemaValidator.validateTradingProfilePayload(input.profile);

    if (input.isDefault) {
      await this.prisma.tradingBrokerProfile.updateMany({
        where: { organizationId: input.organizationId, isDefault: true },
        data: { isDefault: false },
      });
    }

    const created = await this.prisma.tradingBrokerProfile.create({
      data: {
        organizationId: input.organizationId,
        name: input.name,
        description: input.description,
        isDefault: input.isDefault ?? false,
        profile: input.profile as Prisma.InputJsonValue,
        createdById: user.id,
        currentVersion: 1,
      },
    });

    await this.prisma.tradingBrokerProfileVersion.create({
      data: {
        profileId: created.id,
        version: created.currentVersion,
        snapshot: this.buildTradingProfileSnapshot(created),
        action: 'created',
        note: 'Initial profile version',
        createdById: user.id,
      },
    });

    await this.auditService.logEvent({
      organizationId: input.organizationId,
      action: 'admin.trading_profile.created',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'trading_broker_profile',
      resourceId: created.id,
      metadata: {
        name: created.name,
        isDefault: created.isDefault,
      },
    });

    return created;
  }

  async listTradingBrokerProfiles(user: AuthUser, organizationId: string) {
    this.assertAdmin(user);
    return this.prisma.tradingBrokerProfile.findMany({
      where: { organizationId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async createSportsBookmakerProfile(
    user: AuthUser,
    input: {
      organizationId: string;
      name: string;
      description?: string;
      isDefault?: boolean;
      profile: Record<string, unknown>;
    },
  ) {
    this.assertAdmin(user);
    this.profileSchemaValidator.validateSportsProfilePayload(input.profile);

    if (input.isDefault) {
      await this.prisma.sportsBookmakerProfile.updateMany({
        where: { organizationId: input.organizationId, isDefault: true },
        data: { isDefault: false },
      });
    }

    const created = await this.prisma.sportsBookmakerProfile.create({
      data: {
        organizationId: input.organizationId,
        name: input.name,
        description: input.description,
        isDefault: input.isDefault ?? false,
        profile: input.profile as Prisma.InputJsonValue,
        createdById: user.id,
        currentVersion: 1,
      },
    });

    await this.prisma.sportsBookmakerProfileVersion.create({
      data: {
        profileId: created.id,
        version: created.currentVersion,
        snapshot: this.buildSportsProfileSnapshot(created),
        action: 'created',
        note: 'Initial profile version',
        createdById: user.id,
      },
    });

    await this.auditService.logEvent({
      organizationId: input.organizationId,
      action: 'admin.sports_profile.created',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'sports_bookmaker_profile',
      resourceId: created.id,
      metadata: {
        name: created.name,
        isDefault: created.isDefault,
      },
    });

    return created;
  }

  async listSportsBookmakerProfiles(user: AuthUser, organizationId: string) {
    this.assertAdmin(user);
    return this.prisma.sportsBookmakerProfile.findMany({
      where: { organizationId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async updateTradingBrokerProfile(
    user: AuthUser,
    profileId: string,
    input: {
      name?: string;
      description?: string;
      isDefault?: boolean;
      isActive?: boolean;
      profile?: Record<string, unknown>;
    },
  ) {
    this.assertAdmin(user);
    if (input.profile) {
      this.profileSchemaValidator.validateTradingProfilePayload(input.profile);
    }

    const existing = await this.prisma.tradingBrokerProfile.findUnique({
      where: { id: profileId },
    });
    if (!existing) {
      throw new NotFoundException('Trading broker profile not found');
    }

    if (input.isDefault) {
      await this.prisma.tradingBrokerProfile.updateMany({
        where: {
          organizationId: existing.organizationId,
          isDefault: true,
          NOT: { id: profileId },
        },
        data: { isDefault: false },
      });
    }

    const updated = await this.prisma.tradingBrokerProfile.update({
      where: { id: profileId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.profile !== undefined
          ? { profile: input.profile as Prisma.InputJsonValue }
          : {}),
        currentVersion: { increment: 1 },
      },
    });

    await this.prisma.tradingBrokerProfileVersion.create({
      data: {
        profileId: updated.id,
        version: updated.currentVersion,
        snapshot: this.buildTradingProfileSnapshot(updated),
        action: 'updated',
        note: 'Profile updated',
        createdById: user.id,
      },
    });

    await this.auditService.logEvent({
      organizationId: existing.organizationId,
      action: 'admin.trading_profile.updated',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'trading_broker_profile',
      resourceId: updated.id,
      metadata: {
        isDefault: updated.isDefault,
        isActive: updated.isActive,
      },
    });

    return updated;
  }

  async toggleTradingBrokerProfile(
    user: AuthUser,
    profileId: string,
    active: boolean,
  ) {
    this.assertAdmin(user);
    const existing = await this.prisma.tradingBrokerProfile.findUnique({
      where: { id: profileId },
    });
    if (!existing) {
      throw new NotFoundException('Trading broker profile not found');
    }

    const updated = await this.prisma.tradingBrokerProfile.update({
      where: { id: profileId },
      data: { isActive: active },
    });

    await this.auditService.logEvent({
      organizationId: existing.organizationId,
      action: 'admin.trading_profile.toggled',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'trading_broker_profile',
      resourceId: updated.id,
      metadata: { isActive: updated.isActive },
    });

    return updated;
  }

  async deleteTradingBrokerProfile(user: AuthUser, profileId: string) {
    this.assertAdmin(user);
    const existing = await this.prisma.tradingBrokerProfile.findUnique({
      where: { id: profileId },
    });
    if (!existing) {
      throw new NotFoundException('Trading broker profile not found');
    }

    await this.prisma.tradingBrokerProfile.delete({
      where: { id: profileId },
    });

    await this.auditService.logEvent({
      organizationId: existing.organizationId,
      action: 'admin.trading_profile.deleted',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'trading_broker_profile',
      resourceId: profileId,
      metadata: { name: existing.name },
    });

    return { deleted: true };
  }

  async updateSportsBookmakerProfile(
    user: AuthUser,
    profileId: string,
    input: {
      name?: string;
      description?: string;
      isDefault?: boolean;
      isActive?: boolean;
      profile?: Record<string, unknown>;
    },
  ) {
    this.assertAdmin(user);
    if (input.profile) {
      this.profileSchemaValidator.validateSportsProfilePayload(input.profile);
    }

    const existing = await this.prisma.sportsBookmakerProfile.findUnique({
      where: { id: profileId },
    });
    if (!existing) {
      throw new NotFoundException('Sports bookmaker profile not found');
    }

    if (input.isDefault) {
      await this.prisma.sportsBookmakerProfile.updateMany({
        where: {
          organizationId: existing.organizationId,
          isDefault: true,
          NOT: { id: profileId },
        },
        data: { isDefault: false },
      });
    }

    const updated = await this.prisma.sportsBookmakerProfile.update({
      where: { id: profileId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.profile !== undefined
          ? { profile: input.profile as Prisma.InputJsonValue }
          : {}),
        currentVersion: { increment: 1 },
      },
    });

    await this.prisma.sportsBookmakerProfileVersion.create({
      data: {
        profileId: updated.id,
        version: updated.currentVersion,
        snapshot: this.buildSportsProfileSnapshot(updated),
        action: 'updated',
        note: 'Profile updated',
        createdById: user.id,
      },
    });

    await this.auditService.logEvent({
      organizationId: existing.organizationId,
      action: 'admin.sports_profile.updated',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'sports_bookmaker_profile',
      resourceId: updated.id,
      metadata: {
        isDefault: updated.isDefault,
        isActive: updated.isActive,
      },
    });

    return updated;
  }

  async toggleSportsBookmakerProfile(
    user: AuthUser,
    profileId: string,
    active: boolean,
  ) {
    this.assertAdmin(user);
    const existing = await this.prisma.sportsBookmakerProfile.findUnique({
      where: { id: profileId },
    });
    if (!existing) {
      throw new NotFoundException('Sports bookmaker profile not found');
    }

    const updated = await this.prisma.sportsBookmakerProfile.update({
      where: { id: profileId },
      data: { isActive: active },
    });

    await this.auditService.logEvent({
      organizationId: existing.organizationId,
      action: 'admin.sports_profile.toggled',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'sports_bookmaker_profile',
      resourceId: updated.id,
      metadata: { isActive: updated.isActive },
    });

    return updated;
  }

  async deleteSportsBookmakerProfile(user: AuthUser, profileId: string) {
    this.assertAdmin(user);
    const existing = await this.prisma.sportsBookmakerProfile.findUnique({
      where: { id: profileId },
    });
    if (!existing) {
      throw new NotFoundException('Sports bookmaker profile not found');
    }

    await this.prisma.sportsBookmakerProfile.delete({
      where: { id: profileId },
    });

    await this.auditService.logEvent({
      organizationId: existing.organizationId,
      action: 'admin.sports_profile.deleted',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'sports_bookmaker_profile',
      resourceId: profileId,
      metadata: { name: existing.name },
    });

    return { deleted: true };
  }

  async listTradingBrokerProfileVersions(user: AuthUser, profileId: string) {
    this.assertAdmin(user);
    const profile = await this.prisma.tradingBrokerProfile.findUnique({
      where: { id: profileId },
      select: { id: true },
    });
    if (!profile) {
      throw new NotFoundException('Trading broker profile not found');
    }
    return this.prisma.tradingBrokerProfileVersion.findMany({
      where: { profileId },
      orderBy: { version: 'desc' },
    });
  }

  async rollbackTradingBrokerProfileVersion(
    user: AuthUser,
    profileId: string,
    version: number,
  ) {
    this.assertAdmin(user);
    const profile = await this.prisma.tradingBrokerProfile.findUnique({
      where: { id: profileId },
    });
    if (!profile) {
      throw new NotFoundException('Trading broker profile not found');
    }

    const versionRow = await this.prisma.tradingBrokerProfileVersion.findUnique({
      where: { profileId_version: { profileId, version } },
    });
    if (!versionRow) {
      throw new NotFoundException('Trading broker profile version not found');
    }

    const snapshot = versionRow.snapshot as Record<string, unknown>;
    const nextVersion = profile.currentVersion + 1;

    const updated = await this.prisma.tradingBrokerProfile.update({
      where: { id: profileId },
      data: {
        name: String(snapshot.name || profile.name),
        description:
          snapshot.description === null
            ? null
            : snapshot.description
              ? String(snapshot.description)
              : null,
        isDefault: Boolean(snapshot.isDefault),
        isActive: Boolean(snapshot.isActive),
        profile: (snapshot.profile || profile.profile) as Prisma.InputJsonValue,
        currentVersion: nextVersion,
      },
    });

    await this.prisma.tradingBrokerProfileVersion.create({
      data: {
        profileId: updated.id,
        version: updated.currentVersion,
        snapshot: this.buildTradingProfileSnapshot(updated),
        action: 'rollback',
        note: `Rolled back to version ${version}`,
        createdById: user.id,
      },
    });

    return updated;
  }

  async listSportsBookmakerProfileVersions(user: AuthUser, profileId: string) {
    this.assertAdmin(user);
    const profile = await this.prisma.sportsBookmakerProfile.findUnique({
      where: { id: profileId },
      select: { id: true },
    });
    if (!profile) {
      throw new NotFoundException('Sports bookmaker profile not found');
    }
    return this.prisma.sportsBookmakerProfileVersion.findMany({
      where: { profileId },
      orderBy: { version: 'desc' },
    });
  }

  async rollbackSportsBookmakerProfileVersion(
    user: AuthUser,
    profileId: string,
    version: number,
  ) {
    this.assertAdmin(user);
    const profile = await this.prisma.sportsBookmakerProfile.findUnique({
      where: { id: profileId },
    });
    if (!profile) {
      throw new NotFoundException('Sports bookmaker profile not found');
    }

    const versionRow =
      await this.prisma.sportsBookmakerProfileVersion.findUnique({
        where: { profileId_version: { profileId, version } },
      });
    if (!versionRow) {
      throw new NotFoundException('Sports bookmaker profile version not found');
    }

    const snapshot = versionRow.snapshot as Record<string, unknown>;
    const nextVersion = profile.currentVersion + 1;

    const updated = await this.prisma.sportsBookmakerProfile.update({
      where: { id: profileId },
      data: {
        name: String(snapshot.name || profile.name),
        description:
          snapshot.description === null
            ? null
            : snapshot.description
              ? String(snapshot.description)
              : null,
        isDefault: Boolean(snapshot.isDefault),
        isActive: Boolean(snapshot.isActive),
        profile: (snapshot.profile || profile.profile) as Prisma.InputJsonValue,
        currentVersion: nextVersion,
      },
    });

    await this.prisma.sportsBookmakerProfileVersion.create({
      data: {
        profileId: updated.id,
        version: updated.currentVersion,
        snapshot: this.buildSportsProfileSnapshot(updated),
        action: 'rollback',
        note: `Rolled back to version ${version}`,
        createdById: user.id,
      },
    });

    return updated;
  }

  private buildTradingProfileSnapshot(profile: {
    name: string;
    description: string | null;
    isDefault: boolean;
    isActive: boolean;
    profile: unknown;
  }): Prisma.InputJsonValue {
    return {
      name: profile.name,
      description: profile.description,
      isDefault: profile.isDefault,
      isActive: profile.isActive,
      profile: profile.profile as Prisma.InputJsonValue,
    } as Prisma.InputJsonValue;
  }

  private buildSportsProfileSnapshot(profile: {
    name: string;
    description: string | null;
    isDefault: boolean;
    isActive: boolean;
    profile: unknown;
  }): Prisma.InputJsonValue {
    return {
      name: profile.name,
      description: profile.description,
      isDefault: profile.isDefault,
      isActive: profile.isActive,
      profile: profile.profile as Prisma.InputJsonValue,
    } as Prisma.InputJsonValue;
  }
}

// Types for provider performance analytics
export interface ProviderPerformanceStats {
  provider: string;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  successRate: number;
  fallbackCount: number;
  fallbackRate: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  avgLatencyMs: number;
  avgDurationMs: number;
}

export interface AgentProviderStats {
  agentName: string;
  provider: string;
  requestCount: number;
  avgLatencyMs: number;
  avgDurationMs: number;
  totalTokens: number;
}
