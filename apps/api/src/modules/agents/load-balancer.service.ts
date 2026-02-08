import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ProviderName } from './rate-limit-manager.service';
import { PrismaService } from '../../prisma/prisma.service';

export interface ProviderWeight {
  provider: ProviderName;
  weight: number; // 0-100 percentage
}

export interface ProviderAvailability {
  provider: ProviderName;
  available: boolean;
  healthScore: number; // 0-1, where 1 = fully healthy, 0 = unavailable
}

export interface LoadBalancerResult {
  provider: ProviderName;
  reason: string;
}

/**
 * Task types for intelligent provider routing.
 * Each task type has different provider strengths.
 */
export type TaskType =
  | 'code_generation'    // Writing code - Claude excels (72.7% SWE-bench)
  | 'code_review'        // Reviewing code - Claude is thorough
  | 'testing'            // Validating/testing - OpenAI for cross-verification
  | 'creative'           // Creative/UI work - OpenAI is strong
  | 'research'           // Research/factual - Gemini is fast and factual
  | 'documentation'      // Writing docs - Gemini is good
  | 'planning'           // Planning/architecture - Claude follows instructions well
  | 'general';           // Default/unspecified

/**
 * Provider preferences per task type.
 * Order matters: first = strongest for that task.
 * When routing, we prefer providers earlier in the list if available and healthy.
 */
const TASK_PROVIDER_PREFERENCES: Record<TaskType, ProviderName[]> = {
  code_generation: ['anthropic', 'openai', 'gemini'],  // Claude best for code quality
  code_review: ['anthropic', 'openai', 'gemini'],      // Claude is thorough
  testing: ['openai', 'anthropic', 'gemini'],          // OpenAI for cross-verification
  creative: ['openai', 'anthropic', 'gemini'],         // OpenAI strong on creative
  research: ['gemini', 'openai', 'anthropic'],         // Gemini fast and factual
  documentation: ['gemini', 'anthropic', 'openai'],    // Gemini good for docs
  planning: ['anthropic', 'openai', 'gemini'],         // Claude follows complex instructions
  general: ['anthropic', 'openai', 'gemini'],          // Default to weights
};

@Injectable()
export class LoadBalancerService implements OnModuleInit {
  private readonly logger = new Logger(LoadBalancerService.name);

  // Track requests per provider per minute
  private requestCounts: Map<ProviderName, { count: number; timestamp: number }[]> = new Map();

  private weights: ProviderWeight[];
  private enabled: boolean;

  constructor(private readonly prisma: PrismaService) {
    // Start with enabled by default; onModuleInit will check DB overrides
    // Env var can disable it if explicitly set to 'false'
    this.enabled = process.env.LLM_LOAD_BALANCE_ENABLED !== 'false';

    // Optimized weights based on provider strengths:
    // - Anthropic (50%): Best code quality, instruction following, JSON output
    // - OpenAI (40%): Fast, reliable API, good for validation/testing roles
    // - Gemini (10%): Cost buffer, adequate for simple tasks
    this.weights = [
      {
        provider: 'anthropic',
        weight: parseInt(process.env.LB_WEIGHT_ANTHROPIC || '50', 10),
      },
      {
        provider: 'openai',
        weight: parseInt(process.env.LB_WEIGHT_OPENAI || '40', 10),
      },
      {
        provider: 'gemini',
        weight: parseInt(process.env.LB_WEIGHT_GEMINI || '10', 10),
      },
    ];
  }

  async onModuleInit() {
    // DB settings override env vars if SystemSettings record exists
    try {
      const settings = await this.prisma.systemSettings.findUnique({
        where: { id: 'singleton' },
        select: {
          loadBalancingEnabled: true,
          lbWeightAnthropic: true,
          lbWeightOpenai: true,
          lbWeightGemini: true,
        },
      });
      if (settings) {
        this.enabled = settings.loadBalancingEnabled;
        this.weights = [
          { provider: 'anthropic', weight: settings.lbWeightAnthropic },
          { provider: 'openai', weight: settings.lbWeightOpenai },
          { provider: 'gemini', weight: settings.lbWeightGemini },
        ];
      }
    } catch {
      // Table may not exist yet during migrations
    }

    this.logger.log(
      `Load balancer ${this.enabled ? 'enabled' : 'disabled'} with weights: ${this.weights.map((w) => `${w.provider}=${w.weight}%`).join(', ')}`,
    );
  }

