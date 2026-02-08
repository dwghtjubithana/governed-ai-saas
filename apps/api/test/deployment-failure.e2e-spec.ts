import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { PaperTradingService } from '../src/modules/paper-trading/paper-trading.service';
import { shutdownTurnWorker } from '../src/modules/turns/turns.processor';
import { shutdownTurnQueue } from '../src/modules/turns/turns.queue';
import { closeNotificationsBus } from '../src/modules/notifications/notifications.bus';
import { NotificationsGateway } from '../src/modules/notifications/notifications.gateway';

describe('Deployment Failure Handling (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: App;
  let accessToken: string;
  let orgId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(NotificationsGateway)
      .useValue({
        onModuleInit: jest.fn(),
        onModuleDestroy: jest.fn(),
        emitToProject: jest.fn(),
        emitToAll: jest.fn(),
      })
      .overrideProvider(PaperTradingService)
      .useValue({
        startEngine: jest.fn().mockRejectedValue(new Error('boom')),
        pauseEngine: jest.fn(),
        resumeEngine: jest.fn(),
        stopEngine: jest.fn(),
        resumeAllActive: jest.fn(),
      })
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    server = app.getHttpServer() as App;
  });

  afterAll(async () => {
    await shutdownTurnQueue();
    await shutdownTurnWorker();
    await closeNotificationsBus();
    if (app) {
      await app.close();
    }
  });

  async function cleanDatabase() {
    await prisma.bet.deleteMany();
    await prisma.bettingAccount.deleteMany();
    await prisma.livePosition.deleteMany();
    await prisma.liveAccount.deleteMany();
    await prisma.paperPosition.deleteMany();
    await prisma.paperAccount.deleteMany();
    await prisma.strategyDeployment.deleteMany();
    await prisma.strategyVersion.deleteMany();
    await prisma.strategyPortfolio.deleteMany();
    await prisma.strategy.deleteMany();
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
        email: `deploy-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`,
        password: 'password123',
        name: 'Deploy User',
      })
      .expect(201);

    accessToken = (register.body as { accessToken: string }).accessToken;

    const orgRes = await request(server)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Deploy Org' })
      .expect(201);

    orgId = (orgRes.body as { id: string }).id;
  }

  beforeEach(async () => {
    await cleanDatabase();
    await setupUser();
  });

  it('marks deployment failed when engine start throws', async () => {
    const strategyRes = await request(server)
      .post('/api/v1/strategies')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        organizationId: orgId,
        name: 'Test Strategy',
        lane: 'trading',
        config: { pair: 'EURUSD', timeframe: 'H1' },
      })
      .expect(201);

    const versionId = (strategyRes.body as { version: { id: string } }).version.id;

    const deploymentRes = await request(server)
      .post(`/api/v1/deployments/strategy/${versionId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ mode: 'paper' })
      .expect(201);

    const deploymentId = (deploymentRes.body as { id: string }).id;
    expect(deploymentRes.body.status).toBe('failed');
    expect(deploymentRes.body.stoppedAt).toBeTruthy();

    const deployment = await prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
    });
    expect(deployment?.status).toBe('failed');
    expect(deployment?.stoppedAt).toBeTruthy();

    const audit = await prisma.auditEvent.findFirst({
      where: { action: 'deployment.failed', resourceId: deploymentId },
    });
    expect(audit).toBeTruthy();
  });
});
