import { WorkflowPhase, DebateStatus } from '@prisma/client';

export interface DebateParticipant {
  name: string;
  role: string;
  persona: string;
}

export interface DebateMessage {
  id: string;
  agentName: string;
  content: string;
  position: 'for' | 'against' | 'neutral' | 'compromise';
  replyToId?: string;
  confidence: number;
  round: number;
}

export interface DebateOutcome {
  consensus: boolean;
  decision: string;
  rationale: string;
  agreement: number; // 0-1
  dissent: string[];
  tiebreakerUsed: boolean;
}

export interface StartDebateInput {
  workflowId: string;
  topic: string;
  phase: WorkflowPhase;
  participants: DebateParticipant[];
  context: string;
  maxRounds?: number;
}

export interface DebateConfig {
  maxRounds: number;
  consensusThreshold: number;
  tiebreakerAgent: string;
  minResponseLength: number;
  maxResponseLength: number;
}

export const DEFAULT_DEBATE_CONFIG: DebateConfig = {
  maxRounds: 3, // Reduced from 5 - 3 rounds is usually sufficient for consensus
  consensusThreshold: 0.7, // Reduced from 0.8 - easier to reach consensus
  tiebreakerAgent: 'Pragmatist',
  minResponseLength: 50,
  maxResponseLength: 500, // Reduced from 1000 - shorter responses use fewer tokens
};

export interface AgentDebatePrompt {
  agentName: string;
  persona: string;
  topic: string;
  context: string;
  previousMessages: DebateMessage[];
  round: number;
  isInitial: boolean;
}
