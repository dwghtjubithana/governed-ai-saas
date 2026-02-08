export type LlmUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  costEstimateUsd?: number;
};

export type LlmGenerateInput = {
  prompt: string;
  model: string;
  temperature: number;
  maxTokens?: number;
  timeoutMs?: number;
  metadata?: Record<string, string>;
};

export type LlmGenerateResult = {
  text: string;
  usage: LlmUsage;
  raw?: unknown;
};

export type LlmStreamChunk = {
  delta: string;
  done: boolean;
};

export type LlmConnectionTestResult = {
  success: boolean;
  message: string;
  latencyMs: number;
};

export interface LlmProvider {
  generate(input: LlmGenerateInput): Promise<LlmGenerateResult>;
  stream(input: LlmGenerateInput): AsyncIterable<LlmStreamChunk>;
  countTokens(input: { prompt: string; model: string }): Promise<number>;
  testConnection(): Promise<LlmConnectionTestResult>;
}
