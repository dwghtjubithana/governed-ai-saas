import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/encryption.service';

export type ProviderKeyName = 'anthropic' | 'openai' | 'gemini';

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
    // Check environment variable first (takes priority)
    const envKey = this.getEnvKey(provider);
    if (envKey) {
      return envKey;
    }

    // Check cache next
    const cached = this.cache.get(provider);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.key;
    }

    // Fall back to DB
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

      if (!settings) {
        // Defaults: anthropic/openai enabled, gemini disabled
        return provider !== 'gemini';
      }

      switch (provider) {
        case 'anthropic':
          return settings.anthropicEnabled;
        case 'openai':
          return settings.openaiEnabled;
        case 'gemini':
          return settings.geminiEnabled;
      }
    } catch {
      return provider !== 'gemini';
    }
  }

  clearCache(provider?: ProviderKeyName): void {
    if (provider) {
      this.cache.delete(provider);
    } else {
      this.cache.clear();
    }
  }

  private getEnvKey(provider: ProviderKeyName): string | null {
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
