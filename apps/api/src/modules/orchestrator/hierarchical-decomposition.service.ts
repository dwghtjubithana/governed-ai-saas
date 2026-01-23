import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  TaskStatus,
  TaskType,
  WorkflowPhase,
  WorkflowTask,
} from '@prisma/client';

/**
 * Phase 7.7: Hierarchical Decomposition Service
 *
 * Breaks down complex projects into hierarchical task trees:
 * - Feature-level tasks (top level)
 * - Component-level subtasks
 * - File-level leaf tasks
 *
 * Provides:
 * - Automatic decomposition based on complexity
 * - Dependency tracking between tasks
 * - Status aggregation (parent status derived from children)
 * - Parallel execution support for independent branches
 */

export interface DecompositionConfig {
  maxDepth: number;
  maxTasksPerLevel: number;
  minTokensForSplit: number;
  parallelExecutionEnabled: boolean;
}

export interface TaskNode {
  id?: string;
  title: string;
  description: string;
  type: TaskType;
  estimatedTokens: number;
  dependsOn: string[];
  subtasks: TaskNode[];
  metadata?: Record<string, unknown>;
}

export interface DecompositionResult {
  rootTasks: TaskNode[];
  totalTasks: number;
  maxDepth: number;
  estimatedTotalTokens: number;
  canParallelize: boolean;
  parallelBranches: number;
}

interface PlanSection {
  title: string;
  description: string;
  files: string[];
  dependencies: string[];
}

const DEFAULT_CONFIG: DecompositionConfig = {
  maxDepth: 3,
  maxTasksPerLevel: 10,
  minTokensForSplit: 5000,
  parallelExecutionEnabled: true,
};

