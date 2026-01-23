import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ActorType, GroundingStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ProjectsService } from '../projects/projects.service';
import { NotificationsService } from '../notifications/notifications.service';
import { GroundingAnalyzerService } from './grounding-analyzer.service';

type AuthUser = { id: string; email: string; name: string };

type TurnManifest = {
  output?: string;
  artifacts?: Array<{ id: string; path: string }>;
};

@Injectable()
export class ValidationService {
  private readonly logger = new Logger(ValidationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly projectsService: ProjectsService,
    private readonly notificationsService: NotificationsService,
    private readonly groundingAnalyzer: GroundingAnalyzerService,
  ) {}

  async evaluateConvergence(user: AuthUser, projectId: string, turnId: string) {
    const project = await this.projectsService.get(user, projectId);

    const turn = await this.prisma.turn.findFirst({
      where: { id: turnId, projectId },
    });

    if (!turn) {
      throw new NotFoundException('Turn not found');
    }

    // Get artifacts for this turn
    const artifactVersions = await this.prisma.artifactVersion.findMany({
      where: { turnId },
      include: { artifact: true },
    });

    // Extract agent output from turn manifest
    const manifest = turn.manifest as TurnManifest | null;
    const agentOutput = manifest?.output || '';

    // Build artifact content array (we don't have content stored in DB,
    // so we use the path and metadata for now)
    const artifacts = artifactVersions.map((av) => ({
      path: av.artifact.path,
      content: `Artifact: ${av.artifact.path}\nVersion: ${av.version}\nSize: ${av.sizeBytes} bytes\nChecksum: ${av.checksum}`,
    }));

    this.logger.log(
      `Evaluating grounding for turn ${turnId}: ${artifacts.length} artifacts, ${agentOutput.length} chars output`,
    );

    // Run grounding analysis
    const analysis = await this.groundingAnalyzer.analyzeGrounding(
      turn.objective,
      agentOutput,
      artifacts,
    );

    const status =
      analysis.overallStatus === 'pass'
        ? GroundingStatus.pass
        : GroundingStatus.fail;

    const report = {
      turnId,
      objective: turn.objective,
      agentName: turn.agentName,
      overallScore: analysis.overallScore,
      overallStatus: analysis.overallStatus,
      claims: analysis.claims,
      summary: analysis.summary,
      artifactsAnalyzed: analysis.artifactsAnalyzed,
      tokensUsed: analysis.tokensUsed,
      latencyMs: analysis.latencyMs,
      usedLlm: analysis.usedLlm,
    };

    const validation = await this.prisma.groundingValidation.create({
      data: {
        projectId,
        turnId,
        status,
        report: report as Prisma.InputJsonValue,
      },
    });

    await this.auditService.logEvent({
      organizationId: project.organizationId,
      projectId,
      action: 'convergence:evaluated',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'grounding_validation',
      resourceId: validation.id,
      metadata: {
        status,
        turnId,
        overallScore: analysis.overallScore,
        claimsCount: analysis.claims.length,
        usedLlm: analysis.usedLlm,
      },
    });

    this.notificationsService.emitConvergenceReport({
      turnId,
      projectId,
      status,
      reportId: validation.id,
      updatedAt: validation.createdAt.toISOString(),
    });

    this.logger.log(
      `Grounding validation ${validation.id}: ${status} (score: ${analysis.overallScore})`,
    );

    return validation;
  }

  async getLatestForTurn(user: AuthUser, turnId: string) {
    const validation = await this.prisma.groundingValidation.findFirst({
      where: {
        turnId,
        project: { organization: { members: { some: { userId: user.id } } } },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!validation) {
      throw new NotFoundException('Grounding validation not found');
    }

    return validation;
  }

  async listForProject(user: AuthUser, projectId: string) {
    await this.projectsService.get(user, projectId);

    return this.prisma.groundingValidation.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }
}