  /**
   * Select the best provider based on task type, weighted round-robin, current utilization,
   * and runtime availability. Redistributes weight from unhealthy providers.
   *
   * Task-aware routing: When a task type is specified, we prefer providers that are
   * strongest for that task type, while still respecting availability and rate limits.
   */
  selectProvider(
    preferredProvider: ProviderName,
    enabledProviders: ProviderName[],
    availability?: ProviderAvailability[],
    taskType?: TaskType,
  ): LoadBalancerResult {
    if (!this.enabled) {
      return { provider: preferredProvider, reason: 'load_balancing_disabled' };
    }

    // Use effective weights (dynamic) when availability info is provided
    const effectiveWeights = availability
      ? this.computeEffectiveWeights(enabledProviders, availability)
      : this.weights.filter(
          (w) => w.weight > 0 && enabledProviders.includes(w.provider),
        );

    if (effectiveWeights.length === 0) {
      return { provider: preferredProvider, reason: 'no_candidates' };
    }

    if (effectiveWeights.length === 1) {
      return { provider: effectiveWeights[0].provider, reason: 'only_candidate' };
    }

    // Task-aware routing: If task type specified, check if the best provider for this task is available
    if (taskType && taskType !== 'general') {
      const taskPreference = TASK_PROVIDER_PREFERENCES[taskType];
      const availMap = availability
        ? new Map(availability.map((a) => [a.provider, a]))
        : null;

      // Find the best available provider for this task type
      for (const preferred of taskPreference) {
        // Check if this provider is enabled and has capacity
        const weight = effectiveWeights.find((w) => w.provider === preferred);
        if (!weight || weight.weight <= 0) continue;

        // Check health score (must be at least 50% healthy to prefer for task)
        const avail = availMap?.get(preferred);
        const healthScore = avail?.healthScore ?? 1;
        if (healthScore < 0.5) continue;

        // This provider is available and healthy - use it for this task type
        this.logger.log(
          `Task-aware routing: ${taskType} → ${preferred} (task-optimal, health=${(healthScore * 100).toFixed(0)}%)`,
        );
        return {
          provider: preferred,
          reason: `task_optimal_${taskType}`,
        };
      }

      // No task-optimal provider available at 50%+ health - fall through to weighted selection
      this.logger.debug(
        `Task-aware routing: no healthy provider for ${taskType}, falling back to weighted selection`,
      );
    }

    // Calculate utilization ratio for each provider using effective weights
    const now = Date.now();
    const oneMinuteAgo = now - 60000;
    const totalWeight = effectiveWeights.reduce((sum, w) => sum + w.weight, 0);
    const totalRequests = this.getTotalRecentRequests(oneMinuteAgo);

    // Calculate utilization for all candidates
    const candidates: Array<{ provider: ProviderName; weight: number; utilization: number }> = [];

    for (const candidate of effectiveWeights) {
      if (candidate.weight <= 0) continue;

      const requests = this.getRecentRequests(candidate.provider, oneMinuteAgo);
      const expectedShare = candidate.weight / totalWeight;
      const expectedRequests = Math.max(1, totalRequests * expectedShare);
      const utilization = requests / expectedRequests;

      candidates.push({
        provider: candidate.provider,
        weight: candidate.weight,
        utilization,
      });
    }

    if (candidates.length === 0) {
      return { provider: preferredProvider, reason: 'no_valid_candidates' };
    }

    // Find minimum utilization
    const minUtilization = Math.min(...candidates.map((c) => c.utilization));

    // Get all candidates with minimum utilization (or close to it - within 10%)
    const threshold = minUtilization + 0.1;
    const eligibleCandidates = candidates.filter((c) => c.utilization <= threshold);

    let bestProvider: ProviderName;
    let reason: string;

    if (eligibleCandidates.length === 1) {
      // Only one candidate with lowest utilization
      bestProvider = eligibleCandidates[0].provider;
      reason = bestProvider !== preferredProvider
        ? `rebalanced_utilization_${eligibleCandidates[0].utilization.toFixed(2)}`
        : 'preferred_lowest_utilization';
    } else {
      // Multiple candidates with similar utilization - use WEIGHTED RANDOM selection
      // This ensures proper distribution based on configured weights
      const eligibleTotalWeight = eligibleCandidates.reduce((sum, c) => sum + c.weight, 0);
      const random = Math.random() * eligibleTotalWeight;

      let cumulative = 0;
      bestProvider = eligibleCandidates[0].provider; // Fallback
      for (const candidate of eligibleCandidates) {
        cumulative += candidate.weight;
        if (random < cumulative) {
          bestProvider = candidate.provider;
          break;
        }
      }

      reason = bestProvider !== preferredProvider
        ? `weighted_random_from_${eligibleCandidates.length}_candidates`
        : 'weighted_random_preferred';

      this.logger.debug(
        `Load balancer: ${eligibleCandidates.length} providers with similar utilization, selected ${bestProvider} by weighted random`,
      );
    }

    if (bestProvider !== preferredProvider) {
      this.logger.log(
        `Load balancer: routing from ${preferredProvider} to ${bestProvider} (reason: ${reason})`,
      );
    }

    return { provider: bestProvider, reason };
  }

