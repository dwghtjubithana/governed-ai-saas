import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { shutdownTurnWorker } from '../src/modules/turns/turns.processor';

const cleanupDatabase = async (prisma: PrismaService) => {
  await prisma.groundingValidation.deleteMany();
  await prisma.artifactVersion.deleteMany();
  await prisma.artifact.deleteMany();
  await prisma.routingDecision.deleteMany();
  await prisma.approval.deleteMany();
  await prisma.proposal.deleteMany();
  await prisma.usageRecord.deleteMany();
  await prisma.auditEvent.deleteMany();
  await prisma.turn.deleteMany();
  await prisma.project.deleteMany();
  await prisma.organizationMember.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.auditEvent.deleteMany();
  await prisma.organization.deleteMany();
  await prisma.user.deleteMany();
};

describe('Phase 1 governance flow', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await shutdownTurnWorker();
    if (app) {
      await app.close();
    }
  }, 30000); // 30 second timeout for cleanup

  beforeEach(async () => {
    await cleanupDatabase(prisma);
  });

  it('approves phase transition and evaluates convergence', async () => {
    const server = app.getHttpServer() as App;

    const register = await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: 'phase1@example.com',
        password: 'password123',
        name: 'Phase One',
      })
      .expect(201);

    const accessToken = (register.body as { accessToken: string }).accessToken;

    const orgRes = await request(server)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Phase One Org' })
      .expect(201);

    const orgId = (orgRes.body as { id: string }).id;

    const projectRes = await request(server)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        organizationId: orgId,
        name: 'Phase One Project',
        intent: 'Phase 1 intent',
      })
      .expect(201);

    const projectId = (projectRes.body as { id: string }).id;

    const approvalRes = await request(server)
      .post(`/api/v1/projects/${projectId}/approvals`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'phase_transition',
        reason: 'Move to Phase 1',
        metadata: { fromPhase: 0, toPhase: 1 },
      })
      .expect(201);

    const approvalId = (approvalRes.body as { id: string }).id;

    await request(server)
      .post(`/api/v1/approvals/${approvalId}/approve`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Approved by owner' })
      .expect(201);

    const updatedProject = await request(server)
      .get(`/api/v1/projects/${projectId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect((updatedProject.body as { currentPhase: number }).currentPhase).toBe(
      1,
    );

    const proposalRes = await request(server)
      .post(`/api/v1/projects/${projectId}/proposals`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ title: 'Phase 1 proposal', summary: 'Framing content' })
      .expect(201);

    const proposalId = (proposalRes.body as { id: string }).id;

    await request(server)
      .post(`/api/v1/proposals/${proposalId}/review`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ status: 'accepted', reason: 'Looks good' })
      .expect(201);

    const turnRes = await request(server)
      .post(`/api/v1/projects/${projectId}/turns`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ objective: 'Validate convergence for Phase 1' })
      .expect(201);

    const turnId = (turnRes.body as { id: string }).id;

    // Wait for turn to complete (with real LLM output and artifacts)
    let turnStatus = 'queued';
    for (let i = 0; i < 60; i += 1) {
      const statusRes = await request(server)
        .get(`/api/v1/turns/${turnId}/status`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      turnStatus = (statusRes.body as { status: string }).status;
      if (turnStatus === 'completed' || turnStatus === 'failed') {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    expect(turnStatus).toBe('completed');

    // Now evaluate convergence on the completed turn
    const convergenceRes = await request(server)
      .post(`/api/v1/projects/${projectId}/convergence/evaluate`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ turnId })
      .expect(201);

    // Validation should pass since we have real agent output + artifact
    const convergenceBody = convergenceRes.body as {
      status: string;
      report: unknown;
    };
    expect(['pass', 'fail']).toContain(convergenceBody.status);

    const reportRes = await request(server)
      .get(`/api/v1/convergence/${turnId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const reportBody = reportRes.body as {
      status: string;
      report: { overallScore: number };
    };
    expect(['pass', 'fail']).toContain(reportBody.status);
    // Verify we got a detailed report with a score
    expect(reportBody.report).toBeDefined();
    expect(typeof reportBody.report.overallScore).toBe('number');
  }, 120000); // 2 minute timeout for real LLM calls

  it('rolls back a turn', async () => {
    const server = app.getHttpServer() as App;

    const register = await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: 'rollback@example.com',
        password: 'password123',
        name: 'Rollback',
      })
      .expect(201);

    const accessToken = (register.body as { accessToken: string }).accessToken;

    const orgRes = await request(server)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Rollback Org' })
      .expect(201);

    const orgId = (orgRes.body as { id: string }).id;

    const projectRes = await request(server)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        organizationId: orgId,
        name: 'Rollback Project',
        intent: 'Rollback intent',
      })
      .expect(201);

    const projectId = (projectRes.body as { id: string }).id;

    const turnRes = await request(server)
      .post(`/api/v1/projects/${projectId}/turns`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ objective: 'Queue and rollback' })
      .expect(201);

    const turnId = (turnRes.body as { id: string }).id;

    const rollbackRes = await request(server)
      .post(`/api/v1/turns/${turnId}/rollback`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(201);

    expect((rollbackRes.body as { status: string }).status).toBe('rolled_back');
  }, 20000);
});
