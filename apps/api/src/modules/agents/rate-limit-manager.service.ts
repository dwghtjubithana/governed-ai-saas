import { Injectable, Logger } from '@nestjs/common';

/**
 * Phase 7.7: Rate Limit Manager
 *
 * Manages rate limiting across LLM providers with:
 * - Token usage tracking per provider (sliding window)
 * - Rate limit detection (429 errors)
 * - Automatic failover to alternate provider
 * - Exponential backoff for retries
 * - Usage tracking per API key
 */

export type ProviderName = 'anthropic' | 'openai' | 'gemini';

interface ProviderState {
  name: ProviderName;
  available: boolean;
  tokensUsedInWindow: number;
  requestsInWindow: number;
  windowStartTime: number;
  rateLimitedUntil: number | null;
  consecutiveErrors: number;
  lastError: string | null;
  lastErrorTime: number | null;
}

interface RateLimitConfig {
  // Tokens per minute limits (TPM)
  tokensPerMinute: number;
  // Requests per minute limits (RPM)
  requestsPerMinute: number;
  // Window size in ms (default: 60 seconds)
  windowSizeMs: number;
  // Max consecutive errors before marking unavailable
  maxConsecutiveErrors: number;
  // Base backoff delay in ms
  baseBackoffMs: number;
  // Max backoff delay in ms
  maxBackoffMs: number;
}

// Default rate limits based on typical API tier limits
const DEFAULT_RATE_LIMITS: Record<ProviderName, RateLimitConfig> = {
  anthropic: {
    tokensPerMinute: 80000, // Claude tier 1 limit
    requestsPerMinute: 50,
    windowSizeMs: 60000,
    maxConsecutiveErrors: 3,
    baseBackoffMs: 1000,
    maxBackoffMs: 60000,
  },
  openai: {
    tokensPerMinute: 200000, // GPT-4o tier 1 limit
    requestsPerMinute: 500,
    windowSizeMs: 60000,
    maxConsecutiveErrors: 3,
    baseBackoffMs: 1000,
    maxBackoffMs: 60000,
  },
  gemini: {
    tokensPerMinute: 4000000, // Gemini 2.0 Flash free tier
    requestsPerMinute: 1500,
    windowSizeMs: 60000,
    maxConsecutiveErrors: 3,
    baseBackoffMs: 1000,
    maxBackoffMs: 60000,
  },
};

// Provider fallback order
const PROVIDER_FALLBACK_ORDER: Record<ProviderName, ProviderName[]> = {
  anthropic: ['openai', 'gemini'],
  openai: ['anthropic', 'gemini'],
  gemini: ['anthropic', 'openai'],
};

export interface RateLimitResult {
  allowed: boolean;
  provider: ProviderName;
  usedFallback: boolean;
  fallbackReason?: string;
  waitTimeMs?: number;
  tokensRemaining: number;
  requestsRemaining: number;
}

export interface ProviderUsageStats {
  provider: ProviderName;
  available: boolean;
  tokensUsed: number;
  requestsUsed: number;
  tokensRemaining: number;
  requestsRemaining: number;
  rateLimitedUntil: number | null;
  consecutiveErrors: number;
  lastError: string | null;
  lastErrorTime: number | null;
}

@Injectable()
export class RateLimitManagerService {
  private readonly logger = new Logger(RateLimitManagerService.name);
  private readonly providerStates: Map<ProviderName, ProviderState> = new Map();
  private readonly rateLimits: Map<ProviderName, RateLimitConfig> = new Map();

  constructor() {
    // Initialize provider states
    this.initializeProvider('anthropic');
    this.initializeProvider('openai');
    this.initializeProvider('gemini');

    // Allow override from environment
    this.loadRateLimitsFromEnv();

    this.logger.log('RateLimitManagerService initialized');
  }

