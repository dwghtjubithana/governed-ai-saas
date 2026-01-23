import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { shutdownTurnWorker } from '../src/modules/turns/turns.processor';

describe('Phase 0 smoke flow', () => {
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
  });

  it('registers, creates org/project, queues a turn, and completes it', async () => {
    const server = app.getHttpServer() as App;

    const register = await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: 'test@example.com',
        password: 'password123',
        name: 'Test User',
      })
      .expect(201);

    const accessToken = (register.body as { accessToken: string }).accessToken;
    expect(accessToken).toBeTruthy();

    const orgRes = await request(server)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Test Org' })
      .expect(201);

    const orgId = (orgRes.body as { id: string }).id;
    expect(orgId).toBeTruthy();

    const projectRes = await request(server)
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        organizationId: orgId,
        name: 'Test Project',
        intent: 'Test intent',
      })
      .expect(201);

    const projectId = (projectRes.body as { id: string }).id;
    expect(projectId).toBeTruthy();

    const turnRes = await request(server)
      .post(`/api/v1/projects/${projectId}/turns`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ objective: 'Run a Phase 0 test turn' })
      .expect(201);

    const turnId = (turnRes.body as { id: string }).id;
    expect(turnId).toBeTruthy();

    // Poll for completion - real LLM calls can take 5-30 seconds
    let status = 'queued';
    for (let i = 0; i < 60; i += 1) {
      const statusRes = await request(server)
        .get(`/api/v1/turns/${turnId}/status`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      status = (statusRes.body as { status: string }).status;
      if (status === 'completed' || status === 'failed') {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    expect(status).toBe('completed');

    const usageRes = await request(server)
      .get('/api/v1/usage/summary')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect((usageRes.body as { turn: number }).turn).toBe(1);
  }, 120000); // 2 minute timeout for real LLM calls
});
