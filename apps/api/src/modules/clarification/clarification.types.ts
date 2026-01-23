import { ProjectType } from '@prisma/client';
import { ComplexityLevel } from '../classifier/classifier.types';

/**
 * A single option for a clarification question
 */
export interface QuestionOption {
  id: string;
  label: string;
  description?: string;
  isOther?: boolean;
}

/**
 * A clarification question with options
 */
export interface ClarificationQuestion {
  id: string;
  question: string;
  context: string;
  category:
    | 'scope'
    | 'technology'
    | 'timeline'
    | 'budget'
    | 'audience'
    | 'other';
  isRequired: boolean;
  options: QuestionOption[];
}

/**
 * User's answer to a clarification question
 */
export interface ClarificationAnswer {
  questionId: string;
  selectedOptionId: string | null;
  customValue?: string;
}

/**
 * Classification preview for the user
 */
export interface ClassificationPreview {
  projectType: ProjectType;
  complexity: ComplexityLevel;
  estimatedPhases: number;
}

/**
 * Project preview based on initial analysis
 */
export interface ProjectPreview {
  suggestedFeatures: string[];
  suggestedTechnologies: string[];
  estimatedDeliverables: string[];
}

/**
 * Response from the analyze intent endpoint
 */
export interface AnalyzeIntentResponse {
  needsClarification: boolean;
  confidence: number;
  questions?: ClarificationQuestion[];
  classification: ClassificationPreview;
  preview: ProjectPreview;
}

/**
 * Context stored in workflow after clarification
 */
export interface ClarificationContext {
  questions: ClarificationQuestion[];
  answers: ClarificationAnswer[];
  skipped: boolean;
  analyzedAt: string;
  enrichedIntent?: string;
}

/**
 * Internal result from question generation
 */
export interface QuestionGenerationResult {
  questions: ClarificationQuestion[];
  reasoning?: string;
}

/**
 * Threshold for determining if clarification is needed
 */
export const CLARIFICATION_CONFIDENCE_THRESHOLD = 0.8;

/**
 * Maximum number of questions to ask
 */
export const MAX_CLARIFICATION_QUESTIONS = 4;
