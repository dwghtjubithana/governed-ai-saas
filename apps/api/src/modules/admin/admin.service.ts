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
  ProjectStatus,
  WorkflowPhase,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { EncryptionService } from '../../common/encryption.service';
import { UsageService, ProviderUsageSummary } from '../usage/usage.service';
import { ProviderKeyService } from '../agents/provider-key.service';
import {
  AgentRegistryService,
  AgentDefinition,
  AgentConfidenceInfo,
} from '../agents/agent-registry.service';
import { LoadBalancerService, ProviderAvailability } from '../agents/load-balancer.service';
import { RateLimitManagerService, ProviderName } from '../agents/rate-limit-manager.service';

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
  projects: {
    total: number;
    active: number;
    byStatus: Record<string, number>;
  };
  workflows: {
    total: number;
    byPhase: Record<string, number>;
    avgTokensUsed: number;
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
      totalProjects,
      activeProjects,
      projectsByStatus,
      totalWorkflows,
      workflowsByPhase,
      avgTokens,
      securityEvents24h,
      failedLogins24h,
      injectionAttempts24h,
    ] = await Promise.all([
      // Users stats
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

      // Organizations stats
      this.prisma.organization.count(),
      this.prisma.organization.groupBy({
        by: ['plan'],
        _count: true,
      }),

      // Projects stats
      this.prisma.project.count(),
      this.prisma.project.count({ where: { status: 'active' } }),
      this.prisma.project.groupBy({
        by: ['status'],
        _count: true,
      }),

      // Workflows stats
      this.prisma.workflow.count(),
      this.prisma.workflow.groupBy({
        by: ['currentPhase'],
        _count: true,
      }),
      this.prisma.workflow.aggregate({
        _avg: { tokensUsed: true },
      }),

      // Security stats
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
      projects: {
        total: totalProjects,
        active: activeProjects,
        byStatus: projectsByStatus.reduce(
          (acc, item) => ({ ...acc, [item.status]: item._count }),
          {},
        ),
      },
      workflows: {
        total: totalWorkflows,
        byPhase: workflowsByPhase.reduce(
          (acc, item) => ({ ...acc, [item.currentPhase]: item._count }),
          {},
        ),
        avgTokensUsed: avgTokens._avg.tokensUsed ?? 0,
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
              createdProjects: true,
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
            createdProjects: true,
            createdTurns: true,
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
      'workflow:failed',
      'turn:failed',
      'turn:timeout',
      'validation:failed',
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
              projects: true,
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
   * Get real-time system health metrics
   */
  async getSystemHealth(user: AuthUser) {
    this.assertAdmin(user);

    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [
      activeWorkflows,
      queuedTurns,
      executingTurns,
      failedTurnsLastHour,
      eventsLastHour,
      securityEventsLastDay,
    ] = await Promise.all([
      this.prisma.workflow.count({
        where: {
          completedAt: null,
          failedAt: null,
        },
      }),
      this.prisma.turn.count({ where: { status: 'queued' } }),
      this.prisma.turn.count({ where: { status: 'executing' } }),
      this.prisma.turn.count({
        where: {
          status: 'failed',
          createdAt: { gte: oneHourAgo },
        },
      }),
      this.prisma.auditEvent.count({
        where: { timestamp: { gte: oneHourAgo } },
      }),
      this.prisma.auditEvent.count({
        where: {
          action: { startsWith: 'security:' },
          timestamp: { gte: oneDayAgo },
        },
      }),
    ]);

    return {
      status: failedTurnsLastHour > 10 ? 'degraded' : 'healthy',
      timestamp: now.toISOString(),
      metrics: {
        activeWorkflows,
        queuedTurns,
        executingTurns,
        failedTurnsLastHour,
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

    // Get turn stats for each agent
    const agentStats = await Promise.all(
      agents.map(async (agent) => {
        const [turnStats, turnMetrics, tokenUsage] = await Promise.all([
          this.prisma.turn.groupBy({
            by: ['status'],
            where: { agentName: agent.name },
            _count: true,
          }),
          this.prisma.turn.aggregate({
            where: { agentName: agent.name },
            _avg: { durationMs: true },
            _count: true,
          }),
          // Get token usage from UsageRecord linked to turns by this agent
          this.prisma.usageRecord.aggregate({
            where: {
              turn: { agentName: agent.name },
              type: 'token',
            },
            _sum: { quantity: true },
          }),
        ]);

        const statusCounts = turnStats.reduce(
          (acc, item) => ({ ...acc, [item.status]: item._count }),
          {} as Record<string, number>,
        );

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
          totalTurns: turnMetrics._count ?? 0,
          successfulTurns: statusCounts['completed'] ?? 0,
          failedTurns: statusCounts['failed'] ?? 0,
          avgResponseTimeMs: Math.round(turnMetrics._avg?.durationMs ?? 0),
          totalTokensUsed: tokenUsage._sum?.quantity ?? 0,
          confidenceStats,
        };
      }),
    );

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

    const [turnStats, turnMetrics, tokenUsage, recentTurns] = await Promise.all(
      [
        this.prisma.turn.groupBy({
          by: ['status'],
          where: { agentName: agent.name },
          _count: true,
        }),
        this.prisma.turn.aggregate({
          where: { agentName: agent.name },
          _avg: { durationMs: true },
          _count: true,
        }),
        this.prisma.usageRecord.aggregate({
          where: {
            turn: { agentName: agent.name },
            type: 'token',
          },
          _sum: { quantity: true },
        }),
        this.prisma.turn.findMany({
          where: { agentName: agent.name },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            status: true,
            durationMs: true,
            createdAt: true,
            project: {
              select: { id: true, name: true },
            },
          },
        }),
      ],
    );

    const statusCounts = turnStats.reduce(
      (acc, item) => ({ ...acc, [item.status]: item._count }),
      {} as Record<string, number>,
    );

    return {
      name: agent.name,
      role: agent.role,
      description: agent.description,
      provider: agent.provider,
      model: agent.model,
      temperature: agent.temperature,
      totalTurns: turnMetrics._count ?? 0,
      successfulTurns: statusCounts['completed'] ?? 0,
      failedTurns: statusCounts['failed'] ?? 0,
      avgResponseTimeMs: Math.round(turnMetrics._avg?.durationMs ?? 0),
      totalTokensUsed: tokenUsage._sum?.quantity ?? 0,
      confidenceStats,
      recentTurns,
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
   * Get agent performance summary across all agents
   */
  async getAgentPerformanceSummary(user: AuthUser) {
    this.assertAdmin(user);

    const [totalTurns, turnsByStatus, turnsByAgent, avgDuration, totalTokens] =
      await Promise.all([
        this.prisma.turn.count(),
        this.prisma.turn.groupBy({
          by: ['status'],
          _count: true,
        }),
        this.prisma.turn.groupBy({
          by: ['agentName'],
          _count: true,
        }),
        this.prisma.turn.aggregate({
          _avg: { durationMs: true },
        }),
        this.prisma.usageRecord.aggregate({
          where: { type: 'token' },
          _sum: { quantity: true },
          _avg: { quantity: true },
        }),
      ]);

    const statusSummary = turnsByStatus.reduce(
      (acc, item) => ({ ...acc, [item.status]: item._count }),
      {} as Record<string, number>,
    );

    const agentSummary = turnsByAgent.map((item) => ({
      agentName: item.agentName,
      turnCount: item._count,
    }));

    return {
      totalTurns,
      statusSummary,
      agentSummary,
      averages: {
        durationMs: Math.round(avgDuration._avg?.durationMs ?? 0),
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
      include: { _count: { select: { members: true, projects: true } } },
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
      include: { _count: { select: { members: true, projects: true } } },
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
      include: { _count: { select: { members: true, projects: true } } },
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
          select: { projects: true, auditEvents: true, usage: true },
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
  // Project & Workflow Administration
  // ============================================================================

  /**
   * List all projects across the system with pagination and filtering
   */
  async listProjects(
    admin: AuthUser,
    options: {
      page?: number;
      limit?: number;
      search?: string;
      status?: string;
      organizationId?: string;
    },
  ) {
    this.assertAdmin(admin);

    const page = options.page ?? 1;
    const limit = Math.min(options.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const where: Prisma.ProjectWhereInput = {
      ...(options.search && {
        OR: [
          { name: { contains: options.search, mode: 'insensitive' } },
          { intent: { contains: options.search, mode: 'insensitive' } },
        ],
      }),
      ...(options.status && { status: options.status as ProjectStatus }),
      ...(options.organizationId && { organizationId: options.organizationId }),
    };

    const [projects, total] = await Promise.all([
      this.prisma.project.findMany({
        where,
        include: {
          organization: {
            select: { id: true, name: true, slug: true },
          },
          createdBy: {
            select: { id: true, name: true, email: true },
          },
          workflow: {
            select: { type: true },
          },
          _count: {
            select: { turns: true, artifacts: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.project.count({ where }),
    ]);

    // Transform to include workflow count and project type
    const transformedProjects = projects.map((p) => ({
      ...p,
      projectType: p.workflow?.type ?? null,
      _count: {
        ...p._count,
        workflows: p.workflow ? 1 : 0,
      },
    }));

    return {
      projects: transformedProjects,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get detailed project information
   */
  async getProjectDetails(admin: AuthUser, projectId: string) {
    this.assertAdmin(admin);

    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: {
        organization: {
          select: { id: true, name: true, slug: true, plan: true },
        },
        createdBy: {
          select: { id: true, name: true, email: true },
        },
        workflow: {
          select: {
            id: true,
            type: true,
            currentPhase: true,
            tokensUsed: true,
            tokenBudget: true,
            startedAt: true,
            completedAt: true,
            failedAt: true,
          },
        },
        artifacts: {
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: {
            id: true,
            path: true,
            storageType: true,
            createdAt: true,
          },
        },
        _count: {
          select: { turns: true, artifacts: true },
        },
      },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    // Get token usage summary
    const tokenUsage = await this.prisma.usageRecord.aggregate({
      where: { projectId, type: 'token' },
      _sum: { quantity: true },
    });

    // Get checkpoint count if workflow exists
    let checkpointCount = 0;
    if (project.workflow) {
      checkpointCount = await this.prisma.checkpoint.count({
        where: { workflowId: project.workflow.id },
      });
    }

    // Transform to expected format
    const workflows = project.workflow ? [project.workflow] : [];

    return {
      ...project,
      projectType: project.workflow?.type ?? null,
      workflows,
      _count: {
        ...project._count,
        workflows: workflows.length,
        checkpoints: checkpointCount,
      },
      totalTokensUsed: tokenUsage._sum?.quantity ?? 0,
    };
  }

  /**
   * Archive a project (sets status to archived)
   */
  async archiveProject(admin: AuthUser, projectId: string, reason?: string) {
    this.assertAdmin(admin);

    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    if (project.status === 'archived') {
      throw new BadRequestException('Project is already archived');
    }

    const updated = await this.prisma.project.update({
      where: { id: projectId },
      data: { status: 'archived' },
    });

    await this.auditService.logSecurityEvent('project_archived', {
      actorId: admin.id,
      reason: reason ?? 'Project archived by admin',
      severity: 'medium',
      metadata: { projectId, projectName: project.name },
    });

    this.logger.log(`ADMIN: Project ${projectId} archived by ${admin.id}`);

    return updated;
  }

  /**
   * Restore an archived project
   */
  async restoreProject(admin: AuthUser, projectId: string) {
    this.assertAdmin(admin);

    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    if (project.status !== 'archived') {
      throw new BadRequestException('Project is not archived');
    }

    const updated = await this.prisma.project.update({
      where: { id: projectId },
      data: { status: 'active' },
    });

    await this.auditService.logSecurityEvent('project_restored', {
      actorId: admin.id,
      reason: 'Project restored by admin',
      severity: 'low',
      metadata: { projectId, projectName: project.name },
    });

    this.logger.log(`ADMIN: Project ${projectId} restored by ${admin.id}`);

    return updated;
  }

  /**
   * List all workflows across the system
   */
  async listWorkflows(
    admin: AuthUser,
    options: {
      page?: number;
      limit?: number;
      status?: 'active' | 'completed' | 'failed';
      phase?: string;
      projectId?: string;
    },
  ) {
    this.assertAdmin(admin);

    const page = options.page ?? 1;
    const limit = Math.min(options.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const where: Prisma.WorkflowWhereInput = {
      ...(options.projectId && { projectId: options.projectId }),
      ...(options.phase && { currentPhase: options.phase as WorkflowPhase }),
      ...(options.status === 'active' && { completedAt: null, failedAt: null }),
      ...(options.status === 'completed' && { completedAt: { not: null } }),
      ...(options.status === 'failed' && { failedAt: { not: null } }),
    };

    const [workflows, total] = await Promise.all([
      this.prisma.workflow.findMany({
        where,
        include: {
          project: {
            select: {
              id: true,
              name: true,
              organization: { select: { id: true, name: true } },
              _count: { select: { turns: true } },
            },
          },
        },
        orderBy: { startedAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.workflow.count({ where }),
    ]);

    // Transform to include turn count
    const transformedWorkflows = workflows.map((w) => ({
      ...w,
      createdAt: w.startedAt, // Alias for frontend compatibility
      _count: {
        turns: w.project._count.turns,
      },
    }));

    return {
      workflows: transformedWorkflows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get detailed workflow information
   */
  async getWorkflowDetails(admin: AuthUser, workflowId: string) {
    this.assertAdmin(admin);

    const workflow = await this.prisma.workflow.findUnique({
      where: { id: workflowId },
      include: {
        project: {
          select: {
            id: true,
            name: true,
            intent: true,
            organization: { select: { id: true, name: true, slug: true } },
            createdBy: { select: { id: true, name: true, email: true } },
            turns: {
              orderBy: { createdAt: 'desc' },
              take: 50,
              select: {
                id: true,
                agentName: true,
                status: true,
                durationMs: true,
                createdAt: true,
              },
            },
          },
        },
      },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    // Transform to include turns at workflow level and createdAt alias
    return {
      ...workflow,
      createdAt: workflow.startedAt,
      turns: workflow.project.turns,
    };
  }

  /**
   * Force-cancel a workflow (admin override)
   */
  async cancelWorkflow(admin: AuthUser, workflowId: string, reason?: string) {
    this.assertAdmin(admin);

    const workflow = await this.prisma.workflow.findUnique({
      where: { id: workflowId },
      include: { project: { select: { name: true } } },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    if (workflow.completedAt || workflow.failedAt) {
      throw new BadRequestException('Workflow is already completed or failed');
    }

    const updated = await this.prisma.workflow.update({
      where: { id: workflowId },
      data: {
        failedAt: new Date(),
        reflection: {
          ...((workflow.reflection as object) ?? {}),
          adminCancelled: true,
          adminCancelledBy: admin.id,
          adminCancelReason: reason ?? 'Cancelled by administrator',
        },
      },
    });

    // Cancel any queued turns for this workflow's project
    await this.prisma.turn.updateMany({
      where: {
        projectId: workflow.projectId,
        status: { in: ['queued', 'executing'] },
      },
      data: {
        status: 'failed',
      },
    });

    await this.auditService.logSecurityEvent('workflow_admin_cancelled', {
      actorId: admin.id,
      reason: reason ?? 'Workflow cancelled by admin',
      severity: 'medium',
      metadata: {
        workflowId,
        projectId: workflow.projectId,
        projectName: workflow.project.name,
      },
    });

    this.logger.warn(`ADMIN: Workflow ${workflowId} cancelled by ${admin.id}`);

    return updated;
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
    this.assertSuperAdmin(user);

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
    this.assertSuperAdmin(user);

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
    this.assertSuperAdmin(user);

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
}
