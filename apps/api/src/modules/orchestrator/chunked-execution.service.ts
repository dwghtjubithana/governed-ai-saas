import { Injectable, Logger } from '@nestjs/common';
import { AgentExecutorService } from '../agents/agent-executor.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { WorkflowContext } from './orchestrator.types';
import { WorkflowOptimization } from './workflow-optimizer.service';

/**
 * Truncation detection patterns - signs that output was cut off
 */
const TRUNCATION_PATTERNS = [
  /```\s*$/, // Ends with unclosed code block
  /{\s*$/, // Ends with unclosed brace
  /\[\s*$/, // Ends with unclosed bracket
  /\(\s*$/, // Ends with unclosed paren
  /,\s*$/, // Ends with trailing comma
  /:\s*$/, // Ends with colon (incomplete property)
  /=>\s*$/, // Ends with arrow function
  /function\s+\w+\s*\([^)]*\)\s*$/, // Incomplete function declaration
  /class\s+\w+\s*$/, // Incomplete class declaration
  /\/\*[^*]*$/, // Unclosed block comment
  /<!--[^>]*$/, // Unclosed HTML comment
];

/**
 * Incomplete code patterns - signs that code is intentionally incomplete
 */
const INCOMPLETE_PATTERNS = [
  /\/\/\s*\.\.\./, // Comment with ellipsis
  /\/\*\s*\.\.\.\s*\*\//, // Block comment with ellipsis
  /TODO/i, // TODO marker
  /FIXME/i, // FIXME marker
  /not\s+implemented/i, // "not implemented"
  /add\s+(your\s+)?code\s+here/i, // Placeholder text
];

/**
 * Represents a single file to be generated
 */
export interface FileTask {
  path: string;
  description: string;
  dependencies: string[]; // Paths of files this depends on
  type: 'code' | 'config' | 'test' | 'documentation';
  priority: number; // Lower = higher priority
  estimatedTokens: number;
}

/**
 * Represents a batch of files to generate together
 */
export interface FileBatch {
  files: FileTask[];
  totalEstimatedTokens: number;
  batchNumber: number;
}

/**
 * Result of generating a single file
 */
export interface FileGenerationResult {
  path: string;
  content: string;
  tokensUsed: number;
  success: boolean;
  error?: string;
  retryCount?: number; // Number of retries attempted
  truncationDetected?: boolean; // Was truncation detected?
  validationPassed?: boolean; // Did output pass validation?
}

/**
 * Configuration for retry behavior
 */
const RETRY_CONFIG = {
  maxRetries: 3, // Maximum number of retry attempts
  retryDelayMs: 2000, // Delay between retries
  truncationRetryTokenIncrease: 2000, // Increase max tokens on truncation retry
};

/**
 * Interface contract that all generated files must adhere to.
 * Generated BEFORE file-by-file execution to ensure cross-file consistency.
 */
export interface InterfaceContract {
  // Web-specific (HTML/CSS/JS projects)
  elements?: {
    id: string;
    tag: string;
    purpose: string;
    classes: string[];
  }[];
  interactions?: {
    trigger: string; // e.g., "click", "input", "submit"
    elementId: string;
    action: string; // What happens
  }[];
  cssVariables?: {
    name: string;
    purpose: string;
    defaultValue: string;
  }[];

  // General-purpose (all project types)
  modules?: {
    file: string; // Which file this module is in
    exports: string[]; // Function/class/variable names exported
    purpose: string;
  }[];
  sharedTypes?: {
    name: string;
    definition: string; // Brief type description
    usedIn: string[]; // File paths that use this type
  }[];
  dataFlow: {
    source: string;
    target: string;
    description: string;
  }[];
  layout: string; // Brief description of the overall structure/architecture
  projectType: 'web' | 'api' | 'fullstack' | 'script' | 'library';
}

/**
 * Execution plan for a project
 */
export interface ExecutionPlan {
  files: FileTask[];
  batches: FileBatch[];
  totalEstimatedTokens: number;
  estimatedApiCalls: number;
  interfaceContract?: InterfaceContract; // Generated before file execution
}

/**
 * Rate limit configuration
 */
interface RateLimitConfig {
  tokensPerMinute: number;
  requestsPerMinute: number;
  maxTokensPerRequest: number;
  cooldownMs: number;
}

const RATE_LIMITS: Record<string, RateLimitConfig> = {
  'gpt-4o': {
    tokensPerMinute: 30000,
    requestsPerMinute: 500,
    maxTokensPerRequest: 8000, // Safe limit below 16k
    cooldownMs: 1000,
  },
  'gpt-4o-mini': {
    tokensPerMinute: 200000,
    requestsPerMinute: 500,
    maxTokensPerRequest: 8000,
    cooldownMs: 100,
  },
  'claude-sonnet-4-20250514': {
    tokensPerMinute: 80000,
    requestsPerMinute: 50,
    maxTokensPerRequest: 8000,
    cooldownMs: 500,
  },
};

@Injectable()
export class ChunkedExecutionService {
  private readonly logger = new Logger(ChunkedExecutionService.name);

  // Track token usage per minute for rate limiting
  private tokenUsageWindow: Map<
    string,
    { tokens: number; timestamp: number }[]
  > = new Map();

  constructor(
    private readonly agentExecutor: AgentExecutorService,
    private readonly notifications: NotificationsGateway,
  ) {}

  /**
   * Analyzes a plan and creates an execution plan with file tasks and batches.
   * This is the key to handling complex projects - break them into manageable pieces.
   */
  async createExecutionPlan(
    context: WorkflowContext,
    planSummary: string,
    optimization: WorkflowOptimization,
  ): Promise<ExecutionPlan> {
    // Parse the plan to extract files to generate
    const files = this.parseFilesFromPlan(planSummary, context.intent);

    // Sort files by dependency order and priority
    const sortedFiles = this.topologicalSort(files);

    // Create batches respecting token limits
    const batches = this.createBatches(
      sortedFiles,
      optimization.maxOutputTokensPerAgent,
    );

    const totalTokens = files.reduce((sum, f) => sum + f.estimatedTokens, 0);

    this.logger.log(
      `Execution plan: ${files.length} files in ${batches.length} batches, ~${totalTokens} tokens`,
    );

    return {
      files: sortedFiles,
      batches,
      totalEstimatedTokens: totalTokens,
      estimatedApiCalls: batches.length,
    };
  }

  /**
   * Generates an interface contract BEFORE file-by-file execution.
   * This contract defines exact element IDs, class names, events, and data flow
   * that all files must agree on. Eliminates cross-file inconsistencies.
   */
  async generateInterfaceContract(
    context: WorkflowContext,
    plan: ExecutionPlan,
    planSummary: string,
  ): Promise<InterfaceContract | null> {
    // Skip for single-file projects (no cross-file consistency needed)
    if (plan.files.length <= 1) {
      this.logger.log('Skipping interface contract (single file project)');
      return null;
    }

    // Detect project type
    const projectType = this.detectProjectType(plan.files);

    this.logger.log(`Generating interface contract for ${projectType} project...`);

    const fileList = plan.files.map((f) => `- ${f.path}: ${f.description}`).join('\n');

    const contractPrompt = this.buildContractPrompt(projectType, context.intent, fileList, planSummary);

    try {
      const result = await this.agentExecutor.executeAgentByName(
        'Implementer',
        contractPrompt,
        `Generate the interface contract for: ${context.intent}`,
        {
          workflowId: context.workflowId,
          phase: 'execution',
          file: '_interface_contract',
          maxTokens: '4000',
        },
      );

      // Parse the contract from the LLM response
      const contract = this.parseInterfaceContract(result.output);
      if (contract) {
        contract.projectType = projectType;
        const elementCount = contract.elements?.length || 0;
        const moduleCount = contract.modules?.length || 0;
        this.logger.log(
          `Interface contract generated (${projectType}): ${elementCount} elements, ${moduleCount} modules, ${contract.dataFlow.length} data flows`,
        );
      }
      return contract;
    } catch (error) {
      this.logger.warn(`Failed to generate interface contract: ${error}`);
      return null;
    }
  }

  /**
   * Detects the project type based on the files being generated.
   */
  private detectProjectType(files: FileTask[]): InterfaceContract['projectType'] {
    const extensions = files.map((f) => f.path.split('.').pop()?.toLowerCase() || '');
    const hasHtml = extensions.includes('html');
    const hasCss = extensions.includes('css');
    const hasJs = extensions.includes('js');
    const hasTs = extensions.includes('ts') || extensions.includes('tsx');
    const hasPy = extensions.includes('py');
    const hasJsx = extensions.includes('jsx');

    if (hasHtml && (hasCss || hasJs)) return 'web';
    if (hasTs || hasJsx) return 'fullstack';
    if (hasPy) {
      const hasRoutes = files.some((f) =>
        f.path.includes('route') || f.path.includes('api') || f.path.includes('server') || f.path.includes('app.py'),
      );
      return hasRoutes ? 'api' : 'script';
    }
    if (hasJs && !hasHtml) {
      const hasServer = files.some((f) =>
        f.path.includes('server') || f.path.includes('app.js') || f.path.includes('index.js'),
      );
      return hasServer ? 'api' : 'library';
    }
    return 'script';
  }

  /**
   * Builds the contract generation prompt based on project type.
   */
  private buildContractPrompt(
    projectType: InterfaceContract['projectType'],
    intent: string,
    fileList: string,
    planSummary: string,
  ): string {
    const baseContext = `PROJECT: ${intent}\n\nFILES TO BE GENERATED:\n${fileList}\n\nPLAN SUMMARY:\n${planSummary}`;

    if (projectType === 'web') {
      return `You are a senior front-end architect. Before any code is written, you must define the EXACT interface contract that all files must follow.

${baseContext}

Your job: Define the PRECISE technical specification that HTML, CSS, and JavaScript files must all agree on. This prevents bugs where JS targets an ID that doesn't exist in the HTML, or CSS styles a class that was never added.

Respond with ONLY a valid JSON object (no markdown, no explanation) matching this structure:
{
  "projectType": "web",
  "elements": [
    { "id": "exact-id-name", "tag": "div|button|input|etc", "purpose": "what this element does", "classes": ["class1", "class2"] }
  ],
  "interactions": [
    { "trigger": "click|input|submit|change|keydown", "elementId": "the-id-to-listen-on", "action": "what happens when triggered" }
  ],
  "dataFlow": [
    { "source": "where data comes from", "target": "where data goes", "description": "what data moves" }
  ],
  "cssVariables": [
    { "name": "--primary-color", "purpose": "main brand color", "defaultValue": "#4a90d9" }
  ],
  "layout": "Brief description of the page layout structure"
}

RULES:
- Every interactive element MUST have a unique id
- IDs must be descriptive kebab-case (e.g., "calc-display", "btn-equals", "input-email")
- Every element that JS needs to select MUST be in the elements list
- Every user interaction MUST be in the interactions list
- Be thorough - include ALL elements needed for the full functionality
- Think about what the user described and list EVERY element needed
- Only include files and UI elements implied by the FILES TO BE GENERATED list
- Output JSON ONLY (no markdown, no trailing commas, double quotes only)`;
    }

    // For API, fullstack, script, and library projects
    return `You are a senior software architect. Before any code is written, you must define the EXACT interface contract that all files must follow.

${baseContext}

Your job: Define the PRECISE technical specification so all files agree on function names, class names, imports, and data structures. This prevents bugs where one file imports a function that doesn't exist in another, or uses the wrong parameter names.

Respond with ONLY a valid JSON object (no markdown, no explanation) matching this structure:
{
  "projectType": "${projectType}",
  "modules": [
    { "file": "exact-filename.ext", "exports": ["functionName", "ClassName", "CONSTANT_NAME"], "purpose": "what this module does" }
  ],
  "sharedTypes": [
    { "name": "TypeOrClassName", "definition": "brief description of fields/properties", "usedIn": ["file1.ext", "file2.ext"] }
  ],
  "dataFlow": [
    { "source": "module or function name", "target": "module or function name", "description": "what data is passed and its shape" }
  ],
  "layout": "Brief description of the overall architecture (e.g., MVC, layered, pipeline)"
}

RULES:
- Every file MUST appear in the modules list with its exact exports
- Function names must be exact (camelCase for JS/TS, snake_case for Python)
- Every cross-file import MUST be covered: if file A imports from file B, both must agree on the export name
- Include ALL functions, classes, and constants that are used across files
- Shared data structures (objects passed between functions) MUST be in sharedTypes
- Be thorough - include EVERY function that another file will call
- Only include files listed in FILES TO BE GENERATED
- Output JSON ONLY (no markdown, no trailing commas, double quotes only)`;
  }

  /**
   * Parses the interface contract from LLM output.
   * Handles cases where the LLM wraps the JSON in markdown code blocks.
   */
  private parseInterfaceContract(output: string): InterfaceContract | null {
    try {
      // Try direct JSON parse first
      let jsonStr = output.trim();

      // Strip markdown code blocks if present
      const jsonMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        jsonStr = jsonMatch[1].trim();
      }

      const parsed = JSON.parse(jsonStr);

      // Must have at least one structural field to be valid
      const hasElements = parsed.elements && Array.isArray(parsed.elements) && parsed.elements.length > 0;
      const hasModules = parsed.modules && Array.isArray(parsed.modules) && parsed.modules.length > 0;

      if (!hasElements && !hasModules) {
        this.logger.warn('Interface contract missing both elements and modules');
        return null;
      }

      // Ensure optional arrays exist
      if (!parsed.elements) parsed.elements = [];
      if (!parsed.interactions) parsed.interactions = [];
      if (!parsed.dataFlow || !Array.isArray(parsed.dataFlow)) parsed.dataFlow = [];
      if (!parsed.cssVariables) parsed.cssVariables = [];
      if (!parsed.modules) parsed.modules = [];
      if (!parsed.sharedTypes) parsed.sharedTypes = [];
      if (!parsed.layout) parsed.layout = '';
      if (!parsed.projectType) parsed.projectType = hasElements ? 'web' : 'script';

      return parsed as InterfaceContract;
    } catch (error) {
      this.logger.warn(`Failed to parse interface contract JSON: ${error}`);
      return null;
    }
  }

  /**
   * Formats the interface contract into a readable specification
   * that can be included in file generation prompts.
   */
  private formatContractForPrompt(contract: InterfaceContract): string {
    let spec = '=== INTERFACE CONTRACT (ALL FILES MUST FOLLOW THIS EXACTLY) ===\n\n';

    spec += 'ARCHITECTURE: ' + contract.layout + '\n\n';

    // Web-specific: elements, interactions, CSS variables
    if (contract.elements && contract.elements.length > 0) {
      spec += 'ELEMENTS (use these EXACT IDs and classes):\n';
      for (const el of contract.elements) {
        const classes = el.classes.length > 0 ? ` class="${el.classes.join(' ')}"` : '';
        spec += `  <${el.tag} id="${el.id}"${classes}> — ${el.purpose}\n`;
      }
      spec += '\n';
    }

    if (contract.interactions && contract.interactions.length > 0) {
      spec += 'INTERACTIONS (JS must implement ALL of these):\n';
      for (const int of contract.interactions) {
        spec += `  On "${int.trigger}" of #${int.elementId}: ${int.action}\n`;
      }
      spec += '\n';
    }

    if (contract.cssVariables && contract.cssVariables.length > 0) {
      spec += 'CSS VARIABLES (define in :root):\n';
      for (const cv of contract.cssVariables) {
        spec += `  ${cv.name}: ${cv.defaultValue} — ${cv.purpose}\n`;
      }
      spec += '\n';
    }

    // General-purpose: modules, shared types
    if (contract.modules && contract.modules.length > 0) {
      spec += 'MODULES (use these EXACT export names):\n';
      for (const mod of contract.modules) {
        spec += `  ${mod.file}: exports [${mod.exports.join(', ')}] — ${mod.purpose}\n`;
      }
      spec += '\n';
    }

    if (contract.sharedTypes && contract.sharedTypes.length > 0) {
      spec += 'SHARED TYPES/INTERFACES (all files must agree on these):\n';
      for (const st of contract.sharedTypes) {
        spec += `  ${st.name}: ${st.definition} (used in: ${st.usedIn.join(', ')})\n`;
      }
      spec += '\n';
    }

    if (contract.dataFlow.length > 0) {
      spec += 'DATA FLOW:\n';
      for (const df of contract.dataFlow) {
        spec += `  ${df.source} → ${df.target}: ${df.description}\n`;
      }
      spec += '\n';
    }

    spec += '=== END CONTRACT ===\n';
    return spec;
  }

  /**
   * Executes the plan in batches, generating files with layer-based parallelism.
   * Files within a batch are partitioned by dependencies - independent files run in parallel.
   */
  async executeInChunks(
    context: WorkflowContext,
    plan: ExecutionPlan,
    optimization: WorkflowOptimization,
  ): Promise<{
    results: FileGenerationResult[];
    tokensUsed: number;
    filesGenerated: number;
  }> {
    const results: FileGenerationResult[] = [];
    let totalTokensUsed = 0;
    const generatedFiles: Map<string, string> = new Map(); // path -> content
    const concurrency = parseInt(
      process.env.FILE_GEN_CONCURRENCY || '3',
      10,
    );

    // Format interface contract for inclusion in prompts
    const contractSpec = plan.interfaceContract
      ? this.formatContractForPrompt(plan.interfaceContract)
      : null;

    for (const batch of plan.batches) {
      this.logger.log(
        `Processing batch ${batch.batchNumber}/${plan.batches.length}`,
      );

      this.notifications.emitToProject(
        context.projectId,
        'workflow:batch_progress',
        {
          workflowId: context.workflowId,
          batchNumber: batch.batchNumber,
          totalBatches: plan.batches.length,
          filesInBatch: batch.files.length,
        },
      );

      // Partition files into dependency layers
      const layers = this.partitionByDependencies(batch.files, generatedFiles);

      for (const layer of layers) {
        // Wait for rate limit before each layer
        await this.waitForRateLimit('claude-sonnet-4-20250514');

        // Process layer with bounded concurrency
        const layerResults = await this.processLayerWithConcurrency(
          layer,
          context,
          generatedFiles,
          optimization,
          plan.files.length,
          results.length,
          concurrency,
          contractSpec,
        );

        for (const result of layerResults) {
          results.push(result);
          totalTokensUsed += result.tokensUsed;

          if (result.success) {
            generatedFiles.set(result.path, result.content);
          }

          this.trackTokenUsage('claude-sonnet-4-20250514', result.tokensUsed);

          this.notifications.emitToProject(
            context.projectId,
            'workflow:file_generated',
            {
              workflowId: context.workflowId,
              path: result.path,
              success: result.success,
              tokensUsed: result.tokensUsed,
              filesCompleted: results.length,
              totalFiles: plan.files.length,
            },
          );
        }
      }
    }

    return {
      results,
      tokensUsed: totalTokensUsed,
      filesGenerated: results.filter((r) => r.success).length,
    };
  }

  /**
   * Partitions files into dependency layers.
   * Files whose dependencies are all already generated can run in parallel.
   */
  private partitionByDependencies(
    files: FileTask[],
    alreadyGenerated: Map<string, string>,
  ): FileTask[][] {
    const layers: FileTask[][] = [];
    const remaining = [...files];
    const resolved = new Set(alreadyGenerated.keys());

    while (remaining.length > 0) {
      const layer: FileTask[] = [];
      const toRemove: number[] = [];

      for (let i = 0; i < remaining.length; i++) {
        const file = remaining[i];
        const depsResolved = file.dependencies.every(
          (dep) => resolved.has(dep),
        );
        if (depsResolved) {
          layer.push(file);
          toRemove.push(i);
        }
      }

      if (layer.length === 0) {
        // Circular dependency or missing deps - push all remaining as one layer
        layers.push(remaining.splice(0));
        break;
      }

      // Remove resolved files and mark as resolved for next layer
      for (let i = toRemove.length - 1; i >= 0; i--) {
        remaining.splice(toRemove[i], 1);
      }
      for (const file of layer) {
        resolved.add(file.path);
      }
      layers.push(layer);
    }

    return layers;
  }

  /**
   * Process a layer of files with bounded concurrency.
   */
  private async processLayerWithConcurrency(
    layer: FileTask[],
    context: WorkflowContext,
    generatedFiles: Map<string, string>,
    optimization: WorkflowOptimization,
    totalFiles: number,
    completedSoFar: number,
    concurrency: number,
    contractSpec?: string | null,
  ): Promise<FileGenerationResult[]> {
    const results: FileGenerationResult[] = [];

    // Process in chunks of `concurrency`
    for (let i = 0; i < layer.length; i += concurrency) {
      const chunk = layer.slice(i, i + concurrency);

      const chunkResults = await Promise.allSettled(
        chunk.map((file) =>
          this.generateFile(context, file, generatedFiles, optimization, contractSpec),
        ),
      );

      for (let j = 0; j < chunkResults.length; j++) {
        const settled = chunkResults[j];
        if (settled.status === 'fulfilled') {
          results.push(settled.value);
        } else {
          const file = chunk[j];
          this.logger.error(
            `Failed to generate ${file.path}: ${settled.reason}`,
          );
          results.push({
            path: file.path,
            content: '',
            tokensUsed: 0,
            success: false,
            error: String(settled.reason),
          });
        }
      }
    }

    return results;
  }

  /**
   * Generates a single file with focused, sequential context.
   * Each file gets a specific prompt based on its type and role,
   * with full context from previously generated files.
   *
   * IMPROVED: Now includes retry logic for truncated/incomplete outputs
   */
  private async generateFile(
    context: WorkflowContext,
    file: FileTask,
    generatedFiles: Map<string, string>,
    optimization: WorkflowOptimization,
    contractSpec?: string | null,
  ): Promise<FileGenerationResult> {
    const ext = file.path.split('.').pop()?.toLowerCase() || '';
    let retryCount = 0;
    let lastError: string | undefined;
    let bestContent = '';
    let totalTokensUsed = 0;

    // Base max tokens - start conservative, increase on retry
    let currentMaxTokens = Math.min(optimization.maxOutputTokensPerAgent, 6000);

    while (retryCount <= RETRY_CONFIG.maxRetries) {
      try {
        // Build a focused, specific prompt based on file type
        const prompt = this.buildFocusedPrompt(
          context,
          file,
          generatedFiles,
          ext,
          contractSpec,
        );

        // Add retry context if this is a retry attempt
        let retryObjective = prompt.objective;
        if (retryCount > 0) {
          retryObjective = this.buildRetryPrompt(
            prompt.objective,
            bestContent,
            lastError,
          );
          this.logger.log(
            `Retry ${retryCount}/${RETRY_CONFIG.maxRetries} for ${file.path}`,
          );
        } else {
          this.logger.log(
            `Generating ${file.path} with focused ${ext.toUpperCase()} prompt`,
          );
        }

        const result = await this.agentExecutor.executeAgentByName(
          'Implementer',
          retryObjective,
          prompt.context,
          {
            workflowId: context.workflowId,
            phase: 'execution',
            file: file.path,
            maxTokens: String(currentMaxTokens),
            retryAttempt: String(retryCount),
          },
        );

        totalTokensUsed += result.llmResult.usage.totalTokens;

        // Extract code from response
        const content = this.extractCodeFromResponse(result.output, file.path);

        // Validate the output
        const validation = this.validateGeneratedContent(
          content,
          file.path,
          ext,
        );

        if (validation.isValid) {
          // Success! Return the valid content
          return {
            path: file.path,
            content,
            tokensUsed: totalTokensUsed,
            success: true,
            retryCount,
            truncationDetected: false,
            validationPassed: true,
          };
        }

        // Content is invalid - prepare for retry
        bestContent =
          content.length > bestContent.length ? content : bestContent;
        lastError = validation.reason;

        // If truncation detected, increase token limit for next attempt
        if (validation.isTruncated) {
          currentMaxTokens += RETRY_CONFIG.truncationRetryTokenIncrease;
          this.logger.warn(
            `Truncation detected in ${file.path}, increasing max tokens to ${currentMaxTokens}`,
          );
        }

        // Emit retry event
        this.notifications.emitToProject(
          context.projectId,
          'workflow:file_retry',
          {
            workflowId: context.workflowId,
            path: file.path,
            retryCount,
            reason: validation.reason,
            isTruncated: validation.isTruncated,
          },
        );

        retryCount++;

        // Wait before retry
        if (retryCount <= RETRY_CONFIG.maxRetries) {
          await new Promise((resolve) =>
            setTimeout(resolve, RETRY_CONFIG.retryDelayMs),
          );
        }
      } catch (error) {
        lastError = String(error);
        this.logger.error(
          `Error generating ${file.path} (attempt ${retryCount}): ${error}`,
        );
        retryCount++;

        if (retryCount <= RETRY_CONFIG.maxRetries) {
          await new Promise((resolve) =>
            setTimeout(resolve, RETRY_CONFIG.retryDelayMs),
          );
        }
      }
    }

    // All retries exhausted - return best content we have (even if incomplete)
    this.logger.warn(
      `All ${RETRY_CONFIG.maxRetries} retries exhausted for ${file.path}, using best available content`,
    );

    return {
      path: file.path,
      content: bestContent,
      tokensUsed: totalTokensUsed,
      success: bestContent.length > 0,
      error: lastError,
      retryCount,
      truncationDetected: this.detectTruncation(bestContent),
      validationPassed: false,
    };
  }

  /**
   * Validates generated content for completeness and correctness
   */
  private validateGeneratedContent(
    content: string,
    path: string,
    ext: string,
  ): { isValid: boolean; reason?: string; isTruncated?: boolean } {
    // Check for empty content
    if (!content || content.trim().length === 0) {
      return { isValid: false, reason: 'Empty content generated' };
    }

    // Check minimum viable content length based on file type
    const minLengths: Record<string, number> = {
      html: 50,
      css: 30,
      js: 30,
      ts: 30,
      tsx: 50,
      jsx: 50,
      json: 10,
    };
    const minLength = minLengths[ext] || 20;
    if (content.trim().length < minLength) {
      return {
        isValid: false,
        reason: `Content too short (${content.length} chars, min ${minLength})`,
      };
    }

    // Check for truncation
    if (this.detectTruncation(content)) {
      return {
        isValid: false,
        reason: 'Output appears truncated',
        isTruncated: true,
      };
    }

    // Check for incomplete code markers
    for (const pattern of INCOMPLETE_PATTERNS) {
      if (pattern.test(content)) {
        return {
          isValid: false,
          reason: `Incomplete code detected: ${pattern.source}`,
        };
      }
    }

    // Validate syntax for specific file types
    const syntaxValidation = this.validateSyntax(content, ext);
    if (!syntaxValidation.isValid) {
      return syntaxValidation;
    }

    return { isValid: true };
  }

  /**
   * Detects if content appears to be truncated
   */
  private detectTruncation(content: string): boolean {
    const trimmed = content.trim();

    // Check truncation patterns
    for (const pattern of TRUNCATION_PATTERNS) {
      if (pattern.test(trimmed)) {
        return true;
      }
    }

    // Check for unbalanced brackets/braces
    const openBraces = (content.match(/{/g) || []).length;
    const closeBraces = (content.match(/}/g) || []).length;
    if (openBraces > closeBraces) {
      return true;
    }

    const openBrackets = (content.match(/\[/g) || []).length;
    const closeBrackets = (content.match(/\]/g) || []).length;
    if (openBrackets > closeBrackets) {
      return true;
    }

    const openParens = (content.match(/\(/g) || []).length;
    const closeParens = (content.match(/\)/g) || []).length;
    if (openParens > closeParens) {
      return true;
    }

    return false;
  }

  /**
   * Validates basic syntax for different file types
   */
  private validateSyntax(
    content: string,
    ext: string,
  ): { isValid: boolean; reason?: string } {
    try {
      switch (ext) {
        case 'json':
          JSON.parse(content);
          break;

        case 'html':
          // Check for basic HTML structure
          if (!content.includes('<') || !content.includes('>')) {
            return { isValid: false, reason: 'HTML missing tags' };
          }
          break;

        case 'css':
          // Check for balanced braces
          const cssOpen = (content.match(/{/g) || []).length;
          const cssClose = (content.match(/}/g) || []).length;
          if (cssOpen !== cssClose) {
            return {
              isValid: false,
              reason: `CSS unbalanced braces: ${cssOpen} open, ${cssClose} close`,
            };
          }
          break;

        case 'js':
        case 'ts':
        case 'jsx':
        case 'tsx':
          // Check for balanced brackets/braces/parens
          const jsOpen = (content.match(/{/g) || []).length;
          const jsClose = (content.match(/}/g) || []).length;
          if (jsOpen !== jsClose) {
            return {
              isValid: false,
              reason: `JS/TS unbalanced braces: ${jsOpen} open, ${jsClose} close`,
            };
          }
          break;
      }

      return { isValid: true };
    } catch (error) {
      return { isValid: false, reason: `Syntax error: ${error}` };
    }
  }

  /**
   * Builds a retry prompt that includes context about what went wrong
   */
  private buildRetryPrompt(
    originalObjective: string,
    previousContent: string,
    error?: string,
  ): string {
    let retryPrompt = originalObjective;

    retryPrompt += '\n\n---\n\n';
    retryPrompt +=
      '⚠️ IMPORTANT: Your previous attempt was incomplete or had issues.\n\n';

    if (error) {
      retryPrompt += `Issue detected: ${error}\n\n`;
    }

    if (previousContent && previousContent.length > 100) {
      // Show what was generated so far (truncated to avoid context overflow)
      const truncatedContent =
        previousContent.length > 1500
          ? previousContent.substring(0, 1500) + '\n... [truncated]'
          : previousContent;

      retryPrompt += 'Here is what you generated so far:\n';
      retryPrompt += '```\n' + truncatedContent + '\n```\n\n';
      retryPrompt +=
        'Please provide the COMPLETE file content. Do NOT use ellipsis (...) or TODO markers.\n';
      retryPrompt +=
        'Include ALL the code needed - do not skip or abbreviate any sections.\n';
      retryPrompt +=
        'Output ONLY the file content (no commentary, no markdown, no code fences).\n';
    } else {
      retryPrompt +=
        'Please provide COMPLETE, working code. Do not use placeholders or ellipsis.\n';
      retryPrompt +=
        'Output ONLY the file content (no commentary, no markdown, no code fences).\n';
    }

    return retryPrompt;
  }

  /**
   * Builds a focused prompt specific to the file type.
   * This is the key to sequential generation - each file type gets
   * a prompt that references what was already created.
   * Includes the interface contract when available for cross-file consistency.
   */
  private buildFocusedPrompt(
    context: WorkflowContext,
    file: FileTask,
    generatedFiles: Map<string, string>,
    ext: string,
    contractSpec?: string | null,
  ): { objective: string; context: string } {
    const projectIntent = context.intent;

    // Include user instructions if provided
    let userInstructionsSection = '';
    if (context.userInstructions && context.userInstructions.length > 0) {
      userInstructionsSection =
        '\n\nUSER FEEDBACK/INSTRUCTIONS (incorporate these into your implementation):\n';
      for (const instruction of context.userInstructions) {
        userInstructionsSection += `- ${instruction}\n`;
      }
    }

    // Contract section - included in all file prompts when available
    const contractSection = contractSpec
      ? `\n\n${contractSpec}\n\nCRITICAL: You MUST use the EXACT element IDs, class names, and event handlers specified in the interface contract above. Do NOT invent your own IDs or class names.`
      : '';

    // For HTML files - this is typically the first file
    if (ext === 'html') {
      return {
        objective: `You are building: ${projectIntent}

Your task: Write the complete HTML file for ${file.path}
${contractSection}

REQUIREMENTS:
1. Create a complete, valid HTML5 document with proper <!DOCTYPE html>, <html>, <head>, and <body> tags
2. Include proper semantic HTML structure
3. Link to external CSS file: <link rel="stylesheet" href="styles.css">
4. Link to external JS file before </body>: <script src="script.js"></script>
5. Use the EXACT IDs and classes specified in the interface contract above - do NOT use generic or different names
6. Include ALL elements needed for the full functionality - every button, input, display, and container
7. Ensure every tag is properly closed (no unclosed <div>, <span>, etc.)
8. Add meaningful placeholder text and labels for user-facing elements
9. Do NOT add external libraries or assets unless explicitly required by the project intent
${userInstructionsSection}
OUTPUT: Only the HTML code, nothing else. Start with <!DOCTYPE html>`,
        context: `Project: ${projectIntent}\n\nGenerate the complete HTML structure following the interface contract precisely.${contractSection}${userInstructionsSection}`,
      };
    }

    // For CSS files - reference the HTML that was already created
    if (ext === 'css') {
      const htmlFile = this.findGeneratedFile(generatedFiles, ['.html']);
      const htmlContent = htmlFile ? generatedFiles.get(htmlFile) : null;

      let cssContext = `Project: ${projectIntent}\n\n`;
      if (htmlContent) {
        cssContext += `Here is the ACTUAL HTML that needs styling:\n\n\`\`\`html\n${htmlContent}\n\`\`\`\n\n`;
        cssContext += `You MUST style the exact IDs and classes that exist in this HTML. Do NOT target elements that don't exist.`;
      }
      if (contractSpec) {
        cssContext += `\n\n${contractSpec}`;
      }

      return {
        objective: `You are building: ${projectIntent}

Your task: Write the complete CSS stylesheet for ${file.path}

${htmlContent ? 'The HTML has been created. Write CSS that styles EXACTLY the elements in that HTML.' : 'Write CSS for this project.'}
${contractSection}

REQUIREMENTS:
1. Style ONLY elements that actually exist in the HTML (use the exact IDs and classes from the HTML above)
2. Use the CSS variables specified in the interface contract
3. Create modern, clean styles with proper spacing, colors, and typography
4. Include responsive design with at least one media query for mobile
5. Add hover states and transitions for interactive elements (buttons, links)
6. Ensure the layout matches the structure described in the interface contract
7. Do NOT create styles for elements that don't exist in the HTML
8. Avoid external assets unless explicitly required (no new fonts/images)
${userInstructionsSection}
OUTPUT: Only the CSS code, nothing else. Start with :root { variables } then your CSS rules.`,
        context: cssContext + userInstructionsSection,
      };
    }

    // For JavaScript files - reference both HTML and CSS
    if (ext === 'js') {
      const htmlFile = this.findGeneratedFile(generatedFiles, ['.html']);
      const cssFile = this.findGeneratedFile(generatedFiles, ['.css']);
      const htmlContent = htmlFile ? generatedFiles.get(htmlFile) : null;
      const cssContent = cssFile ? generatedFiles.get(cssFile) : null;

      let jsContext = `Project: ${projectIntent}\n\n`;
      if (htmlContent) {
        jsContext += `Here is the ACTUAL HTML (use these exact IDs for document.getElementById):\n\n\`\`\`html\n${htmlContent}\n\`\`\`\n\n`;
      }
      if (cssContent) {
        jsContext += `Here is the CSS (for reference):\n\n\`\`\`css\n${cssContent}\n\`\`\`\n\n`;
      }
      if (contractSpec) {
        jsContext += `\n\n${contractSpec}`;
      }
      jsContext += `\nWrite JavaScript that implements ALL the interactions listed in the interface contract.`;

      return {
        objective: `You are building: ${projectIntent}

Your task: Write the complete JavaScript for ${file.path}

${htmlContent ? 'The HTML and CSS are done. Write JavaScript to make it fully functional.' : 'Write JavaScript for this project.'}
${contractSection}

REQUIREMENTS:
1. Use document.getElementById() with the EXACT IDs from the HTML above - verify each ID exists in the HTML
2. Implement ALL interactions listed in the interface contract (every click, input, submit handler)
3. Implement ALL data flow described in the interface contract
4. Use modern JavaScript (ES6+, const/let, arrow functions)
5. Add ALL event listeners at DOMContentLoaded
6. Implement complete business logic - no placeholder functions
7. Handle edge cases (division by zero, empty inputs, invalid data)
8. Do NOT use querySelector with IDs that don't exist in the HTML
9. Do NOT introduce external dependencies unless explicitly required by the intent
${userInstructionsSection}
OUTPUT: Only the JavaScript code, nothing else. Start with document.addEventListener('DOMContentLoaded', ...) or your JavaScript code.`,
        context: jsContext + userInstructionsSection,
      };
    }

    // For TypeScript/React files
    if (ext === 'tsx' || ext === 'ts') {
      const typeFiles = Array.from(generatedFiles.entries()).filter(
        ([p]) => p.includes('.types.') || p.endsWith('types.ts'),
      );

      // Include previously generated files for import context
      const otherFiles = Array.from(generatedFiles.entries()).filter(
        ([p]) => !p.includes('.types.') && !p.endsWith('types.ts'),
      );

      let tsContext = `Project: ${projectIntent}\n\n`;
      if (typeFiles.length > 0) {
        tsContext += 'Type definitions already created:\n\n';
        for (const [path, content] of typeFiles) {
          tsContext += `\`\`\`typescript\n// ${path}\n${content}\n\`\`\`\n\n`;
        }
      }
      if (otherFiles.length > 0) {
        tsContext += 'Other files already created (for import reference):\n\n';
        for (const [path, content] of otherFiles) {
          // Show just the exports/interface, not full content
          const exportLines = content.split('\n').filter((line) =>
            line.includes('export ') || line.startsWith('import '),
          ).join('\n');
          tsContext += `\`\`\`typescript\n// ${path}\n${exportLines || content.substring(0, 500)}\n\`\`\`\n\n`;
        }
      }
      if (contractSpec) {
        tsContext += `\n\n${contractSpec}`;
      }

      return {
        objective: `You are building: ${projectIntent}

Your task: Write the complete implementation for ${file.path}
${contractSection}

REQUIREMENTS:
1. Use TypeScript with proper types
2. Import from other files using the EXACT export names from the interface contract
3. Export the EXACT function/class names specified in the contract for this file
4. Include all necessary imports - verify import names match what the source file actually exports
5. Write clean, complete, working code - no placeholders or TODO markers
6. Make it production-ready with proper error handling
7. Do NOT add new dependencies unless explicitly required by the intent
${userInstructionsSection}
OUTPUT: Only the TypeScript code, nothing else.`,
        context: tsContext + userInstructionsSection,
      };
    }

    // For Python files
    if (ext === 'py') {
      const otherPyFiles = Array.from(generatedFiles.entries()).filter(
        ([p]) => p.endsWith('.py'),
      );

      let pyContext = `Project: ${projectIntent}\n\n`;
      if (otherPyFiles.length > 0) {
        pyContext += 'Other Python files already created:\n\n';
        for (const [path, content] of otherPyFiles) {
          const defLines = content.split('\n').filter((line) =>
            line.startsWith('def ') || line.startsWith('class ') ||
            line.startsWith('import ') || line.startsWith('from '),
          ).join('\n');
          pyContext += `\`\`\`python\n# ${path}\n${defLines || content.substring(0, 500)}\n\`\`\`\n\n`;
        }
      }
      if (contractSpec) {
        pyContext += `\n\n${contractSpec}`;
      }

      return {
        objective: `You are building: ${projectIntent}

Your task: Write the complete Python implementation for ${file.path}
${contractSection}

REQUIREMENTS:
1. Use the EXACT function and class names specified in the interface contract for this file
2. Import from other files using the EXACT names they export (as specified in the contract)
3. Include proper type hints for function parameters and return values
4. Write complete, working code - no placeholders, no pass statements, no TODO markers
5. Handle errors appropriately (try/except where needed)
6. Follow PEP 8 style conventions
7. Do NOT add new dependencies unless explicitly required by the intent
${userInstructionsSection}
OUTPUT: Only the Python code, nothing else.`,
        context: pyContext + userInstructionsSection,
      };
    }

    // Default prompt for other file types (JSON, YAML, markdown, etc.)
    return {
      objective: `You are building: ${projectIntent}

Your task: Write the complete content for ${file.path}

File description: ${file.description}
${contractSection}

REQUIREMENTS:
1. Generate only the content for this specific file
2. If this file is referenced by other files, use the EXACT names from the interface contract
3. Make it complete and production-ready
4. Follow best practices for this file type
5. Do NOT add external dependencies unless explicitly required by the intent
${userInstructionsSection}
OUTPUT: Only the file content, nothing else.`,
      context:
        this.buildDefaultContext(context, file, generatedFiles) +
        (contractSpec ? `\n\n${contractSpec}` : '') +
        userInstructionsSection,
    };
  }

  /**
   * Finds a generated file by extension
   */
  private findGeneratedFile(
    generatedFiles: Map<string, string>,
    extensions: string[],
  ): string | null {
    for (const ext of extensions) {
      for (const path of generatedFiles.keys()) {
        if (path.endsWith(ext)) {
          return path;
        }
      }
    }
    return null;
  }

  /**
   * Builds default context from generated files with smart context management
   * to avoid overwhelming the model with too much context
   */
  private buildDefaultContext(
    context: WorkflowContext,
    file: FileTask,
    generatedFiles: Map<string, string>,
  ): string {
    const parts: string[] = [`Project: ${context.intent}`];

    if (generatedFiles.size === 0) {
      return parts.join('\n');
    }

    // Calculate total context size and prioritize relevant files
    const MAX_CONTEXT_CHARS = 8000; // Leave room for the prompt
    let currentContextSize = 0;

    // Prioritize files that this file depends on
    const relevantFiles = this.getRelevantFilesForContext(file, generatedFiles);

    parts.push('\nAlready generated files (relevant context):');

    for (const [path, content] of relevantFiles) {
      const contentToAdd =
        content.length < 2000
          ? `\n--- ${path} ---\n${content}`
          : `\n--- ${path} (summarized) ---\n${this.summarizeFileContent(content, path)}`;

      if (currentContextSize + contentToAdd.length > MAX_CONTEXT_CHARS) {
        parts.push(
          `\n[${generatedFiles.size - relevantFiles.size} additional files omitted for brevity]`,
        );
        break;
      }

      parts.push(contentToAdd);
      currentContextSize += contentToAdd.length;
    }

    return parts.join('\n');
  }

  /**
   * Gets files relevant to the current file being generated,
   * prioritized by dependencies and file type relationships
   */
  private getRelevantFilesForContext(
    file: FileTask,
    generatedFiles: Map<string, string>,
  ): Map<string, string> {
    const relevant = new Map<string, string>();
    const ext = file.path.split('.').pop()?.toLowerCase() || '';

    // First, add direct dependencies
    for (const dep of file.dependencies) {
      if (generatedFiles.has(dep)) {
        relevant.set(dep, generatedFiles.get(dep)!);
      }
    }

    // Add related files based on file type
    for (const [path, content] of generatedFiles) {
      if (relevant.has(path)) continue;

      const pathExt = path.split('.').pop()?.toLowerCase() || '';

      // CSS files need HTML context
      if (ext === 'css' && pathExt === 'html') {
        relevant.set(path, content);
      }
      // JS files need HTML and CSS context
      else if (ext === 'js' && (pathExt === 'html' || pathExt === 'css')) {
        relevant.set(path, content);
      }
      // TypeScript files may need types
      else if ((ext === 'ts' || ext === 'tsx') && path.includes('types')) {
        relevant.set(path, content);
      }
      // Components may need other components in same directory
      else if (
        file.path.includes('/components/') &&
        path.includes('/components/')
      ) {
        relevant.set(path, content);
      }
    }

    return relevant;
  }

  /**
   * Summarizes file content to reduce context size while preserving key information
   */
  private summarizeFileContent(content: string, path: string): string {
    const ext = path.split('.').pop()?.toLowerCase() || '';
    const lines = content.split('\n');
    const summaryLines: string[] = [];

    switch (ext) {
      case 'html':
        // Keep structure, remove verbose content
        for (const line of lines) {
          if (line.includes('<') && line.includes('>')) {
            // Keep tag lines but truncate long text content
            const simplified = line.replace(/>([^<]{50,})</g, '>...<');
            summaryLines.push(simplified);
          }
        }
        break;

      case 'css':
        // Keep selectors, simplify properties
        let inRule = false;
        for (const line of lines) {
          if (line.includes('{')) {
            summaryLines.push(line);
            inRule = true;
          } else if (line.includes('}')) {
            summaryLines.push(line);
            inRule = false;
          } else if (!inRule || summaryLines.length < 30) {
            summaryLines.push(line);
          }
        }
        break;

      case 'js':
      case 'ts':
      case 'tsx':
      case 'jsx':
        // Keep function signatures, imports, class definitions
        for (const line of lines) {
          const trimmed = line.trim();
          if (
            trimmed.startsWith('import ') ||
            trimmed.startsWith('export ') ||
            trimmed.startsWith('function ') ||
            trimmed.startsWith('const ') ||
            trimmed.startsWith('class ') ||
            trimmed.includes('interface ') ||
            trimmed.includes('type ')
          ) {
            summaryLines.push(line);
          }
        }
        break;

      default:
        // For other files, take first 30 lines
        return lines.slice(0, 30).join('\n') + '\n... [truncated]';
    }

    if (summaryLines.length === 0) {
      return lines.slice(0, 20).join('\n') + '\n... [truncated]';
    }

    return (
      summaryLines.slice(0, 50).join('\n') +
      (summaryLines.length > 50 ? '\n... [truncated]' : '')
    );
  }

  /**
   * Parses a plan to extract file tasks
   */
  private parseFilesFromPlan(planSummary: string, intent: string): FileTask[] {
    const foundPaths = new Set<string>();

    // Look for file patterns in the plan - multiple patterns for different formats
    const filePatterns = [
      // Explicit file mentions with action verbs
      /(?:create|generate|implement|add|build)\s+(?:file\s+)?[`"']?([a-zA-Z0-9_\-./]+\.[a-zA-Z]+)[`"']?/gi,
      // Backtick quoted files: `index.html`, `styles.css`
      /`([a-zA-Z0-9_\-./]+\.[a-zA-Z]{2,4})`/g,
      // Path patterns with directories
      /(?:src|app|lib|components|pages|api|modules)\/[a-zA-Z0-9_\-./]+\.[a-zA-Z]+/gi,
      // Common file names anywhere in text
      /\b(index\.html|styles?\.css|script\.js|main\.js|app\.js|style\.css)\b/gi,
      // Files mentioned with colon (like "Files: index.html, styles.css")
      /(?:files?|deliverables?|outputs?):\s*([a-zA-Z0-9_\-./]+\.[a-zA-Z]+(?:,?\s*[a-zA-Z0-9_\-./]+\.[a-zA-Z]+)*)/gi,
      // Numbered list items with files: "1. index.html"
      /^\s*\d+\.\s*([a-zA-Z0-9_\-./]+\.[a-zA-Z]{2,4})\b/gim,
      // Bullet points with files: "- index.html"
      /^\s*[-*]\s*([a-zA-Z0-9_\-./]+\.[a-zA-Z]{2,4})\b/gim,
    ];

    for (const pattern of filePatterns) {
      const matches = planSummary.matchAll(pattern);
      for (const match of matches) {
        // Handle comma-separated files in pattern 5
        const matchText = match[1] || match[0];
        const filePaths = matchText
          .split(/,\s*/)
          .filter((p) => p.includes('.'));

        for (const path of filePaths) {
          const cleanPath = path.trim().replace(/^[`"']|[`"']$/g, '');
          if (
            cleanPath &&
            cleanPath.includes('.') &&
            !foundPaths.has(cleanPath)
          ) {
            foundPaths.add(cleanPath);
          }
        }
      }
    }

    // For simple HTML/CSS/JS projects, ensure we have the complete set
    // If we found index.html but not styles.css/script.js, add them
    const intentLower = intent.toLowerCase();
    const isSimpleWeb =
      foundPaths.has('index.html') ||
      intentLower.includes('website') ||
      intentLower.includes('calculator') ||
      intentLower.includes('landing') ||
      intentLower.includes('page');

    if (isSimpleWeb) {
      // Ensure we have the standard HTML/CSS/JS trio
      if (foundPaths.has('index.html') || planSummary.includes('html')) {
        foundPaths.add('index.html');
      }
      if (
        foundPaths.size > 0 &&
        !foundPaths.has('styles.css') &&
        !foundPaths.has('style.css')
      ) {
        // Check if CSS is mentioned anywhere in the plan
        if (
          planSummary.toLowerCase().includes('css') ||
          planSummary.toLowerCase().includes('styl') ||
          planSummary.toLowerCase().includes('design') ||
          planSummary.toLowerCase().includes('colorful')
        ) {
          foundPaths.add('styles.css');
        }
      }
      if (
        foundPaths.size > 0 &&
        !foundPaths.has('script.js') &&
        !foundPaths.has('main.js') &&
        !foundPaths.has('app.js')
      ) {
        // Check if JS is mentioned or functionality is needed
        if (
          planSummary.toLowerCase().includes('javascript') ||
          planSummary.toLowerCase().includes('script') ||
          planSummary.toLowerCase().includes('function') ||
          planSummary.toLowerCase().includes('interactiv') ||
          planSummary.toLowerCase().includes('calculat') ||
          planSummary.toLowerCase().includes('click') ||
          planSummary.toLowerCase().includes('button')
        ) {
          foundPaths.add('script.js');
        }
      }
    }

    // Convert to FileTask array
    const files: FileTask[] = [];
    for (const path of foundPaths) {
      files.push(this.createFileTask(path, planSummary));
    }

    // If no files found at all, create default structure based on intent
    if (files.length === 0) {
      return this.createDefaultFileStructure(intent);
    }

    // Sort files to ensure consistent generation order
    return files.sort((a, b) => a.priority - b.priority);
  }

  /**
   * Creates a file task from a path
   */
  private createFileTask(path: string, planContext: string): FileTask {
    const ext = this.getFileExtension(path);
    const isTest =
      path.includes('.test.') ||
      path.includes('.spec.') ||
      path.includes('__tests__');
    const isConfig = ['json', 'yaml', 'yml', 'toml', 'env'].includes(ext);
    const isDoc = ['md', 'txt', 'rst'].includes(ext);

    return {
      path,
      description: this.extractFileDescription(path, planContext),
      dependencies: this.inferDependencies(path),
      type: isTest
        ? 'test'
        : isConfig
          ? 'config'
          : isDoc
            ? 'documentation'
            : 'code',
      priority: this.calculatePriority(path),
      estimatedTokens: this.estimateTokens(path),
    };
  }

  /**
   * Creates a default file structure for common project types
   */
  private createDefaultFileStructure(intent: string): FileTask[] {
    const intentLower = intent.toLowerCase();

    // Detect project type
    if (
      intentLower.includes('react') ||
      intentLower.includes('frontend') ||
      intentLower.includes('ui')
    ) {
      return this.createReactStructure();
    }
    if (
      intentLower.includes('api') ||
      intentLower.includes('backend') ||
      intentLower.includes('server')
    ) {
      return this.createApiStructure();
    }
    if (intentLower.includes('calculator')) {
      return this.createSimpleAppStructure('calculator');
    }

    // Default: simple HTML/CSS/JS
    return this.createSimpleWebStructure();
  }

  private createReactStructure(): FileTask[] {
    return [
      {
        path: 'src/types/index.ts',
        description: 'Type definitions',
        dependencies: [],
        type: 'code',
        priority: 1,
        estimatedTokens: 800,
      },
      {
        path: 'src/components/App.tsx',
        description: 'Main App component',
        dependencies: ['src/types/index.ts'],
        type: 'code',
        priority: 2,
        estimatedTokens: 1500,
      },
      {
        path: 'src/index.tsx',
        description: 'Entry point',
        dependencies: ['src/components/App.tsx'],
        type: 'code',
        priority: 3,
        estimatedTokens: 500,
      },
      {
        path: 'src/styles/main.css',
        description: 'Main styles',
        dependencies: [],
        type: 'code',
        priority: 4,
        estimatedTokens: 800,
      },
    ];
  }

  private createApiStructure(): FileTask[] {
    return [
      {
        path: 'src/types.ts',
        description: 'Type definitions',
        dependencies: [],
        type: 'code',
        priority: 1,
        estimatedTokens: 800,
      },
      {
        path: 'src/routes/index.ts',
        description: 'API routes',
        dependencies: ['src/types.ts'],
        type: 'code',
        priority: 2,
        estimatedTokens: 1500,
      },
      {
        path: 'src/index.ts',
        description: 'Server entry point',
        dependencies: ['src/routes/index.ts'],
        type: 'code',
        priority: 3,
        estimatedTokens: 800,
      },
    ];
  }

  private createSimpleAppStructure(name: string): FileTask[] {
    return [
      {
        path: 'index.html',
        description: `${name} HTML structure`,
        dependencies: [],
        type: 'code',
        priority: 1,
        estimatedTokens: 500,
      },
      {
        path: 'styles.css',
        description: `${name} styling`,
        dependencies: [],
        type: 'code',
        priority: 2,
        estimatedTokens: 600,
      },
      {
        path: 'script.js',
        description: `${name} logic`,
        dependencies: [],
        type: 'code',
        priority: 3,
        estimatedTokens: 1000,
      },
    ];
  }

  private createSimpleWebStructure(): FileTask[] {
    return [
      {
        path: 'index.html',
        description: 'Main HTML page',
        dependencies: [],
        type: 'code',
        priority: 1,
        estimatedTokens: 600,
      },
      {
        path: 'styles.css',
        description: 'CSS styles',
        dependencies: [],
        type: 'code',
        priority: 2,
        estimatedTokens: 500,
      },
      {
        path: 'main.js',
        description: 'JavaScript functionality',
        dependencies: [],
        type: 'code',
        priority: 3,
        estimatedTokens: 800,
      },
    ];
  }

  /**
   * Topologically sorts files by dependencies
   */
  private topologicalSort(files: FileTask[]): FileTask[] {
    const sorted: FileTask[] = [];
    const visited = new Set<string>();
    const fileMap = new Map(files.map((f) => [f.path, f]));

    const visit = (file: FileTask) => {
      if (visited.has(file.path)) return;
      visited.add(file.path);

      for (const dep of file.dependencies) {
        const depFile = fileMap.get(dep);
        if (depFile) visit(depFile);
      }

      sorted.push(file);
    };

    // Sort by priority first, then visit
    const byPriority = [...files].sort((a, b) => a.priority - b.priority);
    for (const file of byPriority) {
      visit(file);
    }

    return sorted;
  }

  /**
   * Creates batches of files that can be processed together
   */
  private createBatches(
    files: FileTask[],
    maxTokensPerBatch: number,
  ): FileBatch[] {
    const batches: FileBatch[] = [];
    let currentBatch: FileTask[] = [];
    let currentTokens = 0;

    for (const file of files) {
      // If adding this file would exceed limit, start new batch
      if (
        currentTokens + file.estimatedTokens > maxTokensPerBatch &&
        currentBatch.length > 0
      ) {
        batches.push({
          files: currentBatch,
          totalEstimatedTokens: currentTokens,
          batchNumber: batches.length + 1,
        });
        currentBatch = [];
        currentTokens = 0;
      }

      currentBatch.push(file);
      currentTokens += file.estimatedTokens;
    }

    // Don't forget last batch
    if (currentBatch.length > 0) {
      batches.push({
        files: currentBatch,
        totalEstimatedTokens: currentTokens,
        batchNumber: batches.length + 1,
      });
    }

    return batches;
  }

  /**
   * Waits if we're approaching rate limits
   */
  private async waitForRateLimit(model: string): Promise<void> {
    const config =
      RATE_LIMITS[model] || RATE_LIMITS['claude-sonnet-4-20250514'];
    const usage = this.tokenUsageWindow.get(model) || [];

    // Remove entries older than 1 minute
    const oneMinuteAgo = Date.now() - 60000;
    const recentUsage = usage.filter((u) => u.timestamp > oneMinuteAgo);
    this.tokenUsageWindow.set(model, recentUsage);

    // Calculate tokens used in last minute
    const tokensInWindow = recentUsage.reduce((sum, u) => sum + u.tokens, 0);

    // Only wait if approaching rate limit (80% threshold)
    if (tokensInWindow > config.tokensPerMinute * 0.8) {
      const waitTime = Math.max(config.cooldownMs, 5000);
      this.logger.log(
        `Rate limit approaching (${tokensInWindow}/${config.tokensPerMinute}), waiting ${waitTime}ms`,
      );
      await new Promise((resolve) => setTimeout(resolve, waitTime));
    }
  }

  /**
   * Tracks token usage for rate limiting
   */
  private trackTokenUsage(model: string, tokens: number): void {
    const usage = this.tokenUsageWindow.get(model) || [];
    usage.push({ tokens, timestamp: Date.now() });
    this.tokenUsageWindow.set(model, usage);
  }

  /**
   * Extracts code content from LLM response
   */
  private extractCodeFromResponse(response: string, path: string): string {
    // Try to extract from code block
    const codeBlockMatch = response.match(/```(?:\w+)?\n([\s\S]*?)```/);
    if (codeBlockMatch) {
      return codeBlockMatch[1].trim();
    }

    // If no code block, check if response looks like code
    if (
      response.includes('import ') ||
      response.includes('function ') ||
      response.includes('const ') ||
      response.includes('<')
    ) {
      return response.trim();
    }

    return response.trim();
  }

  private getFileExtension(path: string): string {
    const ext = path.split('.').pop() || '';
    const extMap: Record<string, string> = {
      ts: 'typescript',
      tsx: 'tsx',
      js: 'javascript',
      jsx: 'jsx',
      css: 'css',
      html: 'html',
      json: 'json',
    };
    return extMap[ext] || ext;
  }

  private extractFileDescription(path: string, planContext: string): string {
    // Try to find description in plan
    const fileName = path.split('/').pop() || path;
    const regex = new RegExp(
      `${fileName.replace('.', '\\.')}[:\\s]+([^\\n]+)`,
      'i',
    );
    const match = planContext.match(regex);
    if (match) return match[1].trim();

    return `Implementation for ${fileName}`;
  }

  private inferDependencies(path: string): string[] {
    const deps: string[] = [];
    const dir = path.substring(0, path.lastIndexOf('/'));

    // Types files are usually dependencies
    if (!path.includes('.types.') && !path.includes('.interface.')) {
      const typesPath = `${dir}/types.ts`;
      deps.push(typesPath);
    }

    return deps;
  }

  private calculatePriority(path: string): number {
    const ext = path.split('.').pop()?.toLowerCase() || '';

    // Lower number = higher priority
    // For web projects: HTML first (structure), then CSS (styling), then JS (logic)
    if (ext === 'html') return 1;
    if (ext === 'css') return 2;
    if (ext === 'js') return 3;

    // For TypeScript/React projects
    if (
      path.includes('.types.') ||
      path.includes('.interface.') ||
      path.endsWith('types.ts')
    )
      return 1;
    if (path.includes('config')) return 2;
    if (path.includes('utils') || path.includes('helpers')) return 3;

    // Entry points and tests come later
    if (path.includes('index')) return 10;
    if (path.includes('.test.') || path.includes('.spec.')) return 20;

    return 5;
  }

  private estimateTokens(path: string): number {
    const ext = path.split('.').pop();
    const estimates: Record<string, number> = {
      ts: 1500,
      tsx: 2000,
      js: 1200,
      jsx: 1800,
      css: 800,
      html: 600,
      json: 300,
      md: 500,
    };
    return estimates[ext || ''] || 1000;
  }
}
