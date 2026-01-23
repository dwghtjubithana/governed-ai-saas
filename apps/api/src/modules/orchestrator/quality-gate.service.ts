import { Injectable, Logger } from '@nestjs/common';
import { ProjectType } from '@prisma/client';

/**
 * Quality Gate Result - represents the outcome of a single gate check
 */
export interface QualityGateResult {
  gate: string;
  passed: boolean;
  issues: string[];
  severity: 'critical' | 'error' | 'warning';
}

/**
 * Full Quality Validation Result - aggregate of all gates
 */
export interface QualityValidationResult {
  passed: boolean;
  gates: QualityGateResult[];
  criticalIssues: string[];
  errorIssues: string[];
  warningIssues: string[];
  summary: string;
  canProceedToDelivery: boolean;
}

/**
 * File input for validation
 */
export interface FileToValidate {
  path: string;
  content: string;
  language?: string;
}

/**
 * Auto-fix result for a file
 */
export interface AutoFixResult {
  path: string;
  originalContent: string;
  fixedContent: string;
  fixesApplied: string[];
  wasModified: boolean;
}

/**
 * Execution plan file reference (from chunked execution)
 */
export interface PlannedFile {
  path: string;
  type: string;
}

/**
 * Project Category for adaptive quality gates
 */
type ProjectCategory = 'code' | 'document' | 'financial' | 'mixed';

/**
 * QualityGateService - ADAPTIVE BLOCKING quality validation before delivery
 *
 * This service implements multiple quality gates that adapt based on project type.
 * Different project types have different validation requirements:
 * - Code projects: Syntax validation, completeness, no TODOs
 * - Document projects: Structure, citations, no placeholders
 * - Financial projects: Data validation, formula checks, no placeholder values
 *
 * Gates:
 * 1. File Generation - All planned files exist and are not empty
 * 2. Syntax Validation - Files parse without errors (adapted by type)
 * 3. Completeness - No TODOs, placeholders, or incomplete sections (adapted by type)
 * 4. Domain-Specific - Additional checks based on project category
 */
@Injectable()
export class QualityGateService {
  private readonly logger = new Logger(QualityGateService.name);

  /**
   * HTML/SVG self-closing tags that don't need explicit closing
   */
  private readonly selfClosingTags = new Set([
    // HTML void elements
    'br',
    'hr',
    'img',
    'input',
    'meta',
    'link',
    'area',
    'base',
    'col',
    'embed',
    'source',
    'track',
    'wbr',
    // SVG self-closing elements
    'path',
    'circle',
    'rect',
    'line',
    'ellipse',
    'polygon',
    'polyline',
    'use',
    'image',
    'animate',
    'animateTransform',
    'animateMotion',
    'set',
    'stop',
    'feBlend',
    'feColorMatrix',
    'feComponentTransfer',
    'feComposite',
    'feConvolveMatrix',
    'feDiffuseLighting',
    'feDisplacementMap',
    'feDistantLight',
    'feFlood',
    'feFuncA',
    'feFuncB',
    'feFuncG',
    'feFuncR',
    'feGaussianBlur',
    'feImage',
    'feMergeNode',
    'feMorphology',
    'feOffset',
    'fePointLight',
    'feSpecularLighting',
    'feSpotLight',
    'feTile',
    'feTurbulence',
  ]);

  /**
   * Map project types to categories for adaptive validation
   */
  private readonly projectCategoryMap: Record<ProjectType, ProjectCategory> = {
    software_development: 'code',
    data_engineering: 'code',
    business_strategy: 'document',
    finance_analysis: 'financial',
    trading_analysis: 'financial',
    legal: 'document',
    consulting: 'document',
    operations: 'document',
    research: 'document',
    education: 'document',
    creative: 'document',
    marketing: 'document',
    hybrid: 'mixed',
  };

  /**
   * Run ALL quality gates on the generated files
   * ADAPTIVE: Gates adjust based on project type
   */
  async validateAll(
    files: FileToValidate[],
    plannedFiles?: PlannedFile[],
    projectType?: ProjectType,
  ): Promise<QualityValidationResult> {
    const category = projectType
      ? this.projectCategoryMap[projectType]
      : this.detectCategory(files);

    this.logger.log(
      `Running quality gates on ${files.length} files (project: ${projectType || 'unknown'}, category: ${category})`,
    );

    const gates: QualityGateResult[] = [];

    // Gate 1: File Generation Check (all project types)
    const fileGenResult = this.validateFileGeneration(
      files,
      plannedFiles,
      category,
    );
    gates.push(fileGenResult);

    // Gate 2: Syntax Validation (adapted by category)
    const syntaxResult = this.validateSyntax(files, category);
    gates.push(syntaxResult);

    // Gate 3: Completeness Check (adapted by category)
    const completenessResult = this.validateCompleteness(files, category);
    gates.push(completenessResult);

    // Gate 4: Domain-Specific Validation
    const domainResult = this.validateDomainSpecific(
      files,
      category,
      projectType,
    );
    if (domainResult) {
      gates.push(domainResult);
    }

    // Aggregate results
    const criticalIssues = gates
      .filter((g) => g.severity === 'critical' && !g.passed)
      .flatMap((g) => g.issues);

    const errorIssues = gates
      .filter((g) => g.severity === 'error' && !g.passed)
      .flatMap((g) => g.issues);

    const warningIssues = gates
      .filter((g) => g.severity === 'warning' && !g.passed)
      .flatMap((g) => g.issues);

    // Passed only if ALL critical and error gates pass
    const passed = gates
      .filter((g) => g.severity === 'critical' || g.severity === 'error')
      .every((g) => g.passed);

    // Can only proceed to delivery if passed
    const canProceedToDelivery = passed;

    const summary = this.buildSummary(gates, passed);

    this.logger.log(
      `Quality validation ${passed ? 'PASSED' : 'FAILED'}: ${summary}`,
    );

    return {
      passed,
      gates,
      criticalIssues,
      errorIssues,
      warningIssues,
      summary,
      canProceedToDelivery,
    };
  }

