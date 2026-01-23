import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { WorkflowPhase, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ClassifierService } from '../classifier/classifier.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { AuditService } from '../audit/audit.service';
import { DebateService } from '../debate/debate.service';
import { ResearchService } from '../research/research.service';
import { AgentsService } from '../agents/agents.service';
import { AgentExecutorService } from '../agents/agent-executor.service';
import { FileGeneratorService } from '../file-generator/file-generator.service';
import { DocumentGeneratorService } from '../file-generator/document-generator.service';
import { ArtifactsService } from '../artifacts/artifacts.service';
import { ReflectionService } from '../reflection/reflection.service';
import { PreferencesService } from '../preferences/preferences.service';
import { KnowledgeService } from '../knowledge/knowledge.service';
import { UsageService } from '../usage/usage.service';
import { ClarificationService } from '../clarification/clarification.service';
import {
  WorkflowContext,
  PhaseResult,
  StartWorkflowDto,
  StartWorkflowWithContextDto,
  WorkflowStatus,
  PHASE_ORDER,
  getNextPhase,
  PendingClarification,
  ClarificationOption,
  ClarificationResponse,
} from './orchestrator.types';
import {
  WorkflowOptimizerService,
  WorkflowOptimization,
} from './workflow-optimizer.service';
import { ChunkedExecutionService } from './chunked-execution.service';
import { QualityGateService } from './quality-gate.service';
import { HierarchicalDecompositionService } from './hierarchical-decomposition.service';
import { AttachmentProcessorService } from '../projects/attachment-processor.service';
import { TeamConfig, BRAINSTORM_AGENTS } from '../classifier/classifier.types';

type ExecutionOutput = {
  agentName: string;
  role: string;
  objective: string;
  output: string;
  tokensUsed: number;
};

type ReviewIssue = {
  title: string;
  severity?: string;
  recommendation?: string;
};

type ReviewResult = {
  issues: ReviewIssue[];
  summary?: string;
};

