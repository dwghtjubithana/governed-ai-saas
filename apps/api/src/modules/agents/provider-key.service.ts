import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/encryption.service';

export type ProviderKeyName = 'anthropic' | 'openai' | 'gemini';

export interface ProviderHealthStatus {
  provider: ProviderKeyName;
  hasKey: boolean;
  isEnabled: boolean;
  keySource: 'database' | 'env_legacy' | 'none';
  warning?: string;
}

@Injectable()
export class ProviderKeyService {
  private readonly logger = new Logger(ProviderKeyService.name);
  private cache: Map<ProviderKeyName, { key: string; expiresAt: number }> = new Map();
  private readonly cacheTtlMs = 5 * 60 * 1000; // 5 minutes

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
  ) {}

  async getKey(provider: ProviderKeyName): Promise<string | null> {
    // Check cache first
    const cached = this.cache.get(provider);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.key;
    }

    // Get from database only (env vars no longer supported)
    try {
      const settings = await this.prisma.systemSettings.findUnique({
        where: { id: 'singleton' },
      });

      if (!settings) return null;

      const encryptedKey = this.getEncryptedKeyField(settings, provider);
      if (!encryptedKey) return null;

      const decryptedKey = this.encryption.decrypt(encryptedKey);

      // Cache the result
      this.cache.set(provider, {
        key: decryptedKey,
        expiresAt: Date.now() + this.cacheTtlMs,
      });

      return decryptedKey;
    } catch (error) {
      this.logger.error(`Failed to retrieve key for ${provider}: ${error}`);
      return null;
    }
  }

  async isProviderEnabled(provider: ProviderKeyName): Promise<boolean> {
    try {
      const settings = await this.prisma.systemSettings.findUnique({
        where: { id: 'singleton' },
      });

      // Check if enabled in settings (default to true if no settings exist)
      let isEnabled = true;
      if (settings) {
        switch (provider) {
          case 'anthropic':
            isEnabled = settings.anthropicEnabled;
            break;
          case 'openai':
            isEnabled = settings.openaiEnabled;
            break;
          case 'gemini':
            isEnabled = settings.geminiEnabled;
            break;
        }
      }

      if (!isEnabled) return false;

      // Check if provider has a key (either in DB or env var)
      const hasDbKey = settings
        ? (this.getEncryptedKeyField(settings, provider)?.length ?? 0) > 0
        : false;
      const hasEnvKey = this.getLegacyEnvKey(provider) !== null;

      return hasDbKey || hasEnvKey;
    } catch {
      // On error, check if env var exists as fallback
      return this.getLegacyEnvKey(provider) !== null;
    }
  }

  clearCache(provider?: ProviderKeyName): void {
    if (provider) {
      this.cache.delete(provider);
    } else {
      this.cache.clear();
    }
  }

  /**
   * Get health status for a provider (for admin UI warnings)
   */
  async getProviderHealthStatus(provider: ProviderKeyName): Promise<ProviderHealthStatus> {
    const settings = await this.prisma.systemSettings.findUnique({
      where: { id: 'singleton' },
    });

    const envKey = this.getLegacyEnvKey(provider);
    const dbKey = settings ? this.getEncryptedKeyField(settings, provider) : null;
    const hasDbKey = dbKey !== null && dbKey.length > 0;
    const hasEnvKey = envKey !== null;

    let isEnabled = false;
    if (settings) {
      switch (provider) {
        case 'anthropic':
          isEnabled = settings.anthropicEnabled;
          break;
        case 'openai':
          isEnabled = settings.openaiEnabled;
          break;
        case 'gemini':
          isEnabled = settings.geminiEnabled;
          break;
      }
    }

    let keySource: 'database' | 'env_legacy' | 'none' = 'none';
    let warning: string | undefined;

    if (hasDbKey) {
      keySource = 'database';
    } else if (hasEnvKey) {
      keySource = 'env_legacy';
      warning = `${provider} has an environment variable key that needs to be migrated to database`;
    }

    if (isEnabled && keySource === 'none') {
      warning = `${provider} is enabled but has no API key configured`;
    }

    if (isEnabled && keySource === 'env_legacy') {
      warning = `${provider} is using a legacy environment variable key. Please migrate to database.`;
    }

    return {
      provider,
      hasKey: hasDbKey || hasEnvKey,
      isEnabled,
      keySource,
      warning,
    };
  }

  /**
   * Get health status for all providers
   */
  async getAllProviderHealthStatus(): Promise<ProviderHealthStatus[]> {
    const providers: ProviderKeyName[] = ['anthropic', 'openai', 'gemini'];
    return Promise.all(providers.map(p => this.getProviderHealthStatus(p)));
  }

  /**
   * Migrate environment variable keys to database
   * Returns list of providers that were migrated
   */
  async migrateEnvKeysToDb(): Promise<{ migrated: ProviderKeyName[]; skipped: ProviderKeyName[]; errors: string[] }> {
    const providers: ProviderKeyName[] = ['anthropic', 'openai', 'gemini'];
    const migrated: ProviderKeyName[] = [];
    const skipped: ProviderKeyName[] = [];
    const errors: string[] = [];

    // Ensure system settings exist
    let settings = await this.prisma.systemSettings.findUnique({
      where: { id: 'singleton' },
    });

    if (!settings) {
      settings = await this.prisma.systemSettings.create({
        data: {
          id: 'singleton',
          anthropicEnabled: true,
          openaiEnabled: true,
          geminiEnabled: false,
        },
      });
    }

    for (const provider of providers) {
      try {
        const envKey = this.getLegacyEnvKey(provider);
        const dbKey = this.getEncryptedKeyField(settings, provider);

        if (!envKey) {
          // No env key to migrate
          continue;
        }

        if (dbKey && dbKey.length > 0) {
          // Already has DB key, skip
          skipped.push(provider);
          this.logger.log(`Skipping ${provider}: already has database key`);
          continue;
        }

        // Encrypt and store in DB
        const encryptedKey = this.encryption.encrypt(envKey);

        const updateData: Record<string, string> = {};
        switch (provider) {
          case 'anthropic':
            updateData.anthropicApiKey = encryptedKey;
            break;
          case 'openai':
            updateData.openaiApiKey = encryptedKey;
            break;
          case 'gemini':
            updateData.geminiApiKey = encryptedKey;
            break;
        }

        await this.prisma.systemSettings.update({
          where: { id: 'singleton' },
          data: updateData,
        });

        migrated.push(provider);
        this.clearCache(provider);
        this.logger.log(`Migrated ${provider} key from environment to database`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(`${provider}: ${message}`);
        this.logger.error(`Failed to migrate ${provider}: ${message}`);
      }
    }

    return { migrated, skipped, errors };
  }

  /**
   * Check if a legacy environment variable key exists (for migration purposes)
   */
  hasLegacyEnvKey(provider: ProviderKeyName): boolean {
    return this.getLegacyEnvKey(provider) !== null;
  }

  /**
   * Get legacy environment variable key (for migration only, not for runtime use)
   */
  private getLegacyEnvKey(provider: ProviderKeyName): string | null {
    switch (provider) {
      case 'anthropic':
        return process.env.CLAUDE_API_KEY || null;
      case 'openai':
        return process.env.OPENAI_API_KEY || null;
      case 'gemini':
        return process.env.GEMINI_API_KEY || null;
    }
  }

  private getEncryptedKeyField(
    settings: { anthropicApiKey: string | null; openaiApiKey: string | null; geminiApiKey: string | null },
    provider: ProviderKeyName,
  ): string | null {
    switch (provider) {
      case 'anthropic':
        return settings.anthropicApiKey;
      case 'openai':
        return settings.openaiApiKey;
      case 'gemini':
        return settings.geminiApiKey;
    }
  }
}