  /**
   * Get the preferred provider order for a given task type.
   * Useful for admin UI to show task-provider mappings.
   */
  getTaskPreferences(): Record<TaskType, ProviderName[]> {
    return { ...TASK_PROVIDER_PREFERENCES };
  }

  /**
   * Record a request for tracking utilization.
   */
  recordRequest(provider: ProviderName): void {
    const requests = this.requestCounts.get(provider) || [];
    requests.push({ count: 1, timestamp: Date.now() });
    this.requestCounts.set(provider, requests);
  }

  private getRecentRequests(provider: ProviderName, since: number): number {
    const requests = this.requestCounts.get(provider) || [];
    const recent = requests.filter((r) => r.timestamp > since);
    // Clean up old entries
    this.requestCounts.set(provider, recent);
    return recent.length;
  }

  private getTotalRecentRequests(since: number): number {
    let total = 0;
    for (const provider of ['anthropic', 'openai', 'gemini'] as ProviderName[]) {
      total += this.getRecentRequests(provider, since);
    }
    return total;
  }

  /**
   * Compute effective weights by redistributing from unhealthy/unavailable providers.
   * Unavailable providers get weight 0; their share is redistributed proportionally.
   */
  private computeEffectiveWeights(
    enabledProviders: ProviderName[],
    availability: ProviderAvailability[],
  ): ProviderWeight[] {
    // Start with base weights for enabled providers
    const candidates = this.weights.filter(
      (w) => w.weight > 0 && enabledProviders.includes(w.provider),
    );

    if (candidates.length === 0) return [];

    // Apply health scores
    const availMap = new Map(availability.map((a) => [a.provider, a]));
    const weighted = candidates.map((c) => {
      const avail = availMap.get(c.provider);
      const healthScore = avail ? avail.healthScore : 1;
      return { provider: c.provider, baseWeight: c.weight, effectiveWeight: c.weight * healthScore };
    });

    // Calculate lost weight (from unhealthy providers)
    const totalBase = weighted.reduce((sum, w) => sum + w.baseWeight, 0);
    const totalEffective = weighted.reduce((sum, w) => sum + w.effectiveWeight, 0);
    const lostWeight = totalBase - totalEffective;

    if (lostWeight <= 0 || totalEffective <= 0) {
      // No redistribution needed, or all providers are down
      if (totalEffective <= 0) {
        // All providers unhealthy - return equal weights as last resort
        const equalWeight = 100 / candidates.length;
        return candidates.map((c) => ({ provider: c.provider, weight: equalWeight }));
      }
      return weighted.map((w) => ({ provider: w.provider, weight: w.effectiveWeight }));
    }

    // Redistribute lost weight proportionally among healthy providers
    return weighted.map((w) => {
      if (w.effectiveWeight <= 0) {
        return { provider: w.provider, weight: 0 };
      }
      const shareOfHealthy = w.effectiveWeight / totalEffective;
      const redistributed = w.effectiveWeight + lostWeight * shareOfHealthy;
      return { provider: w.provider, weight: redistributed };
    });
  }

  /**
   * Get the base (static) weights configured via environment variables.
   */
  getBaseWeights(): ProviderWeight[] {
    return [...this.weights];
  }

  /**
   * Get effective weights after applying availability and health scores.
   */
  getEffectiveWeights(
    enabledProviders: ProviderName[],
    availability: ProviderAvailability[],
  ): ProviderWeight[] {
    return this.computeEffectiveWeights(enabledProviders, availability);
  }

  /**
   * Whether load balancing is enabled.
   */
  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Toggle load balancing on/off at runtime (called from admin).
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.logger.log(`Load balancer ${enabled ? 'enabled' : 'disabled'} via admin`);
  }

  /**
   * Update base weights at runtime (called from admin).
   */
  setWeights(anthropic: number, openai: number, gemini: number): void {
    this.weights = [
      { provider: 'anthropic', weight: anthropic },
      { provider: 'openai', weight: openai },
      { provider: 'gemini', weight: gemini },
    ];
    this.logger.log(
      `Load balancer weights updated: ${this.weights.map((w) => `${w.provider}=${w.weight}%`).join(', ')}`,
    );
  }
}