  private initializeProvider(name: ProviderName): void {
    this.providerStates.set(name, {
      name,
      available: true,
      tokensUsedInWindow: 0,
      requestsInWindow: 0,
      windowStartTime: Date.now(),
      rateLimitedUntil: null,
      consecutiveErrors: 0,
      lastError: null,
      lastErrorTime: null,
    });

    this.rateLimits.set(name, { ...DEFAULT_RATE_LIMITS[name] });
  }

  private loadRateLimitsFromEnv(): void {
    // Allow environment overrides for rate limits
    const anthropicTpm = process.env.ANTHROPIC_TOKENS_PER_MINUTE;
    const anthropicRpm = process.env.ANTHROPIC_REQUESTS_PER_MINUTE;
    const openaiTpm = process.env.OPENAI_TOKENS_PER_MINUTE;
    const openaiRpm = process.env.OPENAI_REQUESTS_PER_MINUTE;

    if (anthropicTpm) {
      const limits = this.rateLimits.get('anthropic')!;
      limits.tokensPerMinute = parseInt(anthropicTpm, 10);
      this.logger.log(`Anthropic TPM limit set to ${limits.tokensPerMinute}`);
    }

    if (anthropicRpm) {
      const limits = this.rateLimits.get('anthropic')!;
      limits.requestsPerMinute = parseInt(anthropicRpm, 10);
      this.logger.log(`Anthropic RPM limit set to ${limits.requestsPerMinute}`);
    }

    if (openaiTpm) {
      const limits = this.rateLimits.get('openai')!;
      limits.tokensPerMinute = parseInt(openaiTpm, 10);
      this.logger.log(`OpenAI TPM limit set to ${limits.tokensPerMinute}`);
    }

    if (openaiRpm) {
      const limits = this.rateLimits.get('openai')!;
      limits.requestsPerMinute = parseInt(openaiRpm, 10);
      this.logger.log(`OpenAI RPM limit set to ${limits.requestsPerMinute}`);
    }

    const geminiTpm = process.env.GEMINI_TOKENS_PER_MINUTE;
    const geminiRpm = process.env.GEMINI_REQUESTS_PER_MINUTE;

    if (geminiTpm) {
      const limits = this.rateLimits.get('gemini')!;
      limits.tokensPerMinute = parseInt(geminiTpm, 10);
      this.logger.log(`Gemini TPM limit set to ${limits.tokensPerMinute}`);
    }

    if (geminiRpm) {
      const limits = this.rateLimits.get('gemini')!;
      limits.requestsPerMinute = parseInt(geminiRpm, 10);
      this.logger.log(`Gemini RPM limit set to ${limits.requestsPerMinute}`);
    }
  }

  /**
   * Check if a request can proceed with the given provider
   * Returns the best available provider (may fallback)
   */
  checkRateLimit(
    preferredProvider: ProviderName,
    estimatedTokens: number,
  ): RateLimitResult {
    this.cleanupExpiredWindows();

    // Try preferred provider first
    const preferredResult = this.canUseProvider(
      preferredProvider,
      estimatedTokens,
    );

    if (preferredResult.allowed) {
      return {
        allowed: true,
        provider: preferredProvider,
        usedFallback: false,
        tokensRemaining: preferredResult.tokensRemaining,
        requestsRemaining: preferredResult.requestsRemaining,
      };
    }

    // Try fallback providers
    const fallbackProviders = PROVIDER_FALLBACK_ORDER[preferredProvider];
    for (const fallbackProvider of fallbackProviders) {
      const fallbackResult = this.canUseProvider(
        fallbackProvider,
        estimatedTokens,
      );

      if (fallbackResult.allowed) {
        this.logger.log(
          `Falling back from ${preferredProvider} to ${fallbackProvider}: ${preferredResult.reason}`,
        );

        return {
          allowed: true,
          provider: fallbackProvider,
          usedFallback: true,
          fallbackReason: preferredResult.reason,
          tokensRemaining: fallbackResult.tokensRemaining,
          requestsRemaining: fallbackResult.requestsRemaining,
        };
      }
    }

    // All providers exhausted - return wait time
    const minWaitTime = this.getMinWaitTime();

    this.logger.warn(
      `All providers rate limited. Min wait time: ${minWaitTime}ms`,
    );

    return {
      allowed: false,
      provider: preferredProvider,
      usedFallback: false,
      waitTimeMs: minWaitTime,
      tokensRemaining: 0,
      requestsRemaining: 0,
    };
  }

