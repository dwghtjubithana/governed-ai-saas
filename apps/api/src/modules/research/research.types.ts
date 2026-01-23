export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  publishedDate?: string;
  score?: number;
}

export interface ResearchQuery {
  query: string;
  maxResults?: number;
  includeRawResults?: boolean;
}

export interface ResearchResult {
  query: string;
  results: SearchResult[];
  summary: string;
  tokensUsed: number;
  searchProvider: string;
}

export interface ResearchContext {
  workflowId: string;
  projectId: string;
  intent: string;
  existingKnowledge?: string;
}

export interface ResearchPlan {
  queries: string[];
  rationale: string;
}

export type SearchProvider = 'tavily' | 'serper' | 'mock';

export interface SearchProviderConfig {
  provider: SearchProvider;
  apiKey?: string;
  maxResults: number;
}
