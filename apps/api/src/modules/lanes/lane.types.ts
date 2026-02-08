export const SUPPORTED_LANES = ['trading', 'sports'] as const;

export type WorkflowLane = (typeof SUPPORTED_LANES)[number];

export const SUPPORTED_EXECUTION_PROFILES = [
  'deterministic',
  'balanced',
  'exploratory',
] as const;

export type LaneExecutionProfile = (typeof SUPPORTED_EXECUTION_PROFILES)[number];

export const SUPPORTED_RISK_APPETITES = [
  'conservative',
  'moderate',
  'aggressive',
] as const;

export type RiskAppetite = (typeof SUPPORTED_RISK_APPETITES)[number];

export const SUPPORTED_ENFORCEMENT_MODES = ['enforce', 'warn'] as const;

export type RiskEnforcementMode =
  (typeof SUPPORTED_ENFORCEMENT_MODES)[number];

export interface LaneRuntimeConfig {
  lane: WorkflowLane;
  executionProfile: LaneExecutionProfile;
  riskAppetite: RiskAppetite;
  enforcementMode: RiskEnforcementMode;
  riskPolicyVersion: string;
  domainContext?: Record<string, unknown>;
  preflightWarnings?: string[];
}

export interface LanePreflightResult {
  passed: boolean;
  reason?: string;
  normalizedDomainContext?: Record<string, unknown>;
}