  private canUseProvider(
    provider: ProviderName,
    estimatedTokens: number,
  ): {
    allowed: boolean;
    reason?: string;
    tokensRemaining: number;
    requestsRemaining: number;
  } {
    const state = this.providerStates.get(provider)!;
    const limits = this.rateLimits.get(provider)!;
    const now = Date.now();

    // Check if rate limited
    if (state.rateLimitedUntil && now < state.rateLimitedUntil) {
      return {
        allowed: false,
        reason: `Rate limited until ${new Date(state.rateLimitedUntil).toISOString()}`,
        tokensRemaining: 0,
        requestsRemaining: 0,
      };
    }

    // Check if marked unavailable due to errors
    if (!state.available) {
      return {
        allowed: false,
        reason: `Unavailable due to ${state.consecutiveErrors} consecutive errors`,
        tokensRemaining: 0,
        requestsRemaining: 0,
      };
    }

    // Check token limit
    const tokensRemaining = limits.tokensPerMinute - state.tokensUsedInWindow;
    if (state.tokensUsedInWindow + estimatedTokens > limits.tokensPerMinute) {
      return {
        allowed: false,
        reason: `Token limit exceeded (${state.tokensUsedInWindow}/${limits.tokensPerMinute})`,
        tokensRemaining,
        requestsRemaining: limits.requestsPerMinute - state.requestsInWindow,
      };
    }

    // Check request limit
    const requestsRemaining = limits.requestsPerMinute - state.requestsInWindow;
    if (state.requestsInWindow >= limits.requestsPerMinute) {
      return {
        allowed: false,
        reason: `Request limit exceeded (${state.requestsInWindow}/${limits.requestsPerMinute})`,
        tokensRemaining,
        requestsRemaining: 0,
      };
    }

    return {
      allowed: true,
      tokensRemaining: tokensRemaining - estimatedTokens,
      requestsRemaining: requestsRemaining - 1,
    };
  }

  /**
   * Record usage after a successful request
   */
  recordUsage(provider: ProviderName, tokensUsed: number): void {
    const state = this.providerStates.get(provider)!;

    state.tokensUsedInWindow += tokensUsed;
    state.requestsInWindow += 1;
    state.consecutiveErrors = 0; // Reset on success

    this.logger.debug(
      `${provider} usage: ${state.tokensUsedInWindow} tokens, ${state.requestsInWindow} requests`,
    );
  }

  /**
   * Record an error from a provider
   */
  recordError(
    provider: ProviderName,
    error: Error,
    isRateLimit: boolean,
  ): void {
    const state = this.providerStates.get(provider)!;
    const limits = this.rateLimits.get(provider)!;
    const now = Date.now();

    state.consecutiveErrors += 1;
    state.lastError = error.message;
    state.lastErrorTime = now;

    if (isRateLimit) {
      // Apply exponential backoff for rate limits
      const backoffMs = Math.min(
        limits.baseBackoffMs * Math.pow(2, state.consecutiveErrors - 1),
        limits.maxBackoffMs,
      );
      state.rateLimitedUntil = now + backoffMs;

      this.logger.warn(
        `${provider} rate limited. Backoff: ${backoffMs}ms until ${new Date(state.rateLimitedUntil).toISOString()}`,
      );
    }

    // Mark as unavailable if too many consecutive errors
    if (state.consecutiveErrors >= limits.maxConsecutiveErrors) {
      state.available = false;

      // Auto-recover after max backoff period
      setTimeout(() => {
        const currentState = this.providerStates.get(provider)!;
        currentState.available = true;
        currentState.consecutiveErrors = 0;
        this.logger.log(`${provider} marked available again after cooldown`);
      }, limits.maxBackoffMs);

      this.logger.error(
        `${provider} marked unavailable after ${state.consecutiveErrors} consecutive errors`,
      );
    }
  }

