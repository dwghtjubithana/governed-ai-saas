import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { Prisma } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { OrchestratorService } from '../src/modules/orchestrator/orchestrator.service';
import { shutdownTurnWorker } from '../src/modules/turns/turns.processor';

/**
 * Workflow Sanity E2E Tests
 *
 * Split into two groups:
 * 1. Pure DB tests - verify API endpoints with DB-created workflows, no background execution
 * 2. Integration tests - trigger real workflow execution (LLM-dependent)
 */
describe('Workflow Sanity Tests', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let orchestratorService: OrchestratorService;
  let server: App;

  // Shared test user state
  let accessToken: string;
  let orgId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    orchestratorService = app.get(OrchestratorService);
    server = app.getHttpServer() as App;
  });

  afterAll(async () => {
    await waitForRunningWorkflowsToFinish();
    await shutdownTurnWorker();
    if (app) {
      await app.close();
    }
  }, 30000);

  async function cleanDatabase() {
    // Wait until no workflows are executing in memory (up to 55s).
    // executeWorkflow removes entries from the map in its `finally` block,
    // so an empty map means all background executions have fully completed.
    await waitForRunningWorkflowsToFinish();

    // Delete in dependency order
    await prisma.workflowTask.deleteMany();
    await prisma.agentMessage.deleteMany();
    await prisma.debate.deleteMany();
    await prisma.checkpoint.deleteMany();
    await prisma.feedback.deleteMany();
    await prisma.learning.deleteMany();
    await prisma.groundingValidation.deleteMany();
    await prisma.artifactVersion.deleteMany();
    await prisma.artifact.deleteMany();
    await prisma.workflow.deleteMany();
    await prisma.routingDecision.deleteMany();
    await prisma.approval.deleteMany();
    await prisma.proposal.deleteMany();
    await prisma.usageRecord.deleteMany();
    await prisma.auditEvent.deleteMany();
    await prisma.turn.deleteMany();
    await prisma.project.deleteMany();
    await prisma.organizationMember.deleteMany();
    await prisma.refreshToken.deleteMany();
    await prisma.userPreferences.deleteMany();
    await prisma.organization.deleteMany();
    await prisma.user.deleteMany();
  }

  async function setupUser() {
    const register = await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: `test-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`,
        password: 'password123',
        name: 'Test User',
      })
      .expect(201);

    accessToken = (register.body as { accessToken: string }).accessToken;

    const orgRes = await request(server)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Test Org' })
      .expect(201);

    orgId = (orgRes.body as { id: string }).id;
  }

  beforeEach(async () => {
    await cleanDatabase();
    await setupUser();
  }, 60000);

  async function waitForRunningWorkflowsToFinish() {
    const deadline = Date.now() + 55000;
    while (Date.now() < deadline) {
      const map = (orchestratorService as any).runningWorkflows as Map<
        string,
        unknown
      >;
      if (map.size === 0) break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  /**
   * Helper: create a project and return its ID
   */
  async function createProject(
    intent: string,
    name = 'Test Project',
  ): Promise<string> {
    const res = await request(server)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ organizationId: orgId, name, intent })
      .expect(201);

    return (res.body as { id: string }).id;
  }

  /**
   * Helper: create a workflow directly in DB (no LLM dependency)
   */
  async function createWorkflowInDb(
    projectId: string,
    overrides: {
      status?: string;
      currentPhase?: string;
      tokensUsed?: number;
      tokenBudget?: number;
      errorCount?: number;
      pendingClarification?: any;
    } = {},
  ) {
    return prisma.workflow.create({
      data: {
        projectId,
        type: 'software_development',
        currentPhase: (overrides.currentPhase as any) || 'research',
        status: (overrides.status as any) || 'running',
        teamConfig: { agents: ['researcher', 'developer'] },
        tokenBudget: overrides.tokenBudget ?? 100000,
        tokensUsed: overrides.tokensUsed ?? 0,
        errorCount: overrides.errorCount ?? 0,
        pendingClarification: overrides.pendingClarification ?? undefined,
      },
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════════
  // PURE DB TESTS - No background workflow execution triggered
  // These tests only verify API responses against DB state.
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Workflow status mapping', () => {
    it('should correctly report all status values via GET', async () => {
      const projectId = await createProject(
        'Status verification project',
        'Status Map Test',
      );

      const workflow = await createWorkflowInDb(projectId, {
        status: 'running',
        currentPhase: 'research',
      });

      // Test: running
      let res = await request(server)
        .get(`/api/v1/workflows/${workflow.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect((res.body as { status: string }).status).toBe('running');

      // Test: paused
      await prisma.workflow.update({
        where: { id: workflow.id },
        data: { status: 'paused' },
      });
      res = await request(server)
        .get(`/api/v1/workflows/${workflow.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect((res.body as { status: string }).status).toBe('paused');

      // Test: quality_blocked
      await prisma.workflow.update({
        where: { id: workflow.id },
        data: { status: 'quality_blocked', currentPhase: 'execution' },
      });
      res = await request(server)
        .get(`/api/v1/workflows/${workflow.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect((res.body as { status: string }).status).toBe('quality_blocked');

      // Test: waiting_clarification
      await prisma.workflow.update({
        where: { id: workflow.id },
        data: {
          status: 'waiting_clarification',
          currentPhase: 'research',
          pendingClarification: {
            id: 'test-1',
            phase: 'research',
            question: 'What do you want?',
            context: 'test',
            createdAt: new Date().toISOString(),
          },
        },
      });
      res = await request(server)
        .get(`/api/v1/workflows/${workflow.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect((res.body as { status: string }).status).toBe(
        'waiting_clarification',
      );

      // Test: failed
      await prisma.workflow.update({
        where: { id: workflow.id },
        data: {
          status: 'failed',
          failedAt: new Date(),
          failureReason: 'Test failure',
          pendingClarification: Prisma.DbNull,
        },
      });
      res = await request(server)
        .get(`/api/v1/workflows/${workflow.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect((res.body as { status: string }).status).toBe('failed');

      // Test: complete
      await prisma.workflow.update({
        where: { id: workflow.id },
        data: {
          status: 'complete',
          currentPhase: 'complete',
          completedAt: new Date(),
          failedAt: null,
          failureReason: null,
        },
      });
      res = await request(server)
        .get(`/api/v1/workflows/${workflow.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect((res.body as { status: string }).status).toBe('complete');
    }, 30000);
  });

  describe('Queue handling', () => {
    it('should auto-start queued workflows when slots are available', async () => {
      const projectId = await createProject(
        'Queued workflow project',
        'Queue Test',
      );

      const workflow = await createWorkflowInDb(projectId, {
        status: 'queued',
        currentPhase: 'delivery',
      });

      await (orchestratorService as any).maybeStartQueuedWorkflows();

      const deadline = Date.now() + 5000;
      let updatedWorkflow = await prisma.workflow.findUnique({
        where: { id: workflow.id },
      });
      while (
        updatedWorkflow &&
        updatedWorkflow.status !== 'complete' &&
        Date.now() < deadline
      ) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        updatedWorkflow = await prisma.workflow.findUnique({
          where: { id: workflow.id },
        });
      }

      expect(updatedWorkflow?.status).toBe('complete');
    }, 30000);
  });

  describe('Pause workflow', () => {
    it('should pause a running workflow and keep the current phase', async () => {
      const projectId = await createProject('Pause test project', 'Pause Test');
      const workflow = await createWorkflowInDb(projectId, {
        status: 'running',
        currentPhase: 'brainstorm',
      });

      const pauseRes = await request(server)
        .post(`/api/v1/workflows/${workflow.id}/pause`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(201);

      const body = pauseRes.body as { status: string; currentPhase: string };
      expect(body.status).toBe('paused');
      expect(body.currentPhase).toBe('brainstorm');
    });
  });

  describe('Resume workflow - error cases', () => {
    it('should not resume an already complete workflow', async () => {
      const projectId = await createProject(
        'Complete workflow',
        'No Resume Test',
      );
      const workflow = await createWorkflowInDb(projectId, {
        status: 'complete',
        currentPhase: 'complete',
      });

      const res = await request(server)
        .post(`/api/v1/workflows/${workflow.id}/resume`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(400);

      expect((res.body as { message: string }).message).toContain(
        'already complete',
      );
    });
  });

  describe('Budget acknowledge - error cases', () => {
    it('should reject acknowledge-budget on non-paused workflow', async () => {
      const projectId = await createProject(
        'Budget reject test',
        'Budget Reject',
      );
      const workflow = await createWorkflowInDb(projectId, {
        status: 'running',
        currentPhase: 'research',
      });

      const res = await request(server)
        .post(`/api/v1/workflows/${workflow.id}/acknowledge-budget`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(400);

      expect((res.body as { message: string }).message).toContain('not paused');
    });
  });

  describe('Clarification - error cases', () => {
    it('should reject clarification on non-waiting workflow', async () => {
      const projectId = await createProject(
        'Not waiting test',
        'Not Waiting',
      );
      const workflow = await createWorkflowInDb(projectId, {
        status: 'running',
        currentPhase: 'research',
      });

      const res = await request(server)
        .post(`/api/v1/workflows/${workflow.id}/clarification`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ customResponse: 'test' })
        .expect(400);

      expect((res.body as { message: string }).message).toContain(
        'not waiting for clarification',
      );
    });

    it('should reject clarification when ID does not match', async () => {
      const projectId = await createProject(
        'Clarification mismatch test',
        'Clarify Mismatch',
      );
      const workflow = await createWorkflowInDb(projectId, {
        status: 'waiting_clarification',
        currentPhase: 'planning',
        pendingClarification: {
          id: 'clarification-valid',
          phase: 'planning',
          question: 'Pick an architecture',
          context: 'Need confirmation before planning',
          createdAt: new Date().toISOString(),
        },
      });

      await request(server)
        .post(`/api/v1/workflows/${workflow.id}/clarification`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          clarificationId: 'clarification-stale',
          customResponse: 'Monolith',
        })
        .expect(400);
    });
  });

  describe('Quality blocked status', () => {
    it('should report quality_blocked status correctly', async () => {
      const projectId = await createProject('QB status test', 'QB Status');
      const workflow = await createWorkflowInDb(projectId, {
        status: 'quality_blocked',
        currentPhase: 'execution',
        errorCount: 2,
      });

      const res = await request(server)
        .get(`/api/v1/workflows/${workflow.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      const body = res.body as { status: string; currentPhase: string };
      expect(body.status).toBe('quality_blocked');
      expect(body.currentPhase).toBe('execution');
    });
  });

  describe('Cancel workflow', () => {
    it('should cancel a running workflow and set status to failed', async () => {
      const projectId = await createProject(
        'Cancel test project',
        'Cancel Test',
      );
      const workflow = await createWorkflowInDb(projectId, {
        status: 'running',
        currentPhase: 'brainstorm',
      });

      const cancelRes = await request(server)
        .post(`/api/v1/workflows/${workflow.id}/cancel`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(201);

      expect((cancelRes.body as { success: boolean }).success).toBe(true);

      // Verify status is failed
      const statusRes = await request(server)
        .get(`/api/v1/workflows/${workflow.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect((statusRes.body as { status: string }).status).toBe('failed');

      // Verify failure reason in DB
      const dbWorkflow = await prisma.workflow.findUnique({
        where: { id: workflow.id },
      });
      expect(dbWorkflow?.failureReason).toContain('Cancelled');
    });

    it('should cancel a paused workflow', async () => {
      const projectId = await createProject(
        'Cancel paused test',
        'Cancel Paused',
      );
      const workflow = await createWorkflowInDb(projectId, {
        status: 'paused',
        currentPhase: 'execution',
      });

      const cancelRes = await request(server)
        .post(`/api/v1/workflows/${workflow.id}/cancel`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(201);

      expect((cancelRes.body as { success: boolean }).success).toBe(true);

      const statusRes = await request(server)
        .get(`/api/v1/workflows/${workflow.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect((statusRes.body as { status: string }).status).toBe('failed');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // TESTS THAT TRIGGER RESUME (fire-and-forget executeWorkflow in background)
  // These tests call resume/acknowledge-budget/clarification which start background
  // workflow execution. Each test fires cancel at the end; the next test's beforeEach
  // (cleanDatabase) waits for the in-memory runningWorkflows map to be empty.
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Resume workflow - state transitions', () => {
    it('should resume a paused workflow and set status to running', async () => {
      const projectId = await createProject(
        'Resume test project',
        'Resume Test',
      );
      const workflow = await createWorkflowInDb(projectId, {
        status: 'paused',
        currentPhase: 'planning',
      });

      await prisma.checkpoint.create({
        data: {
          workflowId: workflow.id,
          phase: 'research',
          summary: { phases: ['classification', 'research'] },
          fullState: { intent: 'Resume test project' },
          resumePrompt: 'Continue from research phase',
          tokensUsed: 500,
        },
      });

      const resumeRes = await request(server)
        .post(`/api/v1/workflows/${workflow.id}/resume`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(201);

      expect((resumeRes.body as { status: string }).status).toBe('running');

      // Wait for executeWorkflow to register in runningWorkflows map, then cancel.
      // The fire-and-forget call needs a tick to start executing.
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await request(server)
        .post(`/api/v1/workflows/${workflow.id}/cancel`)
        .set('Authorization', `Bearer ${accessToken}`);
    }, 90000);
  });

  describe('Budget acknowledge - resume flow', () => {
    it('should acknowledge budget and resume a budget-paused workflow', async () => {
      const projectId = await createProject(
        'Budget test project',
        'Budget Test',
      );
      const workflow = await createWorkflowInDb(projectId, {
        status: 'paused',
        currentPhase: 'research',
        tokenBudget: 1000,
        tokensUsed: 1200,
      });

      await prisma.checkpoint.create({
        data: {
          workflowId: workflow.id,
          phase: 'classification',
          summary: { completed: ['classification'] },
          fullState: { intent: 'Budget test project' },
          resumePrompt: 'Continue from classification',
          tokensUsed: 1200,
        },
      });

      // Verify it's paused
      const statusRes = await request(server)
        .get(`/api/v1/workflows/${workflow.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect((statusRes.body as { status: string }).status).toBe('paused');

      // Acknowledge budget
      const ackRes = await request(server)
        .post(`/api/v1/workflows/${workflow.id}/acknowledge-budget`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(201);

      expect((ackRes.body as { status: string }).status).toBe('running');

      // Verify budgetAcknowledged is true in DB
      const updatedWorkflow = await prisma.workflow.findUnique({
        where: { id: workflow.id },
      });
      expect(updatedWorkflow?.budgetAcknowledged).toBe(true);

      // Wait for executeWorkflow to register in runningWorkflows map, then cancel.
      // The fire-and-forget call needs a tick to start executing.
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await request(server)
        .post(`/api/v1/workflows/${workflow.id}/cancel`)
        .set('Authorization', `Bearer ${accessToken}`);
    }, 90000);
  });

  describe('Clarification - resume flow', () => {
    it('should respond to clarification with selected option and resume', async () => {
      const projectId = await createProject(
        'Clarification test project',
        'Clarification Test',
      );

      const workflow = await createWorkflowInDb(projectId, {
        status: 'waiting_clarification',
        currentPhase: 'research',
        pendingClarification: {
          id: 'test-clarification-1',
          phase: 'research',
          question: 'What type of web application do you want?',
          context: 'Need to understand the scope before proceeding',
          options: [
            { id: 'opt1', label: 'E-commerce', description: 'Online store' },
            { id: 'opt2', label: 'Blog', description: 'Content platform' },
            { id: 'opt3', label: 'Dashboard', description: 'Admin panel' },
          ],
          createdAt: new Date().toISOString(),
        },
      });

      await prisma.checkpoint.create({
        data: {
          workflowId: workflow.id,
          phase: 'classification',
          summary: { completed: ['classification'] },
          fullState: { intent: 'Clarification test project' },
          resumePrompt: 'Continue from classification',
          tokensUsed: 200,
        },
      });

      // Verify status
      const statusRes = await request(server)
        .get(`/api/v1/workflows/${workflow.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect((statusRes.body as { status: string }).status).toBe(
        'waiting_clarification',
      );

      // Respond with selected option
      const clarRes = await request(server)
        .post(`/api/v1/workflows/${workflow.id}/clarification`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          selectedOptionId: 'opt1',
          additionalContext: 'An e-commerce site selling electronics',
        })
        .expect(201);

      expect((clarRes.body as { status: string }).status).toBe('running');

      // Verify intent enrichment
      const project = await prisma.project.findUnique({
        where: { id: projectId },
      });
      expect(project?.intent).toContain('Clarification test project');
      expect(project?.intent).toContain('E-commerce');

      // Wait for executeWorkflow to register in runningWorkflows map, then cancel.
      // The fire-and-forget call needs a tick to start executing.
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await request(server)
        .post(`/api/v1/workflows/${workflow.id}/cancel`)
        .set('Authorization', `Bearer ${accessToken}`);
    }, 90000);

    it('should respond with custom text and resume', async () => {
      const projectId = await createProject(
        'Custom clarification test',
        'Custom Clarify',
      );

      const workflow = await createWorkflowInDb(projectId, {
        status: 'waiting_clarification',
        currentPhase: 'brainstorm',
        pendingClarification: {
          id: 'test-clarification-2',
          phase: 'brainstorm',
          question: 'Which approach do you prefer?',
          context: 'Multiple architectures possible',
          createdAt: new Date().toISOString(),
        },
      });

      await prisma.checkpoint.create({
        data: {
          workflowId: workflow.id,
          phase: 'research',
          summary: { completed: ['classification', 'research'] },
          fullState: { intent: 'Custom clarification test' },
          resumePrompt: 'Continue from research',
          tokensUsed: 400,
        },
      });

      const clarRes = await request(server)
        .post(`/api/v1/workflows/${workflow.id}/clarification`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          customResponse: 'I want a microservices architecture with event sourcing',
        })
        .expect(201);

      expect((clarRes.body as { status: string }).status).toBe('running');

      // Verify intent enrichment
      const project = await prisma.project.findUnique({
        where: { id: projectId },
      });
      expect(project?.intent).toContain('microservices');

      // Wait for executeWorkflow to register in runningWorkflows map, then cancel.
      // The fire-and-forget call needs a tick to start executing.
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await request(server)
        .post(`/api/v1/workflows/${workflow.id}/cancel`)
        .set('Authorization', `Bearer ${accessToken}`);
    }, 90000);
  });

  describe('Quality blocked - resume flow', () => {
    it('should resume from quality_blocked and set status to running', async () => {
      const projectId = await createProject(
        'Quality block test project',
        'Quality Block Test',
      );

      const workflow = await createWorkflowInDb(projectId, {
        status: 'quality_blocked',
        currentPhase: 'execution',
        errorCount: 1,
      });

      await prisma.checkpoint.create({
        data: {
          workflowId: workflow.id,
          phase: 'planning',
          summary: { completed: ['classification', 'research', 'brainstorm', 'planning'] },
          fullState: { intent: 'Quality block test project' },
          resumePrompt: 'Continue from planning phase',
          tokensUsed: 3000,
        },
      });

      // Verify status
      const statusRes = await request(server)
        .get(`/api/v1/workflows/${workflow.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect((statusRes.body as { status: string }).status).toBe(
        'quality_blocked',
      );

      // Resume (retry after quality block)
      const resumeRes = await request(server)
        .post(`/api/v1/workflows/${workflow.id}/resume`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(201);

      expect((resumeRes.body as { status: string }).status).toBe('running');

      // Wait for executeWorkflow to register in runningWorkflows map, then cancel.
      // The fire-and-forget call needs a tick to start executing.
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await request(server)
        .post(`/api/v1/workflows/${workflow.id}/cancel`)
        .set('Authorization', `Bearer ${accessToken}`);
    }, 90000);
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // LLM INTEGRATION TESTS (require real API key)
  // These tests start actual workflows that make LLM calls.
  // They run sequentially and each test cancels+waits for its own workflow.
  // No beforeEach cleanup between them to avoid deleting records while
  // background LLM calls are still in-flight.
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('LLM Integration', () => {
    const workflowIds: string[] = [];

    afterAll(async () => {
      // Cancel all workflows and wait for background execution to fully stop
      for (const id of workflowIds) {
        await request(server)
          .post(`/api/v1/workflows/${id}/cancel`)
          .set('Authorization', `Bearer ${accessToken}`)
          .catch(() => {});
      }
      // Wait for all background executions to complete
      const deadline = Date.now() + 60000;
      while (Date.now() < deadline) {
        const map = (orchestratorService as any).runningWorkflows as Map<string, unknown>;
        if (map.size === 0) break;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }, 90000);

    it('should start with status=running and advance through phases', async () => {
      const projectId = await createProject(
        'Build a simple REST API with Node.js for a todo list application',
      );

      const res = await request(server)
        .post('/api/v1/workflows')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          projectId,
          organizationId: orgId,
          intent: 'Build a simple REST API with Node.js for a todo list application',
        });

      if (res.status !== 201) {
        throw new Error(
          `Failed to start workflow (HTTP ${res.status}): ${JSON.stringify(res.body)}`,
        );
      }

      const workflow = res.body as {
        id: string;
        status: string;
        currentPhase: string;
        tokensUsed: number;
      };
      workflowIds.push(workflow.id);

      expect(workflow.status).toBe('running');
      expect(workflow.id).toBeTruthy();

      const validStartPhases = [
        'classification', 'research', 'brainstorm',
        'planning', 'execution', 'delivery',
      ];
      expect(validStartPhases).toContain(workflow.currentPhase);

      // Poll until we see progress
      let isProgressing = false;
      for (let i = 0; i < 30; i++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));

        const statusAfter = await request(server)
          .get(`/api/v1/workflows/${workflow.id}`)
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200);

        const afterBody = statusAfter.body as {
          status: string;
          currentPhase: string;
          tokensUsed: number;
        };

        isProgressing =
          afterBody.tokensUsed > 0 ||
          afterBody.currentPhase !== workflow.currentPhase ||
          afterBody.status === 'complete' ||
          afterBody.status === 'failed';

        if (isProgressing) break;
      }

      expect(isProgressing).toBe(true);

      // Cancel this workflow - don't wait for full stop (afterAll handles that)
      await request(server)
        .post(`/api/v1/workflows/${workflow.id}/cancel`)
        .set('Authorization', `Bearer ${accessToken}`);
    }, 120000);

    it('should pause a running workflow and resume', async () => {
      const projectId = await createProject(
        'Create a data analysis pipeline for customer behavior patterns',
      );

      const res = await request(server)
        .post('/api/v1/workflows')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          projectId,
          organizationId: orgId,
          intent: 'Create a data analysis pipeline for customer behavior patterns',
        });

      if (res.status !== 201) {
        throw new Error(
          `Failed to start workflow (HTTP ${res.status}): ${JSON.stringify(res.body)}`,
        );
      }

      const workflow = res.body as { id: string; status: string };
      workflowIds.push(workflow.id);
      expect(workflow.status).toBe('running');

      // Wait for workflow to start processing
      await new Promise((resolve) => setTimeout(resolve, 3000));

      // Pause
      const pauseRes = await request(server)
        .post(`/api/v1/workflows/${workflow.id}/pause`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(201);

      const pausedBody = pauseRes.body as {
        status: string;
        currentPhase: string;
      };
      expect(pausedBody.status).toBe('paused');

      const validPhases = [
        'classification', 'research', 'brainstorm',
        'planning', 'execution', 'delivery',
      ];
      expect(validPhases).toContain(pausedBody.currentPhase);

      // Resume
      const resumeRes = await request(server)
        .post(`/api/v1/workflows/${workflow.id}/resume`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(201);

      expect((resumeRes.body as { status: string }).status).toBe('running');

      // Cancel this workflow - don't wait for full stop (afterAll handles that)
      await request(server)
        .post(`/api/v1/workflows/${workflow.id}/cancel`)
        .set('Authorization', `Bearer ${accessToken}`);
    }, 120000);
  });
});