  /**
   * Auto-fix common issues in files before validation
   * This improves pass rates by fixing trivial syntax issues
   */
  autoFixFiles(files: FileToValidate[]): {
    files: FileToValidate[];
    fixes: AutoFixResult[];
  } {
    const fixes: AutoFixResult[] = [];
    const fixedFiles: FileToValidate[] = [];

    for (const file of files) {
      const result = this.autoFixFile(file);
      fixes.push(result);
      fixedFiles.push({
        ...file,
        content: result.fixedContent,
      });
    }

    const totalFixes = fixes.reduce((sum, f) => sum + f.fixesApplied.length, 0);
    if (totalFixes > 0) {
      this.logger.log(
        `Auto-fix applied ${totalFixes} fixes across ${fixes.filter((f) => f.wasModified).length} files`,
      );
    }

    return { files: fixedFiles, fixes };
  }

  /**
   * Auto-fix a single file
   */
  private autoFixFile(file: FileToValidate): AutoFixResult {
    const ext = this.getExtension(file.path);
    let content = file.content || '';
    const fixesApplied: string[] = [];
    const originalContent = content;

    // Apply fixes based on file type
    switch (ext) {
      case 'html':
      case 'htm':
        const htmlResult = this.autoFixHtml(content);
        content = htmlResult.content;
        fixesApplied.push(...htmlResult.fixes);
        break;
      case 'css':
      case 'scss':
        const cssResult = this.autoFixCss(content);
        content = cssResult.content;
        fixesApplied.push(...cssResult.fixes);
        break;
      case 'js':
      case 'jsx':
      case 'ts':
      case 'tsx':
        const jsResult = this.autoFixJavaScript(content);
        content = jsResult.content;
        fixesApplied.push(...jsResult.fixes);
        break;
      case 'json':
        const jsonResult = this.autoFixJson(content);
        content = jsonResult.content;
        fixesApplied.push(...jsonResult.fixes);
        break;
    }

    return {
      path: file.path,
      originalContent,
      fixedContent: content,
      fixesApplied,
      wasModified: content !== originalContent,
    };
  }

  /**
   * Auto-fix HTML/SVG issues
   */
  private autoFixHtml(content: string): { content: string; fixes: string[] } {
    const fixes: string[] = [];
    let fixedContent = content;

    // Fix 1: Convert non-self-closing SVG/HTML void elements to self-closing
    // Match tags like <path d="..."> that should be <path d="..." />
    for (const tag of this.selfClosingTags) {
      // Pattern: <tagname ... > (without /) not followed by </tagname>
      const openTagRegex = new RegExp(
        `<(${tag})\\b([^>]*[^/])>(?!\\s*</${tag}>)`,
        'gi',
      );
      const matches = fixedContent.match(openTagRegex);

      if (matches && matches.length > 0) {
        fixedContent = fixedContent.replace(openTagRegex, `<$1$2 />`);
        fixes.push(
          `Converted ${matches.length} <${tag}> tag(s) to self-closing`,
        );
      }

      // Also fix tags that are already trying to be self-closing but formatted wrong
      // e.g., <path d="..."></path> -> <path d="..." />
      const emptyTagRegex = new RegExp(
        `<(${tag})\\b([^>]*)>\\s*</${tag}>`,
        'gi',
      );
      const emptyMatches = fixedContent.match(emptyTagRegex);

      if (emptyMatches && emptyMatches.length > 0) {
        fixedContent = fixedContent.replace(emptyTagRegex, `<$1$2 />`);
        fixes.push(
          `Converted ${emptyMatches.length} empty <${tag}></...> to self-closing`,
        );
      }
    }

    // Fix 2: Balance unclosed HTML tags (the most common LLM generation error)
    const balanceResult = this.balanceHtmlTags(fixedContent);
    if (balanceResult.fixed) {
      fixedContent = balanceResult.content;
      fixes.push(...balanceResult.fixes);
    }

    // Fix 3: Remove duplicate closing tags
    const duplicateCloseRegex = /<\/([a-z][a-z0-9]*)\s*>\s*<\/\1\s*>/gi;
    const duplicateMatches = fixedContent.match(duplicateCloseRegex);
    if (duplicateMatches && duplicateMatches.length > 0) {
      fixedContent = fixedContent.replace(duplicateCloseRegex, '</$1>');
      fixes.push(`Removed ${duplicateMatches.length} duplicate closing tag(s)`);
    }

    // Fix 4: Clean up malformed self-closing tags (e.g., <br/> -> <br />)
    fixedContent = fixedContent.replace(
      /<([a-z][a-z0-9]*)([^>]*[^/\s])\/>/gi,
      '<$1$2 />',
    );

    return { content: fixedContent, fixes };
  }