  /**
   * Check if an error is a rate limit error
   */
  isRateLimitError(error: Error): boolean {
    const message = error.message.toLowerCase();

    // Check for common rate limit indicators
    if (
      message.includes('429') ||
      message.includes('rate limit') ||
      message.includes('too many requests') ||
      message.includes('quota exceeded') ||
      message.includes('rate_limit')
    ) {
      return true;
    }

    // Check error name/code
    const errorAny = error as any;
    if (errorAny.status === 429 || errorAny.statusCode === 429) {
      return true;
    }

    if (errorAny.code === 'rate_limit_exceeded') {
      return true;
    }

    return false;
  }

  /**
   * Get usage stats for all providers
   */
  getUsageStats(): ProviderUsageStats[] {
    this.cleanupExpiredWindows();

    return Array.from(this.providerStates.entries()).map(([name, state]) => {
      const limits = this.rateLimits.get(name)!;

      return {
        provider: name,
        available:
          state.available &&
          (!state.rateLimitedUntil || Date.now() >= state.rateLimitedUntil),
        tokensUsed: state.tokensUsedInWindow,
        requestsUsed: state.requestsInWindow,
        tokensRemaining: Math.max(
          0,
          limits.tokensPerMinute - state.tokensUsedInWindow,
        ),
        requestsRemaining: Math.max(
          0,
          limits.requestsPerMinute - state.requestsInWindow,
        ),
        rateLimitedUntil: state.rateLimitedUntil,
        consecutiveErrors: state.consecutiveErrors,
        lastError: state.lastError,
        lastErrorTime: state.lastErrorTime,
      };
    });
  }

  /**
   * Reset a provider's state (e.g., after manual intervention)
   */
  resetProvider(provider: ProviderName): void {
    const state = this.providerStates.get(provider)!;
    state.available = true;
    state.tokensUsedInWindow = 0;
    state.requestsInWindow = 0;
    state.windowStartTime = Date.now();
    state.rateLimitedUntil = null;
    state.consecutiveErrors = 0;
    state.lastError = null;
    state.lastErrorTime = null;

    this.logger.log(`${provider} state reset`);
  }

  private cleanupExpiredWindows(): void {
    const now = Date.now();

    for (const [name, state] of this.providerStates.entries()) {
      const limits = this.rateLimits.get(name)!;

      // Reset window if expired
      if (now - state.windowStartTime >= limits.windowSizeMs) {
        state.tokensUsedInWindow = 0;
        state.requestsInWindow = 0;
        state.windowStartTime = now;
      }

      // Clear rate limit if expired
      if (state.rateLimitedUntil && now >= state.rateLimitedUntil) {
        state.rateLimitedUntil = null;
      }
    }
  }

  private getMinWaitTime(): number {
    const now = Date.now();
    let minWait = Infinity;

    for (const [name, state] of this.providerStates.entries()) {
      const limits = this.rateLimits.get(name)!;

      if (state.rateLimitedUntil && state.rateLimitedUntil > now) {
        const wait = state.rateLimitedUntil - now;
        minWait = Math.min(minWait, wait);
      } else {
        // Wait until window expires
        const windowExpiry = state.windowStartTime + limits.windowSizeMs;
        const wait = Math.max(0, windowExpiry - now);
        minWait = Math.min(minWait, wait);
      }
    }

    return minWait === Infinity ? 60000 : minWait;
  }
}
