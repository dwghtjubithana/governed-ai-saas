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

@Injectable()
export class LoadBalancerService implements OnModuleInit {
  private readonly logger = new Logger(LoadBalancerService.name);

  // Track requests per provider per minute
  private requestCounts: Map<ProviderName, { count: number; timestamp: number }[]> = new Map();

  private weights: ProviderWeight[];
  private enabled: boolean;

  constructor(private readonly prisma: PrismaService) {
    // Start with env var defaults; onModuleInit will check DB overrides
    this.enabled = process.env.LLM_LOAD_BALANCE_ENABLED === 'true';

    this.weights = [
      {
        provider: 'anthropic',
        weight: parseInt(process.env.LB_WEIGHT_ANTHROPIC || '34', 10),
      },
      {
        provider: 'openai',
        weight: parseInt(process.env.LB_WEIGHT_OPENAI || '33', 10),
      },
      {
        provider: 'gemini',
        weight: parseInt(process.env.LB_WEIGHT_GEMINI || '33', 10),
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
   * Select the best provider based on weighted round-robin, current utilization,
   * and runtime availability. Redistributes weight from unhealthy providers.
   */
  selectProvider(
    preferredProvider: ProviderName,
    enabledProviders: ProviderName[],
    availability?: ProviderAvailability[],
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

    // Calculate utilization ratio for each provider using effective weights
    const now = Date.now();
    const oneMinuteAgo = now - 60000;
    const totalWeight = effectiveWeights.reduce((sum, w) => sum + w.weight, 0);

    let bestProvider: ProviderName = preferredProvider;
    let lowestUtilization = Infinity;

    for (const candidate of effectiveWeights) {
      if (candidate.weight <= 0) continue;

      const requests = this.getRecentRequests(candidate.provider, oneMinuteAgo);
      const expectedShare = candidate.weight / totalWeight;
      const totalRequests = this.getTotalRecentRequests(oneMinuteAgo);
      const expectedRequests = Math.max(1, totalRequests * expectedShare);
      const utilization = requests / expectedRequests;

      if (utilization < lowestUtilization) {
        lowestUtilization = utilization;
        bestProvider = candidate.provider;
      }
    }

    const reason =
      bestProvider !== preferredProvider
        ? `rebalanced_from_${preferredProvider}`
        : 'preferred_has_capacity';

    if (bestProvider !== preferredProvider) {
      this.logger.log(
        `Load balancer: routing from ${preferredProvider} to ${bestProvider} (utilization ratio: ${lowestUtilization.toFixed(2)})`,
      );
    }

    return { provider: bestProvider, reason };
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
