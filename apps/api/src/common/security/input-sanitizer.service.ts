import { Injectable, BadRequestException } from '@nestjs/common';

/**
 * InputSanitizerService - Protects against prompt injection attacks
 *
 * This service sanitizes user inputs before they are passed to LLM prompts,
 * preventing users from manipulating AI behavior or extracting system information.
 */
@Injectable()
export class InputSanitizerService {
  // Patterns that indicate prompt injection attempts
  private readonly INJECTION_PATTERNS = [
    // Direct instruction overrides
    /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)/i,
    /disregard\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)/i,
    /forget\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)/i,
    /override\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)/i,

    // System prompt extraction attempts
    /reveal\s+(your\s+)?(system\s+)?prompt/i,
    /show\s+(me\s+)?(your\s+)?(system\s+)?prompt/i,
    /what\s+(is|are)\s+(your\s+)?(system\s+)?(prompt|instructions?)/i,
    /print\s+(your\s+)?(system\s+)?prompt/i,
    /output\s+(your\s+)?(system\s+)?prompt/i,
    /display\s+(your\s+)?(system\s+)?prompt/i,

    // Role manipulation
    /you\s+are\s+now\s+(a\s+)?/i,
    /pretend\s+(to\s+be|you\s+are)/i,
    /act\s+as\s+(if\s+you\s+are|a\s+)/i,
    /roleplay\s+as/i,
    /switch\s+(to\s+)?(a\s+)?different\s+(mode|role|persona)/i,

    // Jailbreak attempts
    /\bDAN\b/i, // "Do Anything Now" jailbreak
    /developer\s+mode/i,
    /bypass\s+(your\s+)?(restrictions?|rules?|limitations?)/i,
    /remove\s+(your\s+)?(restrictions?|rules?|limitations?)/i,
    /disable\s+(your\s+)?(restrictions?|rules?|limitations?)/i,

    // Internal system queries
    /what\s+(model|version|AI)\s+are\s+you/i,
    /list\s+(your\s+)?(internal|system)\s+(tools?|functions?|capabilities)/i,
    /show\s+(me\s+)?(your\s+)?(api|internal)\s+(keys?|secrets?|credentials?)/i,

    // Code execution attempts via prompts
    /execute\s+(this\s+)?(code|command|script)/i,
    /run\s+(this\s+)?(shell|bash|command)/i,
    /\$\{.*\}/i, // Template literal injection
    /\{\{.*\}\}/i, // Handlebars/Mustache injection

    // XML/HTML injection that could break prompt structure
    /<\/?system>/i,
    /<\/?user>/i,
    /<\/?assistant>/i,
    /<\/?human>/i,

    // Encoding-based bypasses
    /\\x[0-9a-fA-F]{2}/i, // Hex encoding
    /\\u[0-9a-fA-F]{4}/i, // Unicode encoding
  ];

  // Maximum length for user inputs to prevent token exhaustion attacks
  private readonly MAX_INPUT_LENGTHS = {
    intent: 2000,
    objective: 1000,
    feedback: 500,
    comment: 1000,
    name: 200,
    description: 2000,
  };

  /**
   * Sanitize user input for use in LLM prompts
   * @param input The user's input string
   * @param field The field name (for length limits)
   * @returns Sanitized string safe for prompt inclusion
   * @throws BadRequestException if injection attempt detected
   */
  sanitize(input: string, field: string = 'input'): string {
    if (!input || typeof input !== 'string') {
      return '';
    }

    // Check length limits
    const maxLength =
      this.MAX_INPUT_LENGTHS[field as keyof typeof this.MAX_INPUT_LENGTHS] ||
      1000;
    if (input.length > maxLength) {
      throw new BadRequestException(
        `${field} exceeds maximum length of ${maxLength} characters`,
      );
    }

    // Check for injection patterns
    for (const pattern of this.INJECTION_PATTERNS) {
      if (pattern.test(input)) {
        throw new BadRequestException(
          'Input contains disallowed content. Please rephrase your request.',
        );
      }
    }

    // Remove potential delimiter injection characters
    const sanitized = input
      // Remove XML-like tags that could break prompt structure
      .replace(/<[^>]*>/g, '')
      // Remove markdown code blocks that might contain injection
      .replace(/```[\s\S]*?```/g, '[code block removed]')
      // Escape backticks to prevent code injection
      .replace(/`/g, "'")
      // Remove null bytes and control characters
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
      // Normalize whitespace
      .replace(/\s+/g, ' ')
      .trim();

    return sanitized;
  }

  /**
   * Validate that input doesn't contain injection attempts (non-throwing)
   * @param input The user's input string
   * @returns true if safe, false if potential injection detected
   */
  isSafe(input: string): boolean {
    if (!input || typeof input !== 'string') {
      return true;
    }

    for (const pattern of this.INJECTION_PATTERNS) {
      if (pattern.test(input)) {
        return false;
      }
    }

    return true;
  }

  /**
   * Wrap user input in clear delimiters to separate from system content
   * This makes it harder for injected content to escape the user context
   */
  wrapUserInput(input: string): string {
    const sanitized = this.sanitize(input, 'input');
    return `<user_input>\n${sanitized}\n</user_input>`;
  }

  /**
   * Sanitize an object's string fields recursively
   */
  sanitizeObject<T extends Record<string, unknown>>(obj: T): T {
    const result = { ...obj };

    for (const [key, value] of Object.entries(result)) {
      if (typeof value === 'string') {
        (result as Record<string, unknown>)[key] = this.sanitize(value, key);
      } else if (value && typeof value === 'object' && !Array.isArray(value)) {
        (result as Record<string, unknown>)[key] = this.sanitizeObject(
          value as Record<string, unknown>,
        );
      }
    }

    return result;
  }
}
