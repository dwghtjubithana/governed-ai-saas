import { WorkflowPhase, ProjectType } from '@prisma/client';
import {
  TeamConfig,
  ClassificationResult,
} from '../classifier/classifier.types';

export interface UserPreferencesContext {
  explanationDetail: 'brief' | 'detailed';
  preferredLanguages: string[];
  preferredFrameworks: string[];
  qualityVsSpeed: number;
  documentationLevel: 'minimal' | 'standard' | 'comprehensive';
}

export interface WorkflowContext {
  workflowId: string;
  projectId: string;
  organizationId: string;
  userId: string;
  intent: string;
  classification: ClassificationResult;
  teamConfig: TeamConfig;
  currentPhase: WorkflowPhase;
  phaseHistory: PhaseResult[];
  tokensUsed: number;
  tokenBudget: number;
  // Phase 7: Learning & Adaptation
  userPreferences?: UserPreferencesContext;
  relevantLearnings?: string;
  // Quality mode: use more agents/rounds for better results (uses more tokens)
  qualityMode?: boolean;
  // AI Studio: User instructions sent during workflow execution
  userInstructions?: string[];
}

export interface PhaseResult {
  phase: WorkflowPhase;
  success: boolean;
  summary: string;
  artifacts: string[];
  files?: Array<{
    path: string;
    content: string;
    language?: string;
  }>;
  tokensUsed: number;
  durationMs: number;
  keyDecisions?: string[];
  errors?: string[];
}

export interface PhaseExecutor {
  phase: WorkflowPhase;
  execute(context: WorkflowContext): Promise<PhaseResult>;
  canResume(context: WorkflowContext): boolean;
}

export interface OrchestratorEvents {
  workflowStarted: { workflowId: string; projectId: string };
  phaseStarted: { workflowId: string; phase: WorkflowPhase };
  phaseCompleted: {
    workflowId: string;
    phase: WorkflowPhase;
    result: PhaseResult;
  };
  phaseFailed: { workflowId: string; phase: WorkflowPhase; error: string };
  workflowCompleted: { workflowId: string; totalDurationMs: number };
  workflowFailed: { workflowId: string; reason: string };
  agentActivity: { workflowId: string; agentName: string; activity: string };
  debateStarted: { workflowId: string; debateId: string; topic: string };
  debateMessage: {
    workflowId: string;
    debateId: string;
    agentName: string;
    position: string;
  };
  debateCompleted: { workflowId: string; debateId: string; outcome: string };
}

export type WorkflowRunStatus =
  | 'running'
  | 'paused'
  | 'queued'
  | 'failed'
  | 'complete'
  | 'quality_blocked'
  | 'waiting_clarification';

export const PHASE_ORDER: WorkflowPhase[] = [
  'classification',
  'research',
  'brainstorm',
  'planning',
  'execution',
  'delivery',
];

export function getNextPhase(current: WorkflowPhase): WorkflowPhase | null {
  const currentIndex = PHASE_ORDER.indexOf(current);
  if (currentIndex === -1 || currentIndex >= PHASE_ORDER.length - 1) {
    return null;
  }
  return PHASE_ORDER[currentIndex + 1];
}

export function getPreviousPhase(current: WorkflowPhase): WorkflowPhase | null {
  const currentIndex = PHASE_ORDER.indexOf(current);
  if (currentIndex <= 0) {
    return null;
  }
  return PHASE_ORDER[currentIndex - 1];
}

export interface StartWorkflowDto {
  projectId: string;
  intent: string;
  organizationId: string;
  userId: string;
  tokenBudget?: number;
  qualityMode?: boolean;
}

export interface ClarificationAnswerInput {
  questionId: string;
  selectedOptionId?: string;
  customValue?: string;
}

export interface StartWorkflowWithContextDto extends StartWorkflowDto {
  answers?: ClarificationAnswerInput[];
  skipped?: boolean;
  qualityMode?: boolean;
  attachmentIds?: string[];
}

export interface WorkflowStatus {
  id: string;
  projectId: string;
  type: ProjectType;
  status: WorkflowRunStatus;
  currentPhase: WorkflowPhase;
  progress: number; // 0-100
  tokensUsed: number;
  tokenBudget: number;
  phaseHistory: PhaseResult[];
  isRunning: boolean;
  startedAt: Date;
  estimatedCompletion?: Date;
  pendingClarification?: PendingClarification;
}

/**
 * Represents a pending clarification that the workflow is waiting for
 */
export interface PendingClarification {
  id: string;
  phase: WorkflowPhase;
  question: string;
  context: string;
  options?: ClarificationOption[];
  createdAt: string;
  // The phase state to restore when clarification is received
  resumeState?: {
    phaseData?: Record<string, unknown>;
    contextSnapshot?: Partial<WorkflowContext>;
  };
}

export interface ClarificationOption {
  id: string;
  label: string;
  description?: string;
}

export interface ClarificationResponse {
  clarificationId?: string;
  selectedOptionId?: string;
  customResponse?: string;
  additionalContext?: string;
}