  /**
   * Balances unclosed HTML tags by tracking open/close through the document
   * and inserting missing closing tags at appropriate positions.
   */
  private balanceHtmlTags(content: string): { content: string; fixed: boolean; fixes: string[] } {
    const fixes: string[] = [];

    // Parse through the document tracking tag stack
    const tagStack: { tag: string; position: number }[] = [];
    const tagRegex = /<\/?([a-z][a-z0-9]*)\b[^>]*\/?>/gi;
    let match: RegExpExecArray | null;

    // Build a list of all open and close events
    const events: { tag: string; isClose: boolean; isSelfClose: boolean; position: number; length: number }[] = [];

    while ((match = tagRegex.exec(content)) !== null) {
      const fullMatch = match[0];
      const tagName = match[1].toLowerCase();

      if (this.selfClosingTags.has(tagName)) continue;
      if (fullMatch.endsWith('/>')) continue;

      const isClose = fullMatch.startsWith('</');
      events.push({
        tag: tagName,
        isClose,
        isSelfClose: false,
        position: match.index,
        length: fullMatch.length,
      });
    }

    // Walk through events and track unclosed tags
    const insertions: { position: number; closingTag: string }[] = [];

    for (const event of events) {
      if (!event.isClose) {
        tagStack.push({ tag: event.tag, position: event.position });
      } else {
        // Find matching open tag (innermost first)
        let found = false;
        for (let i = tagStack.length - 1; i >= 0; i--) {
          if (tagStack[i].tag === event.tag) {
            // Close any unclosed tags between this and the matching open
            for (let j = tagStack.length - 1; j > i; j--) {
              insertions.push({
                position: event.position,
                closingTag: `</${tagStack[j].tag}>`,
              });
              fixes.push(`Inserted missing </${tagStack[j].tag}> before </${event.tag}>`);
            }
            tagStack.splice(i); // Remove from i onwards
            found = true;
            break;
          }
        }
        if (!found) {
          // Extra closing tag without matching open - leave it, validator will note it
        }
      }
    }

    // Any remaining unclosed tags need closing at end of document
    // Insert before </body> if present, otherwise before </html>, otherwise at end
    if (tagStack.length > 0) {
      let insertPos = content.length;
      const bodyCloseIdx = content.lastIndexOf('</body>');
      const htmlCloseIdx = content.lastIndexOf('</html>');

      if (bodyCloseIdx !== -1) {
        insertPos = bodyCloseIdx;
      } else if (htmlCloseIdx !== -1) {
        insertPos = htmlCloseIdx;
      }

      // Close in reverse order (LIFO)
      for (let i = tagStack.length - 1; i >= 0; i--) {
        insertions.push({
          position: insertPos,
          closingTag: `</${tagStack[i].tag}>`,
        });
        fixes.push(`Appended missing </${tagStack[i].tag}> closing tag`);
      }
    }

    if (insertions.length === 0) {
      return { content, fixed: false, fixes: [] };
    }

    // Apply insertions from end to start (so positions don't shift)
    // Sort by position descending
    insertions.sort((a, b) => b.position - a.position);

    let fixedContent = content;
    for (const insertion of insertions) {
      fixedContent =
        fixedContent.slice(0, insertion.position) +
        insertion.closingTag + '\n' +
        fixedContent.slice(insertion.position);
    }

    return { content: fixedContent, fixed: true, fixes };
  }

