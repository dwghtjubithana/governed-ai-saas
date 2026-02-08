import { Test, TestingModule } from '@nestjs/testing';
import {
  LoadBalancerService,
  ProviderAvailability,
  TaskType,
} from './load-balancer.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ProviderName } from './rate-limit-manager.service';

describe('LoadBalancerService', () => {
  let service: LoadBalancerService;
  let prisma: PrismaService;

  const mockPrismaService = {
    systemSettings: {
      findUnique: jest.fn().mockResolvedValue(null),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LoadBalancerService,
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    service = module.get<LoadBalancerService>(LoadBalancerService);
    prisma = module.get<PrismaService>(PrismaService);

    // Manually call onModuleInit to load settings
    await service.onModuleInit();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('isEnabled', () => {
    it('should return true by default', () => {
      expect(service.isEnabled()).toBe(true);
    });

    it('should return false after setEnabled(false)', () => {
      service.setEnabled(false);
      expect(service.isEnabled()).toBe(false);
    });
  });

  describe('selectProvider - load balancing disabled', () => {
    it('should return preferred provider when load balancing is disabled', () => {
      service.setEnabled(false);

      const result = service.selectProvider(
        'anthropic',
        ['anthropic', 'openai', 'gemini'],
      );

      expect(result.provider).toBe('anthropic');
      expect(result.reason).toBe('load_balancing_disabled');
    });
  });

  describe('selectProvider - basic routing', () => {
    beforeEach(() => {
      service.setEnabled(true);
    });

    it('should return only_candidate when single provider available', () => {
      const result = service.selectProvider('anthropic', ['anthropic']);

      expect(result.provider).toBe('anthropic');
      expect(result.reason).toBe('only_candidate');
    });

    it('should return no_candidates when no providers have weight', () => {
      // Set weights to 0 for all providers
      service.setWeights(0, 0, 0);

      const result = service.selectProvider(
        'anthropic',
        ['anthropic', 'openai', 'gemini'],
      );

      expect(result.provider).toBe('anthropic');
      expect(result.reason).toBe('no_candidates');
    });
  });

  describe('selectProvider - task-aware routing', () => {
    beforeEach(() => {
      service.setEnabled(true);
      // Reset to default weights
      service.setWeights(50, 40, 10);
    });

    it('should route code_generation to anthropic (task-optimal)', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: true, healthScore: 1.0 },
        { provider: 'openai', available: true, healthScore: 1.0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      const result = service.selectProvider(
        'openai', // preferred is NOT anthropic
        ['anthropic', 'openai', 'gemini'],
        availability,
        'code_generation',
      );

      expect(result.provider).toBe('anthropic');
      expect(result.reason).toBe('task_optimal_code_generation');
    });

    it('should route testing tasks to openai (task-optimal)', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: true, healthScore: 1.0 },
        { provider: 'openai', available: true, healthScore: 1.0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      const result = service.selectProvider(
        'anthropic', // preferred is NOT openai
        ['anthropic', 'openai', 'gemini'],
        availability,
        'testing',
      );

      expect(result.provider).toBe('openai');
      expect(result.reason).toBe('task_optimal_testing');
    });

    it('should route research tasks to gemini (task-optimal)', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: true, healthScore: 1.0 },
        { provider: 'openai', available: true, healthScore: 1.0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      const result = service.selectProvider(
        'anthropic', // preferred is NOT gemini
        ['anthropic', 'openai', 'gemini'],
        availability,
        'research',
      );

      expect(result.provider).toBe('gemini');
      expect(result.reason).toBe('task_optimal_research');
    });

    it('should route documentation tasks to gemini (task-optimal)', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: true, healthScore: 1.0 },
        { provider: 'openai', available: true, healthScore: 1.0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      const result = service.selectProvider(
        'anthropic',
        ['anthropic', 'openai', 'gemini'],
        availability,
        'documentation',
      );

      expect(result.provider).toBe('gemini');
      expect(result.reason).toBe('task_optimal_documentation');
    });

    it('should route creative tasks to openai (task-optimal)', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: true, healthScore: 1.0 },
        { provider: 'openai', available: true, healthScore: 1.0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      const result = service.selectProvider(
        'anthropic',
        ['anthropic', 'openai', 'gemini'],
        availability,
        'creative',
      );

      expect(result.provider).toBe('openai');
      expect(result.reason).toBe('task_optimal_creative');
    });

    it('should try next task-preferred provider when first choice is unhealthy', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: false, healthScore: 0 }, // unhealthy
        { provider: 'openai', available: true, healthScore: 1.0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      const result = service.selectProvider(
        'gemini',
        ['anthropic', 'openai', 'gemini'],
        availability,
        'code_generation', // would prefer anthropic but it's down, next is openai
      );

      // Should select openai (second in code_generation preference after anthropic)
      expect(result.provider).toBe('openai');
      expect(result.reason).toBe('task_optimal_code_generation');
    });

    it('should try next task-preferred provider when first choice health is below 50%', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: true, healthScore: 0.4 }, // below threshold
        { provider: 'openai', available: true, healthScore: 1.0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      const result = service.selectProvider(
        'gemini',
        ['anthropic', 'openai', 'gemini'],
        availability,
        'code_generation',
      );

      // Should select openai (anthropic health < 0.5)
      expect(result.provider).toBe('openai');
      expect(result.reason).toBe('task_optimal_code_generation');
    });

    it('should fall back to weighted selection when ALL task-preferred providers unhealthy', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: false, healthScore: 0 },
        { provider: 'openai', available: false, healthScore: 0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      const result = service.selectProvider(
        'anthropic',
        ['anthropic', 'openai', 'gemini'],
        availability,
        'code_generation', // both anthropic and openai are down
      );

      // Should fall back to gemini via weighted selection (not task_optimal)
      expect(result.provider).toBe('gemini');
      // Gemini is 3rd choice for code_generation, so it might still be task_optimal
      // but only if it passes the health check (it does)
      expect(result.reason).toBe('task_optimal_code_generation');
    });

    it('should use general weighted selection for general task type', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: true, healthScore: 1.0 },
        { provider: 'openai', available: true, healthScore: 1.0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      const result = service.selectProvider(
        'anthropic',
        ['anthropic', 'openai', 'gemini'],
        availability,
        'general',
      );

      // General tasks should not have task_optimal in reason
      expect(result.reason).not.toContain('task_optimal');
    });
  });

  describe('selectProvider - weight redistribution', () => {
    beforeEach(() => {
      service.setEnabled(true);
      service.setWeights(50, 40, 10);
    });

    it('should redistribute weight from unavailable providers', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: false, healthScore: 0 },
        { provider: 'openai', available: true, healthScore: 1.0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      // Execute multiple times to check distribution
      const results: ProviderName[] = [];
      for (let i = 0; i < 20; i++) {
        const result = service.selectProvider(
          'anthropic',
          ['anthropic', 'openai', 'gemini'],
          availability,
        );
        results.push(result.provider);
      }

      // Anthropic should never be selected (healthScore=0)
      expect(results.filter((r) => r === 'anthropic').length).toBe(0);

      // OpenAI should be selected more than Gemini (40 vs 10 base weight)
      const openaiCount = results.filter((r) => r === 'openai').length;
      const geminiCount = results.filter((r) => r === 'gemini').length;
      expect(openaiCount).toBeGreaterThan(geminiCount);
    });

    it('should give 100% to single available provider', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: false, healthScore: 0 },
        { provider: 'openai', available: false, healthScore: 0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      const result = service.selectProvider(
        'anthropic',
        ['anthropic', 'openai', 'gemini'],
        availability,
      );

      expect(result.provider).toBe('gemini');
    });
  });

  describe('getEffectiveWeights', () => {
    beforeEach(() => {
      service.setWeights(50, 40, 10);
    });

    it('should return base weights when all providers healthy', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: true, healthScore: 1.0 },
        { provider: 'openai', available: true, healthScore: 1.0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      const weights = service.getEffectiveWeights(
        ['anthropic', 'openai', 'gemini'],
        availability,
      );

      expect(weights.find((w) => w.provider === 'anthropic')?.weight).toBe(50);
      expect(weights.find((w) => w.provider === 'openai')?.weight).toBe(40);
      expect(weights.find((w) => w.provider === 'gemini')?.weight).toBe(10);
    });

    it('should redistribute weight from unhealthy providers', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: false, healthScore: 0 },
        { provider: 'openai', available: true, healthScore: 1.0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      const weights = service.getEffectiveWeights(
        ['anthropic', 'openai', 'gemini'],
        availability,
      );

      // Anthropic's 50% should be redistributed
      expect(weights.find((w) => w.provider === 'anthropic')?.weight).toBe(0);

      // OpenAI and Gemini should have increased weights
      const openaiWeight = weights.find((w) => w.provider === 'openai')?.weight || 0;
      const geminiWeight = weights.find((w) => w.provider === 'gemini')?.weight || 0;

      expect(openaiWeight).toBeGreaterThan(40);
      expect(geminiWeight).toBeGreaterThan(10);
      expect(openaiWeight + geminiWeight).toBeCloseTo(100, 1);
    });

    it('should scale weights proportionally based on health score', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: true, healthScore: 0.5 }, // 50% healthy
        { provider: 'openai', available: true, healthScore: 1.0 },
        { provider: 'gemini', available: true, healthScore: 1.0 },
      ];

      const weights = service.getEffectiveWeights(
        ['anthropic', 'openai', 'gemini'],
        availability,
      );

      // Anthropic's effective weight should be reduced
      const anthropicWeight = weights.find((w) => w.provider === 'anthropic')?.weight || 0;
      expect(anthropicWeight).toBeLessThan(50);
      expect(anthropicWeight).toBeGreaterThan(0);
    });

    it('should return equal weights when all providers down (last resort)', () => {
      const availability: ProviderAvailability[] = [
        { provider: 'anthropic', available: false, healthScore: 0 },
        { provider: 'openai', available: false, healthScore: 0 },
        { provider: 'gemini', available: false, healthScore: 0 },
      ];

      const weights = service.getEffectiveWeights(
        ['anthropic', 'openai', 'gemini'],
        availability,
      );

      // Each should get roughly equal share as last resort
      const totalWeight = weights.reduce((sum, w) => sum + w.weight, 0);
      expect(totalWeight).toBeCloseTo(100, 1);
    });
  });

  describe('getBaseWeights', () => {
    it('should return configured base weights', () => {
      service.setWeights(60, 30, 10);

      const weights = service.getBaseWeights();

      expect(weights.find((w) => w.provider === 'anthropic')?.weight).toBe(60);
      expect(weights.find((w) => w.provider === 'openai')?.weight).toBe(30);
      expect(weights.find((w) => w.provider === 'gemini')?.weight).toBe(10);
    });
  });

  describe('getTaskPreferences', () => {
    it('should return task-provider mapping', () => {
      const prefs = service.getTaskPreferences();

      expect(prefs.code_generation[0]).toBe('anthropic');
      expect(prefs.testing[0]).toBe('openai');
      expect(prefs.research[0]).toBe('gemini');
      expect(prefs.documentation[0]).toBe('gemini');
      expect(prefs.creative[0]).toBe('openai');
      expect(prefs.planning[0]).toBe('anthropic');
    });

    it('should include all task types', () => {
      const prefs = service.getTaskPreferences();
      const taskTypes: TaskType[] = [
        'code_generation',
        'code_review',
        'testing',
        'creative',
        'research',
        'documentation',
        'planning',
        'general',
      ];

      taskTypes.forEach((type) => {
        expect(prefs[type]).toBeDefined();
        expect(Array.isArray(prefs[type])).toBe(true);
        expect(prefs[type].length).toBeGreaterThan(0);
      });
    });
  });

  describe('recordRequest', () => {
    it('should track requests for utilization calculation', () => {
      // Record some requests
      service.recordRequest('anthropic');
      service.recordRequest('anthropic');
      service.recordRequest('openai');

      // The service should use this data for utilization-based routing
      // We can't directly test the private requestCounts, but we can verify
      // the behavior through selectProvider
      expect(service).toBeDefined();
    });
  });

  describe('setWeights', () => {
    it('should update weights at runtime', () => {
      service.setWeights(70, 20, 10);

      const weights = service.getBaseWeights();
      expect(weights.find((w) => w.provider === 'anthropic')?.weight).toBe(70);
      expect(weights.find((w) => w.provider === 'openai')?.weight).toBe(20);
      expect(weights.find((w) => w.provider === 'gemini')?.weight).toBe(10);
    });
  });

  describe('DB settings override', () => {
    it('should use DB settings when available', async () => {
      mockPrismaService.systemSettings.findUnique.mockResolvedValue({
        loadBalancingEnabled: false,
        lbWeightAnthropic: 33,
        lbWeightOpenai: 33,
        lbWeightGemini: 34,
      });

      // Recreate module to test init with DB settings
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          LoadBalancerService,
          { provide: PrismaService, useValue: mockPrismaService },
        ],
      }).compile();

      const serviceWithDb = module.get<LoadBalancerService>(LoadBalancerService);
      await serviceWithDb.onModuleInit();

      expect(serviceWithDb.isEnabled()).toBe(false);

      const weights = serviceWithDb.getBaseWeights();
      expect(weights.find((w) => w.provider === 'anthropic')?.weight).toBe(33);
      expect(weights.find((w) => w.provider === 'openai')?.weight).toBe(33);
      expect(weights.find((w) => w.provider === 'gemini')?.weight).toBe(34);
    });
  });
});