@Injectable()
export class HierarchicalDecompositionService {
  private readonly logger = new Logger(HierarchicalDecompositionService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Decompose a planning phase output into hierarchical tasks
   */
  async decomposeFromPlan(
    workflowId: string,
    planContent: string,
    config: Partial<DecompositionConfig> = {},
  ): Promise<DecompositionResult> {
    const fullConfig = { ...DEFAULT_CONFIG, ...config };

    this.logger.log(`Decomposing plan for workflow ${workflowId}`);

    // Parse the plan into sections
    const sections = this.parsePlanSections(planContent);

    if (sections.length === 0) {
      this.logger.warn('No sections found in plan, creating single root task');
      return this.createSingleTaskResult(planContent);
    }

    // Build task hierarchy
    const rootTasks = this.buildTaskHierarchy(sections, fullConfig);

    // Calculate dependencies between root tasks
    this.calculateCrossTaskDependencies(rootTasks, sections);

    // Persist to database
    await this.persistTaskHierarchy(workflowId, rootTasks);

    // Calculate statistics
    const stats = this.calculateStats(rootTasks);

    this.logger.log(
      `Decomposed into ${stats.totalTasks} tasks with max depth ${stats.maxDepth}`,
    );

    return {
      rootTasks,
      ...stats,
    };
  }

  /**
   * Parse plan content into logical sections/features
   */
  private parsePlanSections(planContent: string): PlanSection[] {
    const sections: PlanSection[] = [];

    // Try to parse structured headers (## or ###)
    const headerRegex = /^##\s+(.+?)(?:\n|\r\n)([\s\S]*?)(?=^##\s|\z)/gm;
    let match: RegExpExecArray | null;

    while ((match = headerRegex.exec(planContent)) !== null) {
      const title = match[1].trim();
      const content = match[2].trim();

      // Extract files mentioned in this section
      const files = this.extractFilePaths(content);

      // Extract dependencies (sections this depends on)
      const dependencies = this.extractDependencies(content, title);

      sections.push({
        title,
        description: content,
        files,
        dependencies,
      });
    }

    // If no headers found, try numbered list approach
    if (sections.length === 0) {
      const numberedRegex =
        /^\d+\.\s+(.+?)(?:\n|\r\n)([\s\S]*?)(?=^\d+\.\s|\z)/gm;

      while ((match = numberedRegex.exec(planContent)) !== null) {
        const title = match[1].trim();
        const content = match[2].trim();
        const files = this.extractFilePaths(content);
        const dependencies = this.extractDependencies(content, title);

        sections.push({
          title,
          description: content,
          files,
          dependencies,
        });
      }
    }

    // If still nothing, create sections from file groupings
    if (sections.length === 0) {
      const allFiles = this.extractFilePaths(planContent);
      const groupedFiles = this.groupFilesByDirectory(allFiles);

      for (const [dir, files] of Object.entries(groupedFiles)) {
        sections.push({
          title: `${dir} Implementation`,
          description: `Files in ${dir}: ${files.join(', ')}`,
          files,
          dependencies: [],
        });
      }
    }

    return sections;
  }

  /**
   * Extract file paths from content
   */
  private extractFilePaths(content: string): string[] {
    const filePatterns = [
      // Standard path patterns
      /(?:^|\s|`)((?:src|lib|app|packages|components|utils|services|modules|pages|api)\/[\w\-./]+\.\w+)/gm,
      // Backtick paths
      /`([^`]+\.\w{2,4})`/g,
      // Explicit file mentions
      /(?:file|create|update|modify):\s*([^\s,]+\.\w+)/gi,
    ];

    const files = new Set<string>();

    for (const pattern of filePatterns) {
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(content)) !== null) {
        const filePath = match[1].trim();
        if (this.isValidFilePath(filePath)) {
          files.add(filePath);
        }
      }
    }

    return Array.from(files);
  }

  /**
   * Check if a string looks like a valid file path
   */
  private isValidFilePath(path: string): boolean {
    // Must have extension
    if (!/\.\w{2,4}$/.test(path)) return false;

    // Must not be a URL
    if (/^https?:\/\//.test(path)) return false;

    // Must not be just an extension
    if (/^\.\w+$/.test(path)) return false;

    return true;
  }

  /**
   * Extract dependencies from content
   */
  private extractDependencies(content: string, currentTitle: string): string[] {
    const dependencies: string[] = [];

    // Look for "depends on", "requires", "after" patterns
    const depPatterns = [
      /(?:depends\s+on|requires|after|following)\s+["']?([^"'\n,]+)["']?/gi,
      /(?:must\s+complete|finish)\s+["']?([^"'\n,]+)["']?\s+first/gi,
    ];

    for (const pattern of depPatterns) {
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(content)) !== null) {
        const dep = match[1].trim();
        if (dep !== currentTitle) {
          dependencies.push(dep);
        }
      }
    }

    return dependencies;
  }

  /**
   * Group files by their directory
   */
  private groupFilesByDirectory(files: string[]): Record<string, string[]> {
    const groups: Record<string, string[]> = {};

    for (const file of files) {
      const parts = file.split('/');
      const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : 'root';

      if (!groups[dir]) {
        groups[dir] = [];
      }
      groups[dir].push(file);
    }

    return groups;
  }

  /**
   * Build hierarchical task structure from sections
   */
  private buildTaskHierarchy(
    sections: PlanSection[],
    config: DecompositionConfig,
  ): TaskNode[] {
    return sections.map((section) => {
      const estimatedTokens = this.estimateTokens(section.description);
      const subtasks = this.createSubtasks(section, config, 1);

      return {
        title: section.title,
        description: section.description,
        type: 'feature' as TaskType,
        estimatedTokens,
        dependsOn: section.dependencies,
        subtasks,
        metadata: {
          fileCount: section.files.length,
          files: section.files,
        },
      };
    });
  }

  /**
   * Create subtasks for a section
   */
  private createSubtasks(
    section: PlanSection,
    config: DecompositionConfig,
    currentDepth: number,
  ): TaskNode[] {
    if (currentDepth >= config.maxDepth) {
      return [];
    }

    const subtasks: TaskNode[] = [];

    // Group files by type/purpose
    const fileGroups = this.categorizeFiles(section.files);

    for (const [category, files] of Object.entries(fileGroups)) {
      if (files.length === 0) continue;

      // Create component-level task for this category
      const componentTask: TaskNode = {
        title: `${section.title} - ${category}`,
        description: `Implement ${category} files: ${files.join(', ')}`,
        type: 'component' as TaskType,
        estimatedTokens: this.estimateTokensForFiles(files),
        dependsOn: [],
        subtasks: [],
        metadata: { category, files },
      };

      // If too many files, create file-level subtasks
      if (files.length > 3 && currentDepth + 1 < config.maxDepth) {
        componentTask.subtasks = files.map((file) => ({
          title: `Generate ${file}`,
          description: `Create or update ${file}`,
          type: 'file' as TaskType,
          estimatedTokens: this.estimateTokensForFile(file),
          dependsOn: [],
          subtasks: [],
          metadata: { file },
        }));
      }

      subtasks.push(componentTask);
    }

    // Add validation task if there are test files
    if (fileGroups['Tests']?.length > 0) {
      subtasks.push({
        title: `${section.title} - Validation`,
        description: `Run tests and validate implementation`,
        type: 'validation' as TaskType,
        estimatedTokens: 500,
        dependsOn: subtasks
          .map((t) => t.title)
          .filter((t) => !t.includes('Tests')),
        subtasks: [],
        metadata: { isValidation: true },
      });
    }

    return subtasks.slice(0, config.maxTasksPerLevel);
  }

  /**
   * Categorize files by their purpose
   */
  private categorizeFiles(files: string[]): Record<string, string[]> {
    const categories: Record<string, string[]> = {
      'Core Logic': [],
      Components: [],
      Services: [],
      Types: [],
      Tests: [],
      Config: [],
      Documentation: [],
      Other: [],
    };

    for (const file of files) {
      const lowerFile = file.toLowerCase();

      if (
        lowerFile.includes('.test.') ||
        lowerFile.includes('.spec.') ||
        lowerFile.includes('__tests__')
      ) {
        categories['Tests'].push(file);
      } else if (
        lowerFile.includes('component') ||
        lowerFile.endsWith('.tsx') ||
        lowerFile.endsWith('.vue')
      ) {
        categories['Components'].push(file);
      } else if (
        lowerFile.includes('service') ||
        lowerFile.includes('provider')
      ) {
        categories['Services'].push(file);
      } else if (
        lowerFile.includes('type') ||
        lowerFile.endsWith('.d.ts') ||
        lowerFile.includes('interface')
      ) {
        categories['Types'].push(file);
      } else if (
        lowerFile.includes('config') ||
        lowerFile.endsWith('.json') ||
        lowerFile.endsWith('.yaml')
      ) {
        categories['Config'].push(file);
      } else if (
        lowerFile.endsWith('.md') ||
        lowerFile.includes('readme') ||
        lowerFile.includes('doc')
      ) {
        categories['Documentation'].push(file);
      } else if (lowerFile.endsWith('.ts') || lowerFile.endsWith('.js')) {
        categories['Core Logic'].push(file);
      } else {
        categories['Other'].push(file);
      }
    }

    // Remove empty categories
    return Object.fromEntries(
      Object.entries(categories).filter(([, files]) => files.length > 0),
    );
  }

  /**
   * Calculate dependencies between root tasks based on section dependencies
   */
  private calculateCrossTaskDependencies(
    rootTasks: TaskNode[],
    sections: PlanSection[],
  ): void {
    const titleToTask = new Map<string, TaskNode>();
    for (const task of rootTasks) {
      titleToTask.set(task.title.toLowerCase(), task);
    }

    for (let i = 0; i < rootTasks.length; i++) {
      const section = sections[i];
      const task = rootTasks[i];

      task.dependsOn = section.dependencies
        .map((dep) => {
          // Find matching task (fuzzy match)
          const lowerDep = dep.toLowerCase();
          for (const [title, t] of titleToTask) {
            if (title.includes(lowerDep) || lowerDep.includes(title)) {
              return t.title;
            }
          }
          return null;
        })
        .filter((d): d is string => d !== null);
    }
  }

  /**
   * Persist task hierarchy to database
   */
  private async persistTaskHierarchy(
    workflowId: string,
    rootTasks: TaskNode[],
  ): Promise<void> {
    // Delete existing tasks for this workflow
    await this.prisma.workflowTask.deleteMany({
      where: { workflowId },
    });

    // Create all tasks recursively
    for (const rootTask of rootTasks) {
      await this.createTaskRecursive(workflowId, rootTask, null, 0);
    }
  }

  /**
   * Recursively create tasks in database
   */
  private async createTaskRecursive(
    workflowId: string,
    node: TaskNode,
    parentTaskId: string | null,
    depth: number,
  ): Promise<string> {
    const task = await this.prisma.workflowTask.create({
      data: {
        workflowId,
        parentTaskId,
        phase: 'execution' as WorkflowPhase,
        title: node.title,
        description: node.description,
        type: node.type,
        status: 'pending' as TaskStatus,
        priority: depth * 100, // Lower depth = higher priority
        depth,
        dependsOn: node.dependsOn,
        estimatedTokens: node.estimatedTokens,
        metadata: (node.metadata || {}) as object,
      },
    });

    // Create subtasks
    for (const subtask of node.subtasks) {
      await this.createTaskRecursive(workflowId, subtask, task.id, depth + 1);
    }

    return task.id;
  }

  /**
   * Calculate statistics for task hierarchy
   */
  private calculateStats(rootTasks: TaskNode[]): {
    totalTasks: number;
    maxDepth: number;
    estimatedTotalTokens: number;
    canParallelize: boolean;
    parallelBranches: number;
  } {
    let totalTasks = 0;
    let maxDepth = 0;
    let estimatedTotalTokens = 0;

    const countTasks = (tasks: TaskNode[], depth: number): void => {
      for (const task of tasks) {
        totalTasks++;
        maxDepth = Math.max(maxDepth, depth);
        estimatedTotalTokens += task.estimatedTokens;
        countTasks(task.subtasks, depth + 1);
      }
    };

    countTasks(rootTasks, 0);

    // Count independent root tasks (can run in parallel)
    const independentRoots = rootTasks.filter(
      (t) => t.dependsOn.length === 0,
    ).length;

    return {
      totalTasks,
      maxDepth,
      estimatedTotalTokens,
      canParallelize: independentRoots > 1,
      parallelBranches: independentRoots,
    };
  }

  /**
   * Create a single task result when no decomposition is possible
   */
  private createSingleTaskResult(planContent: string): DecompositionResult {
    const rootTask: TaskNode = {
      title: 'Implementation',
      description: planContent,
      type: 'feature' as TaskType,
      estimatedTokens: this.estimateTokens(planContent),
      dependsOn: [],
      subtasks: [],
    };

    return {
      rootTasks: [rootTask],
      totalTasks: 1,
      maxDepth: 0,
      estimatedTotalTokens: rootTask.estimatedTokens,
      canParallelize: false,
      parallelBranches: 1,
    };
  }

  /**
   * Estimate tokens for content
   */
  private estimateTokens(content: string): number {
    // Rough estimate: ~4 characters per token
    return Math.ceil(content.length / 4);
  }

  /**
   * Estimate tokens for multiple files
   */
  private estimateTokensForFiles(files: string[]): number {
    return files.reduce((sum, f) => sum + this.estimateTokensForFile(f), 0);
  }

  /**
   * Estimate tokens for a single file
   */
  private estimateTokensForFile(file: string): number {
    // Estimate based on file type
    const ext = file.split('.').pop()?.toLowerCase() || '';

    const estimates: Record<string, number> = {
      ts: 2000,
      tsx: 2500,
      js: 1500,
      jsx: 2000,
      vue: 2500,
      css: 800,
      scss: 1000,
      json: 500,
      md: 1000,
      yaml: 400,
      yml: 400,
    };

    return estimates[ext] || 1500;
  }

  // ============================================================================
  // Task Execution Support
  // ============================================================================

  /**
   * Get next executable tasks (ready to run)
   */
  async getExecutableTasks(workflowId: string): Promise<WorkflowTask[]> {
    // Get all pending tasks that have no unmet dependencies
    const allTasks = await this.prisma.workflowTask.findMany({
      where: { workflowId },
    });

    const taskMap = new Map(allTasks.map((t) => [t.id, t]));
    const taskByTitle = new Map(allTasks.map((t) => [t.title, t]));

    const executableTasks: WorkflowTask[] = [];

    for (const task of allTasks) {
      if (task.status !== 'pending') continue;

      // Check if parent task is in progress or completed
      if (task.parentTaskId) {
        const parent = taskMap.get(task.parentTaskId);
        if (
          parent &&
          parent.status !== 'in_progress' &&
          parent.status !== 'completed'
        ) {
          continue; // Parent not started yet
        }
      }

      // Check if all dependencies are completed
      const allDepsCompleted = task.dependsOn.every((depTitle) => {
        const depTask = taskByTitle.get(depTitle);
        return depTask && depTask.status === 'completed';
      });

      if (allDepsCompleted) {
        executableTasks.push(task);
      }
    }

    // Sort by priority (lower = higher priority) and depth (shallower first)
    return executableTasks.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.depth - b.depth;
    });
  }

  /**
   * Start execution of a task
   */
  async startTask(taskId: string): Promise<WorkflowTask> {
    return this.prisma.workflowTask.update({
      where: { id: taskId },
      data: {
        status: 'in_progress',
        startedAt: new Date(),
      },
    });
  }

  /**
   * Complete a task with output
   */
  async completeTask(
    taskId: string,
    output: string,
    artifacts: string[],
    actualTokens: number,
  ): Promise<WorkflowTask> {
    const task = await this.prisma.workflowTask.update({
      where: { id: taskId },
      data: {
        status: 'completed',
        output,
        artifacts,
        actualTokens,
        completedAt: new Date(),
      },
    });

    // Check if this completes a parent task
    await this.checkParentCompletion(task.parentTaskId);

    return task;
  }

  /**
   * Fail a task with error
   */
  async failTask(taskId: string, errorMessage: string): Promise<WorkflowTask> {
    const task = await this.prisma.workflowTask.findUnique({
      where: { id: taskId },
    });

    if (!task) throw new Error(`Task ${taskId} not found`);

    const newRetryCount = task.retryCount + 1;
    const shouldRetry = newRetryCount < task.maxRetries;

    return this.prisma.workflowTask.update({
      where: { id: taskId },
      data: {
        status: shouldRetry ? 'retry_queued' : 'failed',
        errorMessage,
        retryCount: newRetryCount,
      },
    });
  }

  /**
   * Check if parent task should be marked complete
   */
  private async checkParentCompletion(
    parentTaskId: string | null,
  ): Promise<void> {
    if (!parentTaskId) return;

    const parent = await this.prisma.workflowTask.findUnique({
      where: { id: parentTaskId },
      include: { subtasks: true },
    });

    if (!parent) return;

    const allSubtasksComplete = parent.subtasks.every(
      (s) => s.status === 'completed',
    );

    if (allSubtasksComplete && parent.status === 'in_progress') {
      await this.prisma.workflowTask.update({
        where: { id: parentTaskId },
        data: {
          status: 'completed',
          completedAt: new Date(),
        },
      });

      // Recursively check grandparent
      await this.checkParentCompletion(parent.parentTaskId);
    }
  }

  /**
   * Get task progress statistics
   */
  async getTaskProgress(workflowId: string): Promise<{
    total: number;
    pending: number;
    inProgress: number;
    completed: number;
    failed: number;
    percentComplete: number;
    estimatedTokensRemaining: number;
  }> {
    const tasks = await this.prisma.workflowTask.findMany({
      where: { workflowId },
    });

    const stats = {
      total: tasks.length,
      pending: 0,
      inProgress: 0,
      completed: 0,
      failed: 0,
      percentComplete: 0,
      estimatedTokensRemaining: 0,
    };

    for (const task of tasks) {
      switch (task.status) {
        case 'pending':
        case 'blocked':
        case 'retry_queued':
          stats.pending++;
          stats.estimatedTokensRemaining += task.estimatedTokens;
          break;
        case 'in_progress':
          stats.inProgress++;
          stats.estimatedTokensRemaining += Math.floor(
            task.estimatedTokens / 2,
          );
          break;
        case 'completed':
          stats.completed++;
          break;
        case 'failed':
          stats.failed++;
          break;
      }
    }

    stats.percentComplete =
      stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0;

    return stats;
  }

  /**
   * Get full task tree for a workflow
   */
  async getTaskTree(workflowId: string): Promise<WorkflowTask[]> {
    const tasks = await this.prisma.workflowTask.findMany({
      where: { workflowId },
      orderBy: [{ depth: 'asc' }, { priority: 'asc' }],
    });

    // Build tree structure
    const taskMap = new Map(
      tasks.map((t) => [t.id, { ...t, children: [] as WorkflowTask[] }]),
    );
    const rootTasks: WorkflowTask[] = [];

    for (const task of tasks) {
      if (task.parentTaskId) {
        const parent = taskMap.get(task.parentTaskId);
        if (parent) {
          (parent as any).children.push(taskMap.get(task.id));
        }
      } else {
        rootTasks.push(taskMap.get(task.id) as WorkflowTask);
      }
    }

    return rootTasks;
  }
}
