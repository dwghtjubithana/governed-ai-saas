import { Test, TestingModule } from '@nestjs/testing';
import { AgentExecutorService } from './agent-executor.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AgentRegistryService } from './agent-registry.service';
import { AgentsService } from './agents.service';
import { SupervisorService } from './supervisor.service';
import { RateLimitManagerService, ProviderName } from './rate-limit-manager.service';
import { ProviderKeyService } from './provider-key.service';
import { LoadBalancerService, TaskType } from './load-balancer.service';

describe('AgentExecutorService', () => {
  let service: AgentExecutorService;

  const mockPrisma = {
    routingDecision: {
      upsert: jest.fn().mockResolvedValue({}),
    },
  };

  const mockAgentDefinition = {
    name: 'test-agent',
    role: 'delivery',
    provider: 'anthropic',
    model: 'claude-sonnet-4-20250514',
    temperature: 0.7,
    systemPrompt: 'You are a test agent.',
  };

  const mockAgentRegistry = {
    get: jest.fn().mockReturnValue(mockAgentDefinition),
  };

  const mockLlmProvider = {
    generate: jest.fn().mockResolvedValue({
      text: 'Test output',
      usage: {
        inputTokens: 100,
        outputTokens: 50,
        totalTokens: 150,
        latencyMs: 1000,
      },
    }),
  };

  const mockAgentsService = {
    getProvider: jest.fn().mockReturnValue(mockLlmProvider),
  };

  const mockSupervisorService = {
    suggestAgent: jest.fn().mockResolvedValue({
      agent: 'test-agent',
      confidence: 0.9,
      rationale: 'Test rationale',
      usedLlm: false,
    }),
  };

  const mockRateLimitManager = {
    checkRateLimit: jest.fn().mockReturnValue({
      allowed: true,
      provider: 'anthropic',
      usedFallback: false,
    }),
    recordUsage: jest.fn(),
    recordError: jest.fn(),
    isRateLimitError: jest.fn().mockReturnValue(false),
    getUsageStats: jest.fn().mockReturnValue([
      { provider: 'anthropic', available: true, consecutiveErrors: 0 },
      { provider: 'openai', available: true, consecutiveErrors: 0 },
      { provider: 'gemini', available: true, consecutiveErrors: 0 },
    ]),
  };

  const mockProviderKeyService = {
    isProviderEnabled: jest.fn().mockResolvedValue(true),
  };

  const mockLoadBalancer = {
    isEnabled: jest.fn().mockReturnValue(true),
    selectProvider: jest.fn().mockReturnValue({
      provider: 'anthropic',
      reason: 'task_optimal_code_generation',
    }),
    recordRequest: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AgentExecutorService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: AgentRegistryService, useValue: mockAgentRegistry },
        { provide: AgentsService, useValue: mockAgentsService },
        { provide: SupervisorService, useValue: mockSupervisorService },
        { provide: RateLimitManagerService, useValue: mockRateLimitManager },
        { provide: ProviderKeyService, useValue: mockProviderKeyService },
        { provide: LoadBalancerService, useValue: mockLoadBalancer },
      ],
    }).compile();

    service = module.get<AgentExecutorService>(AgentExecutorService);

    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getTaskType (private method)', () => {
    // Access private method via any cast
    const getTaskType = (agentRole: string, metadata?: Record<string, string>): TaskType => {
      return (service as any).getTaskType(agentRole, metadata);
    };

    it('should return code_generation for delivery role', () => {
      expect(getTaskType('delivery')).toBe('code_generation');
    });

    it('should return code_generation for frontend role', () => {
      expect(getTaskType('frontend')).toBe('code_generation');
    });

    it('should return code_generation for backend role', () => {
      expect(getTaskType('backend')).toBe('code_generation');
    });

    it('should return code_generation for implementer role', () => {
      expect(getTaskType('implementer')).toBe('code_generation');
    });

    it('should return code_generation when file metadata present', () => {
      expect(getTaskType('unknown', { file: 'index.html' })).toBe('code_generation');
    });

    it('should return code_review for review role', () => {
      expect(getTaskType('review')).toBe('code_review');
    });

    it('should return code_review for critic role', () => {
      expect(getTaskType('critic')).toBe('code_review');
    });

    it('should return testing for testing role', () => {
      expect(getTaskType('testing')).toBe('testing');
    });

    it('should return testing for tester role', () => {
      expect(getTaskType('tester')).toBe('testing');
    });

    it('should return creative for design role', () => {
      expect(getTaskType('design')).toBe('creative');
    });

    it('should return creative for creative role', () => {
      expect(getTaskType('creative')).toBe('creative');
    });

    it('should return research for research role', () => {
      expect(getTaskType('research')).toBe('research');
    });

    it('should return research for explorer role', () => {
      expect(getTaskType('explorer')).toBe('research');
    });

    it('should return documentation for documentation role', () => {
      expect(getTaskType('documentation')).toBe('documentation');
    });

    it('should return documentation for writer role', () => {
      expect(getTaskType('writer')).toBe('documentation');
    });

    it('should return planning for planning role', () => {
      expect(getTaskType('planning')).toBe('planning');
    });

    it('should return planning for architect role', () => {
      expect(getTaskType('architect')).toBe('planning');
    });

    it('should return general for unknown role', () => {
      expect(getTaskType('unknown')).toBe('general');
    });

    it('should return general for empty role', () => {
      expect(getTaskType('')).toBe('general');
    });
  });

  describe('getEquivalentModel (private method)', () => {
    const getEquivalentModel = (model: string, targetProvider: ProviderName): string => {
      return (service as any).getEquivalentModel(model, targetProvider);
    };

    it('should map claude-sonnet-4 to gpt-4o for openai', () => {
      expect(getEquivalentModel('claude-sonnet-4-20250514', 'openai')).toBe('gpt-4o');
    });

    it('should map claude-sonnet-4 to gemini-2.0-flash for gemini', () => {
      expect(getEquivalentModel('claude-sonnet-4-20250514', 'gemini')).toBe('gemini-2.0-flash');
    });

    it('should map gpt-4o to claude-sonnet-4 for anthropic', () => {
      expect(getEquivalentModel('gpt-4o', 'anthropic')).toBe('claude-sonnet-4-20250514');
    });

    it('should map gpt-4o-mini to claude-3-haiku for anthropic', () => {
      expect(getEquivalentModel('gpt-4o-mini', 'anthropic')).toBe('claude-3-haiku-20240307');
    });

    it('should map gemini-2.0-flash to gpt-4o for openai', () => {
      expect(getEquivalentModel('gemini-2.0-flash', 'openai')).toBe('gpt-4o');
    });

    it('should return default model for unknown model', () => {
      expect(getEquivalentModel('unknown-model', 'anthropic')).toBe('claude-sonnet-4-20250514');
      expect(getEquivalentModel('unknown-model', 'openai')).toBe('gpt-4o');
      expect(getEquivalentModel('unknown-model', 'gemini')).toBe('gemini-2.0-flash');
    });
  });

  describe('executeAgentByName', () => {
    it('should execute agent with load balancer enabled', async () => {
      const result = await service.executeAgentByName(
        'test-agent',
        'Test objective',
        'Test context',
      );

      expect(result.agent.name).toBe('test-agent');
      expect(result.output).toBe('Test output');
      expect(mockLoadBalancer.selectProvider).toHaveBeenCalled();
      expect(mockLoadBalancer.recordRequest).toHaveBeenCalledWith('anthropic');
    });

    it('should pass task type to load balancer based on agent role', async () => {
      await service.executeAgentByName(
        'test-agent',
        'Test objective',
      );

      // Verify selectProvider was called with task type
      expect(mockLoadBalancer.selectProvider).toHaveBeenCalledWith(
        'anthropic',
        expect.any(Array),
        expect.any(Array),
        'code_generation', // delivery role maps to code_generation
      );
    });

    it('should prioritize agent role task type over file metadata', async () => {
      // Change agent role to something non-code-generation
      mockAgentRegistry.get.mockReturnValue({
        ...mockAgentDefinition,
        role: 'research', // maps to research task type
      });

      await service.executeAgentByName(
        'test-agent',
        'Test objective',
        undefined,
        { file: 'test.html' }, // file metadata should not override known role
      );

      expect(mockLoadBalancer.selectProvider).toHaveBeenCalledWith(
        'anthropic',
        expect.any(Array),
        expect.any(Array),
        'research', // role takes precedence
      );

      // Reset mock
      mockAgentRegistry.get.mockReturnValue(mockAgentDefinition);
    });

    it('should use agent provider when load balancer is disabled', async () => {
      mockLoadBalancer.isEnabled.mockReturnValue(false);

      const result = await service.executeAgentByName(
        'test-agent',
        'Test objective',
      );

      // Load balancer not consulted for provider selection
      expect(mockLoadBalancer.selectProvider).not.toHaveBeenCalled();
      expect(result.actualProvider).toBe('anthropic');

      // Reset mock
      mockLoadBalancer.isEnabled.mockReturnValue(true);
    });

    it('should set usedFallbackProvider when load balancer routes to different provider', async () => {
      // Load balancer routes to openai instead of anthropic
      mockLoadBalancer.selectProvider.mockReturnValue({
        provider: 'openai',
        reason: 'weighted_random_from_3_candidates',
      });

      const result = await service.executeAgentByName(
        'test-agent',
        'Test objective',
      );

      expect(result.usedFallbackProvider).toBe(true);
      expect(result.fallbackReason).toBe('weighted_random_from_3_candidates');
      expect(result.actualProvider).toBe('openai');
      expect(result.actualModel).toBe('gpt-4o');

      // Reset mock
      mockLoadBalancer.selectProvider.mockReturnValue({
        provider: 'anthropic',
        reason: 'task_optimal_code_generation',
      });
    });

    it('should check rate limits for selected provider', async () => {
      await service.executeAgentByName(
        'test-agent',
        'Test objective',
      );

      expect(mockRateLimitManager.checkRateLimit).toHaveBeenCalledWith(
        'anthropic',
        expect.any(Number),
      );
    });

    it('should record usage after successful execution', async () => {
      await service.executeAgentByName(
        'test-agent',
        'Test objective',
      );

      expect(mockRateLimitManager.recordUsage).toHaveBeenCalledWith(
        'anthropic',
        150, // totalTokens from mock
      );
    });

    it('should build availability from rate limit manager stats', async () => {
      mockRateLimitManager.getUsageStats.mockReturnValue([
        { provider: 'anthropic', available: true, consecutiveErrors: 0 },
        { provider: 'openai', available: true, consecutiveErrors: 2 },
        { provider: 'gemini', available: false, consecutiveErrors: 5 },
      ]);

      await service.executeAgentByName(
        'test-agent',
        'Test objective',
      );

      // Verify availability array passed to load balancer
      expect(mockLoadBalancer.selectProvider).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Array),
        expect.arrayContaining([
          expect.objectContaining({
            provider: 'anthropic',
            available: true,
            healthScore: 1, // 0 errors = healthScore 1
          }),
          expect.objectContaining({
            provider: 'openai',
            available: true,
            healthScore: expect.any(Number), // 2 errors = 1 - 0.66 = 0.34
          }),
          expect.objectContaining({
            provider: 'gemini',
            available: false,
            healthScore: 0, // available=false means healthScore 0
          }),
        ]),
        expect.any(String),
      );

      // Reset mock
      mockRateLimitManager.getUsageStats.mockReturnValue([
        { provider: 'anthropic', available: true, consecutiveErrors: 0 },
        { provider: 'openai', available: true, consecutiveErrors: 0 },
        { provider: 'gemini', available: true, consecutiveErrors: 0 },
      ]);
    });
  });

  describe('getMaxTokensForModel (private method)', () => {
    const getMaxTokensForModel = (model: string): number => {
      return (service as any).getMaxTokensForModel(model);
    };

    it('should return 16000 for claude-sonnet-4-20250514', () => {
      expect(getMaxTokensForModel('claude-sonnet-4-20250514')).toBe(16000);
    });

    it('should return 16384 for gpt-4o', () => {
      expect(getMaxTokensForModel('gpt-4o')).toBe(16384);
    });

    it('should return 8192 for claude-3-5-sonnet-20241022', () => {
      expect(getMaxTokensForModel('claude-3-5-sonnet-20241022')).toBe(8192);
    });

    it('should return default 8192 for unknown model', () => {
      expect(getMaxTokensForModel('unknown-model')).toBe(8192);
    });
  });

  describe('error handling', () => {
    const isTimeoutError = (error: Error): boolean => {
      return (service as any).isTimeoutError(error);
    };

    const isAuthenticationError = (error: Error): boolean => {
      return (service as any).isAuthenticationError(error);
    };

    const isBillingError = (error: Error): boolean => {
      return (service as any).isBillingError(error);
    };

    it('should detect timeout errors', () => {
      expect(isTimeoutError(new Error('LLM_TIMEOUT: request exceeded'))).toBe(true);
      expect(isTimeoutError(new Error('request timed out'))).toBe(true);
      expect(isTimeoutError(new Error('request aborted'))).toBe(true);
      expect(isTimeoutError({ name: 'AbortError', message: '' } as Error)).toBe(true);
      expect(isTimeoutError(new Error('normal error'))).toBe(false);
    });

    it('should detect authentication errors', () => {
      expect(isAuthenticationError(new Error('invalid api key'))).toBe(true);
      expect(isAuthenticationError(new Error('Authentication failed'))).toBe(true);
      expect(isAuthenticationError(new Error('unauthorized access'))).toBe(true);
      expect(isAuthenticationError({ message: '', status: 401 } as any)).toBe(true);
      expect(isAuthenticationError({ message: '', status: 403 } as any)).toBe(true);
      expect(isAuthenticationError(new Error('normal error'))).toBe(false);
    });

    it('should detect billing errors', () => {
      expect(isBillingError(new Error('credit balance too low'))).toBe(true);
      expect(isBillingError(new Error('insufficient_quota'))).toBe(true);
      expect(isBillingError(new Error('quota exceeded'))).toBe(true);
      expect(isBillingError(new Error('billing issue'))).toBe(true);
      expect(isBillingError(new Error('account suspended'))).toBe(true);
      expect(isBillingError(new Error('exceeded your current quota'))).toBe(true);
      expect(isBillingError(new Error('normal error'))).toBe(false);
    });
  });
});