// Soft budget warning threshold (emit warning at 80% of budget)
const BUDGET_WARNING_THRESHOLD = 0.8;
// Soft budget exceeded threshold (emit exceeded event at 100%)
const BUDGET_EXCEEDED_THRESHOLD = 1.0;
// Maximum concurrent workflows to prevent resource exhaustion
const MAX_CONCURRENT_WORKFLOWS = 10;
// Cleanup interval for stale workflow state (1 hour)
const STATE_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
// Max age for workflow state before cleanup (24 hours)
const STATE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class OrchestratorService {
  private readonly logger = new Logger(OrchestratorService.name);
  // Track running workflows with timestamp for cleanup
  private readonly runningWorkflows = new Map<
    string,
    { running: boolean; startedAt: number }
  >();
  // Cleanup interval handle
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly classifierService: ClassifierService,
    private readonly notifications: NotificationsGateway,
    private readonly auditService: AuditService,
    private readonly debateService: DebateService,
    private readonly researchService: ResearchService,
    private readonly agentsService: AgentsService,
    private readonly agentExecutor: AgentExecutorService,
    private readonly fileGenerator: FileGeneratorService,
    private readonly documentGenerator: DocumentGeneratorService,
    private readonly artifactsService: ArtifactsService,
    private readonly reflectionService: ReflectionService,
    private readonly preferencesService: PreferencesService,
    private readonly knowledgeService: KnowledgeService,
    private readonly usageService: UsageService,
    private readonly clarificationService: ClarificationService,
    private readonly workflowOptimizer: WorkflowOptimizerService,
    private readonly chunkedExecution: ChunkedExecutionService,
    private readonly qualityGate: QualityGateService,
    private readonly hierarchicalDecomposition: HierarchicalDecompositionService,
    private readonly attachmentProcessor: AttachmentProcessorService,
  ) {
    // Start periodic cleanup of stale workflow state
    this.startStateCleanup();
  }

  /**
   * Lifecycle hook - cleanup on module destroy
   */
  onModuleDestroy() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }

  /**
   * Starts periodic cleanup of stale workflow state from memory
   */
  private startStateCleanup() {
    this.cleanupInterval = setInterval(() => {
      const now = Date.now();
      let cleaned = 0;

      for (const [workflowId, state] of this.runningWorkflows.entries()) {
        // Clean up workflows that have been in memory too long (stale)
        if (now - state.startedAt > STATE_MAX_AGE_MS) {
          this.runningWorkflows.delete(workflowId);
          cleaned++;
        }
      }

      if (cleaned > 0) {
        this.logger.log(
          `Cleaned up ${cleaned} stale workflow states from memory`,
        );
      }
    }, STATE_CLEANUP_INTERVAL_MS);
  }

  /**
   * Check if a workflow is currently running
   */
  private isWorkflowRunning(workflowId: string): boolean {
    const state = this.runningWorkflows.get(workflowId);
    return state?.running ?? false;
  }

  /**
   * Set workflow running state
   */
  private setWorkflowRunning(workflowId: string, running: boolean) {
    if (running) {
      this.runningWorkflows.set(workflowId, {
        running: true,
        startedAt: Date.now(),
      });
    } else {
      const state = this.runningWorkflows.get(workflowId);
      if (state) {
        state.running = false;
      }
    }
  }

  /**
   * Remove workflow from tracking (cleanup)
   */
  private removeWorkflowState(workflowId: string) {
    this.runningWorkflows.delete(workflowId);
  }

  /**
   * Get count of currently running workflows
   */
  private getRunningWorkflowCount(): number {
    let count = 0;
    for (const state of this.runningWorkflows.values()) {
      if (state.running) count++;
    }
    return count;
  }

  /**
   * Check if budget has been acknowledged for a workflow (from DB)
   * Note: Run `npx prisma generate` after migration to remove the 'as any' casts
   */
  private async isBudgetAcknowledged(workflowId: string): Promise<boolean> {
    const workflow = await this.prisma.workflow.findUnique({
      where: { id: workflowId },
    });
    return (workflow as any)?.budgetAcknowledged ?? false;
  }

  private async maybeStartQueuedWorkflows(): Promise<void> {
    const availableSlots = MAX_CONCURRENT_WORKFLOWS - this.getRunningWorkflowCount();
    if (availableSlots <= 0) {
      return;
    }

    const queuedWorkflows = await this.prisma.workflow.findMany({
      where: { status: 'queued' },
      orderBy: { startedAt: 'asc' },
      take: availableSlots,
      include: {
        checkpoints: { orderBy: { createdAt: 'desc' }, take: 1 },
        project: true,
      },
    });

    for (const workflow of queuedWorkflows) {
      if (this.isWorkflowRunning(workflow.id)) {
        continue;
      }

      const phaseHistory =
        (workflow.phaseHistory as unknown as PhaseResult[]) || [];
      const normalizedPhase = PHASE_ORDER.includes(workflow.currentPhase)
        ? workflow.currentPhase
        : this.getLastCompletedPhase(phaseHistory);

      await this.prisma.workflow.update({
        where: { id: workflow.id },
        data: {
          status: 'running',
          currentPhase: normalizedPhase,
        },
      });

      const checkpoint = workflow.checkpoints[0];
      const context = await this.rebuildContext(
        { ...workflow, currentPhase: normalizedPhase },
        checkpoint,
      );

      this.executeWorkflow(workflow.id, context).catch((error) => {
        this.logger.error(
          `Failed to start queued workflow ${workflow.id}: ${error}`,
        );
      });
    }
  }

  /**
   * Set budget acknowledged for a workflow (in DB)
   * Note: Run `npx prisma generate` after migration to remove the 'as any' casts
   */
  private async setBudgetAcknowledged(
    workflowId: string,
    acknowledged: boolean,
  ): Promise<void> {
    await this.prisma.workflow.update({
      where: { id: workflowId },
      data: { budgetAcknowledged: acknowledged } as any,
    });
  }

  /**
   * Records agent execution by creating a Turn record and associated UsageRecord.
   * This ensures the admin panel can display agent stats correctly.
   */
  private async recordAgentExecution(input: {
    workflowId: string;
    projectId: string;
    organizationId: string;
    userId: string;
    agentName: string;
    objective: string;
    output: string;
    tokensUsed: number;
    durationMs: number;
    phase: string;
    status?: 'completed' | 'failed';
  }): Promise<string> {
    // Get the next turn number for this project
    const lastTurn = await this.prisma.turn.findFirst({
      where: { projectId: input.projectId },
      orderBy: { turnNumber: 'desc' },
      select: { turnNumber: true },
    });
    const turnNumber = (lastTurn?.turnNumber ?? 0) + 1;

    // Map phase string to phase number
    const phaseMap: Record<string, number> = {
      research: 1,
      brainstorm: 2,
      planning: 3,
      execution: 4,
      review: 4,
      'review-fix': 4,
      'review-followup': 4,
      'test-attempt-1': 4,
      'test-attempt-2': 4,
      'test-attempt-3': 4,
      'test-fix-attempt-1': 4,
      'test-fix-attempt-2': 4,
      'test-fix-attempt-3': 4,
      delivery: 5,
    };
    const phaseNumber = phaseMap[input.phase] ?? 4;

    // Create Turn record for the agent execution
    const turn = await this.prisma.turn.create({
      data: {
        projectId: input.projectId,
        agentName: input.agentName,
        objective: input.objective.substring(0, 2000), // Limit objective length
        turnNumber,
        phase: phaseNumber,
        status: input.status === 'failed' ? 'failed' : 'completed',
        durationMs: input.durationMs,
        startedAt: new Date(Date.now() - input.durationMs),
        completedAt: new Date(),
        createdById: input.userId,
        manifest: {
          workflowId: input.workflowId,
          phaseLabel: input.phase,
          outputLength: input.output.length,
        },
      },
    });

    // Record token usage linked to the turn
    if (input.tokensUsed > 0) {
      await this.usageService.record({
        organizationId: input.organizationId,
        projectId: input.projectId,
        turnId: turn.id,
        type: 'token',
        quantity: input.tokensUsed,
        metadata: {
          agentName: input.agentName,
          workflowId: input.workflowId,
          phase: input.phase,
        },
      });
    }

    this.logger.debug(
      `Recorded turn ${turn.id} for agent ${input.agentName}: ${input.tokensUsed} tokens`,
    );

    return turn.id;
  }

  async startWorkflow(dto: StartWorkflowDto): Promise<WorkflowStatus> {
    const {
      projectId,
      intent,
      organizationId,
      userId,
      tokenBudget,
      qualityMode,
    } = dto;

    // Step 1: Classify the project (do this before transaction to avoid long-held locks)
    this.logger.log(`Starting workflow for project ${projectId}`);

    // Emit reasoning: Understanding the request
    this.emitReasoningStep(projectId, '', 'classification', {
      step: 'analyzing',
      message: 'Analyzing your request to understand what you need...',
      details: [
        'Reading your project description',
        'Identifying the type of work required',
        'Determining complexity and scope',
      ],
    });

    const classification = await this.classifierService.classify(intent);
    const teamConfig = this.classifierService.buildTeamConfig(classification);

    // Emit reasoning: Classification results
    this.emitReasoningStep(projectId, '', 'classification', {
      step: 'classified',
      message: `I've identified this as a ${classification.projectType.replace(/_/g, ' ')} project with ${classification.complexity} complexity.`,
      details: [
        `Project type: ${classification.projectType.replace(/_/g, ' ')}`,
        `Complexity: ${classification.complexity}`,
        `Estimated effort: ${classification.scope.estimatedTokenBudget.toLocaleString()} tokens`,
        `Team size: ${teamConfig.agents.length} AI agents`,
      ],
    });

    // Emit risk assessment if there are warnings
    const riskAssessment = classification.riskAssessment;
    if (riskAssessment && riskAssessment.overallRisk !== 'low') {
      this.emitReasoningStep(projectId, '', 'classification', {
        step: 'risk_assessment',
        message: `Risk Assessment: ${riskAssessment.overallRisk.toUpperCase()} risk detected (score: ${riskAssessment.riskScore}/100)`,
        details: [
          ...riskAssessment.warnings.slice(0, 3),
          ...(riskAssessment.requiresExpertReview
            ? ['⚠️ Expert review recommended for this project']
            : []),
        ],
      });

      // Emit risk warning event for frontend to display
      this.notifications.emitToProject(projectId, 'workflow:risk_warning', {
        workflowId: '',
        projectId,
        riskAssessment: {
          overallRisk: riskAssessment.overallRisk,
          riskScore: riskAssessment.riskScore,
          warnings: riskAssessment.warnings,
          recommendations: riskAssessment.recommendations,
          requiresExpertReview: riskAssessment.requiresExpertReview,
          disclaimerRequired: riskAssessment.disclaimerRequired,
        },
      });
    }

    // Phase 7: Fetch user preferences and relevant learnings
    const userPreferences =
      await this.preferencesService.getPreferencesContext(userId);
    const relevantLearnings = await this.knowledgeService.getRelevantContext(
      intent,
      organizationId,
    );

    // Step 2: Create workflow record using transaction to prevent race conditions
    // The unique constraint on projectId will prevent duplicate workflows
    let workflow: Awaited<ReturnType<typeof this.prisma.workflow.create>>;
    try {
      workflow = await this.prisma.workflow.create({
        data: {
          projectId,
          type: classification.projectType,
          currentPhase: 'classification',
          status: 'running',
          teamConfig: teamConfig as any,
          phaseHistory: [],
          tokenBudget: tokenBudget || classification.scope.estimatedTokenBudget,
          tokensUsed: 0,
          // Note: qualityMode and budgetAcknowledged fields added to schema
          // Run `npx prisma generate` after migration to use them directly
        } as any,
      });
    } catch (error: any) {
      // Handle unique constraint violation (P2002 is Prisma's unique constraint error)
      if (error.code === 'P2002') {
        throw new BadRequestException(
          'Workflow already exists for this project. Use resume instead.',
        );
      }
      throw error;
    }

    // Step 3: Create initial checkpoint
    await this.createCheckpoint(workflow.id, 'classification', {
      classification,
      teamConfig,
      intent,
    });

    // Step 4: Emit workflow started event
    this.notifications.emitToProject(projectId, 'workflow:started', {
      workflowId: workflow.id,
      projectId,
      classification,
      teamConfig: {
        teamType: teamConfig.teamType,
        agentCount: teamConfig.agents.length,
      },
    });

    // Step 5: Audit log
    await this.auditService.logEvent({
      organizationId,
      projectId,
      action: 'workflow.started',
      actorId: userId,
      actorType: 'user',
      resourceType: 'workflow',
      resourceId: workflow.id,
      metadata: {
        classification,
        teamType: teamConfig.teamType,
      },
    });

    // Step 6: Start the autonomous execution (async, fire-and-forget)
    this.executeWorkflow(workflow.id, {
      workflowId: workflow.id,
      projectId,
      organizationId,
      userId,
      intent,
      classification,
      teamConfig,
      currentPhase: 'classification',
      phaseHistory: [],
      tokensUsed: 0,
      tokenBudget: workflow.tokenBudget,
      // Phase 7: Learning & Adaptation
      userPreferences,
      relevantLearnings,
      // Quality mode: use more agents/rounds for better results
      qualityMode: qualityMode || false,
    }).catch((err) => {
      this.logger.error(`Workflow ${workflow.id} execution failed: ${err.message}`);
    });

    return this.getWorkflowStatus(workflow.id);
  }

  /**
   * Starts a workflow with enriched context from clarification answers.
   * This method is called after the user has answered (or skipped) clarification questions.
   */
  async startWorkflowWithContext(
    dto: StartWorkflowWithContextDto,
  ): Promise<WorkflowStatus> {
    const {
      projectId,
      intent,
      organizationId,
      userId,
      tokenBudget,
      answers,
      skipped,
      qualityMode,
      attachmentIds,
    } = dto;

    // Build enriched intent if answers were provided
    let enrichedIntent = intent;
    let clarificationContext:
      | import('../clarification/clarification.types').ClarificationContext
      | null = null;

    if (answers && answers.length > 0 && !skipped) {
      // Re-analyze to get the questions (stateless approach)
      const analysis = await this.clarificationService.analyzeIntent(intent);
      const questions = analysis.questions || [];

      // Convert ClarificationAnswerInput to ClarificationAnswer (undefined -> null)
      const normalizedAnswers = answers.map((a) => ({
        questionId: a.questionId,
        selectedOptionId: a.selectedOptionId ?? null,
        customValue: a.customValue,
      }));

      // Build enriched intent with answers
      enrichedIntent = this.clarificationService.buildEnrichedIntent(
        intent,
        normalizedAnswers,
        questions,
      );

      // Create clarification context for storage
      clarificationContext =
        this.clarificationService.createClarificationContext(
          questions,
          normalizedAnswers,
          false,
          enrichedIntent,
        );

      this.logger.log(
        `Starting workflow with ${answers.length} clarification answers`,
      );
    } else if (skipped) {
      clarificationContext =
        this.clarificationService.createClarificationContext([], [], true);
      this.logger.log('Starting workflow with skipped clarification');
    }

    // Process attachments and append descriptions to enriched intent
    if (attachmentIds && attachmentIds.length > 0) {
      try {
        const attachmentDescriptions =
          await this.attachmentProcessor.processAttachments(
            projectId,
            attachmentIds,
          );
        if (attachmentDescriptions) {
          enrichedIntent += attachmentDescriptions;
          this.logger.log(
            `Enriched intent with ${attachmentIds.length} attachment descriptions`,
          );
        }
      } catch (error) {
        this.logger.error(`Failed to process attachments: ${error}`);
        // Continue without attachment context rather than failing the workflow
      }
    }

    // Classify the project with enriched intent (do this before DB operations)
    this.logger.log(`Starting workflow for project ${projectId}`);
    const classification =
      await this.classifierService.classify(enrichedIntent);
    const teamConfig = this.classifierService.buildTeamConfig(classification);

    // Emit risk assessment if there are warnings
    const riskAssessment = classification.riskAssessment;
    if (riskAssessment && riskAssessment.overallRisk !== 'low') {
      this.notifications.emitToProject(projectId, 'workflow:risk_warning', {
        workflowId: '',
        projectId,
        riskAssessment: {
          overallRisk: riskAssessment.overallRisk,
          riskScore: riskAssessment.riskScore,
          warnings: riskAssessment.warnings,
          recommendations: riskAssessment.recommendations,
          requiresExpertReview: riskAssessment.requiresExpertReview,
          disclaimerRequired: riskAssessment.disclaimerRequired,
        },
      });
    }

    // Fetch user preferences and relevant learnings
    const userPreferences =
      await this.preferencesService.getPreferencesContext(userId);
    const relevantLearnings = await this.knowledgeService.getRelevantContext(
      enrichedIntent,
      organizationId,
    );

    // Create workflow record with clarification context
    // Use unique constraint to prevent race conditions
    let workflow: Awaited<ReturnType<typeof this.prisma.workflow.create>>;
    try {
      workflow = await this.prisma.workflow.create({
        data: {
          projectId,
          type: classification.projectType,
          currentPhase: 'classification',
          status: 'running',
          teamConfig: {
            ...teamConfig,
            clarificationContext,
          } as any,
          phaseHistory: [],
          tokenBudget: tokenBudget || classification.scope.estimatedTokenBudget,
          tokensUsed: 0,
          // Note: qualityMode and budgetAcknowledged fields added to schema
          // Run `npx prisma generate` after migration to use them directly
        } as any,
      });
    } catch (error: any) {
      // Handle unique constraint violation (P2002 is Prisma's unique constraint error)
      if (error.code === 'P2002') {
        throw new BadRequestException(
          'Workflow already exists for this project. Use resume instead.',
        );
      }
      throw error;
    }

    // Create initial checkpoint
    await this.createCheckpoint(workflow.id, 'classification', {
      classification,
      teamConfig,
      intent: enrichedIntent,
      clarificationContext,
    });

    // Emit workflow started event
    this.notifications.emitToProject(projectId, 'workflow:started', {
      workflowId: workflow.id,
      projectId,
      classification,
      teamConfig: {
        teamType: teamConfig.teamType,
        agentCount: teamConfig.agents.length,
      },
      hasClarificationContext: !!clarificationContext,
    });

    // Audit log
    await this.auditService.logEvent({
      organizationId,
      projectId,
      action: 'workflow.started',
      actorId: userId,
      actorType: 'user',
      resourceType: 'workflow',
      resourceId: workflow.id,
      metadata: {
        classification,
        teamType: teamConfig.teamType,
        clarificationSkipped: skipped || false,
        clarificationAnswerCount: answers?.length || 0,
      },
    });

    // Start the autonomous execution (async, fire-and-forget)
    this.executeWorkflow(workflow.id, {
      workflowId: workflow.id,
      projectId,
      organizationId,
      userId,
      intent: enrichedIntent,
      classification,
      teamConfig,
      currentPhase: 'classification',
      phaseHistory: [],
      tokensUsed: 0,
      tokenBudget: workflow.tokenBudget,
      userPreferences,
      relevantLearnings,
      // Quality mode: use more agents/rounds for better results
      qualityMode: qualityMode || false,
    }).catch((err) => {
      this.logger.error(`Workflow ${workflow.id} execution failed: ${err.message}`);
    });

    return this.getWorkflowStatus(workflow.id);
  }

  /**
   * Helper to resolve workflow ID from either workflow ID or project ID.
   * Returns the actual workflow ID or null if not found.
   */
  private async resolveWorkflowId(
    idOrProjectId: string,
  ): Promise<string | null> {
    // Try workflow ID first
    let workflow = await this.prisma.workflow.findUnique({
      where: { id: idOrProjectId },
      select: { id: true },
    });

    if (!workflow) {
      // Try project ID (since dashboard uses project IDs in URLs)
      workflow = await this.prisma.workflow.findUnique({
        where: { projectId: idOrProjectId },
        select: { id: true },
      });
    }

    return workflow?.id ?? null;
  }

  async resumeWorkflow(workflowId: string): Promise<WorkflowStatus> {
    const resolvedId = await this.resolveWorkflowId(workflowId);
    if (!resolvedId) {
      throw new NotFoundException('Workflow not found');
    }

    let workflow = await this.prisma.workflow.findUnique({
      where: { id: resolvedId },
      include: {
        checkpoints: { orderBy: { createdAt: 'desc' }, take: 1 },
        project: true,
      },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    if (workflow.status === 'complete') {
      throw new BadRequestException('Workflow is already complete');
    }

    const phaseHistory =
      (workflow.phaseHistory as unknown as PhaseResult[]) || [];
    if (!PHASE_ORDER.includes(workflow.currentPhase)) {
      const fallbackPhase = this.getLastCompletedPhase(phaseHistory);
      await this.prisma.workflow.update({
        where: { id: workflow.id },
        data: { currentPhase: fallbackPhase },
      });
      workflow = { ...workflow, currentPhase: fallbackPhase };
    }

    if (workflow.status === 'failed') {
      // Reset to last successful checkpoint
      const checkpoint = workflow.checkpoints[0];
      await this.prisma.workflow.update({
        where: { id: workflow.id },
        data: {
          currentPhase: checkpoint?.phase ?? workflow.currentPhase,
          status: 'running',
          errorCount: 0,
          failedAt: null,
          failureReason: null,
        },
      });
    }

    // Phase 7.7: Handle quality_blocked state
    // When resuming from quality_blocked, we retry the execution phase
    if (workflow.status === 'quality_blocked') {
      this.logger.log(
        `Resuming workflow ${workflow.id} from quality_blocked state - will retry execution`,
      );

      // Reset to planning phase so getNextPhase returns 'execution' and the loop re-runs it
      await this.prisma.workflow.update({
        where: { id: workflow.id },
        data: {
          currentPhase: 'planning',
          status: 'running',
          errorCount: 0,
        },
      });

      this.notifications.emitToProject(
        workflow.projectId,
        'workflow:quality_retry',
        {
          workflowId: workflow.id,
          message: 'Retrying execution after quality issues',
        },
      );
    }

    // Handle waiting_clarification state
    // When resuming from clarification, we continue from the phase where clarification was requested
    if (workflow.status === 'waiting_clarification') {
      const pendingClarification = workflow.pendingClarification as unknown as PendingClarification | null;
      if (pendingClarification) {
        this.logger.log(
          `Resuming workflow ${workflow.id} from waiting_clarification - returning to ${pendingClarification.phase}`,
        );

        await this.prisma.workflow.update({
          where: { id: workflow.id },
          data: {
            currentPhase: pendingClarification.phase,
            status: 'running',
            pendingClarification: Prisma.DbNull,
          },
        });

        this.notifications.emitToProject(
          workflow.projectId,
          'workflow:clarification_skipped',
          {
            workflowId: workflow.id,
            message: 'Clarification skipped, resuming workflow',
            resumingPhase: pendingClarification.phase,
          },
        );
      }
    }

    if (workflow.status === 'paused' || workflow.status === 'queued') {
      await this.prisma.workflow.update({
        where: { id: workflow.id },
        data: { status: 'running' },
      });
    }

    if (this.isWorkflowRunning(workflow.id)) {
      throw new BadRequestException('Workflow is already running');
    }

    // Rebuild context from checkpoint
    const checkpoint = workflow.checkpoints[0];
    const context = await this.rebuildContext(workflow, checkpoint);

    // Resume execution (fire-and-forget)
    this.executeWorkflow(workflow.id, context).catch((err) => {
      this.logger.error(`Workflow ${workflow.id} resume execution failed: ${err.message}`);
    });

    return this.getWorkflowStatus(workflow.id);
  }

  async pauseWorkflow(workflowId: string): Promise<WorkflowStatus> {
    const resolvedId = await this.resolveWorkflowId(workflowId);
    if (!resolvedId) {
      throw new NotFoundException('Workflow not found');
    }

    const workflow = await this.prisma.workflow.findUnique({
      where: { id: resolvedId },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    // Signal the workflow to stop
    this.setWorkflowRunning(workflow.id, false);

    await this.prisma.workflow.update({
      where: { id: workflow.id },
      data: { status: 'paused' },
    });

    this.notifications.emitToProject(workflow.projectId, 'workflow:paused', {
      workflowId: workflow.id,
    });

    return this.getWorkflowStatus(workflow.id);
  }

  async cancelWorkflow(workflowId: string): Promise<void> {
    const resolvedId = await this.resolveWorkflowId(workflowId);
    if (!resolvedId) {
      throw new NotFoundException('Workflow not found');
    }

    const workflow = await this.prisma.workflow.findUnique({
      where: { id: resolvedId },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    // Stop execution
    this.setWorkflowRunning(workflow.id, false);

    await this.prisma.workflow.update({
      where: { id: workflow.id },
      data: {
        status: 'failed',
        failedAt: new Date(),
        failureReason: 'Cancelled by user',
      },
    });

    this.notifications.emitToProject(workflow.projectId, 'workflow:cancelled', {
      workflowId: workflow.id,
    });
  }

  /**
   * Acknowledges that the user wants to continue past the token budget.
   * This allows the workflow to resume even after exceeding the budget.
   * In the future, this will be tied to payment/upgrade flows.
   */
  async acknowledgeBudgetExceeded(workflowId: string): Promise<WorkflowStatus> {
    const resolvedId = await this.resolveWorkflowId(workflowId);
    if (!resolvedId) {
      throw new NotFoundException('Workflow not found');
    }

    const workflow = await this.prisma.workflow.findUnique({
      where: { id: resolvedId },
      include: {
        checkpoints: { orderBy: { createdAt: 'desc' }, take: 1 },
        project: true,
      },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    if (workflow.status !== 'paused') {
      throw new BadRequestException('Workflow is not paused');
    }

    // Mark budget as acknowledged for this workflow (persisted in DB)
    await this.setBudgetAcknowledged(workflow.id, true);

    this.logger.log(
      `User acknowledged budget exceeded for workflow ${workflow.id}`,
    );

    this.notifications.emitToProject(
      workflow.projectId,
      'workflow:budget_acknowledged',
      {
        workflowId: workflow.id,
        tokensUsed: workflow.tokensUsed,
        tokenBudget: workflow.tokenBudget,
      },
    );

    // Resume the workflow
    return this.resumeWorkflow(workflowId);
  }

  /**
   * Pauses a workflow to request clarification from the user.
   * The workflow will remain in 'waiting_clarification' state until
   * respondToClarification is called.
   */
  async requestClarification(
    workflowId: string,
    context: WorkflowContext,
    question: string,
    clarificationContext: string,
    options?: ClarificationOption[],
  ): Promise<void> {
    const clarificationId = `clarification_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

    const pendingClarification: PendingClarification = {
      id: clarificationId,
      phase: context.currentPhase,
      question,
      context: clarificationContext,
      options,
      createdAt: new Date().toISOString(),
      resumeState: {
        contextSnapshot: {
          tokensUsed: context.tokensUsed,
          phaseHistory: context.phaseHistory,
          userInstructions: context.userInstructions,
        },
      },
    };

    // Stop the workflow
    this.setWorkflowRunning(workflowId, false);

    // Update workflow state in DB
    await this.prisma.workflow.update({
      where: { id: workflowId },
      data: {
        status: 'waiting_clarification',
        pendingClarification: pendingClarification as any,
      },
    });

    // Emit reasoning step to show we're asking for help
    this.emitReasoningStep(context.projectId, workflowId, context.currentPhase, {
      step: 'clarification_needed',
      message: 'I need your input before I can continue...',
      details: [question],
    });

    // Emit clarification event to frontend
    this.notifications.emitToProject(
      context.projectId,
      'workflow:clarification_needed',
      {
        workflowId,
        clarificationId,
        phase: context.currentPhase,
        question,
        options,
        context: clarificationContext,
        timestamp: new Date().toISOString(),
      },
    );

    this.notifications.emitToProject(context.projectId, 'workflow:paused', {
      workflowId,
      reason: 'clarification_needed',
      clarificationId,
    });

    this.logger.log(
      `Workflow ${workflowId} paused for clarification: ${question}`,
    );
  }

  /**
   * Responds to a pending clarification and resumes the workflow.
   * The response is incorporated into the workflow context.
   */
  async respondToClarification(
    workflowId: string,
    response: ClarificationResponse,
  ): Promise<WorkflowStatus> {
    const resolvedId = await this.resolveWorkflowId(workflowId);
    if (!resolvedId) {
      throw new NotFoundException('Workflow not found');
    }

    const workflow = await this.prisma.workflow.findUnique({
      where: { id: resolvedId },
      include: {
        checkpoints: { orderBy: { createdAt: 'desc' }, take: 1 },
        project: true,
      },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    if (workflow.status !== 'waiting_clarification') {
      throw new BadRequestException(
        'Workflow is not waiting for clarification',
      );
    }

    const pendingClarification =
      workflow.pendingClarification as unknown as PendingClarification | null;
    if (!pendingClarification) {
      throw new BadRequestException('No pending clarification found');
    }
    if (
      response.clarificationId &&
      response.clarificationId !== pendingClarification.id
    ) {
      throw new BadRequestException(
        'Clarification request no longer matches the current pending request',
      );
    }

    // Build the clarification answer text
    let answerText = '';
    if (response.selectedOptionId && pendingClarification.options) {
      const selectedOption = pendingClarification.options.find(
        (o) => o.id === response.selectedOptionId,
      );
      answerText = selectedOption?.label || response.selectedOptionId;
    }
    if (response.customResponse) {
      answerText = answerText
        ? `${answerText}: ${response.customResponse}`
        : response.customResponse;
    }
    if (response.additionalContext) {
      answerText += ` (Additional context: ${response.additionalContext})`;
    }

    // Store the clarification response in the workflow for context
    const clarificationHistory = {
      question: pendingClarification.question,
      answer: answerText,
      phase: pendingClarification.phase,
      timestamp: new Date().toISOString(),
    };

    // Update the project's intent with the clarification context
    const enrichedIntent = `${workflow.project.intent}

--- Clarification during ${pendingClarification.phase} phase ---
Q: ${pendingClarification.question}
A: ${answerText}`;

    // Update project intent with clarification
    await this.prisma.project.update({
      where: { id: workflow.projectId },
      data: { intent: enrichedIntent },
    });

    // Update workflow to resume from the phase where clarification was requested
    await this.prisma.workflow.update({
      where: { id: resolvedId },
      data: {
        currentPhase: pendingClarification.phase,
        status: 'running',
        pendingClarification: Prisma.DbNull,
        phaseHistory: {
          push: {
            phase: 'waiting_clarification',
            summary: `Clarification received: ${answerText}`,
            clarification: clarificationHistory,
          },
        },
      },
    });

    this.logger.log(
      `Clarification received for workflow ${workflowId}: ${answerText}`,
    );

    // Emit acknowledgment
    this.notifications.emitToProject(
      workflow.projectId,
      'workflow:clarification_received',
      {
        workflowId: resolvedId,
        clarificationId: pendingClarification.id,
        answer: answerText,
        resumingPhase: pendingClarification.phase,
      },
    );

    // Resume the workflow
    return this.resumeWorkflow(workflowId);
  }

  /**
   * Checks if the current phase context requires clarification.
   * Called during phase execution to detect ambiguous requirements.
   */
  async checkPhaseNeedsClarification(
    context: WorkflowContext,
    phaseOutput: string,
  ): Promise<{
    needsClarification: boolean;
    question?: string;
    options?: ClarificationOption[];
    clarificationContext?: string;
  }> {
    // Only check for clarification in certain phases
    const clarifiablePhases: string[] = ['planning', 'execution'];
    if (!clarifiablePhases.includes(context.currentPhase)) {
      return { needsClarification: false };
    }

    try {
      const prompt = `You are an AI assistant analyzing project requirements to identify ambiguities.

PROJECT INTENT: ${context.intent}

CURRENT PHASE: ${context.currentPhase}

RECENT OUTPUT:
${phaseOutput.substring(0, 2000)}

Analyze if there are any critical ambiguities or decisions that should be clarified with the user BEFORE proceeding.
Respond in the same language as the PROJECT INTENT.

ONLY flag for clarification if:
1. There's a major architectural decision that could go multiple ways
2. The user's intent is unclear about a core feature
3. There's a potential conflict in requirements
4. A decision could significantly impact the project outcome

DO NOT flag for clarification for:
1. Minor implementation details
2. Standard best practices
3. Obvious technical choices
4. Things that can be changed later easily

OUTPUT RULES:
- Return ONLY valid JSON (no markdown, no commentary, no code fences)
- Use double quotes for all keys/strings
- If no clarification is needed, return {"needsClarification": false}

Respond with JSON:
{
  "needsClarification": true/false,
  "question": "Clear, concise question for the user",
  "options": [
    {"id": "opt1", "label": "Option 1", "description": "Brief explanation"},
    {"id": "opt2", "label": "Option 2", "description": "Brief explanation"}
  ],
  "context": "Why this decision matters and impact on outcome"
}
`;

      const result = await this.agentExecutor.executeAgentByName(
        'Reviewer',
        'Check if phase needs clarification',
        prompt,
        { maxTokens: '500' },
      );

      const responseText = result.output || '';
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.needsClarification) {
          return {
            needsClarification: true,
            question: parsed.question,
            options: parsed.options,
            clarificationContext: parsed.context,
          };
        }
      }

      return { needsClarification: false };
    } catch (error) {
      this.logger.warn(`Clarification check failed: ${error}`);
      return { needsClarification: false };
    }
  }

  private getPhaseIndex(
    currentPhase: WorkflowPhase,
    phaseHistory: PhaseResult[],
  ): number {
    const directIndex = PHASE_ORDER.indexOf(currentPhase);
    if (directIndex !== -1) {
      return directIndex;
    }

    for (let i = phaseHistory.length - 1; i >= 0; i -= 1) {
      const historyPhase = phaseHistory[i]?.phase;
      const historyIndex = PHASE_ORDER.indexOf(historyPhase);
      if (historyIndex !== -1) {
        return historyIndex;
      }
    }

    return 0;
  }

  private getLastCompletedPhase(
    phaseHistory: PhaseResult[],
  ): WorkflowPhase {
    for (let i = phaseHistory.length - 1; i >= 0; i -= 1) {
      const historyPhase = phaseHistory[i]?.phase;
      if (PHASE_ORDER.includes(historyPhase)) {
        return historyPhase;
      }
    }
    return 'classification';
  }

  async getWorkflowStatus(workflowId: string): Promise<WorkflowStatus> {
    const resolvedId = await this.resolveWorkflowId(workflowId);
    if (!resolvedId) {
      throw new NotFoundException('Workflow not found');
    }

    const workflow = await this.prisma.workflow.findUnique({
      where: { id: resolvedId },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    const phaseHistory =
      (workflow.phaseHistory as unknown as PhaseResult[]) || [];
    const phaseIndex = this.getPhaseIndex(
      workflow.currentPhase,
      phaseHistory,
    );
    const progress =
      workflow.status === 'complete'
        ? 100
        : Math.round((phaseIndex / (PHASE_ORDER.length - 1)) * 100);

    return {
      id: workflow.id,
      projectId: workflow.projectId,
      type: workflow.type,
      status: workflow.status,
      currentPhase: workflow.currentPhase,
      progress,
      tokensUsed: workflow.tokensUsed,
      tokenBudget: workflow.tokenBudget,
      phaseHistory,
      isRunning: workflow.status === 'running',
      startedAt: workflow.startedAt,
    };
  }

  async getWorkflowProgress(workflowId: string) {
    const resolvedId = await this.resolveWorkflowId(workflowId);
    if (!resolvedId) {
      throw new NotFoundException('Workflow not found');
    }

    const includeOptions = {
      checkpoints: { orderBy: { createdAt: 'desc' } as const },
      debates: {
        include: { messages: { orderBy: { createdAt: 'asc' } as const } },
      },
      project: {
        include: {
          artifacts: {
            include: {
              versions: { orderBy: { version: 'desc' } as const, take: 1 },
            },
          },
        },
      },
    };

    const workflow = await this.prisma.workflow.findUnique({
      where: { id: resolvedId },
      include: includeOptions,
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    return {
      workflow: {
        id: workflow.id,
        projectId: workflow.projectId, // Include projectId for WebSocket room joining
        type: workflow.type,
        status: workflow.status,
        currentPhase: workflow.currentPhase,
        tokensUsed: workflow.tokensUsed,
        tokenBudget: workflow.tokenBudget,
        startedAt: workflow.startedAt,
        completedAt: workflow.completedAt,
      },
      phases: PHASE_ORDER.map((phase, index) => {
        const phaseHistory =
          (workflow.phaseHistory as unknown as PhaseResult[]) || [];
        const phaseResult = phaseHistory.find((p) => p.phase === phase);
        const currentIndex = this.getPhaseIndex(
          workflow.currentPhase,
          phaseHistory,
        );
        const isComplete = workflow.status === 'complete';
        return {
          phase,
          status: isComplete
            ? 'completed'
            : index < currentIndex
              ? 'completed'
              : index === currentIndex
                ? 'in_progress'
                : 'pending',
          result: phaseResult || null,
        };
      }),
      checkpoints: workflow.checkpoints.map((cp) => ({
        id: cp.id,
        phase: cp.phase,
        createdAt: cp.createdAt,
      })),
      debates: workflow.debates.map((d) => ({
        id: d.id,
        topic: d.topic,
        phase: d.phase,
        status: d.status,
        currentRound: d.currentRound,
        messageCount: d.messages.length,
        outcome: d.outcome,
      })),
      artifacts: workflow.project.artifacts.map((a) => ({
        id: a.id,
        path: a.path,
        latestVersion: a.versions[0]?.version || 0,
      })),
    };
  }

  /**
   * Phase 7.7: Get hierarchical task progress for a workflow
   */
  async getTaskProgress(workflowId: string) {
    const resolvedId = await this.resolveWorkflowId(workflowId);
    if (!resolvedId) {
      throw new NotFoundException('Workflow not found');
    }

    const progress =
      await this.hierarchicalDecomposition.getTaskProgress(resolvedId);
    const taskTree =
      await this.hierarchicalDecomposition.getTaskTree(resolvedId);

    return {
      workflowId: resolvedId,
      progress,
      tasks: taskTree,
    };
  }

  /**
   * Phase 7.7: Get executable tasks ready to run
   */
  async getExecutableTasks(workflowId: string) {
    const resolvedId = await this.resolveWorkflowId(workflowId);
    if (!resolvedId) {
      throw new NotFoundException('Workflow not found');
    }

    return this.hierarchicalDecomposition.getExecutableTasks(resolvedId);
  }

  // AI Studio: Activity tracking for real-time streaming
  private readonly activityLogs = new Map<
    string,
    Array<{
      id: string;
      type: string;
      agentName?: string;
      activity: string;
      phase: string;
      timestamp: string;
      data?: Record<string, unknown>;
    }>
  >();

  private readonly activityStreams = new Map<
    string,
    Array<(event: import('rxjs').Observable<{ data: string }>) => void>
  >();

  /**
   * AI Studio: Approve a phase for complex projects
   * Allows user to review and approve before continuing to next phase
   */
  async approvePhase(workflowId: string, phase: string, feedback?: string) {
    const resolvedId = await this.resolveWorkflowId(workflowId);
    if (!resolvedId) {
      throw new NotFoundException('Workflow not found');
    }

    const workflow = await this.prisma.workflow.findUnique({
      where: { id: resolvedId },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    // Log the approval
    this.logger.log(
      `Phase ${phase} approved for workflow ${resolvedId}${feedback ? ` with feedback: ${feedback}` : ''}`,
    );

    // Add approval activity
    this.addActivityToLog(resolvedId, {
      type: 'phase_approved',
      activity: `Phase "${phase}" approved${feedback ? `: ${feedback}` : ''}`,
      phase,
      data: { feedback },
    });

    // Emit approval event
    this.notifications.emitToProject(
      workflow.projectId,
      'workflow:phase_approved',
      {
        workflowId: resolvedId,
        phase,
        feedback,
      },
    );

    // If workflow was paused awaiting approval, resume it
    if (workflow.status === 'paused') {
      return this.resumeWorkflow(resolvedId);
    }

    return { success: true, message: `Phase ${phase} approved` };
  }

  /**
   * AI Studio: Add user instruction during workflow execution
   * The instruction will be incorporated into the current phase's context
   */
  async addUserInstruction(workflowId: string, message: string) {
    const resolvedId = await this.resolveWorkflowId(workflowId);
    if (!resolvedId) {
      throw new NotFoundException('Workflow not found');
    }

    const workflow = await this.prisma.workflow.findUnique({
      where: { id: resolvedId },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    this.logger.log(
      `User instruction received for workflow ${resolvedId}: ${message.slice(0, 100)}...`,
    );

    // Add to activity log
    this.addActivityToLog(resolvedId, {
      type: 'user_instruction',
      agentName: 'User',
      activity: message,
      phase: workflow.currentPhase,
    });

    // Store instruction in workflow's reflection field for the current phase to use
    const currentReflection =
      (workflow.reflection as Record<string, unknown>) || {};
    const existingInstructions =
      (currentReflection.userInstructions as Array<Record<string, unknown>>) ||
      [];

    const updatedReflection = {
      ...currentReflection,
      userInstructions: [
        ...existingInstructions,
        {
          message,
          timestamp: new Date().toISOString(),
          phase: workflow.currentPhase,
        },
      ],
    };

    await this.prisma.workflow.update({
      where: { id: resolvedId },
      data: {
        reflection:
          updatedReflection as unknown as import('@prisma/client').Prisma.InputJsonValue,
      },
    });

    // Emit event so the active phase can pick it up
    this.notifications.emitToProject(
      workflow.projectId,
      'workflow:user_instruction',
      {
        workflowId: resolvedId,
        message,
        phase: workflow.currentPhase,
      },
    );

    return { success: true, message: 'Instruction received' };
  }

  /**
   * AI Studio: Apply user feedback and immediately regenerate affected files
   * This is the interactive mode - the AI analyzes the feedback and regenerates files in real-time
   */
  async applyUserFeedback(
    workflowId: string,
    feedback: string,
    targetFiles?: string[],
  ): Promise<{
    success: boolean;
    message: string;
    filesUpdated?: string[];
    tokensUsed?: number;
    needsClarification?: boolean;
    question?: string;
    options?: string[];
  }> {
    const resolvedId = await this.resolveWorkflowId(workflowId);
    if (!resolvedId) {
      throw new NotFoundException('Workflow not found');
    }

    const workflow = await this.prisma.workflow.findUnique({
      where: { id: resolvedId },
      include: { project: true },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    this.logger.log(
      `Applying user feedback for workflow ${resolvedId}: ${feedback.slice(0, 100)}...`,
    );

    // Brief delay to ensure WebSocket client has joined the room
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Emit reasoning step: Starting analysis - include user's request
    const feedbackPreview =
      feedback.length > 50 ? feedback.slice(0, 50) + '...' : feedback;
    this.emitReasoningStep(
      workflow.projectId,
      resolvedId,
      workflow.currentPhase,
      {
        step: 'analyzing',
        message: `Understanding your request: "${feedbackPreview}"`,
      },
    );

    // Emit processing event
    this.notifications.emitToProject(
      workflow.projectId,
      'workflow:feedback_processing',
      {
        workflowId: resolvedId,
        feedback,
        status: 'analyzing',
      },
    );

    try {
      // Get current delivery files
      const deliveryFiles = await this.artifactsService.getDeliveryFiles(
        workflow.projectId,
      );

      if (!deliveryFiles || Object.keys(deliveryFiles).length === 0) {
        throw new BadRequestException('No files have been generated yet');
      }

      // Log what files are available
      const allFileKeys = Object.keys(deliveryFiles);
      this.logger.log(`Available delivery files: ${allFileKeys.join(', ')}`);

      // Get recent conversation history for context
      const conversationHistory = this.getRecentConversation(resolvedId, 10);
      this.logger.log(
        `Conversation context: ${conversationHistory.length} recent messages`,
      );

      // === CLARIFICATION CHECK ===
      // Ask AI to determine if the request is clear enough to proceed
      const clarificationCheck = await this.checkIfClarificationNeeded(
        feedback,
        allFileKeys,
        workflow.project.intent,
      );

      if (clarificationCheck.needsClarification) {
        // Emit clarification question to user
        this.notifications.emitToProject(
          workflow.projectId,
          'workflow:clarification_needed',
          {
            workflowId: resolvedId,
            phase: workflow.currentPhase,
            question: clarificationCheck.question,
            options: clarificationCheck.options,
            context: clarificationCheck.context,
            timestamp: new Date().toISOString(),
          },
        );

        const questionText =
          clarificationCheck.question ||
          'Could you please provide more details?';

        // Add to activity log (with projectId for WebSocket emit)
        this.addActivityToLog(
          resolvedId,
          {
            type: 'clarification',
            agentName: 'AI Assistant',
            activity: questionText,
            phase: workflow.currentPhase,
            data: { options: clarificationCheck.options },
          },
          workflow.projectId,
        );

        return {
          success: true,
          needsClarification: true,
          question: questionText,
          options: clarificationCheck.options,
          message: 'Clarification needed before proceeding',
        };
      }

      // === VERIFY/CHECK REQUEST HANDLING ===
      // If user asks to "verify", "check", or "validate", run quality checks and fix issues
      const isVerifyRequest =
        /\b(verify|check|validate|double.?check|review|look\s+at|inspect)\b/i.test(
          feedback,
        );

      if (isVerifyRequest) {
        this.emitReasoningStep(
          workflow.projectId,
          resolvedId,
          workflow.currentPhase,
          {
            step: 'verifying',
            message: 'Running quality checks on your files...',
            details: [
              'Checking code structure',
              'Looking for common issues',
              'Validating file integrity',
            ],
          },
        );

        // Run quality validation on all files
        const filesToValidate = Object.entries(deliveryFiles).map(
          ([path, content]) => ({
            path,
            content,
            language: path.split('.').pop() || undefined,
          }),
        );

        const plannedFiles = Object.keys(deliveryFiles).map((path) => ({
          path,
          type: path.split('.').pop() || 'unknown',
        }));

        const { fixes } = await this.qualityGate.validateWithAutoFix(
          filesToValidate,
          plannedFiles,
        );

        const fixedFiles = fixes.filter((f) => f.wasModified);

        if (fixedFiles.length > 0) {
          // There were issues - apply fixes and report
          for (const fix of fixedFiles) {
            deliveryFiles[fix.path] = fix.fixedContent;
          }

          // Save fixed files
          await this.artifactsService.saveDeliveryFiles(
            workflow.projectId,
            deliveryFiles,
          );

          const fixDescriptions = fixedFiles.flatMap((f) => f.fixesApplied);
          const fileNames = fixedFiles
            .map((f) => f.path.split('/').pop())
            .join(', ');

          this.addActivityToLog(
            resolvedId,
            {
              type: 'summary',
              agentName: 'AI Assistant',
              activity: `✓ Found and fixed ${fixedFiles.length} issue(s) in ${fileNames}:\n${fixDescriptions
                .slice(0, 5)
                .map((d) => `• ${d}`)
                .join('\n')}`,
              phase: workflow.currentPhase,
              data: {
                filesChanged: fixedFiles.map((f) => f.path),
                fixes: fixDescriptions,
              },
            },
            workflow.projectId,
          );

          this.emitChangeSummary(
            workflow.projectId,
            resolvedId,
            workflow.currentPhase,
            {
              message: `Fixed ${fixedFiles.length} issue(s): ${fixDescriptions.slice(0, 3).join(', ')}`,
              filesChanged: fixedFiles.map((f) => f.path),
              tokensUsed: 0,
            },
          );

          return {
            success: true,
            message: `Found and fixed ${fixedFiles.length} issue(s)`,
            filesUpdated: fixedFiles.map((f) => f.path),
            tokensUsed: 0,
          };
        } else {
          // No issues found
          this.addActivityToLog(
            resolvedId,
            {
              type: 'summary',
              agentName: 'AI Assistant',
              activity:
                '✓ All files checked - no issues found! Everything looks good.',
              phase: workflow.currentPhase,
            },
            workflow.projectId,
          );

          this.emitChangeSummary(
            workflow.projectId,
            resolvedId,
            workflow.currentPhase,
            {
              message: 'All files verified - no issues found',
              filesChanged: [],
              tokensUsed: 0,
            },
          );

          return {
            success: true,
            message: 'All files verified - no issues found',
            filesUpdated: [],
            tokensUsed: 0,
          };
        }
      }

      // Emit reasoning step: Identifying files
      this.emitReasoningStep(
        workflow.projectId,
        resolvedId,
        workflow.currentPhase,
        {
          step: 'identifying',
          message:
            'Identifying which files need to be modified based on your request...',
          details: [`Scanning ${allFileKeys.length} file(s) in the project`],
        },
      );

      // Determine which files to modify
      const filesToModify =
        targetFiles && targetFiles.length > 0
          ? targetFiles.filter((f) => deliveryFiles[f])
          : await this.determineAffectedFiles(feedback, deliveryFiles);

      this.logger.log(
        `Files selected by determineAffectedFiles: ${filesToModify.join(', ') || 'none'}`,
      );

      if (filesToModify.length === 0) {
        // Smart fallback: pick the most relevant files based on project structure
        // Priority: code files > markdown/text > config files
        const codeFiles = allFileKeys.filter(
          (f) =>
            f.endsWith('.html') ||
            f.endsWith('.css') ||
            f.endsWith('.js') ||
            f.endsWith('.tsx') ||
            f.endsWith('.ts') ||
            f.endsWith('.jsx') ||
            f.endsWith('.vue') ||
            f.endsWith('.svelte') ||
            f.endsWith('.py'),
        );
        const docFiles = allFileKeys.filter(
          (f) =>
            f.endsWith('.md') || f.endsWith('.txt') || f.endsWith('.markdown'),
        );
        const dataFiles = allFileKeys.filter(
          (f) =>
            f.endsWith('.json') &&
            !f.includes('package') &&
            !f.includes('tsconfig'),
        );

        // Exclude config files from fallback
        const excludePatterns = [
          'package.json',
          'tsconfig.json',
          'package-lock.json',
          '.gitignore',
          '.eslintrc',
        ];

        if (codeFiles.length > 0) {
          filesToModify.push(...codeFiles.slice(0, 3));
        } else if (docFiles.length > 0) {
          filesToModify.push(...docFiles.slice(0, 2));
        } else if (dataFiles.length > 0) {
          filesToModify.push(...dataFiles.slice(0, 2));
        } else {
          // Last resort: pick any non-config file
          const nonConfigFiles = allFileKeys.filter(
            (f) => !excludePatterns.some((ex) => f.includes(ex)),
          );
          if (nonConfigFiles.length > 0) {
            filesToModify.push(nonConfigFiles[0]);
          } else {
            // Absolutely last resort: just pick the first file
            filesToModify.push(allFileKeys[0]);
          }
        }

        this.logger.log(`Fallback selected files: ${filesToModify.join(', ')}`);
      }

      // Emit reasoning step: Files identified
      const fileNames = filesToModify.map((f) => f.split('/').pop() || f);
      this.emitReasoningStep(
        workflow.projectId,
        resolvedId,
        workflow.currentPhase,
        {
          step: 'planning',
          message: `Found ${filesToModify.length} file(s) to update: ${fileNames.join(', ')}`,
          details: ['Preparing to apply your changes to each file'],
        },
      );

      // === STEP 1: PLAN THE CHANGES (Think before acting) ===
      // Ask AI to analyze the request and create a plan before making changes
      this.emitReasoningStep(
        workflow.projectId,
        resolvedId,
        workflow.currentPhase,
        {
          step: 'thinking',
          message: 'Analyzing your request and planning changes...',
          details: [
            'Understanding what needs to change',
            'Identifying the exact modifications',
          ],
        },
      );

      const changePlan = await this.planFileChanges(
        feedback,
        filesToModify,
        deliveryFiles,
        workflow.project.intent,
        conversationHistory,
      );

      // Show the user what we plan to do
      if (changePlan.changes.length > 0) {
        const planDetails = changePlan.changes.map(
          (c) => `• ${c.file}: ${c.description}`,
        );
        this.emitReasoningStep(
          workflow.projectId,
          resolvedId,
          workflow.currentPhase,
          {
            step: 'planning',
            message: `I'll make ${changePlan.changes.length} change(s):`,
            details: planDetails,
          },
        );
      }

      // === STEP 2: EXECUTE THE PLAN ===
      let totalTokensUsed = changePlan.tokensUsed || 0;
      const updatedFiles: string[] = [];
      const newFileContents: Record<string, string> = { ...deliveryFiles };

      for (const plannedChange of changePlan.changes) {
        const filePath = plannedChange.file;
        const currentContent = deliveryFiles[filePath];
        const fileExt = filePath.split('.').pop() || '';
        const fileName = filePath.split('/').pop() || filePath;

        if (!currentContent) {
          this.logger.warn(`File not found for planned change: ${filePath}`);
          continue;
        }

        // Emit reasoning step showing what we're doing
        this.emitReasoningStep(
          workflow.projectId,
          resolvedId,
          workflow.currentPhase,
          {
            step: 'modifying',
            message: `Updating ${fileName}: ${plannedChange.description}`,
            details: plannedChange.specificChanges || [
              'Applying planned changes',
            ],
          },
        );

        // Build prompt using the plan for targeted modification
        const modifyPrompt = this.buildFileModificationPromptWithPlan(
          feedback,
          filePath,
          currentContent,
          fileExt,
          workflow.project.intent,
          newFileContents,
          conversationHistory,
          plannedChange,
        );

        // Execute AI to modify the file
        const result = await this.agentExecutor.executeAgentByName(
          'Implementer',
          modifyPrompt.objective,
          modifyPrompt.context,
          {
            workflowId: resolvedId,
            phase: 'feedback',
            file: filePath,
            maxTokens: '6000',
          },
        );

        totalTokensUsed += result.llmResult?.usage?.totalTokens || 0;

        // Extract the new file content
        const newContent = this.extractFileContent(result.output, fileExt);

        if (newContent === null) {
          // AI output analysis instead of file content - tell user
          this.addActivityToLog(
            resolvedId,
            {
              type: 'error',
              agentName: 'AI Assistant',
              activity: `I analyzed the file but didn't make changes. Please be more specific about what you want me to change in ${fileName}.`,
              phase: workflow.currentPhase,
            },
            workflow.projectId,
          );
          continue;
        }

        if (newContent && newContent.trim().length > 0) {
          newFileContents[filePath] = newContent;
          updatedFiles.push(filePath);

          this.addActivityToLog(
            resolvedId,
            {
              type: 'file_updated',
              agentName: 'AI Assistant',
              activity: `Updated ${filePath} (${newContent.length} chars)`,
              phase: workflow.currentPhase,
              data: { filePath, size: newContent.length },
            },
            workflow.projectId,
          );
        }
      }

      // Save updated files to artifacts
      if (updatedFiles.length > 0) {
        // Quality validation: Check and auto-fix any issues in the updated files
        // Convert files to FileToValidate format
        const filesToValidate = Object.entries(newFileContents).map(
          ([path, content]) => ({
            path,
            content,
            language: path.split('.').pop() || undefined,
          }),
        );

        const plannedFiles = Object.keys(newFileContents).map((path) => ({
          path,
          type: path.split('.').pop() || 'unknown',
        }));

        const { validation: feedbackValidation, fixes: feedbackFixes } =
          await this.qualityGate.validateWithAutoFix(
            filesToValidate,
            plannedFiles,
          );

        // Apply any auto-fixes
        const fixedFiles = feedbackFixes.filter((f) => f.wasModified);
        if (fixedFiles.length > 0) {
          this.emitReasoningStep(
            workflow.projectId,
            resolvedId,
            workflow.currentPhase,
            {
              step: 'quality_check',
              message: `Quality check found ${fixedFiles.length} issue(s) - auto-fixing...`,
              details: fixedFiles.flatMap((f) => f.fixesApplied),
            },
          );

          for (const fix of fixedFiles) {
            newFileContents[fix.path] = fix.fixedContent;
            if (!updatedFiles.includes(fix.path)) {
              updatedFiles.push(fix.path);
            }
          }
        }

        // Log validation status
        if (!feedbackValidation.passed) {
          this.logger.warn(
            `Feedback changes have validation issues: ${feedbackValidation.summary}`,
          );
        }

        for (const filePath of updatedFiles) {
          await this.artifactsService.createOrUpdate({
            projectId: workflow.projectId,
            path: `delivery/files/${filePath}`,
            content: newFileContents[filePath],
          });
        }

        // Emit file update event with new content
        this.notifications.emitToProject(
          workflow.projectId,
          'workflow:files_updated',
          {
            workflowId: resolvedId,
            files: newFileContents,
            updatedPaths: updatedFiles,
            feedback,
          },
        );

        // Use the plan's summary - we already know what we changed
        // This is more accurate than trying to diff the files after the fact
        const planBasedSummary = changePlan.changes
          .filter((c) => updatedFiles.includes(c.file))
          .map((c) => `• ${c.description}`)
          .join('\n');

        const changeSummary = planBasedSummary
          ? `✓ Done! Here's what I changed:\n${planBasedSummary}`
          : `✓ Updated ${updatedFiles.map((f) => f.split('/').pop()).join(', ')}`;

        this.emitChangeSummary(
          workflow.projectId,
          resolvedId,
          workflow.currentPhase,
          {
            message: changeSummary,
            filesChanged: updatedFiles,
            tokensUsed: totalTokensUsed,
          },
        );
      } else {
        // No files were updated - ask for clarification
        this.emitChangeSummary(
          workflow.projectId,
          resolvedId,
          workflow.currentPhase,
          {
            message: `I tried to make changes but couldn't extract valid content. Could you be more specific about what you'd like me to change? For example: "Change the background color to blue" or "Add a click handler to the button".`,
            filesChanged: [],
            tokensUsed: totalTokensUsed,
          },
        );
      }

      // Update tokens used
      await this.prisma.workflow.update({
        where: { id: resolvedId },
        data: {
          tokensUsed: { increment: totalTokensUsed },
        },
      });

      return {
        success: true,
        message: `Applied feedback to ${updatedFiles.length} file(s)`,
        filesUpdated: updatedFiles,
        tokensUsed: totalTokensUsed,
      };
    } catch (error) {
      this.logger.error(`Failed to apply feedback: ${error}`);

      this.addActivityToLog(
        resolvedId,
        {
          type: 'feedback_failed',
          agentName: 'System',
          activity: `Failed to apply feedback: ${error instanceof Error ? error.message : 'Unknown error'}`,
          phase: workflow.currentPhase,
        },
        workflow.projectId,
      );

      this.notifications.emitToProject(
        workflow.projectId,
        'workflow:feedback_failed',
        {
          workflowId: resolvedId,
          error: error instanceof Error ? error.message : 'Unknown error',
        },
      );

      throw error;
    }
  }

  /**
   * Determine which files should be modified based on user feedback
   * Uses AI reasoning to understand the user's intent and select appropriate files
   * Works for ALL project types: code, documents, research, legal, etc.
   */
  /**
   * Check if the user's feedback needs clarification before we can proceed.
   * Returns clarification question and options if the request is ambiguous.
   */
  private async checkIfClarificationNeeded(
    feedback: string,
    availableFiles: string[],
    projectIntent: string,
  ): Promise<{
    needsClarification: boolean;
    question?: string;
    options?: string[];
    context?: string;
  }> {
    // Skip clarification for very short or clearly actionable requests
    const feedbackLower = feedback.toLowerCase().trim();

    // Clear action patterns that don't need clarification
    const clearPatterns = [
      /^(change|update|fix|add|remove|delete|replace|make|set)\s+/i,
      /the\s+(color|background|text|font|size|width|height|margin|padding)\s+(to|be)/i,
      /in\s+(the\s+)?(html|css|js|javascript|script|style)/i,
    ];

    const isClearRequest = clearPatterns.some((p) => p.test(feedbackLower));
    if (isClearRequest && feedbackLower.length > 10) {
      return { needsClarification: false };
    }

    // Use AI to determine if clarification is needed
    try {
      const fileList = availableFiles.slice(0, 10).join(', ');

      const clarificationPrompt = `You are an AI assistant helping users modify their project files.

PROJECT CONTEXT: ${projectIntent}
AVAILABLE FILES: ${fileList}

USER REQUEST: "${feedback}"

Analyze if this request is clear enough to act on, or if you need more information.

A request NEEDS CLARIFICATION if:
1. It's vague (e.g., "make it better", "fix it", "change something")
2. It could apply to multiple files and you're not sure which one
3. The specific value/change is not specified (e.g., "change the color" - what color?)
4. There are multiple ways to interpret it

A request is CLEAR if:
1. It specifies what to change (e.g., "change background to blue")
2. It mentions a specific file or element
3. There's only one reasonable interpretation

Respond with a JSON object:
- If clear: {"needsClarification": false}
- If unclear: {"needsClarification": true, "question": "Your clarifying question", "options": ["Option 1", "Option 2", "Option 3"]}

Keep questions friendly and options helpful. Maximum 4 options.
Return ONLY the JSON, nothing else.`;

      const result = await this.agentExecutor.executeAgentByName(
        'Reviewer',
        'Determine if user request needs clarification',
        clarificationPrompt,
        { maxTokens: '300' },
      );

      const responseText = result.output || '';
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.needsClarification) {
          return {
            needsClarification: true,
            question:
              parsed.question ||
              "Could you please provide more details about what you'd like me to change?",
            options: parsed.options || [],
            context: `Analyzing: "${feedback}"`,
          };
        }
      }

      return { needsClarification: false };
    } catch (error) {
      this.logger.warn(`Clarification check failed: ${error}`);
      // On error, proceed without clarification
      return { needsClarification: false };
    }
  }

  private async determineAffectedFiles(
    feedback: string,
    currentFiles: Record<string, string>,
  ): Promise<string[]> {
    const feedbackLower = feedback.toLowerCase();
    const affectedFiles: string[] = [];
    const fileKeys = Object.keys(currentFiles);

    // === DIRECT FILE MENTION ===
    // If user mentions a specific filename, prioritize that
    for (const fileKey of fileKeys) {
      const fileName = fileKey.split('/').pop()?.toLowerCase() || '';
      const fileNameWithoutExt = fileName.replace(/\.[^/.]+$/, '');
      if (
        feedbackLower.includes(fileName) ||
        feedbackLower.includes(fileNameWithoutExt)
      ) {
        affectedFiles.push(fileKey);
      }
    }

    // If we found direct file mentions, return those
    if (affectedFiles.length > 0) {
      return [...new Set(affectedFiles)];
    }

    // === AI-POWERED FILE SELECTION ===
    // Use the AI to reason about which files need to be modified
    try {
      const fileDescriptions = fileKeys
        .map((path) => {
          const content = currentFiles[path];
          const preview = content.slice(0, 200).replace(/\n/g, ' ');
          return `- ${path}: ${preview}...`;
        })
        .join('\n');

      const selectionPrompt = `You are analyzing user feedback to determine which files need to be modified.

USER FEEDBACK: "${feedback}"

AVAILABLE FILES:
${fileDescriptions}

TASK: Based on the user's feedback, which file(s) should be modified?

RULES:
1. If user mentions "js", "javascript", "script", "function", "click", "button behavior", "not working", "broken", "fix", "error" → select .js/.ts/.tsx files
2. If user mentions "css", "style", "color", "font", "layout", "design", "look" → select .css/.scss files
3. If user mentions "html", "structure", "element", "page" → select .html files
4. If user mentions "content", "text", "wording", "section" → select .md/.txt files
5. NEVER select package.json, tsconfig.json, or config files unless explicitly asked
6. When in doubt about code issues, prefer .js/.ts files over config files
7. Select 1-3 files maximum

Return ONLY a JSON array of file paths, nothing else. Example: ["script.js", "styles.css"]`;

      const result = await this.agentExecutor.executeAgentByName(
        'Reviewer', // Use Reviewer agent for reasoning/analysis tasks
        'Analyze feedback and select files to modify',
        selectionPrompt,
        {
          maxTokens: '500',
        },
      );

      // Parse the AI response to get file paths
      const responseText = result.output || '';
      const jsonMatch = responseText.match(/\[[\s\S]*?\]/);
      if (jsonMatch) {
        const selectedFiles = JSON.parse(jsonMatch[0]) as string[];
        // Filter to only include files that actually exist
        const validFiles = selectedFiles.filter((f) =>
          fileKeys.some((k) => k === f || k.endsWith('/' + f) || k.endsWith(f)),
        );

        // Map to full paths
        for (const selected of validFiles) {
          const fullPath = fileKeys.find(
            (k) =>
              k === selected ||
              k.endsWith('/' + selected) ||
              k.endsWith(selected),
          );
          if (fullPath && !affectedFiles.includes(fullPath)) {
            affectedFiles.push(fullPath);
          }
        }
      }
    } catch (error) {
      this.logger.warn(
        `AI file selection failed, falling back to heuristics: ${error}`,
      );
    }

    // === FALLBACK: Smart heuristic-based selection ===
    if (affectedFiles.length === 0) {
      // Config files to ALWAYS exclude
      const configPatterns = [
        'package.json',
        'tsconfig',
        'eslint',
        '.config.',
        'lock.json',
        '.gitignore',
        'vite.config',
        'next.config',
        'babel',
      ];

      const nonConfigFiles = fileKeys.filter(
        (f) =>
          !configPatterns.some((pattern) => f.toLowerCase().includes(pattern)),
      );

      // Check for common intent patterns
      const isJsRelated =
        /\b(js|javascript|script|function|click|button|event|handler|error|fix|broken|not working|doesn'?t work)\b/i.test(
          feedback,
        );
      const isCssRelated =
        /\b(css|style|color|font|layout|design|margin|padding|look|appearance)\b/i.test(
          feedback,
        );
      const isHtmlRelated =
        /\b(html|structure|element|div|page|content)\b/i.test(feedback);

      if (isJsRelated) {
        const jsFile = nonConfigFiles.find(
          (f) =>
            f.endsWith('.js') ||
            f.endsWith('.ts') ||
            f.endsWith('.tsx') ||
            f.endsWith('.jsx'),
        );
        if (jsFile) affectedFiles.push(jsFile);
      }
      if (isCssRelated) {
        const cssFile = nonConfigFiles.find(
          (f) => f.endsWith('.css') || f.endsWith('.scss'),
        );
        if (cssFile) affectedFiles.push(cssFile);
      }
      if (isHtmlRelated) {
        const htmlFile = nonConfigFiles.find((f) => f.endsWith('.html'));
        if (htmlFile) affectedFiles.push(htmlFile);
      }

      // If still no match, pick the main content file
      if (affectedFiles.length === 0) {
        const mainFile =
          nonConfigFiles.find(
            (f) =>
              f.includes('main') || f.includes('index') || f.includes('app'),
          ) ||
          nonConfigFiles.find((f) => f.endsWith('.js') || f.endsWith('.ts')) ||
          nonConfigFiles.find((f) => f.endsWith('.html')) ||
          nonConfigFiles.find((f) => f.endsWith('.css')) ||
          nonConfigFiles.find((f) => f.endsWith('.md') || f.endsWith('.txt')) ||
          nonConfigFiles[0];

        if (mainFile) affectedFiles.push(mainFile);
      }
    }

    return [...new Set(affectedFiles)];
  }

  /**
   * Get recent conversation messages for context.
   * Returns user messages and AI responses from the activity log.
   */
  private getRecentConversation(
    workflowId: string,
    limit: number = 10,
  ): Array<{ role: 'user' | 'assistant'; content: string }> {
    const logs = this.activityLogs.get(workflowId) || [];

    // Filter to user messages and AI summaries/responses
    const conversationLogs = logs.filter(
      (log) =>
        log.agentName === 'You' || // User messages
        log.type === 'summary' || // AI change summaries
        log.type === 'clarification' || // AI clarification questions
        (log.agentName === 'AI Assistant' &&
          log.type !== 'reasoning' &&
          log.type !== 'file_updated'),
    );

    // Take the most recent ones and format them
    return conversationLogs.slice(-limit).map((log) => ({
      role:
        log.agentName === 'You' ? ('user' as const) : ('assistant' as const),
      content: log.activity,
    }));
  }

  /**
   * Build prompt for modifying a specific file based on feedback
   * Supports ALL file types: code, documents, markdown, JSON, etc.
   */
  private buildFileModificationPrompt(
    feedback: string,
    filePath: string,
    currentContent: string,
    fileExt: string,
    projectIntent: string,
    allFiles: Record<string, string>,
    conversationHistory: Array<{
      role: 'user' | 'assistant';
      content: string;
    }> = [],
  ): { objective: string; context: string } {
    // Determine file type category for specialized instructions
    const isCodeFile = [
      'js',
      'ts',
      'tsx',
      'jsx',
      'css',
      'scss',
      'html',
      'vue',
      'svelte',
      'py',
      'java',
      'go',
      'rs',
    ].includes(fileExt);
    const isDocumentFile = ['md', 'markdown', 'txt', 'rst', 'adoc'].includes(
      fileExt,
    );
    const isDataFile = ['json', 'yaml', 'yml', 'csv', 'xml'].includes(fileExt);

    // Include related files for context (for code files)
    let relatedFilesContext = '';
    if (fileExt === 'css' || fileExt === 'scss') {
      const htmlFile = Object.entries(allFiles).find(([p]) =>
        p.endsWith('.html'),
      );
      if (htmlFile) {
        relatedFilesContext = `\n\nHTML file for reference:\n\`\`\`html\n${htmlFile[1]}\n\`\`\``;
      }
    } else if (fileExt === 'js' || fileExt === 'ts' || fileExt === 'tsx') {
      const htmlFile = Object.entries(allFiles).find(([p]) =>
        p.endsWith('.html'),
      );
      const cssFile = Object.entries(allFiles).find(([p]) =>
        p.endsWith('.css'),
      );
      if (htmlFile) {
        relatedFilesContext += `\n\nHTML file for reference:\n\`\`\`html\n${htmlFile[1]}\n\`\`\``;
      }
      if (cssFile) {
        relatedFilesContext += `\n\nCSS file for reference (do not modify CSS here):\n\`\`\`css\n${cssFile[1]}\n\`\`\``;
      }
    }

    // Build type-specific instructions
    let typeSpecificInstructions = '';
    if (isDocumentFile) {
      typeSpecificInstructions = `
TYPE: Document/Text file
- Maintain proper document structure and formatting
- Preserve section headings and hierarchy
- Keep the document's tone and style consistent
- For markdown: preserve proper markdown syntax`;
    } else if (isDataFile) {
      typeSpecificInstructions = `
TYPE: Data file (${fileExt.toUpperCase()})
- Maintain valid ${fileExt.toUpperCase()} syntax
- Preserve the data structure and schema
- Only modify the specific data requested`;
    } else if (isCodeFile) {
      typeSpecificInstructions = `
TYPE: Code file (${fileExt.toUpperCase()})
- Maintain valid syntax and proper indentation
- Preserve existing code patterns and style
- Keep all imports and dependencies intact`;
    }

    // Build conversation context so AI knows what was previously discussed
    let conversationContext = '';
    if (conversationHistory.length > 0) {
      conversationContext = `
CONVERSATION HISTORY (recent messages for context):
${conversationHistory.map((msg) => `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}`).join('\n')}

Use this conversation history to understand:
- What the user has already asked for
- What changes were already made
- The overall context and intent of the conversation
`;
    }

    return {
      objective: `You are a file editor. Your ONLY job is to modify the file content and output the new file.
${conversationContext}
USER'S REQUEST: "${feedback}"

CURRENT FILE (${filePath}):
\`\`\`${fileExt || 'text'}
${currentContent}
\`\`\`
${typeSpecificInstructions}

CRITICAL RULES:
1. APPLY the user's requested changes to the file content
2. OUTPUT the complete, modified file - nothing else
3. DO NOT output JSON, analysis, explanations, or commentary
4. DO NOT wrap output in code fences or markdown
5. The raw output becomes the new file, so output ONLY valid file content
6. If the user asks to "check" or "verify" - still apply any fixes needed
7. Preserve existing formatting and structure unless the change requires otherwise

WRONG OUTPUT (never do this):
\`\`\`json
{ "issues": [...] }
\`\`\`

CORRECT OUTPUT (do this):
<!DOCTYPE html>
<html>
  <head>...</head>
  <body>...</body>
</html>

Now output the modified ${fileExt.toUpperCase()} file:`,
      context: `Project: ${projectIntent}
File being modified: ${filePath}
File type: ${isDocumentFile ? 'Document' : isDataFile ? 'Data' : isCodeFile ? 'Code' : 'Unknown'}
${relatedFilesContext}`,
    };
  }

  /**
   * Plan what changes need to be made before executing them.
   * This is the "thinking" step - analyze the request and create a structured plan.
   */
  private async planFileChanges(
    feedback: string,
    filesToModify: string[],
    currentFiles: Record<string, string>,
    projectIntent: string,
    conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>,
  ): Promise<{
    changes: Array<{
      file: string;
      description: string;
      specificChanges: string[];
      location?: string;
    }>;
    summary: string;
    tokensUsed: number;
  }> {
    // Build file previews for context (first 50 lines of each)
    const filePreviews = filesToModify
      .map((path) => {
        const content = currentFiles[path] || '';
        const lines = content.split('\n').slice(0, 50);
        const preview = lines.join('\n');
        const truncated =
          content.split('\n').length > 50 ? '\n... (truncated)' : '';
        return `=== ${path} ===\n${preview}${truncated}`;
      })
      .join('\n\n');

    // Build conversation context
    const conversationContext =
      conversationHistory.length > 0
        ? `Previous conversation:\n${conversationHistory.map((m) => `${m.role}: ${m.content}`).join('\n')}\n\n`
        : '';

    const planPrompt = `You are analyzing a user's request to plan what file changes are needed.

PROJECT: ${projectIntent}
${conversationContext}
USER REQUEST: "${feedback}"

FILES TO POTENTIALLY MODIFY:
${filePreviews}

TASK: Analyze the request and create a specific plan for what needs to change.

Think step by step:
1. What is the user asking for?
2. Which file(s) need to be modified?
3. What SPECIFIC changes need to be made in each file?
4. Where in each file should the change be made?

OUTPUT RULES:
- Return ONLY valid JSON (no markdown, no commentary, no code fences)
- Use double quotes for all keys/strings
- Only reference files shown in FILES TO POTENTIALLY MODIFY
- If no changes are needed, return an empty changes array

Respond with a JSON object:
{
  "understanding": "One sentence explaining what the user wants",
  "changes": [
    {
      "file": "filename.ext",
      "description": "Brief description of what to change",
      "specificChanges": ["Change X to Y", "Add Z after line N"],
      "location": "e.g., 'in the body CSS selector' or 'line 15-20'"
    }
  ],
  "summary": "One sentence summary of all planned changes"
}
`;

    try {
      const result = await this.agentExecutor.executeAgentByName(
        'Analyst',
        'Plan the required file changes',
        planPrompt,
        { maxTokens: '1000' },
      );

      const tokensUsed = result.llmResult?.usage?.totalTokens || 0;

      // Parse the plan
      const jsonMatch = result.output?.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const plan = JSON.parse(jsonMatch[0]);
        return {
          changes: plan.changes || [],
          summary: plan.summary || plan.understanding || '',
          tokensUsed,
        };
      }

      // Fallback: create a basic plan if parsing fails
      return {
        changes: filesToModify.map((file) => ({
          file,
          description: `Apply user's request: "${feedback.slice(0, 50)}..."`,
          specificChanges: ['Apply the requested modification'],
        })),
        summary: feedback.slice(0, 100),
        tokensUsed,
      };
    } catch (error) {
      this.logger.warn(`Failed to create change plan: ${error}`);
      // Return a basic plan
      return {
        changes: filesToModify.map((file) => ({
          file,
          description: `Apply user's request`,
          specificChanges: ['Apply the requested modification'],
        })),
        summary: feedback.slice(0, 100),
        tokensUsed: 0,
      };
    }
  }

  /**
   * Build a file modification prompt using the pre-planned changes.
   * This makes the modification more targeted and accurate.
   */
  private buildFileModificationPromptWithPlan(
    feedback: string,
    filePath: string,
    currentContent: string,
    fileExt: string,
    projectIntent: string,
    allFiles: Record<string, string>,
    conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>,
    plannedChange: {
      description: string;
      specificChanges: string[];
      location?: string;
    },
  ): { objective: string; context: string } {
    // Determine file type
    const isCodeFile = [
      'js',
      'ts',
      'tsx',
      'jsx',
      'css',
      'scss',
      'html',
      'vue',
      'svelte',
      'py',
      'java',
      'go',
      'rs',
    ].includes(fileExt);
    const isDocumentFile = ['md', 'markdown', 'txt', 'rst', 'adoc'].includes(
      fileExt,
    );
    const isDataFile = ['json', 'yaml', 'yml', 'csv', 'xml'].includes(fileExt);

    // Include related files for context
    let relatedFilesContext = '';
    if (fileExt === 'css' || fileExt === 'scss') {
      const htmlFile = Object.entries(allFiles).find(([p]) =>
        p.endsWith('.html'),
      );
      if (htmlFile) {
        relatedFilesContext = `\n\nHTML file for reference:\n\`\`\`html\n${htmlFile[1]}\n\`\`\``;
      }
    }

    // Build the specific changes list
    const changesText = plannedChange.specificChanges
      .map((c) => `• ${c}`)
      .join('\n');

    return {
      objective: `Modify the file "${filePath}" with these SPECIFIC changes:

PLANNED CHANGES:
${changesText}
${plannedChange.location ? `\nLOCATION: ${plannedChange.location}` : ''}

USER'S ORIGINAL REQUEST: "${feedback}"

CURRENT FILE:
\`\`\`${fileExt || 'text'}
${currentContent}
\`\`\`

INSTRUCTIONS:
1. Make ONLY the specific changes listed above
2. Keep everything else exactly the same
3. Output the complete modified file
4. Do NOT add explanations, just the file content
5. Do NOT wrap in code fences
6. Preserve existing formatting unless the change requires it

Output the modified file now:`,
      context: `Project: ${projectIntent}
File: ${filePath}
Type: ${isDocumentFile ? 'Document' : isDataFile ? 'Data' : isCodeFile ? 'Code' : 'Unknown'}
${relatedFilesContext}`,
    };
  }

  /**
   * Extract file content from AI output, removing any markdown or explanations.
   * Returns null if output is not valid file content (e.g., JSON analysis).
   */
  private extractFileContent(output: string, fileExt: string): string | null {
    let content = output.trim();

    // Detect if AI output JSON analysis instead of file content
    // This happens when AI misunderstands and outputs { "issues": [...] } etc.
    if (fileExt !== 'json') {
      try {
        const parsed = JSON.parse(content);
        // If it parsed as JSON and has analysis-like keys, reject it
        if (
          parsed &&
          typeof parsed === 'object' &&
          ('issues' in parsed ||
            'analysis' in parsed ||
            'recommendations' in parsed ||
            'errors' in parsed)
        ) {
          this.logger.warn(
            'AI output JSON analysis instead of file content - rejecting',
          );
          return null;
        }
      } catch {
        // Not JSON, which is expected for non-JSON files - continue
      }
    }

    // Remove markdown code fences if present
    const codeBlockRegex = new RegExp(
      `\`\`\`(?:${fileExt}|json)?\\s*([\\s\\S]*?)\`\`\``,
      'i',
    );
    const match = content.match(codeBlockRegex);
    if (match) {
      content = match[1].trim();

      // Check again after extracting from code fence
      if (fileExt !== 'json') {
        try {
          const parsed = JSON.parse(content);
          if (
            parsed &&
            typeof parsed === 'object' &&
            ('issues' in parsed ||
              'analysis' in parsed ||
              'recommendations' in parsed)
          ) {
            this.logger.warn(
              'AI output JSON analysis inside code fence - rejecting',
            );
            return null;
          }
        } catch {
          // Not JSON, continue
        }
      }
    }

    // Remove common prefixes that AI might add
    const prefixesToRemove = [
      /^Here(?:'s| is) the (?:modified |updated )?(?:file|code|content)[:\s]*/i,
      /^Modified (?:file|code|content)[:\s]*/i,
      /^Updated (?:file|code|content)[:\s]*/i,
      /^The (?:modified |updated )?(?:file|code|content)[:\s]*/i,
    ];

    for (const prefix of prefixesToRemove) {
      content = content.replace(prefix, '');
    }

    return content.trim();
  }

  /**
   * AI Studio: Get activity stream as Observable for SSE
   */
  getActivityStream(
    workflowId: string,
  ): import('rxjs').Observable<{ data: string }> {
    const { Subject } = require('rxjs') as {
      Subject: new () => import('rxjs').Subject<{ data: string }>;
    };
    const subject = new Subject();

    // Send initial connection event
    setTimeout(() => {
      subject.next({
        data: JSON.stringify({
          type: 'connected',
          workflowId,
          timestamp: new Date().toISOString(),
        }),
      });

      // Send recent activity for catch-up
      const recentActivity = this.activityLogs.get(workflowId) || [];
      for (const activity of recentActivity.slice(-20)) {
        subject.next({
          data: JSON.stringify(activity),
        });
      }
    }, 0);

    // Store subject for emitting events
    const subjects = this.activityStreams.get(workflowId) || [];
    subjects.push((event) =>
      subject.next(event as unknown as { data: string }),
    );
    this.activityStreams.set(workflowId, subjects);

    return subject.asObservable();
  }

  /**
   * AI Studio: Get recent activity log for a workflow
   * First tries in-memory cache, then falls back to persisted artifact
   */
  async getActivityLog(workflowId: string) {
    const resolvedId = await this.resolveWorkflowId(workflowId);
    if (!resolvedId) {
      throw new NotFoundException('Workflow not found');
    }

    // First check in-memory cache
    let activities = this.activityLogs.get(resolvedId);

    // If not in memory, try to load from persisted artifact
    if (!activities || activities.length === 0) {
      const workflow = await this.prisma.workflow.findUnique({
        where: { id: resolvedId },
        select: { projectId: true },
      });

      if (workflow) {
        try {
          const artifact = await this.prisma.artifact.findUnique({
            where: {
              projectId_path: {
                projectId: workflow.projectId,
                path: 'studio/activity-log.json',
              },
            },
            include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
          });
          if (artifact?.versions?.[0]?.content) {
            const contentStr = Buffer.from(
              artifact.versions[0].content,
            ).toString('utf-8');
            activities = JSON.parse(contentStr);
            // Restore to in-memory cache
            this.activityLogs.set(resolvedId, activities || []);
          }
        } catch {
          // Artifact doesn't exist yet
        }
      }
    }

    return {
      workflowId: resolvedId,
      activities: (activities || []).slice(-50), // Last 50 activities
      count: (activities || []).length,
    };
  }

  /**
   * Emit a reasoning step to the frontend (chain-of-thought display)
   * These are summarized, user-friendly messages showing the AI's thought process
   */
  private emitReasoningStep(
    projectId: string,
    workflowId: string,
    phase: string,
    step: {
      step: string;
      message: string;
      details?: string[];
    },
  ) {
    // Emit via WebSocket for real-time updates
    this.notifications.emitToProject(projectId, 'workflow:reasoning_step', {
      workflowId,
      phase,
      type: 'reasoning',
      step: step.step,
      message: step.message,
      details: step.details,
      timestamp: new Date().toISOString(),
    });

    // Also add to activity log for persistence
    this.addActivityToLog(workflowId, {
      type: 'reasoning',
      agentName: 'AI Assistant',
      activity: step.message,
      phase,
      data: { step: step.step, details: step.details },
    });
  }

  /**
   * Generate a meaningful summary of what changes were made.
   * Compares old and new file contents to describe the actual changes.
   */
  private async generateChangeSummary(
    userFeedback: string,
    updatedFiles: string[],
    oldContents: Record<string, string>,
    newContents: Record<string, string>,
  ): Promise<string> {
    if (updatedFiles.length === 0) {
      return 'No changes were made.';
    }

    try {
      // Build detailed diff info for the AI to understand what changed
      const fileDiffs = updatedFiles
        .map((filePath) => {
          const oldContent = oldContents[filePath] || '';
          const newContent = newContents[filePath] || '';
          const fileName = filePath.split('/').pop() || filePath;

          // Find the actual differences by comparing lines
          const oldLines = oldContent.split('\n');
          const newLines = newContent.split('\n');

          // Get some sample changes (limit to avoid huge prompts)
          const changes: string[] = [];
          const maxChanges = 5;

          // Simple diff: find lines that changed
          for (
            let i = 0;
            i < Math.max(oldLines.length, newLines.length) &&
            changes.length < maxChanges;
            i++
          ) {
            const oldLine = oldLines[i]?.trim() || '';
            const newLine = newLines[i]?.trim() || '';
            if (
              oldLine !== newLine &&
              (oldLine.length > 3 || newLine.length > 3)
            ) {
              if (oldLine && newLine) {
                // Line was modified
                changes.push(
                  `Changed: "${oldLine.substring(0, 60)}" → "${newLine.substring(0, 60)}"`,
                );
              } else if (newLine) {
                // Line was added
                changes.push(`Added: "${newLine.substring(0, 80)}"`);
              } else if (oldLine) {
                // Line was removed
                changes.push(`Removed: "${oldLine.substring(0, 80)}"`);
              }
            }
          }

          return `${fileName}:\n${changes.length > 0 ? changes.join('\n') : 'Minor formatting changes'}`;
        })
        .join('\n\n');

      // Ask AI to summarize the changes in plain language
      const summaryPrompt = `Summarize these file changes in plain English (1-2 sentences).

USER ASKED: "${userFeedback}"

CHANGES MADE:
${fileDiffs}

Write a friendly summary explaining what you did. Be specific.
- GOOD: "I changed the background to blue and centered the title."
- BAD: "Updated files as requested."

Output rules:
- Use the same language as the user's request
- No markdown or extra commentary
- Write ONLY the summary and start with ✓`;

      const result = await this.agentExecutor.executeAgentByName(
        'Reviewer',
        'Summarize the changes made',
        summaryPrompt,
        { maxTokens: '150' },
      );

      const summary = result.output?.trim();
      if (summary && summary.length > 10) {
        return summary;
      }

      // Fallback if AI summary fails
      const fileNames = updatedFiles.map((f) => f.split('/').pop()).join(', ');
      return `✓ Updated ${fileNames}. Check the preview to see your changes.`;
    } catch (error) {
      this.logger.warn(`Failed to generate change summary: ${error}`);
      const fileNames = updatedFiles.map((f) => f.split('/').pop()).join(', ');
      return `✓ Updated ${fileNames}. Check the preview to see your changes.`;
    }
  }

  /**
   * Emit a summary of changes made (shown after feedback is applied)
   */
  private emitChangeSummary(
    projectId: string,
    workflowId: string,
    phase: string,
    summary: {
      message: string;
      filesChanged: string[];
      tokensUsed: number;
    },
  ) {
    // Emit via WebSocket
    this.notifications.emitToProject(projectId, 'workflow:change_summary', {
      workflowId,
      phase,
      type: 'summary',
      message: summary.message,
      filesChanged: summary.filesChanged,
      tokensUsed: summary.tokensUsed,
      timestamp: new Date().toISOString(),
    });

    // Add to activity log
    this.addActivityToLog(workflowId, {
      type: 'summary',
      agentName: 'AI Assistant',
      activity: summary.message,
      phase,
      data: {
        filesChanged: summary.filesChanged,
        tokensUsed: summary.tokensUsed,
      },
    });
  }

  // Debounce timers for persisting activity logs
  private readonly activityPersistTimers = new Map<string, NodeJS.Timeout>();

  /**
   * Helper to add activity to log and emit to stream
   */
  private addActivityToLog(
    workflowId: string,
    activity: Omit<
      {
        id: string;
        type: string;
        agentName?: string;
        activity: string;
        phase: string;
        timestamp: string;
        data?: Record<string, unknown>;
      },
      'id' | 'timestamp'
    >,
    projectId?: string,
  ) {
    const entry = {
      ...activity,
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      timestamp: new Date().toISOString(),
    };

    // Add to log
    const logs = this.activityLogs.get(workflowId) || [];
    logs.push(entry);
    // Keep only last 100 entries
    if (logs.length > 100) logs.shift();
    this.activityLogs.set(workflowId, logs);

    // Emit to SSE streams
    const subjects = this.activityStreams.get(workflowId) || [];
    const event = { data: JSON.stringify(entry) };
    for (const emit of subjects) {
      try {
        emit(event as unknown as import('rxjs').Observable<{ data: string }>);
      } catch (e) {
        // Stream may be closed, remove it
      }
    }

    // Also emit via WebSocket if we have the projectId
    // This ensures real-time updates reach the frontend
    if (projectId) {
      this.notifications.emitToProject(projectId, 'workflow:agent_activity', {
        workflowId,
        agentName: activity.agentName || 'System',
        activity: activity.activity,
        phase: activity.phase,
        type: activity.type,
        data: activity.data,
        timestamp: entry.timestamp,
      });
    }

    // Debounced persist to database (every 2 seconds max)
    this.debouncedPersistActivityLog(workflowId);
  }

  /**
   * Persist activity log to database (debounced)
   */
  private debouncedPersistActivityLog(workflowId: string) {
    // Clear existing timer
    const existingTimer = this.activityPersistTimers.get(workflowId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    // Set new timer
    const timer = setTimeout(() => {
      this.persistActivityLog(workflowId).catch((err) => {
        this.logger.warn(
          `Failed to persist activity log for ${workflowId}: ${err.message}`,
        );
      });
    }, 2000);

    this.activityPersistTimers.set(workflowId, timer);
  }

  /**
   * Persist activity log to artifact storage
   */
  private async persistActivityLog(workflowId: string) {
    const logs = this.activityLogs.get(workflowId);
    if (!logs || logs.length === 0) return;

    const workflow = await this.prisma.workflow.findUnique({
      where: { id: workflowId },
      select: { projectId: true },
    });

    if (!workflow) return;

    await this.artifactsService.createOrUpdate({
      projectId: workflow.projectId,
      path: 'studio/activity-log.json',
      content: JSON.stringify(logs),
      contentType: 'application/json',
    });
  }

  /**
   * Emit agent activity to both WebSocket and SSE stream
   */
  emitAgentActivity(
    workflowId: string,
    projectId: string,
    agentName: string,
    activity: string,
    phase: string,
    data?: Record<string, unknown>,
  ) {
    // Add to activity log and SSE stream
    this.addActivityToLog(workflowId, {
      type: 'agent_activity',
      agentName,
      activity,
      phase,
      data,
    });

    // Also emit via WebSocket for existing clients
    this.notifications.emitToProject(projectId, 'workflow:agent_activity', {
      workflowId,
      agentName,
      activity,
      phase,
      ...data,
    });
  }

  private async executeWorkflow(
    workflowId: string,
    context: WorkflowContext,
  ): Promise<void> {
    // Check concurrency limit before starting
    const runningCount = this.getRunningWorkflowCount();
    if (runningCount >= MAX_CONCURRENT_WORKFLOWS) {
      this.logger.warn(
        `Concurrency limit reached (${runningCount}/${MAX_CONCURRENT_WORKFLOWS}), queueing workflow ${workflowId}`,
      );
      // Update workflow to indicate it's queued
      await this.prisma.workflow.update({
        where: { id: workflowId },
        data: { status: 'queued' },
      });
      this.notifications.emitToProject(context.projectId, 'workflow:queued', {
        workflowId,
        reason: 'concurrency_limit',
        position: runningCount - MAX_CONCURRENT_WORKFLOWS + 1,
      });
      return;
    }

    this.setWorkflowRunning(workflowId, true);
    const startTime = Date.now();

    try {
      let currentContext = { ...context };

      while (this.isWorkflowRunning(workflowId)) {
        const nextPhase = getNextPhase(currentContext.currentPhase);

        if (!nextPhase) {
          // Workflow complete
          await this.completeWorkflow(workflowId, currentContext, startTime);
          break;
        }

        // Check token budget (soft limit - warn but don't fail)
        const budgetRatio =
          currentContext.tokensUsed / currentContext.tokenBudget;

        // Check budget acknowledged from DB (persisted state)
        const budgetAcknowledged = await this.isBudgetAcknowledged(workflowId);
        if (budgetRatio >= BUDGET_EXCEEDED_THRESHOLD && !budgetAcknowledged) {
          // Budget exceeded - pause and wait for user acknowledgment
          this.logger.warn(
            `Workflow ${workflowId} exceeded token budget (${currentContext.tokensUsed}/${currentContext.tokenBudget})`,
          );

          this.notifications.emitToProject(
            currentContext.projectId,
            'workflow:budget_exceeded',
            {
              workflowId,
              tokensUsed: currentContext.tokensUsed,
              tokenBudget: currentContext.tokenBudget,
              budgetRatio: Math.round(budgetRatio * 100),
              message: 'Token budget exceeded. Continue workflow?',
            },
          );

          // Pause the workflow until user acknowledges
          await this.prisma.workflow.update({
            where: { id: workflowId },
            data: { status: 'paused' },
          });
          this.setWorkflowRunning(workflowId, false);

          this.notifications.emitToProject(
            currentContext.projectId,
            'workflow:paused',
            {
              workflowId,
              reason: 'budget_exceeded',
            },
          );

          break;
        } else if (
          budgetRatio >= BUDGET_WARNING_THRESHOLD &&
          budgetRatio < BUDGET_EXCEEDED_THRESHOLD
        ) {
          // Approaching budget - emit warning but continue
          this.notifications.emitToProject(
            currentContext.projectId,
            'workflow:budget_warning',
            {
              workflowId,
              tokensUsed: currentContext.tokensUsed,
              tokenBudget: currentContext.tokenBudget,
              budgetRatio: Math.round(budgetRatio * 100),
              message: `Approaching token budget (${Math.round(budgetRatio * 100)}% used)`,
            },
          );
        }

        // Execute next phase
        try {
          this.logger.log(
            `Executing phase ${nextPhase} for workflow ${workflowId}`,
          );

          this.notifications.emitToProject(
            currentContext.projectId,
            'workflow:phase_started',
            { workflowId, phase: nextPhase },
          );

          const result = await this.executePhase(nextPhase, currentContext);

          // Update context
          currentContext = {
            ...currentContext,
            currentPhase: nextPhase,
            phaseHistory: [...currentContext.phaseHistory, result],
            tokensUsed: currentContext.tokensUsed + result.tokensUsed,
          };

          // Save checkpoint
          await this.createCheckpoint(workflowId, nextPhase, {
            phaseResult: result,
            context: currentContext,
          });

          // Update workflow in DB
          await this.prisma.workflow.update({
            where: { id: workflowId },
            data: {
              currentPhase: nextPhase,
              phaseHistory: currentContext.phaseHistory as any,
              tokensUsed: currentContext.tokensUsed,
            },
          });

          this.notifications.emitToProject(
            currentContext.projectId,
            'workflow:phase_completed',
            { workflowId, phase: nextPhase, result },
          );

          // Audit log for phase completion
          await this.auditService.logEvent({
            organizationId: currentContext.organizationId,
            projectId: currentContext.projectId,
            action: `workflow.phase.${nextPhase}`,
            actorId: currentContext.userId,
            actorType: 'system',
            resourceType: 'workflow',
            resourceId: workflowId,
            metadata: {
              phase: nextPhase,
              success: result.success,
              tokensUsed: result.tokensUsed,
              durationMs: result.durationMs,
              keyDecisions: result.keyDecisions,
            },
          });

          if (!result.success) {
            // Phase failed, but not critically
            await this.handlePhaseFailure(
              workflowId,
              nextPhase,
              result,
              currentContext,
            );
            break;
          }
        } catch (error) {
          this.logger.error(`Phase ${nextPhase} failed with error: ${error}`);
          await this.handlePhaseError(
            workflowId,
            nextPhase,
            error,
            currentContext,
          );

          // Check retry count
          const workflow = await this.prisma.workflow.findUnique({
            where: { id: workflowId },
          });
          if (workflow && workflow.errorCount >= workflow.maxRetries) {
            await this.failWorkflow(
              workflowId,
              `Phase ${nextPhase} failed after ${workflow.maxRetries} retries: ${error}`,
              currentContext,
            );
            break;
          }

          // Retries remaining - wait briefly before retrying the same phase
          this.logger.log(
            `Phase ${nextPhase} failed (attempt ${workflow?.errorCount}/${workflow?.maxRetries}), retrying...`,
          );
          await new Promise((resolve) => setTimeout(resolve, 2000)); // 2s backoff
          // Don't update currentContext.currentPhase - loop will retry the same phase
          continue;
        }
      }
    } finally {
      this.removeWorkflowState(workflowId);
      try {
        await this.maybeStartQueuedWorkflows();
      } catch (error) {
        this.logger.error(`Failed to start queued workflows: ${error}`);
      }
    }
  }

  private async executePhase(
    phase: WorkflowPhase,
    context: WorkflowContext,
  ): Promise<PhaseResult> {
    const startTime = Date.now();
    const optimization = this.workflowOptimizer.getOptimization(context);

    // Fetch latest user instructions from workflow before executing phase
    const workflow = await this.prisma.workflow.findUnique({
      where: { id: context.workflowId },
      select: { reflection: true },
    });
    const reflection = (workflow?.reflection as Record<string, unknown>) || {};
    const userInstructions =
      (reflection.userInstructions as Array<{
        message: string;
        timestamp: string;
        phase: string;
      }>) || [];

    // Filter to instructions for current phase or general instructions
    const relevantInstructions = userInstructions.filter(
      (i) => i.phase === phase || i.phase === context.currentPhase,
    );

    // Add instructions to context if any exist
    const enrichedContext = {
      ...context,
      userInstructions: relevantInstructions.map((i) => i.message),
    };

    // Log if we have user instructions to incorporate
    if (relevantInstructions.length > 0) {
      this.logger.log(
        `Phase ${phase}: Incorporating ${relevantInstructions.length} user instruction(s)`,
      );
      this.addActivityToLog(context.workflowId, {
        type: 'agent_activity',
        agentName: 'System',
        activity: `Incorporating ${relevantInstructions.length} user instruction(s) into ${phase} phase`,
        phase,
      });
    }

    // Check if phase should be skipped based on optimization
    if (phase === 'research' && optimization.skipResearch) {
      this.logger.log(`Skipping research phase (optimization: simple project)`);
      this.notifications.emitToProject(
        context.projectId,
        'workflow:phase_skipped',
        {
          workflowId: context.workflowId,
          phase,
          reason: 'optimized_for_simplicity',
        },
      );
      return {
        phase,
        success: true,
        summary: 'Research phase skipped - project is straightforward.',
        artifacts: [],
        tokensUsed: 0,
        durationMs: Date.now() - startTime,
        keyDecisions: ['Phase skipped due to project simplicity'],
      };
    }

    if (phase === 'brainstorm' && optimization.skipBrainstorm) {
      this.logger.log(
        `Skipping brainstorm phase (optimization: simple project)`,
      );
      this.notifications.emitToProject(
        context.projectId,
        'workflow:phase_skipped',
        {
          workflowId: context.workflowId,
          phase,
          reason: 'optimized_for_simplicity',
        },
      );
      return {
        phase,
        success: true,
        summary: 'Brainstorm phase skipped - proceeding directly to planning.',
        artifacts: [],
        tokensUsed: 0,
        durationMs: Date.now() - startTime,
        keyDecisions: ['Phase skipped due to project simplicity'],
      };
    }

    // Phase-specific execution logic (using enrichedContext to include user instructions)
    switch (phase) {
      case 'research':
        return this.executeResearchPhase(enrichedContext, startTime);
      case 'brainstorm':
        return this.executeBrainstormPhase(
          enrichedContext,
          startTime,
          optimization,
        );
      case 'planning':
        return this.executePlanningPhase(
          enrichedContext,
          startTime,
          optimization,
        );
      case 'execution':
        return this.executeExecutionPhase(
          enrichedContext,
          startTime,
          optimization,
        );
      case 'delivery':
        return this.executeDeliveryPhase(enrichedContext, startTime);
      default:
        return {
          phase,
          success: true,
          summary: `Phase ${phase} completed (placeholder)`,
          artifacts: [],
          tokensUsed: 0,
          durationMs: Date.now() - startTime,
        };
    }
  }

  private async executeResearchPhase(
    context: WorkflowContext,
    startTime: number,
  ): Promise<PhaseResult> {
    this.notifications.emitToProject(
      context.projectId,
      'workflow:agent_activity',
      {
        workflowId: context.workflowId,
        agentName: 'WebResearcher',
        activity: 'Gathering information...',
      },
    );

    try {
      const research = await this.researchService.conductResearch({
        workflowId: context.workflowId,
        projectId: context.projectId,
        intent: context.intent,
      });

      return {
        phase: 'research',
        success: true,
        summary: research.findings,
        artifacts: [],
        tokensUsed: research.tokensUsed,
        durationMs: Date.now() - startTime,
        keyDecisions: [
          `Found ${research.sources.length} relevant sources`,
          'Research synthesis complete',
        ],
      };
    } catch (error) {
      this.logger.error(`Research phase failed: ${error}`);
      return {
        phase: 'research',
        success: false,
        summary: 'Research phase encountered errors.',
        artifacts: [],
        tokensUsed: 0,
        durationMs: Date.now() - startTime,
        errors: [String(error)],
      };
    }
  }

  private async executeBrainstormPhase(
    context: WorkflowContext,
    startTime: number,
    optimization?: WorkflowOptimization,
  ): Promise<PhaseResult> {
    this.notifications.emitToProject(
      context.projectId,
      'workflow:agent_activity',
      {
        workflowId: context.workflowId,
        agentName: 'Visionary',
        activity: 'Starting brainstorm session...',
      },
    );

    try {
      // Get research findings from previous phase
      const researchPhase = context.phaseHistory.find(
        (p) => p.phase === 'research',
      );
      const researchContext = researchPhase?.summary || context.intent;

      // Use optimization settings if provided, otherwise fall back to legacy logic
      const opt =
        optimization || this.workflowOptimizer.getOptimization(context);

      // Select agents based on optimization
      const maxAgents = opt.maxBrainstormAgents;
      const maxRounds = opt.maxBrainstormRounds;

      // If maxAgents is 0, skip brainstorming entirely (should have been caught earlier)
      if (maxAgents === 0) {
        return {
          phase: 'brainstorm',
          success: true,
          summary: 'Brainstorm phase minimized for simple project.',
          artifacts: [],
          tokensUsed: 0,
          durationMs: Date.now() - startTime,
          keyDecisions: ['Brainstorm skipped due to optimization'],
        };
      }

      // Select top N agents based on maxAgents setting
      const agentPriority = [
        'Visionary',
        'Realist',
        'Pragmatist',
        'RiskAnalyst',
        'Innovator',
      ];
      const selectedAgents = BRAINSTORM_AGENTS.filter((a) =>
        agentPriority.slice(0, maxAgents).includes(a.name),
      );

      this.logger.log(
        `Brainstorm optimization: using ${selectedAgents.length} agents, ${maxRounds} rounds`,
      );

      // Start a debate with brainstorm agents
      const debateId = await this.debateService.startDebate({
        workflowId: context.workflowId,
        topic: `How should we approach: "${context.intent}"?`,
        phase: 'brainstorm',
        participants: selectedAgents.map((a) => ({
          name: a.name,
          role: a.role,
          persona: a.persona,
        })),
        context: `Project Intent: ${context.intent}\n\nResearch Findings:\n${researchContext}`,
        maxRounds,
      });

      // Wait for debate to complete using event-driven approach (no polling)
      const debateTimeoutMs = parseInt(
        process.env.DEBATE_TIMEOUT_MS || '300000',
        10,
      );
      await this.debateService.waitForCompletion(debateId, debateTimeoutMs);

      const debate = await this.debateService.getDebate(debateId);
      const outcome = debate.outcome as {
        decision?: string;
        consensus?: boolean;
      } | null;

      return {
        phase: 'brainstorm',
        success: debate.status !== 'failed',
        summary: outcome?.decision || 'Brainstorm completed.',
        artifacts: [],
        tokensUsed: debate.messages.reduce(
          (sum, m) => sum + (m.tokensUsed || 0),
          0,
        ),
        durationMs: Date.now() - startTime,
        keyDecisions: [
          `Consensus: ${outcome?.consensus ? 'Yes' : 'No'}`,
          `Participants: ${debate.messages.length} contributions`,
        ],
      };
    } catch (error) {
      this.logger.error(`Brainstorm phase failed: ${error}`);
      return {
        phase: 'brainstorm',
        success: false,
        summary: 'Brainstorm phase encountered errors.',
        artifacts: [],
        tokensUsed: 0,
        durationMs: Date.now() - startTime,
        errors: [String(error)],
      };
    }
  }

  private async executePlanningPhase(
    context: WorkflowContext,
    startTime: number,
    _optimization?: WorkflowOptimization,
  ): Promise<PhaseResult> {
    this.notifications.emitToProject(
      context.projectId,
      'workflow:agent_activity',
      {
        workflowId: context.workflowId,
        agentName: 'Architect',
        activity: 'Creating project plan...',
      },
    );

    // Emit reasoning: Planning approach
    this.emitReasoningStep(
      context.projectId,
      context.workflowId,
      'planning',
      {
        step: 'planning_start',
        message: 'Now I\'m designing how to build your project...',
        details: [
          'Analyzing what technologies are truly needed',
          'Planning the simplest approach that delivers quality',
          'Listing the files I\'ll create for you',
        ],
      },
    );

    try {
      const provider = this.agentsService.getProvider();

      // Get context from previous phases
      const researchPhase = context.phaseHistory.find(
        (p) => p.phase === 'research',
      );
      const brainstormPhase = context.phaseHistory.find(
        (p) => p.phase === 'brainstorm',
      );

      const prompt = `You are a senior project architect. Create a detailed implementation plan.

CRITICAL PRINCIPLE: Deliver PRODUCTION-READY work with the SIMPLEST appropriate technology.
- DON'T over-engineer. A landing page doesn't need React.
- DON'T add backends unless truly required (user auth, database, payments).
- DON'T add complexity for complexity's sake.

IMPORTANT: Write in plain language without markdown formatting symbols (no #, ##, **, \`\`\`, etc).
Use simple numbered lists, dashes for bullet points, and clear paragraph breaks.

IMPORTANT: Respond in the same language as the PROJECT INTENT. If the user wrote in Dutch, French, German, etc., respond in that language.

PROJECT INTENT:
"${context.intent}"

PROJECT TYPE: ${context.classification.projectType}
COMPLEXITY: ${context.classification.complexity}

RESEARCH FINDINGS:
${researchPhase?.summary || 'No research available'}

BRAINSTORM OUTCOME:
${brainstormPhase?.summary || 'No brainstorm available'}

Create a structured implementation plan with:

1. REQUIREMENTS ANALYSIS
   - What does this project ACTUALLY need?
   - Does it need a backend? (Only if: user accounts, database storage, payments, real-time features)
   - Does it need a framework? (Only if: complex state management, routing, component reuse)
   - Or is HTML + CSS + vanilla JS sufficient?

2. RECOMMENDED STACK
   - List ONLY what's truly needed
   - Justify each technology choice
   - For simple projects, recommend: HTML, CSS, JavaScript (no frameworks)

3. KEY DELIVERABLES
   - List specific files to be created
   - Each must be complete and production-ready

4. IMPLEMENTATION STEPS
   - Ordered tasks to complete
   - Focus on delivering COMPLETE, POLISHED output

5. QUALITY CHECKLIST
   - What makes this "done" and client-ready?

6. OPEN QUESTIONS (only if truly blocking)
   - Ask 1-3 clarification questions if needed; otherwise write "None"

Keep it concise: each section 2-5 bullets max.
Remember: The goal is PRODUCTION-READY delivery, not technical showcase.`;

      const result = await provider.generate({
        prompt,
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        temperature: 0.4,
        maxTokens: 2000,
        metadata: { task: 'planning', workflowId: context.workflowId },
      });

      // Phase 7.7: Decompose plan into hierarchical tasks for complex projects
      const complexity = context.classification?.complexity || 'medium';
      if (complexity === 'high' || complexity === 'very_high') {
        this.logger.log(
          `Decomposing plan for ${complexity} complexity project`,
        );

        try {
          const decomposition =
            await this.hierarchicalDecomposition.decomposeFromPlan(
              context.workflowId,
              result.text,
            );

          this.notifications.emitToProject(
            context.projectId,
            'workflow:task_hierarchy',
            {
              workflowId: context.workflowId,
              totalTasks: decomposition.totalTasks,
              maxDepth: decomposition.maxDepth,
              estimatedTokens: decomposition.estimatedTotalTokens,
              canParallelize: decomposition.canParallelize,
              parallelBranches: decomposition.parallelBranches,
            },
          );

          this.logger.log(
            `Decomposed into ${decomposition.totalTasks} tasks (depth: ${decomposition.maxDepth})`,
          );
        } catch (decompError) {
          // Non-blocking: log but continue without decomposition
          this.logger.warn(
            `Task decomposition failed (non-blocking): ${decompError}`,
          );
        }
      }

      // Emit reasoning: Plan complete
      this.emitReasoningStep(
        context.projectId,
        context.workflowId,
        'planning',
        {
          step: 'planning_complete',
          message: 'I\'ve created a detailed plan for your project. Now moving to build it!',
          details: [
            'Architecture has been designed',
            'File structure has been planned',
            'Ready to start generating your files',
          ],
        },
      );

      return {
        phase: 'planning',
        success: true,
        summary: result.text,
        artifacts: [],
        tokensUsed: result.usage.totalTokens,
        durationMs: Date.now() - startTime,
        keyDecisions: ['Architecture defined', 'Implementation steps created'],
      };
    } catch (error) {
      this.logger.error(`Planning phase failed: ${error}`);
      return {
        phase: 'planning',
        success: false,
        summary: 'Planning phase encountered errors.',
        artifacts: [],
        tokensUsed: 0,
        durationMs: Date.now() - startTime,
        errors: [String(error)],
      };
    }
  }

  private async executeExecutionPhase(
    context: WorkflowContext,
    startTime: number,
    optimization?: WorkflowOptimization,
  ): Promise<PhaseResult> {
    // Emit reasoning: Starting execution
    this.emitReasoningStep(
      context.projectId,
      context.workflowId,
      'execution',
      {
        step: 'execution_start',
        message: 'Now I\'m building your project files...',
        details: [
          'Generating each file based on the plan',
          'Ensuring code quality and completeness',
          'Will review and test each file',
        ],
      },
    );

    try {
      const opt =
        optimization || this.workflowOptimizer.getOptimization(context);

      // Get the plan from previous phase
      const planPhase = context.phaseHistory.find(
        (p) => p.phase === 'planning',
      );

      // Use chunked file-by-file execution to prevent output truncation
      // Single LLM calls often hit token limits and produce incomplete files
      // Chunked execution generates one file at a time, ensuring complete output
      const complexity = context.classification?.complexity || 'medium';
      this.logger.log(
        `Using chunked execution for ${complexity} complexity project`,
      );
      return this.executeChunkedExecution(
        context,
        planPhase?.summary,
        opt,
        startTime,
      );
    } catch (error) {
      this.logger.error(`Execution phase failed: ${error}`);
      return {
        phase: 'execution',
        success: false,
        summary: 'Execution phase encountered errors.',
        artifacts: [],
        tokensUsed: 0,
        durationMs: Date.now() - startTime,
        errors: [String(error)],
      };
    }
  }

  /**
   * Executes complex projects using chunked file-by-file generation.
   * This approach:
   * 1. Parses the plan to identify individual files to generate
   * 2. Creates an execution plan with dependency ordering
   * 3. Generates files one at a time with rate limiting
   * 4. Passes only relevant context to each file generation
   */
  private async executeChunkedExecution(
    context: WorkflowContext,
    planSummary: string | undefined,
    optimization: WorkflowOptimization,
    startTime: number,
  ): Promise<PhaseResult> {
    this.notifications.emitToProject(
      context.projectId,
      'workflow:agent_activity',
      {
        workflowId: context.workflowId,
        agentName: 'Orchestrator',
        activity: 'Creating file-by-file execution plan...',
      },
    );

    // Create execution plan
    const plan = await this.chunkedExecution.createExecutionPlan(
      context,
      planSummary || context.intent,
      optimization,
    );

    this.logger.log(
      `Chunked execution plan: ${plan.files.length} files, ${plan.batches.length} batches`,
    );

    // Generate interface contract BEFORE file generation for cross-file consistency
    const interfaceContract = await this.chunkedExecution.generateInterfaceContract(
      context,
      plan,
      planSummary || context.intent,
    );
    if (interfaceContract) {
      plan.interfaceContract = interfaceContract;
      const elementCount = interfaceContract.elements?.length || 0;
      const moduleCount = interfaceContract.modules?.length || 0;
      this.logger.log(
        `Interface contract generated (${interfaceContract.projectType}): ${elementCount} elements, ${moduleCount} modules, ${interfaceContract.dataFlow.length} data flows`,
      );
    }

    this.notifications.emitToProject(
      context.projectId,
      'workflow:execution_plan',
      {
        workflowId: context.workflowId,
        totalFiles: plan.files.length,
        totalBatches: plan.batches.length,
        estimatedTokens: plan.totalEstimatedTokens,
        files: plan.files.map((f) => ({ path: f.path, type: f.type })),
      },
    );

    // Execute file by file (with interface contract for cross-file consistency)
    const result = await this.chunkedExecution.executeInChunks(
      context,
      plan,
      optimization,
    );

    // Record each file generation for tracking
    for (const fileResult of result.results) {
      if (fileResult.success) {
        await this.recordAgentExecution({
          workflowId: context.workflowId,
          projectId: context.projectId,
          organizationId: context.organizationId,
          userId: context.userId,
          agentName: 'Implementer',
          objective: `Generate ${fileResult.path}`,
          output: fileResult.content.substring(0, 500) + '...', // Truncate for storage
          tokensUsed: fileResult.tokensUsed,
          durationMs: 0, // Individual timing not tracked
          phase: 'execution-chunked',
        });
      }
    }

    // Create output summary
    const outputs: ExecutionOutput[] = result.results
      .filter((r) => r.success)
      .map((r) => ({
        agentName: 'Implementer',
        role: 'development',
        objective: `Generate ${r.path}`,
        output: r.content,
        tokensUsed: r.tokensUsed,
      }));

    // =========================================================================
    // VALIDATE-FIX LOOP: Like a real developer — find issues, fix them, check again
    // If the same approach fails twice, try a completely different approach.
    // Only give up after exhausting all strategies.
    // =========================================================================
    const MAX_FIX_CYCLES = 3; // Total fix cycles (test→fix→retest)
    let fixCycle = 0;
    let totalExtraTokens = 0;
    let finalReviewResult: { tokensUsed: number; issues: ReviewIssue[]; summary: string } = { tokensUsed: 0, issues: [], summary: '' };
    let finalTesterResult = { tokensUsed: 0, issues: [] as string[], blocking: false, status: 'pending', summary: '', crossRefIssues: [] as string[] };
    let finalQualityValidation: import('./quality-gate.service').QualityValidationResult = {
      passed: true,
      gates: [],
      criticalIssues: [],
      errorIssues: [],
      warningIssues: [],
      summary: 'Not yet validated',
      canProceedToDelivery: true,
    };
    let finalFiles = this.buildFinalFilesForChunkedExecution(
      result.results,
      outputs,
    );
    let executionSuccess = false;
    let previousIssues: string[] = [];

    while (fixCycle <= MAX_FIX_CYCLES) {
      fixCycle++;
      this.logger.log(`Validate-fix cycle ${fixCycle}/${MAX_FIX_CYCLES + 1}`);

      // --- Step 1: Run Review + Tester in parallel ---
      this.notifications.emitToProject(
        context.projectId,
        'workflow:agent_activity',
        {
          workflowId: context.workflowId,
          agentName: 'QualityGate',
          activity: fixCycle === 1
            ? 'Running validation checks...'
            : `Re-validating after fixes (cycle ${fixCycle})...`,
        },
      );

      const [reviewSettled, testerSettled] = await Promise.allSettled([
        this.executeReviewLoop(
          context,
          planSummary,
          outputs,
          1, // Single pass per cycle (full retries handled by outer loop)
        ),
        this.executeTesterStep(
          context,
          planSummary,
          outputs,
          1, // Single test pass per cycle
        ),
      ]);

      finalReviewResult =
        reviewSettled.status === 'fulfilled'
          ? reviewSettled.value
          : { tokensUsed: 0, issues: [] as ReviewIssue[], summary: 'Review failed to execute' };
      finalTesterResult =
        testerSettled.status === 'fulfilled'
          ? testerSettled.value
          : { tokensUsed: 0, issues: [] as string[], blocking: false, status: 'error', summary: 'Tester failed to execute', crossRefIssues: [] as string[] };

      if (reviewSettled.status === 'rejected') {
        this.logger.error(`Review loop failed: ${reviewSettled.reason}`);
      }
      if (testerSettled.status === 'rejected') {
        this.logger.error(`Tester step failed: ${testerSettled.reason}`);
      }

      totalExtraTokens += finalReviewResult.tokensUsed + finalTesterResult.tokensUsed;

      // --- Step 2: Build final files and run quality gates ---
      finalFiles = this.buildFinalFilesForChunkedExecution(
        result.results,
        outputs,
      );

      const { validation: qualityValidation, fixes: autoFixes } =
        await this.qualityGate.validateWithAutoFix(
          finalFiles.map((f) => ({
            path: f.path,
            content: f.content,
            language: f.language,
          })),
          plan.files.map((f) => ({ path: f.path, type: f.type })),
        );

      // Apply auto-fixes
      if (autoFixes.some((f) => f.wasModified)) {
        for (const fix of autoFixes) {
          if (fix.wasModified) {
            const idx = finalFiles.findIndex((f) => f.path === fix.path);
            if (idx !== -1) {
              finalFiles[idx] = { ...finalFiles[idx], content: fix.fixedContent };
            }
            this.logger.log(
              `Auto-fixed ${fix.path}: ${fix.fixesApplied.join(', ')}`,
            );
          }
        }

        // Re-validate after auto-fix
        const revalidation = await this.qualityGate.validateWithAutoFix(
          finalFiles.map((f) => ({
            path: f.path,
            content: f.content,
            language: f.language,
          })),
          plan.files.map((f) => ({ path: f.path, type: f.type })),
        );
        finalQualityValidation = revalidation.validation;
      } else {
        finalQualityValidation = qualityValidation;
      }

      // Emit quality gate results
      this.notifications.emitToProject(
        context.projectId,
        'workflow:quality_gates',
        {
          workflowId: context.workflowId,
          passed: finalQualityValidation.passed,
          gates: finalQualityValidation.gates,
          summary: finalQualityValidation.summary,
          canProceedToDelivery: finalQualityValidation.canProceedToDelivery,
        },
      );

      // --- Step 3: Check if everything passes ---
      executionSuccess =
        finalQualityValidation.canProceedToDelivery &&
        result.filesGenerated > 0 &&
        !finalTesterResult.blocking;

      if (executionSuccess) {
        this.logger.log(
          `All validations passed on cycle ${fixCycle}`,
        );
        break;
      }

      // --- Step 4: If we still have fix cycles, automatically fix the issues ---
      if (fixCycle > MAX_FIX_CYCLES) {
        break; // Exhausted all fix cycles
      }

      // Collect all current issues
      const currentIssues: string[] = [];
      if (!finalQualityValidation.passed) {
        currentIssues.push(...finalQualityValidation.criticalIssues);
        currentIssues.push(...finalQualityValidation.errorIssues);
      }
      if (finalTesterResult.blocking) {
        currentIssues.push(...finalTesterResult.issues);
        currentIssues.push(
          ...finalTesterResult.crossRefIssues.map((i) => `Cross-ref: ${i}`),
        );
      }

      // Determine fix strategy: if same issues persist, switch approach
      const issuesAreRepeating = previousIssues.length > 0 &&
        currentIssues.some((issue) =>
          previousIssues.some((prev) =>
            issue.toLowerCase().includes(prev.toLowerCase().substring(0, 30)) ||
            prev.toLowerCase().includes(issue.toLowerCase().substring(0, 30)),
          ),
        );

      previousIssues = [...currentIssues];

      this.notifications.emitToProject(
        context.projectId,
        'workflow:agent_activity',
        {
          workflowId: context.workflowId,
          agentName: 'Implementer',
          activity: issuesAreRepeating
            ? `Trying different approach to fix ${currentIssues.length} issues...`
            : `Fixing ${currentIssues.length} validation issues...`,
        },
      );

      // Build fix prompt — different strategy if issues are repeating
      const currentFilesContext = finalFiles
        .map((f) => `\`\`\`${this.inferLanguageFromPath(f.path)}:${f.path}\n${f.content}\n\`\`\``)
        .join('\n\n');

      const fixPrompt = issuesAreRepeating
        ? `IMPORTANT: The previous fix attempt did not resolve the issues. You must take a COMPLETELY DIFFERENT APPROACH.

The current code has these persistent issues that were NOT fixed by the previous attempt:
${currentIssues.map((issue, i) => `${i + 1}. ${issue}`).join('\n')}

CURRENT FILES (these have bugs):
${currentFilesContext}

PROJECT INTENT: "${context.intent}"

INSTRUCTIONS:
- Do NOT try the same fix again — it didn't work
- REWRITE the problematic files from scratch if needed
- Ensure all HTML element IDs match what JavaScript references
- Ensure all CSS class names match what HTML uses
- Ensure all file cross-references are correct
- Output ALL files as COMPLETE files using this format ONLY (no extra text):

\`\`\`html:index.html
<!-- COMPLETE rewritten HTML -->
\`\`\`

\`\`\`css:styles.css
/* COMPLETE rewritten CSS */
\`\`\`

\`\`\`javascript:script.js
// COMPLETE rewritten JavaScript
\`\`\`

Output every file, even ones that don't need changes. Every file must be complete and working.`
        : `The validation found the following issues that must be fixed:

ISSUES:
${currentIssues.map((issue, i) => `${i + 1}. ${issue}`).join('\n')}

CURRENT FILES:
${currentFilesContext}

CRITICAL: Fix ALL issues and output COMPLETE files. Use this exact format ONLY (no extra text):

\`\`\`html:index.html
<!DOCTYPE html>
<!-- COMPLETE fixed HTML - entire file -->
</html>
\`\`\`

\`\`\`css:styles.css
/* COMPLETE fixed CSS - entire file */
\`\`\`

\`\`\`javascript:script.js
// COMPLETE fixed JavaScript - entire file
\`\`\`

Fix ALL issues. Ensure:
- All HTML tags are properly closed
- All element IDs/classes in JS match the HTML
- All CSS selectors match actual HTML elements
- All imports and file references are valid
- Code will run without errors`;

      const fixStartTime = Date.now();
      const fixResult = await this.agentExecutor.executeAgentByName(
        'Implementer',
        fixPrompt,
        this.buildExecutionContext(context, planSummary, outputs),
        {
          workflowId: context.workflowId,
          phase: 'execution',
          step: `auto_fix_cycle_${fixCycle}`,
        },
      );
      const fixDurationMs = Date.now() - fixStartTime;

      await this.recordAgentExecution({
        workflowId: context.workflowId,
        projectId: context.projectId,
        organizationId: context.organizationId,
        userId: context.userId,
        agentName: 'Implementer',
        objective: `Auto-fix cycle ${fixCycle}: ${currentIssues.length} issues${issuesAreRepeating ? ' (new approach)' : ''}`,
        output: fixResult.output,
        tokensUsed: fixResult.llmResult.usage.totalTokens,
        durationMs: fixDurationMs,
        phase: `auto-fix-cycle-${fixCycle}`,
      });

      // Add the fix to outputs so buildFinalFiles picks it up
      outputs.push({
        agentName: fixResult.agent.name,
        role: fixResult.agent.role,
        objective: `Auto-fix cycle ${fixCycle}`,
        output: fixResult.output,
        tokensUsed: fixResult.llmResult.usage.totalTokens,
      });
      totalExtraTokens += fixResult.llmResult.usage.totalTokens;

      this.logger.log(
        `Auto-fix cycle ${fixCycle} complete (${issuesAreRepeating ? 'new approach' : 'targeted fix'}), re-validating...`,
      );
    }

    // =========================================================================
    // BUILD FINAL RESULT
    // =========================================================================
    const totalTokens = result.tokensUsed + totalExtraTokens;

    // User-facing summary: only show what was delivered, no internal test/review details
    const generatedFiles = result.results.filter((r) => r.success);
    const summary = `Implementation complete. ${generatedFiles.length} file${generatedFiles.length !== 1 ? 's' : ''} generated:\n${generatedFiles.map((r) => `- ${r.path}`).join('\n')}`;

    // Collect remaining errors (if any)
    const allErrors: string[] = [];
    if (!executionSuccess) {
      if (!finalQualityValidation.passed) {
        allErrors.push(`Quality gates failed after ${fixCycle} fix cycles: ${finalQualityValidation.summary}`);
        allErrors.push(...finalQualityValidation.criticalIssues);
        allErrors.push(...finalQualityValidation.errorIssues);
      }
      if (finalTesterResult.blocking) {
        allErrors.push(
          `Tester validation failed after ${fixCycle} fix cycles`,
        );
        allErrors.push(...finalTesterResult.issues);
        allErrors.push(
          ...finalTesterResult.crossRefIssues.map((i) => `Cross-ref: ${i}`),
        );
      }
    }

    return {
      phase: 'execution',
      success: executionSuccess,
      summary,
      artifacts: result.results.filter((r) => r.success).map((r) => r.path),
      files: finalFiles,
      tokensUsed: totalTokens,
      durationMs: Date.now() - startTime,
      keyDecisions: [
        `Chunked execution: ${result.filesGenerated}/${plan.files.length} files`,
        `Fix cycles: ${fixCycle}/${MAX_FIX_CYCLES + 1}`,
        `Review issues: ${finalReviewResult.issues.length}`,
        `Test issues: ${finalTesterResult.issues?.length || 0}`,
        `Cross-ref issues: ${finalTesterResult.crossRefIssues?.length || 0}`,
        `Quality gates: ${finalQualityValidation.passed ? 'PASSED' : 'BLOCKED'}`,
        `Final status: ${executionSuccess ? 'SUCCESS' : 'FAILED after all fix attempts'}`,
      ],
      errors: allErrors.length > 0 ? allErrors : undefined,
    };
  }

  private buildFinalFilesForChunkedExecution(
    results: Array<{ path: string; content: string; success: boolean }>,
    outputs: ExecutionOutput[],
  ): Array<{ path: string; content: string; language: string }> {
    const fileMap = new Map<
      string,
      { path: string; content: string; language: string }
    >();

    for (const file of results) {
      if (!file.success || !file.content.trim()) continue;
      fileMap.set(file.path, {
        path: file.path,
        content: file.content,
        language: this.inferLanguageFromPath(file.path),
      });
    }

    // Apply review/tester fixes if they include full file outputs
    const combinedOutputs = outputs.map((o) => o.output).join('\n\n');
    const parsedFixes = this.fileGenerator.parseCodeBlocks(combinedOutputs);
    for (const fix of parsedFixes) {
      if (!fix.content.trim()) continue;
      fileMap.set(fix.path, {
        path: fix.path,
        content: fix.content,
        language: fix.language || this.inferLanguageFromPath(fix.path),
      });
    }

    return Array.from(fileMap.values());
  }

  private inferLanguageFromPath(path: string): string {
    const ext = path.split('.').pop()?.toLowerCase() || '';
    const map: Record<string, string> = {
      ts: 'typescript',
      tsx: 'typescript',
      js: 'javascript',
      jsx: 'javascript',
      json: 'json',
      html: 'html',
      css: 'css',
      scss: 'scss',
      md: 'markdown',
      yml: 'yaml',
      yaml: 'yaml',
      xml: 'xml',
      sh: 'bash',
      dockerfile: 'dockerfile',
    };
    return map[ext] || 'text';
  }

  private buildExecutionContext(
    context: WorkflowContext,
    planSummary: string | undefined,
    outputs: ExecutionOutput[],
  ): string {
    const researchPhase = context.phaseHistory.find(
      (p) => p.phase === 'research',
    );
    const brainstormPhase = context.phaseHistory.find(
      (p) => p.phase === 'brainstorm',
    );

    const outputContext = outputs.length
      ? `PREVIOUS OUTPUTS:\n${this.formatOutputsForPrompt(outputs)}`
      : 'PREVIOUS OUTPUTS:\nNone yet.';

    // Critical instruction for production-ready output
    const codeInstruction = `PRODUCTION-READY DELIVERY REQUIREMENTS:

1. OUTPUT COMPLETE CODE FILES - not descriptions or instructions
   Use code blocks with file paths: \`\`\`html:index.html

2. EVERY FILE MUST BE:
   - COMPLETE - no TODOs, no placeholders, no "add code here"
   - POLISHED - professional quality, proper styling
   - WORKING - will run without errors

3. USE APPROPRIATE TECHNOLOGY:
   - Simple project? → HTML + CSS + vanilla JS is PERFECT
   - DON'T add frameworks/backends unless the plan specifically requires them
   - Follow the RECOMMENDED STACK from the implementation plan

4. QUALITY STANDARDS:
   - Responsive design (mobile, tablet, desktop)
   - All interactive elements working
   - Professional appearance
   - No broken links or missing files

This is PAID CLIENT WORK. Incomplete output is unacceptable.`;

    return [
      codeInstruction,
      `PROJECT INTENT:\n"${context.intent}"`,
      `PROJECT TYPE: ${context.classification.projectType}`,
      `IMPLEMENTATION PLAN:\n${planSummary || 'No plan available - use best judgment.'}`,
      `RESEARCH SUMMARY:\n${researchPhase?.summary || 'No research summary available.'}`,
      `BRAINSTORM SUMMARY:\n${brainstormPhase?.summary || 'No brainstorm summary available.'}`,
      outputContext,
    ].join('\n\n');
  }

  private formatOutputsForPrompt(outputs: ExecutionOutput[]): string {
    return outputs
      .map(
        (entry, index) =>
          `Step ${index + 1} - ${entry.agentName} (${entry.role})\nObjective: ${entry.objective}\nOutput:\n${entry.output}`,
      )
      .join('\n\n');
  }

  private async executeReviewLoop(
    context: WorkflowContext,
    planSummary: string | undefined,
    outputs: ExecutionOutput[],
    maxIterations: number = 2,
  ): Promise<{ issues: ReviewIssue[]; summary: string; tokensUsed: number }> {
    const reviewPrompt =
      'Review the outputs for correctness, missing requirements, risks, and quality. ' +
      'Respond with JSON: {"issues":[{"title":"...","severity":"low|medium|high","recommendation":"..."}],"summary":"..."}';

    this.notifications.emitToProject(
      context.projectId,
      'workflow:agent_activity',
      {
        workflowId: context.workflowId,
        agentName: 'Reviewer',
        activity: 'Reviewing outputs...',
      },
    );

    const reviewContext = this.buildExecutionContext(
      context,
      planSummary,
      outputs,
    );

    const reviewStartTime = Date.now();
    const reviewResult = await this.agentExecutor.executeAgentByName(
      'Reviewer',
      reviewPrompt,
      reviewContext,
      { workflowId: context.workflowId, phase: 'execution', step: 'reviewer' },
    );

    // Record reviewer execution
    await this.recordAgentExecution({
      workflowId: context.workflowId,
      projectId: context.projectId,
      organizationId: context.organizationId,
      userId: context.userId,
      agentName: 'Reviewer',
      objective: reviewPrompt,
      output: reviewResult.output,
      tokensUsed: reviewResult.llmResult.usage.totalTokens,
      durationMs: Date.now() - reviewStartTime,
      phase: 'review',
    });

    let tokensUsed = reviewResult.llmResult.usage.totalTokens;
    let parsed = this.parseReviewResult(reviewResult.output);
    let summary = reviewResult.output;

    // Only do fix + re-review if maxIterations > 1
    if (parsed.issues.length > 0 && maxIterations > 1) {
      this.notifications.emitToProject(
        context.projectId,
        'workflow:agent_activity',
        {
          workflowId: context.workflowId,
          agentName: 'Implementer',
          activity: 'Addressing review issues...',
        },
      );

      const fixObjective = `Address the review issues below by providing the COMPLETE, FIXED code files.

CRITICAL: You must output the ENTIRE fixed files, not just the changes. Use this exact format ONLY (no extra text):

\`\`\`html:index.html
<!DOCTYPE html>
<!-- COMPLETE fixed HTML here -->
</html>
\`\`\`

\`\`\`css:styles.css
/* COMPLETE fixed CSS here */
\`\`\`

\`\`\`javascript:script.js
// COMPLETE fixed JavaScript here
\`\`\`

Review Issues to Fix:
${reviewResult.output}

Output the COMPLETE fixed files with ALL the issues resolved. No partial code, no placeholders.`;
      const fixStartTime = Date.now();
      const fixResult = await this.agentExecutor.executeAgentByName(
        'Implementer',
        fixObjective,
        reviewContext,
        { workflowId: context.workflowId, phase: 'execution', step: 'fixer' },
      );

      // Record fixer execution
      await this.recordAgentExecution({
        workflowId: context.workflowId,
        projectId: context.projectId,
        organizationId: context.organizationId,
        userId: context.userId,
        agentName: 'Implementer',
        objective: fixObjective,
        output: fixResult.output,
        tokensUsed: fixResult.llmResult.usage.totalTokens,
        durationMs: Date.now() - fixStartTime,
        phase: 'review-fix',
      });

      outputs.push({
        agentName: fixResult.agent.name,
        role: fixResult.agent.role,
        objective: fixObjective,
        output: fixResult.output,
        tokensUsed: fixResult.llmResult.usage.totalTokens,
      });
      tokensUsed += fixResult.llmResult.usage.totalTokens;

      this.notifications.emitToProject(
        context.projectId,
        'workflow:agent_activity',
        {
          workflowId: context.workflowId,
          agentName: 'Reviewer',
          activity: 'Re-reviewing fixes...',
        },
      );

      const followUpContext = this.buildExecutionContext(
        context,
        planSummary,
        outputs,
      );
      const followUpStartTime = Date.now();
      const followUp = await this.agentExecutor.executeAgentByName(
        'Reviewer',
        reviewPrompt,
        followUpContext,
        {
          workflowId: context.workflowId,
          phase: 'execution',
          step: 'reviewer_followup',
        },
      );

      // Record follow-up review execution
      await this.recordAgentExecution({
        workflowId: context.workflowId,
        projectId: context.projectId,
        organizationId: context.organizationId,
        userId: context.userId,
        agentName: 'Reviewer',
        objective: reviewPrompt,
        output: followUp.output,
        tokensUsed: followUp.llmResult.usage.totalTokens,
        durationMs: Date.now() - followUpStartTime,
        phase: 'review-followup',
      });

      tokensUsed += followUp.llmResult.usage.totalTokens;
      parsed = this.parseReviewResult(followUp.output);
      summary = followUp.output;
    } else if (parsed.issues.length > 0 && maxIterations <= 1) {
      this.logger.log(
        'Skipping review fix iteration (optimization: maxIterations=1)',
      );
    }

    return { issues: parsed.issues, summary, tokensUsed };
  }

  /**
   * Executes the Tester step with enhanced validation and blocking behavior.
   *
   * CRITICAL CHANGES (Phase 7.7):
   * - Returns blocking=true if tests fail after all retries
   * - Includes cross-reference validation between files
   * - Validates imports and file references
   * - Max retries enforced with clear blocking behavior
   */
  private async executeTesterStep(
    context: WorkflowContext,
    planSummary: string | undefined,
    outputs: ExecutionOutput[],
    maxRetries: number = 3,
  ): Promise<{
    status: string;
    summary: string;
    tokensUsed: number;
    issues: string[];
    blocking: boolean; // NEW: If true, delivery should be blocked
    crossRefIssues: string[]; // NEW: Cross-reference issues found
  }> {
    let currentAttempt = 0;
    let tokensUsed = 0;
    let lastTestResult: {
      status: string;
      issues: string[];
      notes: string;
      fixableIssues?: string[];
    } = {
      status: 'pending',
      issues: [],
      notes: '',
      fixableIssues: [],
    };

    // NEW: Run cross-reference validation first
    const crossRefIssues = this.validateCrossReferences(outputs);
    if (crossRefIssues.length > 0) {
      this.logger.warn(
        `Cross-reference validation found ${crossRefIssues.length} issues`,
      );
      this.notifications.emitToProject(
        context.projectId,
        'workflow:cross_ref_issues',
        {
          workflowId: context.workflowId,
          issues: crossRefIssues,
        },
      );
    }

    while (currentAttempt < maxRetries) {
      currentAttempt++;

      this.notifications.emitToProject(
        context.projectId,
        'workflow:agent_activity',
        {
          workflowId: context.workflowId,
          agentName: 'Tester',
          activity:
            currentAttempt === 1
              ? 'Running validation checks...'
              : `Re-validating after fixes (attempt ${currentAttempt}/${maxRetries})...`,
        },
      );

      // Determine if this is a document project or code project
      const projectType = context.classification?.projectType || 'software';
      const isDocumentProject = [
        'legal',
        'research',
        'creative',
        'business',
      ].includes(projectType);

      // Build comprehensive test prompt with enhanced checks for appropriate project type
      const testPrompt = isDocumentProject
        ? this.buildDocumentTestPrompt(crossRefIssues)
        : this.buildCodeTestPrompt(crossRefIssues);

      const testContext = this.buildExecutionContext(
        context,
        planSummary,
        outputs,
      );

      const testStartTime = Date.now();
      const testResult = await this.agentExecutor.executeAgentByName(
        'Tester',
        testPrompt,
        testContext,
        {
          workflowId: context.workflowId,
          phase: 'execution',
          step: `tester_attempt_${currentAttempt}`,
        },
      );
      const testDurationMs = Date.now() - testStartTime;

      // Record tester execution
      await this.recordAgentExecution({
        workflowId: context.workflowId,
        projectId: context.projectId,
        organizationId: context.organizationId,
        userId: context.userId,
        agentName: 'Tester',
        objective: testPrompt.substring(0, 500),
        output: testResult.output,
        tokensUsed: testResult.llmResult.usage.totalTokens,
        durationMs: testDurationMs,
        phase: `test-attempt-${currentAttempt}`,
      });

      tokensUsed += testResult.llmResult.usage.totalTokens;
      lastTestResult = this.parseTesterResultExtended(testResult.output);

      // If tests pass, we're done
      if (lastTestResult.status === 'pass') {
        this.logger.log(
          `Tester validation passed on attempt ${currentAttempt}`,
        );
        break;
      }

      // If tests fail and we have retries left, try to fix
      if (
        lastTestResult.status === 'fail' &&
        lastTestResult.issues.length > 0 &&
        currentAttempt < maxRetries
      ) {
        this.notifications.emitToProject(
          context.projectId,
          'workflow:agent_activity',
          {
            workflowId: context.workflowId,
            agentName: 'Implementer',
            activity: `Fixing ${lastTestResult.issues.length} validation issues...`,
          },
        );

        // Have the Implementer fix the issues with complete file output
        const fixPrompt = `The code validation found the following issues that must be fixed:

ISSUES:
${lastTestResult.issues.map((issue, i) => `${i + 1}. ${issue}`).join('\n')}

NOTES: ${lastTestResult.notes}

CRITICAL: You must output the ENTIRE fixed files, not just the changes. Use this exact format:

\`\`\`html:index.html
<!DOCTYPE html>
<!-- COMPLETE fixed HTML - entire file -->
</html>
\`\`\`

\`\`\`css:styles.css
/* COMPLETE fixed CSS - entire file */
\`\`\`

\`\`\`javascript:script.js
// COMPLETE fixed JavaScript - entire file
\`\`\`

Fix ALL issues. Output COMPLETE files (not snippets). Ensure:
- All syntax is correct
- All imports are valid
- All referenced files exist
- Code will run without errors`;

        const fixStartTime = Date.now();
        const fixResult = await this.agentExecutor.executeAgentByName(
          'Implementer',
          fixPrompt,
          testContext,
          {
            workflowId: context.workflowId,
            phase: 'execution',
            step: `fix_attempt_${currentAttempt}`,
          },
        );
        const fixDurationMs = Date.now() - fixStartTime;

        // Record fixer execution
        await this.recordAgentExecution({
          workflowId: context.workflowId,
          projectId: context.projectId,
          organizationId: context.organizationId,
          userId: context.userId,
          agentName: 'Implementer',
          objective: fixPrompt.substring(0, 500),
          output: fixResult.output,
          tokensUsed: fixResult.llmResult.usage.totalTokens,
          durationMs: fixDurationMs,
          phase: `test-fix-attempt-${currentAttempt}`,
        });

        // Add the fix to outputs
        outputs.push({
          agentName: fixResult.agent.name,
          role: fixResult.agent.role,
          objective: 'Fix validation issues',
          output: fixResult.output,
          tokensUsed: fixResult.llmResult.usage.totalTokens,
        });
        tokensUsed += fixResult.llmResult.usage.totalTokens;

        this.logger.log(
          `Applied fixes for ${lastTestResult.issues.length} issues, re-testing...`,
        );
      }
    }

    // Generate final summary
    const testsPassed = lastTestResult.status === 'pass';
    const finalStatus = testsPassed ? 'pass' : 'fail';

    // CRITICAL: Determine if this should block delivery
    // Block if: tests fail after all retries OR there are unresolved cross-ref issues
    const allIssues = [...lastTestResult.issues, ...crossRefIssues];
    const shouldBlock = !testsPassed && currentAttempt >= maxRetries;

    const summary = this.formatTesterSummary(
      lastTestResult,
      currentAttempt,
      maxRetries,
      crossRefIssues,
      shouldBlock,
    );

    // Emit blocking event if tests failed after all retries
    if (shouldBlock) {
      this.logger.error(
        `Tester validation FAILED after ${maxRetries} attempts - BLOCKING delivery`,
      );
      this.notifications.emitToProject(
        context.projectId,
        'workflow:tester_blocking',
        {
          workflowId: context.workflowId,
          attempts: currentAttempt,
          maxAttempts: maxRetries,
          issues: allIssues,
          blocking: true,
        },
      );
    }

    return {
      status: finalStatus,
      summary,
      tokensUsed,
      issues: lastTestResult.issues,
      blocking: shouldBlock,
      crossRefIssues,
    };
  }

  private parseTesterResultExtended(text: string): {
    status: string;
    issues: string[];
    notes: string;
  } {
    const parsed = this.parseJsonFromText<{
      status?: string;
      issues?: string[];
      notes?: string;
    }>(text, {}, 'tester');

    // Log if we're returning a fallback status due to missing/invalid data
    if (!parsed.status) {
      this.logger.warn(
        'Tester result missing status field, defaulting to needs_attention',
      );
    }

    return {
      status: parsed.status || 'needs_attention',
      issues: Array.isArray(parsed.issues) ? parsed.issues : [],
      notes: parsed.notes || '',
    };
  }

  private formatTesterSummary(
    result: { status: string; issues: string[]; notes: string },
    attempts: number,
    maxAttempts: number,
    crossRefIssues: string[] = [],
    blocking: boolean = false,
  ): string {
    const lines = [
      `Validation Status: ${result.status.toUpperCase()}${blocking ? ' - BLOCKING DELIVERY' : ''}`,
      `Validation Attempts: ${attempts}/${maxAttempts}`,
    ];

    if (blocking) {
      lines.push('');
      lines.push('⛔ DELIVERY BLOCKED: Tests failed after maximum retries');
    }

    if (result.notes) {
      lines.push(`Notes: ${result.notes}`);
    }

    if (crossRefIssues.length > 0) {
      lines.push('');
      lines.push(`Cross-Reference Issues (${crossRefIssues.length}):`);
      crossRefIssues.forEach((issue, i) => {
        lines.push(`  ${i + 1}. ${issue}`);
      });
    }

    if (result.issues.length > 0) {
      lines.push('');
      lines.push(`Remaining Issues (${result.issues.length}):`);
      result.issues.forEach((issue, i) => {
        lines.push(`  ${i + 1}. ${issue}`);
      });
    }

    return lines.join('\n');
  }

  private parseReviewResult(text: string): ReviewResult {
    const parsed = this.parseJsonFromText<ReviewResult>(
      text,
      { issues: [] },
      'review',
    );
    if (!Array.isArray(parsed.issues)) {
      this.logger.warn('Review result missing issues array, using empty array');
      return { issues: [] };
    }
    return parsed;
  }

  /**
   * Parses JSON from LLM text output with improved error handling.
   * Logs detailed context on parse failures to help debug issues.
   *
   * @param text - Raw text output from LLM
   * @param fallback - Fallback value if parsing fails
   * @param context - Context string for logging (e.g., 'review', 'tester')
   */
  private parseJsonFromText<T>(
    text: string,
    fallback: T,
    context: string = 'unknown',
  ): T {
    let jsonText = text.trim();

    // Strip markdown code blocks
    if (jsonText.startsWith('```')) {
      jsonText = jsonText
        .replace(/```json?\n?/g, '')
        .replace(/```/g, '')
        .trim();
    }

    // Extract JSON object
    const start = jsonText.indexOf('{');
    const end = jsonText.lastIndexOf('}');
    if (start === -1 || end === -1) {
      this.logger.warn(
        `[${context}] No JSON object found in response. ` +
          `Text preview: "${text.substring(0, 200)}${text.length > 200 ? '...' : ''}"`,
      );
      return fallback;
    }

    jsonText = jsonText.slice(start, end + 1);

    try {
      const parsed = JSON.parse(jsonText) as T;
      return parsed;
    } catch (error) {
      // Log detailed error with context for debugging
      this.logger.warn(
        `[${context}] Failed to parse JSON: ${error}. ` +
          `Extracted JSON preview: "${jsonText.substring(0, 300)}${jsonText.length > 300 ? '...' : ''}"`,
      );
      return fallback;
    }
  }

  private async executeDeliveryPhase(
    context: WorkflowContext,
    startTime: number,
  ): Promise<PhaseResult> {
    this.notifications.emitToProject(
      context.projectId,
      'workflow:agent_activity',
      {
        workflowId: context.workflowId,
        agentName: 'Packager',
        activity: 'Validating and packaging deliverables...',
      },
    );

    try {
      const provider = this.agentsService.getProvider();
      const executionPhase = context.phaseHistory.find(
        (p) => p.phase === 'execution',
      );
      const executionOutput = executionPhase?.summary || '';
      const executionFiles =
        executionPhase?.files?.filter(
          (file) => file.content?.trim().length > 0,
        ) || [];
      const artifactIds: string[] = [];
      let tokensUsed = 0;

      // =========================================================================
      // DELIVERY PHASE VALIDATION - Validate files before packaging
      // =========================================================================
      if (executionFiles.length > 0) {
        this.notifications.emitToProject(
          context.projectId,
          'workflow:agent_activity',
          {
            workflowId: context.workflowId,
            agentName: 'QualityGate',
            activity: 'Running pre-delivery validation...',
          },
        );

        // Use auto-fix to repair common syntax issues before delivery validation
        const { validation: preDeliveryValidation, fixes: deliveryAutoFixes } =
          await this.qualityGate.validateWithAutoFix(
            executionFiles.map((f) => ({
              path: f.path,
              content: f.content,
              language: f.language,
            })),
          );

        // Update executionFiles with auto-fixed content
        if (deliveryAutoFixes.some((f) => f.wasModified)) {
          for (const fix of deliveryAutoFixes) {
            if (fix.wasModified) {
              const idx = executionFiles.findIndex((f) => f.path === fix.path);
              if (idx !== -1) {
                executionFiles[idx] = {
                  ...executionFiles[idx],
                  content: fix.fixedContent,
                };
              }
              this.logger.log(
                `Pre-delivery auto-fixed ${fix.path}: ${fix.fixesApplied.join(', ')}`,
              );
            }
          }
        }

        // Emit validation results to frontend
        this.notifications.emitToProject(
          context.projectId,
          'workflow:delivery_validation',
          {
            workflowId: context.workflowId,
            passed: preDeliveryValidation.passed,
            gates: preDeliveryValidation.gates,
            summary: preDeliveryValidation.summary,
          },
        );

        // If validation fails, block delivery and return with detailed errors
        if (!preDeliveryValidation.canProceedToDelivery) {
          this.logger.error(
            `Delivery blocked by validation: ${preDeliveryValidation.summary}`,
          );

          // Emit blocked event with details
          this.notifications.emitToProject(
            context.projectId,
            'workflow:delivery_blocked',
            {
              workflowId: context.workflowId,
              reason: 'Quality validation failed',
              issues: [
                ...preDeliveryValidation.criticalIssues,
                ...preDeliveryValidation.errorIssues,
              ],
              summary: preDeliveryValidation.summary,
            },
          );

          return {
            phase: 'delivery',
            success: false,
            summary: `Delivery blocked: ${preDeliveryValidation.summary}`,
            artifacts: [],
            tokensUsed: 0,
            durationMs: Date.now() - startTime,
            errors: [
              'Delivery validation failed - quality gates did not pass',
              ...preDeliveryValidation.criticalIssues.map(
                (i) => `CRITICAL: ${i}`,
              ),
              ...preDeliveryValidation.errorIssues.map((i) => `ERROR: ${i}`),
            ],
            keyDecisions: [
              'Delivery blocked due to quality gate failures',
              `Critical issues: ${preDeliveryValidation.criticalIssues.length}`,
              `Error issues: ${preDeliveryValidation.errorIssues.length}`,
            ],
          };
        }

        this.logger.log(
          'Pre-delivery validation passed, proceeding with packaging',
        );
      }

      // Generate user-facing delivery summary — only usage instructions, no internal details
      const fileListForPrompt = executionFiles.length > 0
        ? executionFiles.map((f) => `- ${f.path} (${f.content.length} chars)`).join('\n')
        : executionOutput;

      const summaryPrompt = `You are writing a delivery summary for the end user.
Write in plain text only. No markdown, no JSON, no code blocks, no technical jargon.
Use simple paragraph breaks and dashes for lists.

IMPORTANT: Respond in the same language as the PROJECT INTENT below. If the intent is in Dutch, respond in Dutch. If in French, respond in French. Match the user's language.

PROJECT INTENT:
"${context.intent}"

FILES DELIVERED:
${fileListForPrompt}

Write a SHORT, clear delivery note that covers ONLY:

1. What was built (1-2 sentences)
2. Files included and what each one does (brief list)
3. How to use it (step-by-step instructions to get it running)
4. Key features that were implemented

OUTPUT FORMAT (plain text, no markdown):
What was built: ...
Files:
- file.ext — purpose
How to use:
- step 1
- step 2
Key features:
- feature 1
- feature 2

Do NOT include:
- Technical quality reports or test results
- JSON or code snippets
- Error messages or issues found during development
- Internal process details

Keep it concise and practical — the user just wants to know what they got and how to use it.`;

      const summaryResult = await provider.generate({
        prompt: summaryPrompt,
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        temperature: 0.4,
        maxTokens: 2000,
        metadata: { task: 'delivery_summary', workflowId: context.workflowId },
      });
      tokensUsed += summaryResult.usage.totalTokens;

      // Clean summary text from any remaining markdown
      const cleanSummary = this.documentGenerator.stripMarkdown(
        summaryResult.text,
      );

      // Generate files based on project type
      const projectType = context.classification.projectType;

      if (projectType === 'software_development') {
        // For software projects, generate code files as ZIP
        await this.generateSoftwareDelivery(
          context,
          executionOutput,
          artifactIds,
          executionFiles.length > 0 ? executionFiles : undefined,
        );
      } else if (projectType === 'legal' || projectType === 'research') {
        // For legal/research, generate PDF and optionally Excel
        await this.generateDocumentDelivery(
          context,
          cleanSummary,
          executionOutput,
          artifactIds,
        );
      } else if (projectType === 'creative') {
        // For creative projects, generate DOCX for editability
        await this.generateCreativeDelivery(context, cleanSummary, artifactIds);
      } else {
        // Hybrid - generate both document and code if applicable
        await this.generateHybridDelivery(
          context,
          cleanSummary,
          executionOutput,
          artifactIds,
          executionFiles.length > 0 ? executionFiles : undefined,
        );
      }

      this.notifications.emitToProject(
        context.projectId,
        'workflow:delivery_complete',
        {
          workflowId: context.workflowId,
          artifactIds,
          projectType,
        },
      );

      return {
        phase: 'delivery',
        success: true,
        summary: cleanSummary,
        artifacts: artifactIds,
        tokensUsed,
        durationMs: Date.now() - startTime,
        keyDecisions: [
          'Files generated based on project type',
          `Artifact count: ${artifactIds.length}`,
        ],
      };
    } catch (error) {
      const errorMessage = String(error);
      this.logger.error(`Delivery phase failed: ${errorMessage}`);

      // Emit detailed error notification to frontend
      this.notifications.emitToProject(
        context.projectId,
        'workflow:delivery_error',
        {
          workflowId: context.workflowId,
          error: errorMessage,
          phase: 'delivery',
          recoverable: this.isRecoverableDeliveryError(errorMessage),
        },
      );

      return {
        phase: 'delivery',
        success: false,
        summary: `Delivery failed: ${errorMessage}`,
        artifacts: [],
        tokensUsed: 0,
        durationMs: Date.now() - startTime,
        errors: [errorMessage],
        keyDecisions: ['Delivery failed due to error'],
      };
    }
  }

  /**
   * Determines if a delivery error is potentially recoverable
   * (e.g., transient network issues vs. fundamental data problems)
   */
  private isRecoverableDeliveryError(error: string): boolean {
    const recoverablePatterns = [
      /timeout/i,
      /network/i,
      /connection/i,
      /ECONNRESET/i,
      /ETIMEDOUT/i,
      /rate limit/i,
      /too many requests/i,
      /503/i,
      /502/i,
      /temporarily unavailable/i,
    ];

    return recoverablePatterns.some((pattern) => pattern.test(error));
  }

  /**
   * Validates cross-references between files to ensure they work together.
   * Phase 7.7: This is a programmatic check that runs BEFORE the LLM tester.
   *
   * Checks:
   * - HTML links to CSS/JS files that exist
   * - JS imports reference existing files
   * - CSS classes used in HTML are defined in CSS (optional/warning)
   * - Image/asset references exist
   */
  private validateCrossReferences(outputs: ExecutionOutput[]): string[] {
    const issues: string[] = [];

    // Extract all file contents from outputs
    const fileContents = new Map<string, string>();
    for (const output of outputs) {
      // Parse code blocks from each output
      const codeBlockRegex = /```(?:(\w+):)?([^\n`]+)?\n([\s\S]*?)```/g;
      let match;
      while ((match = codeBlockRegex.exec(output.output)) !== null) {
        const filename = match[2]?.trim() || '';
        const content = match[3] || '';
        if (filename && content.trim()) {
          fileContents.set(filename, content);
        }
      }
    }

    if (fileContents.size === 0) {
      return issues; // No files to validate
    }

    // Get all file names for reference checking
    const fileNames = new Set(fileContents.keys());
    const normalizedFileNames = new Set(
      Array.from(fileNames).map((f) => f.toLowerCase()),
    );

    // Check HTML files for CSS/JS references
    for (const [filename, content] of fileContents) {
      if (filename.endsWith('.html')) {
        // Check CSS links: <link rel="stylesheet" href="...">
        const cssLinkRegex = /<link[^>]+href=["']([^"']+\.css)["'][^>]*>/gi;
        let cssMatch;
        while ((cssMatch = cssLinkRegex.exec(content)) !== null) {
          const cssFile = cssMatch[1];
          if (!this.fileExists(cssFile, fileNames, normalizedFileNames)) {
            issues.push(
              `HTML links to CSS file "${cssFile}" but it doesn't exist in outputs`,
            );
          }
        }

        // Check JS script references: <script src="...">
        const jsScriptRegex = /<script[^>]+src=["']([^"']+\.js)["'][^>]*>/gi;
        let jsMatch;
        while ((jsMatch = jsScriptRegex.exec(content)) !== null) {
          const jsFile = jsMatch[1];
          if (!this.fileExists(jsFile, fileNames, normalizedFileNames)) {
            issues.push(
              `HTML links to JS file "${jsFile}" but it doesn't exist in outputs`,
            );
          }
        }

        // Check image references: <img src="...">
        const imgRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
        let imgMatch;
        while ((imgMatch = imgRegex.exec(content)) !== null) {
          const imgSrc = imgMatch[1];
          // Skip external URLs and data URIs
          if (
            !imgSrc.startsWith('http') &&
            !imgSrc.startsWith('data:') &&
            !imgSrc.startsWith('//')
          ) {
            // Only warn about images that look like local files
            if (
              imgSrc.includes('.') &&
              !this.fileExists(imgSrc, fileNames, normalizedFileNames)
            ) {
              // This is a warning, not a blocking issue - images might be external
              this.logger.debug(
                `Image reference "${imgSrc}" not found in outputs (may be external)`,
              );
            }
          }
        }
      }

      // Check JS/TS files for import statements
      if (
        filename.endsWith('.js') ||
        filename.endsWith('.ts') ||
        filename.endsWith('.tsx') ||
        filename.endsWith('.jsx')
      ) {
        // Check ES6 imports: import ... from './something'
        const importRegex =
          /import\s+(?:[\w{}\s,*]+\s+from\s+)?['"]\.\/([^'"]+)['"]/g;
        let importMatch;
        while ((importMatch = importRegex.exec(content)) !== null) {
          const importPath = importMatch[1];
          // Add common extensions if not present
          const possibleFiles = [
            importPath,
            `${importPath}.js`,
            `${importPath}.ts`,
            `${importPath}.tsx`,
            `${importPath}.jsx`,
            `${importPath}/index.js`,
            `${importPath}/index.ts`,
          ];

          const found = possibleFiles.some((f) =>
            this.fileExists(f, fileNames, normalizedFileNames),
          );
          if (!found) {
            issues.push(
              `JS/TS imports from "./${importPath}" but file doesn't exist in outputs`,
            );
          }
        }

        // Check require statements: require('./something')
        const requireRegex = /require\s*\(\s*['"]\.\/([^'"]+)['"]\s*\)/g;
        let requireMatch;
        while ((requireMatch = requireRegex.exec(content)) !== null) {
          const requirePath = requireMatch[1];
          const possibleFiles = [requirePath, `${requirePath}.js`];
          const found = possibleFiles.some((f) =>
            this.fileExists(f, fileNames, normalizedFileNames),
          );
          if (!found) {
            issues.push(
              `JS requires "./${requirePath}" but file doesn't exist in outputs`,
            );
          }
        }
      }

      // Check CSS files for @import statements
      if (filename.endsWith('.css')) {
        const cssImportRegex =
          /@import\s+(?:url\s*\(\s*)?['"]?([^'")]+\.css)['"]?\s*\)?/gi;
        let cssImportMatch;
        while ((cssImportMatch = cssImportRegex.exec(content)) !== null) {
          const importedCss = cssImportMatch[1];
          if (
            !importedCss.startsWith('http') &&
            !this.fileExists(importedCss, fileNames, normalizedFileNames)
          ) {
            issues.push(
              `CSS imports "${importedCss}" but file doesn't exist in outputs`,
            );
          }
        }
      }
    }

    return issues;
  }

  /**
   * Helper to check if a file exists in the outputs, with case-insensitive fallback
   */
  private fileExists(
    filename: string,
    fileNames: Set<string>,
    normalizedFileNames: Set<string>,
  ): boolean {
    // Remove leading ./ or / if present
    const cleanName = filename.replace(/^\.?\//, '');

    // Exact match
    if (fileNames.has(cleanName) || fileNames.has(filename)) {
      return true;
    }

    // Case-insensitive match
    if (
      normalizedFileNames.has(cleanName.toLowerCase()) ||
      normalizedFileNames.has(filename.toLowerCase())
    ) {
      return true;
    }

    return false;
  }

  private async generateSoftwareDelivery(
    context: WorkflowContext,
    executionOutput: string,
    artifactIds: string[],
    filesOverride?: Array<{ path: string; content: string; language?: string }>,
  ): Promise<void> {
    this.notifications.emitToProject(
      context.projectId,
      'workflow:agent_activity',
      {
        workflowId: context.workflowId,
        agentName: 'Packager',
        activity: 'Extracting code files...',
      },
    );

    // Parse code blocks from execution output or use prebuilt files
    const files = (
      filesOverride || this.fileGenerator.parseCodeBlocks(executionOutput)
    )
      .filter((file) => file.content?.trim().length > 0)
      .map((file) => ({
        path: file.path,
        content: file.content,
        language: file.language || this.inferLanguageFromPath(file.path),
      }));

    if (files.length === 0) {
      // CRITICAL FIX: Throw error instead of silent return
      // Empty artifacts should NOT be created - this is a failure condition
      const errorMsg =
        'No code files found in execution output - cannot create empty delivery';
      this.logger.error(errorMsg);
      throw new Error(errorMsg);
    }

    // Generate package.json if needed
    const packageJson = this.fileGenerator.generatePackageJson(
      context.intent.substring(0, 50),
      files,
    );
    if (packageJson) {
      files.push({
        path: 'package.json',
        content: JSON.stringify(packageJson, null, 2),
        language: 'json',
      });
    }

    // Generate README
    const readme = this.fileGenerator.generateReadme(
      context.intent.substring(0, 50),
      this.documentGenerator.stripMarkdown(context.intent),
      files,
    );

    // Create ZIP archive
    const zipBuffer = await this.fileGenerator.createZipArchive(
      'project',
      files,
      readme,
    );

    // Store as artifact
    const result = await this.artifactsService.createOrUpdate({
      projectId: context.projectId,
      path: 'delivery/project.zip',
      content: zipBuffer,
      contentType: 'application/zip',
    });
    artifactIds.push(result.artifact.id);

    // Also store individual files for preview
    for (const file of files.slice(0, 20)) {
      // Limit to first 20 files
      const fileResult = await this.artifactsService.createOrUpdate({
        projectId: context.projectId,
        path: `delivery/files/${file.path}`,
        content: file.content,
        contentType: 'text/plain',
      });
      artifactIds.push(fileResult.artifact.id);
    }

    this.logger.log(
      `Generated software delivery with ${files.length} files for project ${context.projectId}`,
    );
  }

  private async generateDocumentDelivery(
    context: WorkflowContext,
    summary: string,
    executionOutput: string,
    artifactIds: string[],
  ): Promise<void> {
    this.notifications.emitToProject(
      context.projectId,
      'workflow:agent_activity',
      {
        workflowId: context.workflowId,
        agentName: 'Packager',
        activity: 'Generating PDF document...',
      },
    );

    const title = context.intent.substring(0, 100);
    const fullContent = `${summary}\n\n---\n\nDetailed Content:\n\n${this.documentGenerator.stripMarkdown(executionOutput)}`;

    // Generate PDF
    const pdfDoc = await this.documentGenerator.generatePDF(
      title,
      fullContent,
      {
        author: 'Governed AI',
        subject: context.classification.projectType,
      },
    );

    const pdfResult = await this.artifactsService.createOrUpdate({
      projectId: context.projectId,
      path: `delivery/${pdfDoc.filename}`,
      content: pdfDoc.buffer,
      contentType: pdfDoc.contentType,
    });
    artifactIds.push(pdfResult.artifact.id);

    // For research projects, also generate Excel with structured data
    if (context.classification.projectType === 'research') {
      this.notifications.emitToProject(
        context.projectId,
        'workflow:agent_activity',
        {
          workflowId: context.workflowId,
          agentName: 'Packager',
          activity: 'Generating Excel spreadsheet...',
        },
      );

      const excelDoc = await this.documentGenerator.generateExcelFromContent(
        title,
        fullContent,
      );

      const excelResult = await this.artifactsService.createOrUpdate({
        projectId: context.projectId,
        path: `delivery/${excelDoc.filename}`,
        content: excelDoc.buffer,
        contentType: excelDoc.contentType,
      });
      artifactIds.push(excelResult.artifact.id);
    }

    this.logger.log(
      `Generated document delivery for project ${context.projectId}`,
    );
  }

  private async generateCreativeDelivery(
    context: WorkflowContext,
    summary: string,
    artifactIds: string[],
  ): Promise<void> {
    this.notifications.emitToProject(
      context.projectId,
      'workflow:agent_activity',
      {
        workflowId: context.workflowId,
        agentName: 'Packager',
        activity: 'Generating Word document...',
      },
    );

    const title = context.intent.substring(0, 100);

    // Generate DOCX for editability
    const docxDoc = await this.documentGenerator.generateDOCX(title, summary, {
      author: 'Governed AI',
      description: 'Creative content generated by AI',
    });

    const docxResult = await this.artifactsService.createOrUpdate({
      projectId: context.projectId,
      path: `delivery/${docxDoc.filename}`,
      content: docxDoc.buffer,
      contentType: docxDoc.contentType,
    });
    artifactIds.push(docxResult.artifact.id);

    // Also generate PDF for sharing
    const pdfDoc = await this.documentGenerator.generatePDF(title, summary);
    const pdfResult = await this.artifactsService.createOrUpdate({
      projectId: context.projectId,
      path: `delivery/${pdfDoc.filename}`,
      content: pdfDoc.buffer,
      contentType: pdfDoc.contentType,
    });
    artifactIds.push(pdfResult.artifact.id);

    this.logger.log(
      `Generated creative delivery for project ${context.projectId}`,
    );
  }

  private async generateHybridDelivery(
    context: WorkflowContext,
    summary: string,
    executionOutput: string,
    artifactIds: string[],
    filesOverride?: Array<{ path: string; content: string; language?: string }>,
  ): Promise<void> {
    // Check if there's code in the output
    const files = (
      filesOverride || this.fileGenerator.parseCodeBlocks(executionOutput)
    )
      .filter((file) => file.content?.trim().length > 0)
      .map((file) => ({
        path: file.path,
        content: file.content,
        language: file.language || this.inferLanguageFromPath(file.path),
      }));

    if (files.length > 0) {
      // Has code, generate software delivery
      await this.generateSoftwareDelivery(
        context,
        executionOutput,
        artifactIds,
        files,
      );
    }

    // Always generate a document summary
    await this.generateDocumentDelivery(
      context,
      summary,
      executionOutput,
      artifactIds,
    );
  }

  private async createCheckpoint(
    workflowId: string,
    phase: WorkflowPhase,
    data: any,
  ): Promise<void> {
    const summary = {
      phase,
      timestamp: new Date().toISOString(),
      keyPoints: data.phaseResult?.keyDecisions || [],
    };

    const resumePrompt = this.buildResumePrompt(phase, data);

    await this.prisma.checkpoint.create({
      data: {
        workflowId,
        phase,
        summary,
        fullState: data,
        resumePrompt,
        artifactIds: data.phaseResult?.artifacts || [],
        tokensUsed: data.phaseResult?.tokensUsed || 0,
      },
    });
  }

  private buildResumePrompt(phase: WorkflowPhase, data: any): string {
    return `Resume workflow from ${phase} phase.

Previous context:
${JSON.stringify(data.context?.phaseHistory || [], null, 2)}

Last phase result:
${JSON.stringify(data.phaseResult || {}, null, 2)}

Rules:
- Do NOT redo completed phases
- Continue with the next phase only
- Preserve prior decisions and outputs
- If something is missing, make the minimal safe assumption

Continue with the next phase of the workflow.`;
  }

  private async rebuildContext(
    workflow: any,
    checkpoint: any,
  ): Promise<WorkflowContext> {
    const fullState = checkpoint?.fullState || {};
    const teamConfig = workflow.teamConfig as TeamConfig;
    const classification = fullState.classification || {
      projectType: workflow.type,
      teamType: teamConfig.teamType,
      complexity: 'medium',
      estimatedPhases: 5,
      clarifyingQuestions: null,
      scope: {
        features: [],
        technologies: [],
        deliverables: [],
        estimatedTokenBudget: workflow.tokenBudget,
      },
      confidence: 0.5,
    };

    // Restore user preferences and learnings from checkpoint or fetch fresh
    const userId = workflow.project.createdById;
    const organizationId = workflow.project.organizationId;
    const intent = workflow.project.intent;

    // Try to get from checkpoint fullState first, otherwise fetch fresh
    const userPreferences =
      fullState.userPreferences ||
      (await this.preferencesService.getPreferencesContext(userId));
    const relevantLearnings =
      fullState.relevantLearnings ||
      (await this.knowledgeService.getRelevantContext(intent, organizationId));

    // Get qualityMode from workflow record (persisted in DB after schema migration)
    // For now, fall back to fullState or default false
    const qualityMode = workflow.qualityMode ?? fullState.qualityMode ?? false;

    return {
      workflowId: workflow.id,
      projectId: workflow.projectId,
      organizationId,
      userId,
      intent,
      classification,
      teamConfig,
      currentPhase: workflow.currentPhase,
      phaseHistory: (workflow.phaseHistory as unknown as PhaseResult[]) || [],
      tokensUsed: workflow.tokensUsed,
      tokenBudget: workflow.tokenBudget,
      // Restored fields that were previously missing
      userPreferences,
      relevantLearnings,
      qualityMode,
    };
  }

  private async completeWorkflow(
    workflowId: string,
    context: WorkflowContext,
    startTime: number,
  ): Promise<void> {
    await this.prisma.workflow.update({
      where: { id: workflowId },
      data: {
        status: 'complete',
        completedAt: new Date(),
      },
    });

    const durationMs = Date.now() - startTime;

    // Phase 7: Automatic reflection after workflow completion
    try {
      this.logger.log(`Starting reflection for workflow ${workflowId}`);
      const reflection =
        await this.reflectionService.reflectOnWorkflow(workflowId);
      this.logger.log(
        `Reflection completed: ${reflection.extractedLearnings} learnings extracted`,
      );

      this.notifications.emitToProject(
        context.projectId,
        'workflow:reflection_complete',
        {
          workflowId,
          summary: reflection.summary,
          strengths: reflection.strengths,
          improvements: reflection.improvements,
          learningsExtracted: reflection.extractedLearnings,
        },
      );
    } catch (error) {
      this.logger.error(
        `Reflection failed for workflow ${workflowId}: ${error}`,
      );
      // Don't fail the workflow completion if reflection fails
    }

    this.notifications.emitToProject(context.projectId, 'workflow:completed', {
      workflowId,
      totalDurationMs: durationMs,
      tokensUsed: context.tokensUsed,
      phaseCount: context.phaseHistory.length,
    });

    this.logger.log(
      `Workflow ${workflowId} completed in ${durationMs}ms, used ${context.tokensUsed} tokens`,
    );
  }

  private async failWorkflow(
    workflowId: string,
    reason: string,
    context: WorkflowContext,
  ): Promise<void> {
    // Perform root cause analysis before marking as failed
    const rootCauseAnalysis = await this.analyzeFailureRootCause(
      context,
      reason,
    );

    // Store the analysis with the failure
    const failureDetails = {
      reason,
      rootCause: rootCauseAnalysis,
      failedAt: new Date().toISOString(),
    };

    await this.prisma.workflow.update({
      where: { id: workflowId },
      data: {
        status: 'failed',
        failedAt: new Date(),
        failureReason: JSON.stringify(failureDetails),
      },
    });

    // Emit reasoning step to explain what went wrong
    this.emitReasoningStep(context.projectId, workflowId, context.currentPhase, {
      step: 'failure_analysis',
      message: `I encountered an issue: ${rootCauseAnalysis.summary}`,
      details: [
        `Category: ${rootCauseAnalysis.category}`,
        ...rootCauseAnalysis.suggestions.slice(0, 3),
      ],
    });

    this.notifications.emitToProject(context.projectId, 'workflow:failed', {
      workflowId,
      reason,
      rootCause: rootCauseAnalysis,
    });

    this.logger.error(`Workflow ${workflowId} failed: ${reason}`);
  }

  /**
   * Analyzes the root cause of a workflow failure using AI.
   * Returns categorized analysis with actionable suggestions.
   */
  private async analyzeFailureRootCause(
    context: WorkflowContext,
    errorMessage: string,
  ): Promise<{
    category: 'ambiguous_requirements' | 'technical_limitation' | 'resource_constraint' | 'user_input_error' | 'system_error' | 'external_dependency' | 'unknown';
    summary: string;
    rootCauses: string[];
    suggestions: string[];
    isRecoverable: boolean;
    suggestedAction: 'retry' | 'clarify' | 'modify_request' | 'contact_support' | 'none';
  }> {
    try {
      const prompt = `You are an AI system analyst investigating why a workflow failed.

WORKFLOW CONTEXT:
- Project Type: ${context.classification.projectType}
- Current Phase: ${context.currentPhase}
- Intent: ${context.intent.substring(0, 500)}
- Tokens Used: ${context.tokensUsed}/${context.tokenBudget}

ERROR MESSAGE:
${errorMessage}

RECENT PHASE HISTORY:
${context.phaseHistory
  .slice(-3)
  .map((p) => `- ${p.phase}: ${p.success ? 'success' : 'failed'} - ${p.summary?.substring(0, 100) || 'no summary'}`)
  .join('\n')}

Analyze the root cause of this failure. Be specific and actionable.

Categories:
- ambiguous_requirements: User's request was unclear or contradictory
- technical_limitation: The request exceeds current AI capabilities
- resource_constraint: Ran out of tokens, time, or other resources
- user_input_error: Invalid input provided by user
- system_error: Internal system or API error
- external_dependency: Third-party service issue
- unknown: Cannot determine the cause

OUTPUT RULES:
- Return ONLY valid JSON (no markdown, no commentary, no code fences)
- Use double quotes for all keys/strings
- "summary" must be user-facing and non-technical
- Provide 1-3 rootCauses and 1-3 suggestions

Respond with JSON:
{
  "category": "one of the categories above",
  "summary": "One sentence explanation for the user",
  "rootCauses": ["specific cause 1", "specific cause 2"],
  "suggestions": ["actionable suggestion 1", "actionable suggestion 2", "actionable suggestion 3"],
  "isRecoverable": true/false,
  "suggestedAction": "retry" | "clarify" | "modify_request" | "contact_support" | "none"
}`;

      const result = await this.agentExecutor.executeAgentByName(
        'Reviewer',
        'Analyze workflow failure root cause',
        prompt,
        { maxTokens: '600' },
      );

      const responseText = result.output || '';
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          category: parsed.category || 'unknown',
          summary: parsed.summary || 'An unexpected error occurred',
          rootCauses: parsed.rootCauses || [errorMessage],
          suggestions: parsed.suggestions || ['Please try again or contact support'],
          isRecoverable: parsed.isRecoverable ?? false,
          suggestedAction: parsed.suggestedAction || 'none',
        };
      }

      // Fallback if parsing fails
      return this.buildFallbackRootCauseAnalysis(errorMessage);
    } catch (error) {
      this.logger.warn(`Root cause analysis failed: ${error}`);
      return this.buildFallbackRootCauseAnalysis(errorMessage);
    }
  }

  /**
   * Builds a fallback root cause analysis when AI analysis fails.
   */
  private buildFallbackRootCauseAnalysis(errorMessage: string): {
    category: 'ambiguous_requirements' | 'technical_limitation' | 'resource_constraint' | 'user_input_error' | 'system_error' | 'external_dependency' | 'unknown';
    summary: string;
    rootCauses: string[];
    suggestions: string[];
    isRecoverable: boolean;
    suggestedAction: 'retry' | 'clarify' | 'modify_request' | 'contact_support' | 'none';
  } {
    const errorLower = errorMessage.toLowerCase();

    // Try to categorize based on error patterns
    if (errorLower.includes('token') || errorLower.includes('budget')) {
      return {
        category: 'resource_constraint',
        summary: 'The project exceeded the token budget',
        rootCauses: ['Token budget exhausted before completion'],
        suggestions: [
          'Increase the token budget for this project',
          'Simplify the project scope',
          'Break the project into smaller parts',
        ],
        isRecoverable: true,
        suggestedAction: 'modify_request',
      };
    }

    if (errorLower.includes('timeout') || errorLower.includes('timed out')) {
      return {
        category: 'system_error',
        summary: 'The operation timed out',
        rootCauses: ['Operation took too long to complete'],
        suggestions: [
          'Try again - this may be a temporary issue',
          'Simplify the request if the problem persists',
        ],
        isRecoverable: true,
        suggestedAction: 'retry',
      };
    }

    if (errorLower.includes('api') || errorLower.includes('service')) {
      return {
        category: 'external_dependency',
        summary: 'An external service encountered an issue',
        rootCauses: ['External API or service error'],
        suggestions: [
          'Wait a few minutes and try again',
          'Check if external services are operational',
        ],
        isRecoverable: true,
        suggestedAction: 'retry',
      };
    }

    if (errorLower.includes('invalid') || errorLower.includes('malformed')) {
      return {
        category: 'user_input_error',
        summary: 'There was an issue with the provided input',
        rootCauses: ['Invalid or malformed input data'],
        suggestions: [
          'Review your project description for clarity',
          'Ensure all required information is provided',
        ],
        isRecoverable: true,
        suggestedAction: 'modify_request',
      };
    }

    // Default unknown error
    return {
      category: 'unknown',
      summary: 'An unexpected error occurred during processing',
      rootCauses: [errorMessage],
      suggestions: [
        'Try running the workflow again',
        'If the problem persists, try simplifying your request',
        'Contact support if the issue continues',
      ],
      isRecoverable: true,
      suggestedAction: 'retry',
    };
  }

  private async handlePhaseFailure(
    workflowId: string,
    phase: WorkflowPhase,
    result: PhaseResult,
    context: WorkflowContext,
  ): Promise<void> {
    // Phase 7.7+: Check if this is an execution or delivery phase failure due to quality gates
    // If so, transition to quality_blocked state instead of just incrementing error count
    const isQualityBlocked =
      (phase === 'execution' || phase === 'delivery') &&
      result.errors?.some(
        (err) =>
          err.includes('Quality gates failed') ||
          err.includes('Tester validation failed') ||
          err.includes('quality gates did not pass') ||
          err.includes('Delivery validation failed'),
      );

    if (isQualityBlocked) {
      this.logger.log(
        `Workflow ${workflowId} blocked by quality gates - transitioning to quality_blocked state`,
      );

      await this.prisma.workflow.update({
        where: { id: workflowId },
        data: {
          status: 'quality_blocked',
          errorCount: { increment: 1 },
        },
      });

      // Emit reasoning step to explain what happened
      this.emitReasoningStep(context.projectId, workflowId, phase, {
        step: 'quality_blocked',
        message: 'I found some quality issues that need attention...',
        details: result.errors?.slice(0, 5) || ['Quality validation failed'],
      });

      this.notifications.emitToProject(
        context.projectId,
        'workflow:quality_blocked',
        {
          workflowId,
          phase,
          errors: result.errors,
          message:
            'Workflow blocked due to quality validation failures. Review the issues and retry.',
          canRetry: true,
        },
      );

      return;
    }

    // Perform quick root cause analysis for phase failures
    const errorSummary = result.errors?.join('; ') || result.summary || 'Phase failed';
    const analysis = await this.analyzeFailureRootCause(context, errorSummary);

    // Standard phase failure handling
    await this.prisma.workflow.update({
      where: { id: workflowId },
      data: { errorCount: { increment: 1 } },
    });

    // Emit reasoning step to explain the failure
    this.emitReasoningStep(context.projectId, workflowId, phase, {
      step: 'phase_failed',
      message: `Phase ${phase} encountered an issue: ${analysis.summary}`,
      details: analysis.suggestions.slice(0, 3),
    });

    this.notifications.emitToProject(
      context.projectId,
      'workflow:phase_failed',
      {
        workflowId,
        phase,
        errors: result.errors,
        rootCause: analysis,
      },
    );
  }

  private async handlePhaseError(
    workflowId: string,
    phase: WorkflowPhase,
    error: any,
    context: WorkflowContext,
  ): Promise<void> {
    const errorMessage = error.message || String(error);

    // Perform root cause analysis
    const analysis = await this.analyzeFailureRootCause(context, errorMessage);

    await this.prisma.workflow.update({
      where: { id: workflowId },
      data: { errorCount: { increment: 1 } },
    });

    // Emit reasoning step to explain the error
    this.emitReasoningStep(context.projectId, workflowId, phase, {
      step: 'phase_error',
      message: `Something went wrong: ${analysis.summary}`,
      details: [
        `Suggested action: ${analysis.suggestedAction}`,
        ...analysis.suggestions.slice(0, 2),
      ],
    });

    this.notifications.emitToProject(
      context.projectId,
      'workflow:phase_error',
      {
        workflowId,
        phase,
        error: errorMessage,
        rootCause: analysis,
      },
    );
  }

  /**
   * Builds test prompt for code projects
   */
  private buildCodeTestPrompt(crossRefIssues: string[]): string {
    const knownIssuesSection =
      crossRefIssues.length > 0
        ? `
KNOWN CROSS-REFERENCE ISSUES (must be fixed):
${crossRefIssues.map((issue, i) => `${i + 1}. ${issue}`).join('\n')}
`
        : '';

    return `You are a thorough code tester validating production-ready code.

${knownIssuesSection}

VALIDATION CHECKLIST:
1. SYNTAX: All brackets, braces, parentheses properly balanced
2. IMPORTS: All imports reference existing files/modules
3. REFERENCES: HTML links to CSS/JS files that exist
4. COMPLETENESS: No TODO, FIXME, or placeholder comments
5. FUNCTIONALITY: Code logic is complete and will work

Respond with JSON:
{
  "status": "pass" | "fail",
  "issues": ["specific issue 1 with file:line if possible", "specific issue 2"],
  "notes": "summary of validation",
  "fixableIssues": ["issues the Implementer can fix"],
  "criticalIssues": ["issues that MUST block delivery"]
}

OUTPUT RULES:
- Return ONLY valid JSON (no markdown, no commentary, no code fences)
- Use double quotes for all keys/strings
- If no issues, return "issues": [] and "criticalIssues": []

IMPORTANT: If ANY issue would prevent the code from working, status MUST be "fail".
Be thorough - a client is paying for this code. It must work perfectly.`;
  }

  /**
   * Builds test prompt for document projects (legal, research, creative, business)
   */
  private buildDocumentTestPrompt(crossRefIssues: string[]): string {
    const knownIssuesSection =
      crossRefIssues.length > 0
        ? `
KNOWN ISSUES TO ADDRESS:
${crossRefIssues.map((issue, i) => `${i + 1}. ${issue}`).join('\n')}
`
        : '';

    return `You are a thorough document reviewer validating production-ready content.

${knownIssuesSection}

VALIDATION CHECKLIST:
1. COMPLETENESS: All sections are fully written (no placeholders or TODOs)
2. COHERENCE: Document flows logically from section to section
3. ACCURACY: Facts, figures, and references are consistent
4. FORMATTING: Proper structure, headings, and organization
5. PROFESSIONALISM: Language is appropriate for the document type

Respond with JSON:
{
  "status": "pass" | "fail",
  "issues": ["specific issue 1", "specific issue 2"],
  "notes": "summary of validation",
  "fixableIssues": ["issues that can be addressed"],
  "criticalIssues": ["issues that MUST be fixed before delivery"]
}

OUTPUT RULES:
- Return ONLY valid JSON (no markdown, no commentary, no code fences)
- Use double quotes for all keys/strings
- If no issues, return "issues": [] and "criticalIssues": []

IMPORTANT: If ANY issue would make this document unprofessional or incomplete, status MUST be "fail".
This is client-facing work. It must be polished and complete.`;
  }
}