  /**
   * Auto-fix CSS issues
   */
  private autoFixCss(content: string): { content: string; fixes: string[] } {
    const fixes: string[] = [];
    let fixedContent = content;

    // Fix 1: Remove empty property values
    const emptyProps = fixedContent.match(/:\s*;/g);
    if (emptyProps && emptyProps.length > 0) {
      // Remove lines with empty values
      fixedContent = fixedContent.replace(/[^\n]*:\s*;[^\n]*/g, '');
      fixes.push(`Removed ${emptyProps.length} empty property declaration(s)`);
    }

    // Fix 2: Add missing semicolons before closing braces
    const missingSemicolons = fixedContent.match(/[^;\s{}]\s*}/g);
    if (missingSemicolons && missingSemicolons.length > 0) {
      fixedContent = fixedContent.replace(/([^;\s{}])\s*}/g, '$1; }');
      fixes.push(`Added ${missingSemicolons.length} missing semicolon(s)`);
    }

    // Fix 3: Balance unclosed braces (append missing closing braces)
    const openBraces = (fixedContent.match(/{/g) || []).length;
    const closeBraces = (fixedContent.match(/}/g) || []).length;
    if (openBraces > closeBraces) {
      const missing = openBraces - closeBraces;
      fixedContent += '\n' + '}\n'.repeat(missing);
      fixes.push(`Appended ${missing} missing closing brace(s)`);
    }

    return { content: fixedContent, fixes };
  }

  /**
   * Auto-fix JavaScript/TypeScript issues
   */
  private autoFixJavaScript(content: string): {
    content: string;
    fixes: string[];
  } {
    const fixes: string[] = [];
    let fixedContent = content;

    // Fix 1: Add missing semicolons at end of statements (conservative approach)
    // Only for obvious cases like const/let/var declarations
    const missingEndSemicolons = fixedContent.match(
      /^(const|let|var)\s+\w+\s*=\s*[^;{}\n]+[^;\s]\s*$/gm,
    );
    if (missingEndSemicolons && missingEndSemicolons.length > 0) {
      fixedContent = fixedContent.replace(
        /^((const|let|var)\s+\w+\s*=\s*[^;{}\n]+[^;\s])\s*$/gm,
        '$1;',
      );
      fixes.push(
        `Added ${missingEndSemicolons.length} missing semicolon(s) to declarations`,
      );
    }

    // Fix 2: Remove console.log statements (optional - only if there are too many)
    const consoleLogs = (
      fixedContent.match(/console\.(log|debug|info)\s*\([^)]*\);?/g) || []
    ).length;
    if (consoleLogs > 10) {
      // Only remove if excessive
      fixedContent = fixedContent.replace(
        /\s*console\.(log|debug|info)\s*\([^)]*\);?\n?/g,
        '\n',
      );
      fixes.push(`Removed ${consoleLogs} excessive console statement(s)`);
    }

    // Fix 3: Balance unclosed braces/brackets/parentheses
    const pairs = [
      { open: '{', close: '}', name: 'brace' },
      { open: '[', close: ']', name: 'bracket' },
      { open: '(', close: ')', name: 'parenthesis' },
    ];
    for (const pair of pairs) {
      const openCount = (fixedContent.match(new RegExp('\\' + pair.open, 'g')) || []).length;
      const closeCount = (fixedContent.match(new RegExp('\\' + pair.close, 'g')) || []).length;
      if (openCount > closeCount) {
        const missing = openCount - closeCount;
        fixedContent += '\n' + (pair.close + '\n').repeat(missing);
        fixes.push(`Appended ${missing} missing closing ${pair.name}(s)`);
      }
    }

    return { content: fixedContent, fixes };
  }

  /**
   * Auto-fix JSON issues
   */
  private autoFixJson(content: string): { content: string; fixes: string[] } {
    const fixes: string[] = [];
    let fixedContent = content;

    try {
      // First, try to parse as-is
      JSON.parse(fixedContent);
      return { content: fixedContent, fixes };
    } catch {
      // Try common fixes
    }

    // Fix 1: Remove trailing commas
    const trailingCommaRegex = /,(\s*[}\]])/g;
    const trailingCommas = fixedContent.match(trailingCommaRegex);
    if (trailingCommas && trailingCommas.length > 0) {
      fixedContent = fixedContent.replace(trailingCommaRegex, '$1');
      fixes.push(`Removed ${trailingCommas.length} trailing comma(s)`);
    }

    // Fix 2: Add missing commas between properties
    // Pattern: "value" followed by newline and "key": without comma
    const missingCommaRegex = /("|\d|true|false|null|\]|\})\s*\n\s*"/g;
    // This is tricky - we need to be careful not to break valid JSON
    // Let's try a safer approach

    // Fix 3: Ensure strings are properly quoted
    // Convert single quotes to double quotes in keys
    fixedContent = fixedContent.replace(/'([^']+)'(\s*:)/g, '"$1"$2');
    if (fixedContent !== content) {
      fixes.push('Converted single-quoted keys to double quotes');
    }

    // Verify fixes worked
    try {
      JSON.parse(fixedContent);
    } catch {
      // If still invalid, return original with note
      this.logger.warn('JSON auto-fix could not fully repair invalid JSON');
    }

    return { content: fixedContent, fixes };
  }

  /**
   * Validate with auto-fix: First auto-fix, then validate
   * Returns both the fixed files and validation results
   */
  async validateWithAutoFix(
    files: FileToValidate[],
    plannedFiles?: PlannedFile[],
    projectType?: ProjectType,
  ): Promise<{
    validation: QualityValidationResult;
    fixes: AutoFixResult[];
    fixedFiles: FileToValidate[];
  }> {
    // Step 1: Auto-fix files
    const { files: fixedFiles, fixes } = this.autoFixFiles(files);

    // Step 2: Validate fixed files
    const validation = await this.validateAll(
      fixedFiles,
      plannedFiles,
      projectType,
    );

    return { validation, fixes, fixedFiles };
  }

  /**
   * Detect project category from file types when not explicitly provided
   */
  private detectCategory(files: FileToValidate[]): ProjectCategory {
    const codeExtensions = new Set([
      'js',
      'jsx',
      'ts',
      'tsx',
      'py',
      'java',
      'go',
      'rs',
      'c',
      'cpp',
      'cs',
      'html',
      'css',
      'scss',
    ]);
    const docExtensions = new Set(['md', 'txt', 'doc', 'docx', 'pdf', 'rtf']);
    const financialExtensions = new Set(['xls', 'xlsx', 'csv']);

    let codeCount = 0;
    let docCount = 0;
    let financialCount = 0;

    for (const file of files) {
      const ext = this.getExtension(file.path);
      if (codeExtensions.has(ext)) codeCount++;
      if (docExtensions.has(ext)) docCount++;
      if (financialExtensions.has(ext)) financialCount++;
    }

    if (financialCount > 0 && financialCount >= codeCount) return 'financial';
    if (codeCount > docCount) return 'code';
    if (docCount > codeCount) return 'document';
    return 'mixed';
  }

  /**
   * Gate 1: File Generation Check (adapted by category)
   */
  private validateFileGeneration(
    files: FileToValidate[],
    plannedFiles?: PlannedFile[],
    category?: ProjectCategory,
  ): QualityGateResult {
    const issues: string[] = [];

    // Check: At least one file generated
    if (files.length === 0) {
      issues.push('CRITICAL: No files were generated');
      return {
        gate: 'file_generation',
        passed: false,
        issues,
        severity: 'critical',
      };
    }

    // Check: No empty files
    const emptyFiles = files.filter(
      (f) => !f.content || f.content.trim().length === 0,
    );
    if (emptyFiles.length > 0) {
      for (const emptyFile of emptyFiles) {
        issues.push(`Empty file: ${emptyFile.path}`);
      }
    }

    // Check: All planned files exist (if plan provided)
    if (plannedFiles && plannedFiles.length > 0) {
      const generatedPaths = new Set(files.map((f) => f.path.toLowerCase()));
      const missingFiles = plannedFiles.filter(
        (pf) => !generatedPaths.has(pf.path.toLowerCase()),
      );

      if (missingFiles.length > 0) {
        for (const missing of missingFiles) {
          issues.push(
            `Missing planned file: ${missing.path} (${missing.type})`,
          );
        }
      }
    }

    // Check: Minimum viable content (adapted by category)
    const minContentByCategory: Record<
      ProjectCategory,
      { config: number; main: number }
    > = {
      code: { config: 10, main: 50 },
      document: { config: 10, main: 200 }, // Documents should have more content
      financial: { config: 10, main: 100 }, // Financial files need data
      mixed: { config: 10, main: 50 },
    };

    const limits = minContentByCategory[category || 'mixed'];

    const tooSmallFiles = files.filter((f) => {
      const content = f.content?.trim() || '';
      const minSize = this.isConfigFile(f.path) ? limits.config : limits.main;
      return content.length < minSize;
    });

    if (tooSmallFiles.length > 0) {
      for (const small of tooSmallFiles) {
        issues.push(
          `Suspiciously small file (< ${limits.main} chars): ${small.path}`,
        );
      }
    }

    const passed =
      issues.filter(
        (i) =>
          i.startsWith('CRITICAL') ||
          i.startsWith('Empty') ||
          i.startsWith('Missing'),
      ).length === 0;

    return {
      gate: 'file_generation',
      passed,
      issues,
      severity: 'critical',
    };
  }

  /**
   * Gate 2: Syntax Validation (adapted by category)
   * - Code projects: Full syntax validation
   * - Document projects: Structure validation only
   * - Financial projects: Data format validation
   */
  private validateSyntax(
    files: FileToValidate[],
    category: ProjectCategory,
  ): QualityGateResult {
    const issues: string[] = [];

    for (const file of files) {
      const ext = this.getExtension(file.path);
      const content = file.content?.trim() || '';

      if (!content) continue;

      try {
        switch (category) {
          case 'code':
            this.validateCodeSyntax(ext, content, file.path, issues);
            break;
          case 'document':
            this.validateDocumentSyntax(ext, content, file.path, issues);
            break;
          case 'financial':
            this.validateFinancialSyntax(ext, content, file.path, issues);
            break;
          case 'mixed':
            // Apply appropriate validation based on file extension
            if (this.isCodeFile(file.path)) {
              this.validateCodeSyntax(ext, content, file.path, issues);
            } else if (this.isSpreadsheetFile(file.path)) {
              this.validateFinancialSyntax(ext, content, file.path, issues);
            } else {
              this.validateDocumentSyntax(ext, content, file.path, issues);
            }
            break;
        }
      } catch (error) {
        issues.push(`Syntax error in ${file.path}: ${error}`);
      }
    }

    return {
      gate: 'syntax_validation',
      passed: issues.length === 0,
      issues,
      severity: 'error',
    };
  }

  /**
   * Code-specific syntax validation
   */
  private validateCodeSyntax(
    ext: string,
    content: string,
    path: string,
    issues: string[],
  ): void {
    switch (ext) {
      case 'json':
        this.validateJson(content, path, issues);
        break;
      case 'html':
      case 'htm':
        this.validateHtml(content, path, issues);
        break;
      case 'css':
      case 'scss':
        this.validateCss(content, path, issues);
        break;
      case 'js':
      case 'jsx':
      case 'ts':
      case 'tsx':
        this.validateJavaScript(content, path, issues);
        break;
    }
  }

  /**
   * Document-specific syntax validation
   */
  private validateDocumentSyntax(
    ext: string,
    content: string,
    path: string,
    issues: string[],
  ): void {
    // For documents, we mainly check structure rather than strict syntax
    if (ext === 'md') {
      // Markdown: Check for valid header hierarchy
      const headers = content.match(/^#{1,6}\s+.+$/gm) || [];
      const headerLevels = headers.map(
        (h) => (h.match(/^#+/) || [''])[0].length,
      );

      // Check for skipped header levels (e.g., h1 -> h3 without h2)
      for (let i = 1; i < headerLevels.length; i++) {
        if (headerLevels[i] - headerLevels[i - 1] > 1) {
          issues.push(
            `${path}: Skipped header level (h${headerLevels[i - 1]} -> h${headerLevels[i]})`,
          );
        }
      }
    }

    if (ext === 'json') {
      this.validateJson(content, path, issues);
    }
  }

  /**
   * Financial-specific syntax validation
   */
  private validateFinancialSyntax(
    ext: string,
    content: string,
    path: string,
    issues: string[],
  ): void {
    if (ext === 'csv') {
      // CSV validation
      const lines = content.split('\n').filter((l) => l.trim());
      if (lines.length < 2) {
        issues.push(
          `${path}: CSV file has no data rows (only header or empty)`,
        );
        return;
      }

      // Check consistent column count
      const columnCounts = lines.map((l) => l.split(',').length);
      const firstRowCols = columnCounts[0];
      const inconsistent = columnCounts.filter((c) => c !== firstRowCols);
      if (inconsistent.length > 0) {
        issues.push(
          `${path}: CSV has inconsistent column counts (expected ${firstRowCols})`,
        );
      }
    }

    if (ext === 'json') {
      this.validateJson(content, path, issues);
    }
  }

  /**
   * Gate 3: Completeness Check (adapted by category)
   */
  private validateCompleteness(
    files: FileToValidate[],
    category: ProjectCategory,
  ): QualityGateResult {
    const issues: string[] = [];

    // Universal incomplete patterns (applies to ALL file types)
    const universalIncompletePatterns = [
      { pattern: /\[TODO\]/gi, name: '[TODO] marker' },
      { pattern: /\[TBD\]/gi, name: '[TBD] marker' },
      { pattern: /\[INSERT.*?\]/gi, name: '[INSERT...] placeholder' },
      { pattern: /\[ADD.*?\]/gi, name: '[ADD...] placeholder' },
      { pattern: /\[PLACEHOLDER\]/gi, name: '[PLACEHOLDER] marker' },
      { pattern: /lorem\s+ipsum/gi, name: 'lorem ipsum placeholder' },
      { pattern: /example\.com/gi, name: 'example.com placeholder' },
      { pattern: /xxx+/gi, name: 'XXX marker' },
      { pattern: /your[_-]?name[_-]?here/gi, name: 'placeholder name' },
      { pattern: /\[your\s+.*?\]/gi, name: '[your ...] placeholder' },
      { pattern: /coming\s+soon/gi, name: 'coming soon placeholder' },
      {
        pattern: /to\s+be\s+(determined|completed|added)/gi,
        name: 'TBD marker',
      },
    ];

    // Code-specific incomplete patterns
    const codeIncompletePatterns = [
      { pattern: /\/\/\s*TODO/gi, name: 'TODO comment' },
      { pattern: /\/\*\s*TODO/gi, name: 'TODO comment' },
      { pattern: /<!--\s*TODO/gi, name: 'TODO comment' },
      { pattern: /FIXME/gi, name: 'FIXME marker' },
      { pattern: /add\s+(your\s+)?code\s+here/gi, name: 'placeholder' },
      { pattern: /implement\s+(this|here)/gi, name: 'placeholder' },
      {
        pattern: /\.\.\.\s*(add|implement|complete)/gi,
        name: 'incomplete marker',
      },
      { pattern: /not\s+yet\s+implemented/gi, name: 'not implemented marker' },
      {
        pattern: /pass\s*;?\s*\/\/\s*(todo|implement)/gi,
        name: 'pass with TODO',
      },
      {
        pattern: /throw\s+new\s+Error\(['"]not\s+implemented/gi,
        name: 'not implemented error',
      },
      { pattern: /your[_-]?api[_-]?key/gi, name: 'placeholder API key' },
    ];

    // Document-specific incomplete patterns
    const documentIncompletePatterns = [
      { pattern: /\[section\s+\d+\]/gi, name: 'section placeholder' },
      { pattern: /\[chapter\s+\d+\]/gi, name: 'chapter placeholder' },
      { pattern: /\[figure\s+\d+\]/gi, name: 'figure placeholder' },
      { pattern: /\[table\s+\d+\]/gi, name: 'table placeholder' },
      { pattern: /\[reference\s+needed\]/gi, name: 'reference needed' },
      { pattern: /\[citation\s+needed\]/gi, name: 'citation needed' },
      { pattern: /\[source\s+needed\]/gi, name: 'source needed' },
      { pattern: /\[expand\s+this\]/gi, name: 'expand placeholder' },
      { pattern: /\[more\s+details\s+needed\]/gi, name: 'details needed' },
      { pattern: /\[draft\]/gi, name: 'draft marker' },
      { pattern: /\[pending\s+review\]/gi, name: 'pending review' },
      {
        pattern: /\.\.\.\s*$/gm,
        name: 'trailing ellipsis (incomplete thought)',
      },
    ];

    // Financial-specific incomplete patterns
    const financialIncompletePatterns = [
      { pattern: /\[amount\]/gi, name: 'amount placeholder' },
      { pattern: /\[value\]/gi, name: 'value placeholder' },
      { pattern: /\[price\]/gi, name: 'price placeholder' },
      { pattern: /\$0\.00/g, name: 'zero dollar placeholder' },
      { pattern: /0\.00%/g, name: 'zero percent placeholder' },
      { pattern: /#REF!/gi, name: 'reference error' },
      { pattern: /#VALUE!/gi, name: 'value error' },
      { pattern: /#DIV\/0!/gi, name: 'division by zero' },
      { pattern: /#NAME\?/gi, name: 'name error' },
      { pattern: /\[data\s+needed\]/gi, name: 'data needed' },
      { pattern: /\[update\s+figures\]/gi, name: 'update needed' },
      { pattern: /\[verify\s+numbers\]/gi, name: 'verification needed' },
    ];

    for (const file of files) {
      const content = file.content || '';

      // Apply universal patterns to all files
      for (const { pattern, name } of universalIncompletePatterns) {
        const matches = content.match(pattern);
        if (matches) {
          issues.push(`${file.path}: Found ${matches.length}x ${name}`);
        }
      }

      // Apply category-specific patterns
      switch (category) {
        case 'code':
          this.applyPatterns(file, content, codeIncompletePatterns, issues);
          if (this.isCodeFile(file.path)) {
            const emptyFunctions = this.findEmptyFunctions(content);
            if (emptyFunctions.length > 0) {
              issues.push(
                `${file.path}: ${emptyFunctions.length} empty or stub function(s) found`,
              );
            }
          }
          break;

        case 'document':
          this.applyPatterns(file, content, documentIncompletePatterns, issues);
          this.validateDocumentCompleteness(file.path, content, issues);
          break;

        case 'financial':
          this.applyPatterns(
            file,
            content,
            financialIncompletePatterns,
            issues,
          );
          this.validateFinancialCompleteness(file.path, content, issues);
          break;

        case 'mixed':
          // Apply patterns based on file type
          if (this.isCodeFile(file.path)) {
            this.applyPatterns(file, content, codeIncompletePatterns, issues);
          } else if (this.isSpreadsheetFile(file.path)) {
            this.applyPatterns(
              file,
              content,
              financialIncompletePatterns,
              issues,
            );
          } else if (this.isDocumentFile(file.path)) {
            this.applyPatterns(
              file,
              content,
              documentIncompletePatterns,
              issues,
            );
          }
          break;
      }
    }

    return {
      gate: 'completeness',
      passed: issues.length === 0,
      issues,
      severity: 'error',
    };
  }

  /**
   * Gate 4: Domain-Specific Validation
   */
  private validateDomainSpecific(
    files: FileToValidate[],
    category: ProjectCategory,
    projectType?: ProjectType,
  ): QualityGateResult | null {
    const issues: string[] = [];

    switch (projectType) {
      case 'legal':
        this.validateLegalProject(files, issues);
        break;
      case 'finance_analysis':
      case 'trading_analysis':
        this.validateFinancialProject(files, issues);
        break;
      case 'research':
        this.validateResearchProject(files, issues);
        break;
      case 'education':
        this.validateEducationProject(files, issues);
        break;
      case 'business_strategy':
        this.validateBusinessProject(files, issues);
        break;
      default:
        // No additional domain-specific validation
        return null;
    }

    if (issues.length === 0) {
      return null; // No gate if no issues and no requirements
    }

    return {
      gate: 'domain_specific',
      passed: issues.length === 0,
      issues,
      severity: 'warning', // Domain checks are warnings, not blocking
    };
  }

  /**
   * Legal project validation
   */
  private validateLegalProject(
    files: FileToValidate[],
    issues: string[],
  ): void {
    for (const file of files) {
      const content = file.content || '';

      // Check for missing signature blocks
      if (
        content.toLowerCase().includes('agreement') ||
        content.toLowerCase().includes('contract')
      ) {
        if (!content.match(/signature|signed|executed/i)) {
          issues.push(`${file.path}: Contract may be missing signature block`);
        }
      }

      // Check for date placeholders
      if (content.match(/\[date\]|\[DATE\]|__\/__\/____/)) {
        issues.push(`${file.path}: Contains date placeholder`);
      }

      // Check for party name placeholders
      if (content.match(/\[party\s*(name|a|b|1|2)?\]/gi)) {
        issues.push(`${file.path}: Contains party name placeholder`);
      }
    }
  }

  /**
   * Financial project validation
   */
  private validateFinancialProject(
    files: FileToValidate[],
    issues: string[],
  ): void {
    for (const file of files) {
      const content = file.content || '';

      // Check for assumption placeholders
      if (content.match(/\[assumption\]|\[input\s+required\]/gi)) {
        issues.push(`${file.path}: Contains assumption placeholder`);
      }

      // Check for missing currency consistency (look for multiple currency symbols)
      const currencies = content.match(/[\$€£¥₹]/g) || [];
      const uniqueCurrencies = new Set(currencies);
      if (uniqueCurrencies.size > 1) {
        issues.push(
          `${file.path}: Multiple currencies detected - verify consistency`,
        );
      }
    }
  }

  /**
   * Research project validation
   */
  private validateResearchProject(
    files: FileToValidate[],
    issues: string[],
  ): void {
    for (const file of files) {
      const content = file.content || '';

      // Check for methodology section (for main research documents)
      if (file.path.match(/report|paper|study/i)) {
        if (!content.match(/methodology|method|approach/i)) {
          issues.push(
            `${file.path}: Research document may be missing methodology section`,
          );
        }
      }

      // Check for uncited claims
      if (
        content.match(/studies\s+show|research\s+indicates|according\s+to/i)
      ) {
        if (!content.match(/\[\d+\]|\(\d{4}\)|et\s+al\./i)) {
          issues.push(`${file.path}: Contains claims that may need citations`);
        }
      }
    }
  }

  /**
   * Education project validation
   */
  private validateEducationProject(
    files: FileToValidate[],
    issues: string[],
  ): void {
    for (const file of files) {
      const content = file.content || '';

      // Check for learning objectives
      if (file.path.match(/lesson|module|chapter/i)) {
        if (!content.match(/objective|goal|outcome|learn/i)) {
          issues.push(
            `${file.path}: Educational content may be missing learning objectives`,
          );
        }
      }
    }
  }

  /**
   * Business project validation
   */
  private validateBusinessProject(
    files: FileToValidate[],
    issues: string[],
  ): void {
    for (const file of files) {
      const content = file.content || '';

      // Check for market size placeholders
      if (content.match(/\[market\s+size\]|\[TAM\]|\[SAM\]|\[SOM\]/gi)) {
        issues.push(`${file.path}: Contains market size placeholder`);
      }

      // Check for competitor placeholders
      if (content.match(/\[competitor\s*\d?\]|\[company\s+name\]/gi)) {
        issues.push(`${file.path}: Contains competitor placeholder`);
      }
    }
  }

  // ============================================================================
  // Helper Methods
  // ============================================================================

  private applyPatterns(
    file: FileToValidate,
    content: string,
    patterns: Array<{ pattern: RegExp; name: string }>,
    issues: string[],
  ): void {
    for (const { pattern, name } of patterns) {
      const matches = content.match(pattern);
      if (matches) {
        issues.push(`${file.path}: Found ${matches.length}x ${name}`);
      }
    }
  }

  private validateDocumentCompleteness(
    path: string,
    content: string,
    issues: string[],
  ): void {
    // Check minimum content length for documents
    const minDocLength = 200;
    if (content.trim().length < minDocLength) {
      issues.push(
        `${path}: Document too short (${content.length} chars, expected ${minDocLength}+)`,
      );
    }

    // Check for empty sections (heading followed immediately by another heading)
    const emptyMdSections = content.match(/^#{1,6}\s+.+\n\s*#{1,6}\s+/gm);
    if (emptyMdSections && emptyMdSections.length > 0) {
      issues.push(
        `${path}: ${emptyMdSections.length} empty section(s) (heading with no content)`,
      );
    }

    // Check for suspiciously repetitive content
    const lines = content.split('\n').filter((l) => l.trim().length > 20);
    const lineSet = new Set(lines);
    if (lines.length > 10 && lineSet.size < lines.length * 0.5) {
      issues.push(`${path}: Suspiciously repetitive content detected`);
    }
  }

  private validateFinancialCompleteness(
    path: string,
    content: string,
    issues: string[],
  ): void {
    // Check for all-zero rows (likely placeholder data)
    const zeroRows = content.match(/^[,\s]*0[,\s]*0[,\s]*0/gm);
    if (zeroRows && zeroRows.length > 3) {
      issues.push(`${path}: Multiple rows with all-zero values detected`);
    }

    // Check for obviously fake/test data
    if (content.match(/test\s*data|sample\s*data|dummy\s*values/gi)) {
      issues.push(`${path}: Contains test/sample data markers`);
    }
  }

  private validateJson(content: string, path: string, issues: string[]): void {
    try {
      JSON.parse(content);
    } catch (error: any) {
      issues.push(`Invalid JSON in ${path}: ${error.message}`);
    }
  }

  private validateHtml(content: string, path: string, issues: string[]): void {
    const openTags = content.match(/<([a-z][a-z0-9]*)\b[^>]*>/gi) || [];
    const closeTags = content.match(/<\/([a-z][a-z0-9]*)>/gi) || [];

    const tagCounts = new Map<string, number>();
    for (const tag of openTags) {
      const match = tag.match(/<([a-z][a-z0-9]*)/i);
      if (match) {
        const tagName = match[1].toLowerCase();
        // Skip self-closing tags (HTML void elements + SVG elements)
        if (!this.selfClosingTags.has(tagName)) {
          // Also skip if the tag is actually self-closed with />
          if (!tag.endsWith('/>')) {
            tagCounts.set(tagName, (tagCounts.get(tagName) || 0) + 1);
          }
        }
      }
    }
    for (const tag of closeTags) {
      const match = tag.match(/<\/([a-z][a-z0-9]*)/i);
      if (match) {
        const tagName = match[1].toLowerCase();
        tagCounts.set(tagName, (tagCounts.get(tagName) || 0) - 1);
      }
    }

    for (const [tag, count] of tagCounts) {
      if (count > 0) {
        issues.push(`${path}: Unclosed <${tag}> tag (${count} instance(s))`);
      } else if (count < 0) {
        issues.push(
          `${path}: Extra closing </${tag}> tag (${Math.abs(count)} instance(s))`,
        );
      }
    }
  }

  private validateCss(content: string, path: string, issues: string[]): void {
    const openBraces = (content.match(/{/g) || []).length;
    const closeBraces = (content.match(/}/g) || []).length;

    if (openBraces !== closeBraces) {
      issues.push(
        `${path}: Unbalanced braces - ${openBraces} open, ${closeBraces} close`,
      );
    }

    const brokenPatterns = [
      { pattern: /:\s*;/g, name: 'empty property value' },
      { pattern: /{\s*}/g, name: 'empty rule block' },
    ];

    for (const { pattern, name } of brokenPatterns) {
      if (pattern.test(content)) {
        issues.push(`${path}: CSS syntax issue - ${name}`);
      }
    }
  }

  private validateJavaScript(
    content: string,
    path: string,
    issues: string[],
  ): void {
    const pairs = [
      { open: '{', close: '}', name: 'braces' },
      { open: '[', close: ']', name: 'brackets' },
      { open: '(', close: ')', name: 'parentheses' },
    ];

    for (const { open, close, name } of pairs) {
      const openCount = (content.match(new RegExp(`\\${open}`, 'g')) || [])
        .length;
      const closeCount = (content.match(new RegExp(`\\${close}`, 'g')) || [])
        .length;

      if (openCount !== closeCount) {
        issues.push(
          `${path}: Unbalanced ${name} - ${openCount} open, ${closeCount} close`,
        );
      }
    }

    const brokenPatterns = [
      {
        pattern: /\bfunction\s*\(\s*\)\s*{?\s*$/m,
        name: 'incomplete function',
      },
      { pattern: /=>\s*$/m, name: 'incomplete arrow function' },
      { pattern: /const\s+\w+\s*$/m, name: 'uninitialized const' },
      { pattern: /import\s+.*from\s*$/m, name: 'incomplete import' },
      { pattern: /export\s+(default\s+)?$/m, name: 'incomplete export' },
    ];

    for (const { pattern, name } of brokenPatterns) {
      if (pattern.test(content)) {
        issues.push(`${path}: JavaScript syntax issue - ${name}`);
      }
    }

    const backticks = (content.match(/`/g) || []).length;
    if (backticks % 2 !== 0) {
      issues.push(`${path}: Unbalanced template string backticks`);
    }
  }

  private getExtension(path: string): string {
    const parts = path.split('.');
    return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
  }

  private isConfigFile(path: string): boolean {
    const configPatterns = [
      /package\.json$/i,
      /tsconfig.*\.json$/i,
      /\.config\.(js|ts|json)$/i,
      /\.eslintrc/i,
      /\.prettierrc/i,
      /\.env/i,
      /dockerfile$/i,
      /\.gitignore$/i,
    ];
    return configPatterns.some((p) => p.test(path));
  }

  private isCodeFile(path: string): boolean {
    const codeExtensions = new Set([
      'js',
      'jsx',
      'ts',
      'tsx',
      'py',
      'java',
      'go',
      'rs',
      'c',
      'cpp',
      'cs',
      'html',
      'css',
      'scss',
      'vue',
      'svelte',
    ]);
    return codeExtensions.has(this.getExtension(path));
  }

  private isDocumentFile(path: string): boolean {
    const docExtensions = new Set([
      'md',
      'txt',
      'doc',
      'docx',
      'pdf',
      'rtf',
      'odt',
    ]);
    return docExtensions.has(this.getExtension(path));
  }

  private isSpreadsheetFile(path: string): boolean {
    const sheetExtensions = new Set(['xls', 'xlsx', 'csv', 'ods']);
    return sheetExtensions.has(this.getExtension(path));
  }

  private findEmptyFunctions(content: string): string[] {
    const emptyFunctions: string[] = [];

    const patterns = [
      /function\s+(\w+)\s*\([^)]*\)\s*{\s*(\/\/[^\n]*)?\s*}/g,
      /const\s+(\w+)\s*=\s*\([^)]*\)\s*=>\s*{\s*(\/\/[^\n]*)?\s*}/g,
      /(\w+)\s*\([^)]*\)\s*{\s*(\/\/[^\n]*)?\s*}/g,
    ];

    for (const pattern of patterns) {
      let match;
      while ((match = pattern.exec(content)) !== null) {
        emptyFunctions.push(match[1] || 'anonymous');
      }
    }

    return emptyFunctions;
  }

  private buildSummary(gates: QualityGateResult[], passed: boolean): string {
    const passedGates = gates.filter((g) => g.passed).length;
    const totalGates = gates.length;
    const totalIssues = gates.reduce((sum, g) => sum + g.issues.length, 0);

    if (passed) {
      return `All quality gates passed (${passedGates}/${totalGates} gates)`;
    }

    const failedGates = gates.filter((g) => !g.passed).map((g) => g.gate);
    return `Quality gates FAILED: ${failedGates.join(', ')} (${totalIssues} issues found)`;
  }
}
