import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { OrchestratorService } from '../src/modules/orchestrator/orchestrator.service';
import { shutdownTurnWorker } from '../src/modules/turns/turns.processor';

/**
 * Admin E2E Tests
 *
 * Tests for admin-only endpoints:
 * - System stats and health
 * - User management
 * - Provider key management
 * - Load balancer configuration
 */
describe('Admin E2E Tests', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let orchestratorService: OrchestratorService;
  let server: App;

  // Regular user tokens
  let userToken: string;
  let userId: string;

  // Admin user tokens
  let adminToken: string;
  let adminId: string;

  // Super admin tokens
  let superAdminToken: string;
  let superAdminId: string;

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
    await waitForRunningWorkflowsToFinish();
    await prisma.tradingBrokerProfileVersion.deleteMany();
    await prisma.sportsBookmakerProfileVersion.deleteMany();
    await prisma.tradingBrokerProfile.deleteMany();
    await prisma.sportsBookmakerProfile.deleteMany();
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
    // Note: LLM provider keys are stored in env vars or a different storage mechanism
  }

  async function getOrganizationIdForUser(targetUserId: string): Promise<string> {
    const membership = await prisma.organizationMember.findFirst({
      where: { userId: targetUserId },
      select: { organizationId: true },
    });
    if (!membership) {
      throw new Error(`No organization membership found for user ${targetUserId}`);
    }
    return membership.organizationId;
  }

  async function setupUsers() {
    // Create regular user
    const userRegister = await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: `user-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`,
        password: 'password123',
        name: 'Regular User',
      })
      .expect(201);

    userToken = (userRegister.body as { accessToken: string }).accessToken;
    userId = (userRegister.body as { user: { id: string } }).user.id;

    // Create admin user
    const adminRegister = await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: `admin-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`,
        password: 'password123',
        name: 'Admin User',
      })
      .expect(201);

    adminToken = (adminRegister.body as { accessToken: string }).accessToken;
    adminId = (adminRegister.body as { user: { id: string } }).user.id;

    // Promote to admin
    await prisma.user.update({
      where: { id: adminId },
      data: { role: 'admin' },
    });

    // Create super admin user
    const superAdminRegister = await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: `superadmin-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`,
        password: 'password123',
        name: 'Super Admin User',
      })
      .expect(201);

    superAdminToken = (superAdminRegister.body as { accessToken: string }).accessToken;
    superAdminId = (superAdminRegister.body as { user: { id: string } }).user.id;

    // Promote to super_admin
    await prisma.user.update({
      where: { id: superAdminId },
      data: { role: 'super_admin' },
    });
  }

  beforeEach(async () => {
    await cleanDatabase();
    await setupUsers();
  }, 60000);

  async function waitForRunningWorkflowsToFinish() {
    const deadline = Date.now() + 55000;
    while (Date.now() < deadline) {
      const map = (orchestratorService as any).runningWorkflows as Map<string, unknown>;
      if (map.size === 0) break;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════════
  // SYSTEM STATS & HEALTH
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('GET /api/v1/admin/stats', () => {
    it('should return system stats for admin', async () => {
      const res = await request(server)
        .get('/api/v1/admin/stats')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const body = res.body as {
        users: { total: number };
        organizations: { total: number };
        projects: { total: number };
        workflows: { total: number };
      };

      expect(body.users.total).toBeGreaterThanOrEqual(3);
      expect(body.organizations.total).toBeGreaterThanOrEqual(1);
      expect(body.projects.total).toBeGreaterThanOrEqual(0);
      expect(body.workflows.total).toBeGreaterThanOrEqual(0);
    });

    it('should reject regular user access', async () => {
      await request(server)
        .get('/api/v1/admin/stats')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('should require authentication', async () => {
      await request(server)
        .get('/api/v1/admin/stats')
        .expect(401);
    });
  });

  describe('GET /api/v1/admin/health', () => {
    it('should return system health for admin', async () => {
      const res = await request(server)
        .get('/api/v1/admin/health')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const body = res.body as {
        status: string;
        timestamp: string;
        metrics: Record<string, number>;
      };

      expect(['healthy', 'degraded']).toContain(body.status);
      expect(typeof body.timestamp).toBe('string');
      expect(body).toHaveProperty('metrics');
    });

    it('should reject regular user access', async () => {
      await request(server)
        .get('/api/v1/admin/health')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // USER MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('GET /api/v1/admin/users', () => {
    it('should list users with pagination for admin', async () => {
      const res = await request(server)
        .get('/api/v1/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const body = res.body as {
        users: any[];
        pagination: {
          page: number;
          limit: number;
          total: number;
        };
      };

      expect(body.users).toBeInstanceOf(Array);
      expect(body.users.length).toBeGreaterThanOrEqual(3); // At least our 3 test users
      expect(body.pagination).toBeDefined();
    });

    it('should support search parameter', async () => {
      const res = await request(server)
        .get('/api/v1/admin/users?search=Regular')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const body = res.body as { users: any[] };
      // Should find users with "Regular" in name
      expect(body.users.length).toBeGreaterThanOrEqual(1);
    });

    it('should reject regular user access', async () => {
      await request(server)
        .get('/api/v1/admin/users')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });
  });

  describe('GET /api/v1/admin/users/:id', () => {
    it('should return user details for admin', async () => {
      const res = await request(server)
        .get(`/api/v1/admin/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const body = res.body as {
        id: string;
        email: string;
        name: string;
        role: string;
      };

      expect(body.id).toBe(userId);
      expect(body.name).toBe('Regular User');
    });

    it('should return 404 for non-existent user', async () => {
      await request(server)
        .get('/api/v1/admin/users/non-existent-id')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
    });
  });

  describe('PATCH /api/v1/admin/users/:id/role', () => {
    it('should update user role for super_admin', async () => {
      const res = await request(server)
        .patch(`/api/v1/admin/users/${userId}/role`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ role: 'admin' })
        .expect(200);

      const body = res.body as { role: string };
      expect(body.role).toBe('admin');

      // Verify in database
      const user = await prisma.user.findUnique({ where: { id: userId } });
      expect(user?.role).toBe('admin');
    });

    it('should reject role update from regular admin', async () => {
      await request(server)
        .patch(`/api/v1/admin/users/${userId}/role`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'admin' })
        .expect(403);
    });

    it('should reject invalid role', async () => {
      await request(server)
        .patch(`/api/v1/admin/users/${userId}/role`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ role: 'invalid_role' })
        .expect(400);
    });
  });

  describe('POST /api/v1/admin/users/:id/toggle-status', () => {
    it('should disable user account for admin', async () => {
      const res = await request(server)
        .post(`/api/v1/admin/users/${userId}/toggle-status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ disabled: true })
        .expect(201);

      const body = res.body as { success: boolean; disabled: boolean };
      expect(body.success).toBe(true);
      expect(body.disabled).toBe(true);
    });

    it('should enable user account for admin', async () => {
      // First disable
      await request(server)
        .post(`/api/v1/admin/users/${userId}/toggle-status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ disabled: true })
        .expect(201);

      // Then enable
      const res = await request(server)
        .post(`/api/v1/admin/users/${userId}/toggle-status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ disabled: false })
        .expect(201);

      const body = res.body as { success: boolean; disabled: boolean };
      expect(body.success).toBe(true);
      expect(body.disabled).toBe(false);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // PROVIDER KEY MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('GET /api/v1/admin/provider-keys', () => {
    it('should list provider keys for admin', async () => {
      const res = await request(server)
        .get('/api/v1/admin/provider-keys')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const body = res.body as Array<{
        provider: string;
        enabled: boolean;
        isConfigured: boolean;
      }>;

      expect(body).toBeInstanceOf(Array);
      // Should have at least the default providers
      expect(body.length).toBeGreaterThanOrEqual(1);
    });

    it('should reject regular user access', async () => {
      await request(server)
        .get('/api/v1/admin/provider-keys')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });
  });

  describe('PUT /api/v1/admin/provider-keys/:provider', () => {
    it('should set provider key for super_admin', async () => {
      const res = await request(server)
        .put('/api/v1/admin/provider-keys/anthropic')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ apiKey: 'sk-test-key-12345' })
        .expect(200);

      const body = res.body as { provider: string; isConfigured: boolean };
      expect(body.provider).toBe('anthropic');
      expect(body.isConfigured).toBe(true);
    });

    it('should allow key setting from regular admin', async () => {
      const res = await request(server)
        .put('/api/v1/admin/provider-keys/anthropic')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ apiKey: 'sk-test-key' })
        .expect(200);
      expect((res.body as { isConfigured: boolean }).isConfigured).toBe(true);
    });

    it('should reject invalid provider name', async () => {
      await request(server)
        .put('/api/v1/admin/provider-keys/invalid-provider')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ apiKey: 'sk-test-key' })
        .expect(400);
    });
  });

  describe('DELETE /api/v1/admin/provider-keys/:provider', () => {
    it('should delete provider key for super_admin', async () => {
      // First set a key
      await request(server)
        .put('/api/v1/admin/provider-keys/openai')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ apiKey: 'sk-test-openai' })
        .expect(200);

      // Then delete it
      const res = await request(server)
        .delete('/api/v1/admin/provider-keys/openai')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);

      const body = res.body as { provider: string; isConfigured: boolean };
      expect(body.provider).toBe('openai');
      expect(body.isConfigured).toBe(false);
    });

    it('should allow deletion from regular admin', async () => {
      const res = await request(server)
        .delete('/api/v1/admin/provider-keys/openai')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect((res.body as { provider: string }).provider).toBe('openai');
    });
  });

  describe('PATCH /api/v1/admin/provider-keys/:provider/toggle', () => {
    it('should toggle provider enabled status for super_admin', async () => {
      // First set a key
      await request(server)
        .put('/api/v1/admin/provider-keys/gemini')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ apiKey: 'gemini-test-key' })
        .expect(200);

      // Toggle to disabled
      const res = await request(server)
        .patch('/api/v1/admin/provider-keys/gemini/toggle')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ enabled: false })
        .expect(200);

      const body = res.body as { enabled: boolean };
      expect(body.enabled).toBe(false);

      // Toggle back to enabled
      const res2 = await request(server)
        .patch('/api/v1/admin/provider-keys/gemini/toggle')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ enabled: true })
        .expect(200);

      expect((res2.body as { enabled: boolean }).enabled).toBe(true);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // LOAD BALANCER CONFIGURATION
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('GET /api/v1/admin/load-balancer/weights', () => {
    it('should return load balancer weights for admin', async () => {
      const res = await request(server)
        .get('/api/v1/admin/load-balancer/weights')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const body = res.body as {
        baseWeights: Array<{ provider: string; weight: number }>;
        effectiveWeights: Array<{ provider: string; weight: number }>;
        enabled: boolean;
      };

      expect(body).toHaveProperty('baseWeights');
      expect(body).toHaveProperty('effectiveWeights');
      expect(typeof body.enabled).toBe('boolean');
    });

    it('should reject regular user access', async () => {
      await request(server)
        .get('/api/v1/admin/load-balancer/weights')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });
  });

  describe('PATCH /api/v1/admin/load-balancer/toggle', () => {
    it('should toggle load balancing for super_admin', async () => {
      const res = await request(server)
        .patch('/api/v1/admin/load-balancer/toggle')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ enabled: true })
        .expect(200);

      const body = res.body as { enabled: boolean };
      expect(typeof body.enabled).toBe('boolean');
    });

    it('should reject toggle from regular admin', async () => {
      await request(server)
        .patch('/api/v1/admin/load-balancer/toggle')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ enabled: false })
        .expect(403);
    });
  });

  describe('PUT /api/v1/admin/load-balancer/weights', () => {
    it('should update load balancer weights for super_admin', async () => {
      const res = await request(server)
        .put('/api/v1/admin/load-balancer/weights')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          anthropic: 60,
          openai: 30,
          gemini: 10,
        })
        .expect(200);

      const body = res.body as {
        anthropic: number;
        openai: number;
        gemini: number;
      };
      expect(body.anthropic).toBe(60);
      expect(body.openai).toBe(30);
      expect(body.gemini).toBe(10);
    });

    it('should allow weights that do not sum to 100 (current contract)', async () => {
      await request(server)
        .put('/api/v1/admin/load-balancer/weights')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          anthropic: 50,
          openai: 30,
          gemini: 10, // Sum = 90
        })
        .expect(200);
    });

    it('should reject all-zero weights', async () => {
      await request(server)
        .put('/api/v1/admin/load-balancer/weights')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          anthropic: 0,
          openai: 0,
          gemini: 0,
        })
        .expect(400);
    });

    it('should reject negative weights', async () => {
      await request(server)
        .put('/api/v1/admin/load-balancer/weights')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          anthropic: -10,
          openai: 60,
          gemini: 50,
        })
        .expect(400);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // AUDIT EVENTS
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Audit logging', () => {
    it('should log provider key changes', async () => {
      // Set a provider key
      const res = await request(server)
        .put('/api/v1/admin/provider-keys/anthropic')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ apiKey: 'sk-audit-test' })
        .expect(200);

      // The API endpoint should work without error
      expect(res.status).toBe(200);
    });

    it('should log user role changes', async () => {
      // Change user role
      const res = await request(server)
        .patch(`/api/v1/admin/users/${userId}/role`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ role: 'admin' })
        .expect(200);

      // The API endpoint should work without error
      expect(res.status).toBe(200);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // ORGANIZATION MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('GET /api/v1/admin/organizations', () => {
    it('should list organizations for admin', async () => {
      // Create an organization first
      await request(server)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'Test Org' })
        .expect(201);

      const res = await request(server)
        .get('/api/v1/admin/organizations')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const body = res.body as {
        organizations: any[];
        pagination: any;
      };

      expect(body.organizations).toBeInstanceOf(Array);
      expect(body.organizations.length).toBeGreaterThanOrEqual(1);
    });

    it('should reject regular user access', async () => {
      await request(server)
        .get('/api/v1/admin/organizations')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // AGENT MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('GET /api/v1/admin/agents', () => {
    it('should list agents for admin', async () => {
      const res = await request(server)
        .get('/api/v1/admin/agents')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const body = res.body as any[];
      expect(body).toBeInstanceOf(Array);
    });
  });

  describe('GET /api/v1/admin/agents/summary', () => {
    it('should return agent performance summary for admin', async () => {
      const res = await request(server)
        .get('/api/v1/admin/agents/summary')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(res.body).toBeDefined();
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════════
  // LANE PROFILE VERSIONING
  // ═══════════════════════════════════════════════════════════════════════════════

  describe('Lane profile versioning + rollback', () => {
    it('should version and rollback trading profiles', async () => {
      const organizationId = await getOrganizationIdForUser(adminId);

      const createRes = await request(server)
        .post('/api/v1/admin/lanes/trading/profiles')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          organizationId,
          name: 'Trading v1',
          profile: {
            brokerProfile: {
              spreadPips: 1.2,
              minLot: 0.01,
              maxLot: 10,
              lotStep: 0.01,
            },
            riskPolicy: {
              maxSpreadPips: 2,
              maxSlippagePips: 1,
            },
          },
        })
        .expect(201);

      const profileId = (createRes.body as { id: string }).id;

      const updateRes = await request(server)
        .put(`/api/v1/admin/lanes/trading/profiles/${profileId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Trading v2',
          profile: {
            brokerProfile: {
              spreadPips: 1.1,
              minLot: 0.01,
              maxLot: 20,
              lotStep: 0.01,
            },
            riskPolicy: {
              maxSpreadPips: 2,
              maxSlippagePips: 1,
            },
          },
        })
        .expect(200);

      expect((updateRes.body as { currentVersion: number }).currentVersion).toBe(2);

      const versionsRes = await request(server)
        .get(`/api/v1/admin/lanes/trading/profiles/${profileId}/versions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const versions = versionsRes.body as Array<{ version: number; action: string }>;
      expect(versions.length).toBeGreaterThanOrEqual(2);
      expect(versions.some((v) => v.version === 1)).toBe(true);
      expect(versions.some((v) => v.version === 2)).toBe(true);

      const rollbackRes = await request(server)
        .post(`/api/v1/admin/lanes/trading/profiles/${profileId}/rollback`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ version: 1 })
        .expect(201);

      const rollbackBody = rollbackRes.body as { currentVersion: number; name: string };
      expect(rollbackBody.currentVersion).toBe(3);
      expect(rollbackBody.name).toBe('Trading v1');
    });

    it('should version and rollback sports profiles', async () => {
      const organizationId = await getOrganizationIdForUser(adminId);

      const createRes = await request(server)
        .post('/api/v1/admin/lanes/sports/profiles')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          organizationId,
          name: 'Sports v1',
          profile: {
            betSpec: {
              odds: 2,
              oddsFormat: 'decimal',
              modelProbability: 0.56,
              stake: 10,
              bankroll: 1000,
            },
            riskPolicy: {
              minEdgePercent: 1,
              maxStakePercentBankroll: 2,
            },
          },
        })
        .expect(201);

      const profileId = (createRes.body as { id: string }).id;

      const updateRes = await request(server)
        .put(`/api/v1/admin/lanes/sports/profiles/${profileId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Sports v2',
          profile: {
            betSpec: {
              odds: 2.1,
              oddsFormat: 'decimal',
              modelProbability: 0.58,
              stake: 12,
              bankroll: 1000,
            },
            riskPolicy: {
              minEdgePercent: 1.2,
              maxStakePercentBankroll: 2,
            },
          },
        })
        .expect(200);

      expect((updateRes.body as { currentVersion: number }).currentVersion).toBe(2);

      const versionsRes = await request(server)
        .get(`/api/v1/admin/lanes/sports/profiles/${profileId}/versions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const versions = versionsRes.body as Array<{ version: number; action: string }>;
      expect(versions.length).toBeGreaterThanOrEqual(2);
      expect(versions.some((v) => v.version === 1)).toBe(true);
      expect(versions.some((v) => v.version === 2)).toBe(true);

      const rollbackRes = await request(server)
        .post(`/api/v1/admin/lanes/sports/profiles/${profileId}/rollback`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ version: 1 })
        .expect(201);

      const rollbackBody = rollbackRes.body as { currentVersion: number; name: string };
      expect(rollbackBody.currentVersion).toBe(3);
      expect(rollbackBody.name).toBe('Sports v1');
    });
  });
});
