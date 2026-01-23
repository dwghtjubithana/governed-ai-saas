import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';

@Injectable()
export class EncryptionService {
  private readonly logger = new Logger(EncryptionService.name);
  private readonly algorithm = 'aes-256-gcm';
  private readonly keyBuffer: Buffer | null;

  constructor() {
    const keyHex = process.env.ENCRYPTION_KEY;
    if (keyHex && keyHex.length === 64) {
      this.keyBuffer = Buffer.from(keyHex, 'hex');
      this.logger.log('EncryptionService initialized with ENCRYPTION_KEY');
    } else {
      this.keyBuffer = null;
      this.logger.warn(
        'ENCRYPTION_KEY not set or invalid (must be 64 hex chars / 32 bytes). ' +
          'API keys will be stored in plaintext. Set ENCRYPTION_KEY for production.',
      );
    }
  }

  encrypt(plaintext: string): string {
    if (!this.keyBuffer) {
      // Fallback: base64 encode (not secure, but allows development without key)
      return `plain:${Buffer.from(plaintext).toString('base64')}`;
    }

    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(this.algorithm, this.keyBuffer, iv);

    let encrypted = cipher.update(plaintext, 'utf8', 'base64');
    encrypted += cipher.final('base64');

    const authTag = cipher.getAuthTag();

    // Format: iv:authTag:ciphertext (all base64)
    return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted}`;
  }

  decrypt(encryptedValue: string): string {
    // Handle plaintext fallback
    if (encryptedValue.startsWith('plain:')) {
      return Buffer.from(encryptedValue.slice(6), 'base64').toString('utf8');
    }

    if (!this.keyBuffer) {
      throw new Error(
        'Cannot decrypt: ENCRYPTION_KEY not configured',
      );
    }

    const parts = encryptedValue.split(':');
    if (parts.length !== 3) {
      throw new Error('Invalid encrypted value format');
    }

    const [ivBase64, authTagBase64, ciphertext] = parts;
    const iv = Buffer.from(ivBase64, 'base64');
    const authTag = Buffer.from(authTagBase64, 'base64');

    const decipher = crypto.createDecipheriv(this.algorithm, this.keyBuffer, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertext, 'base64', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  }
}
