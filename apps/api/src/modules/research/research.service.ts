import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AgentsService } from '../agents/agents.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import {
  SearchResult,
  ResearchQuery,
  ResearchResult,
  ResearchContext,
  ResearchPlan,
  SearchProvider,
} from './research.types';

@Injectable()
export class ResearchService {
  private readonly logger = new Logger(ResearchService.name);
  private readonly searchProvider: SearchProvider;

  constructor(
    private readonly prisma: PrismaService,
    private readonly agentsService: AgentsService,
    private readonly notifications: NotificationsGateway,
  ) {
    // Determine search provider based on available API keys
    if (process.env.TAVILY_API_KEY) {
      this.searchProvider = 'tavily';
    } else if (process.env.SERPER_API_KEY) {
      this.searchProvider = 'serper';
    } else {
      this.searchProvider = 'mock';
      this.logger.warn(
        'No search API key configured. Using mock search results.',
      );
    }
  }

  async conductResearch(context: ResearchContext): Promise<{
    findings: string;
    sources: SearchResult[];
    tokensUsed: number;
  }> {
    this.logger.log(`Starting research for workflow ${context.workflowId}`);

    // Step 1: Generate research plan
    const plan = await this.generateResearchPlan(context);

    this.notifications.emitToProject(
      context.projectId,
      'research:plan_created',
      {
        workflowId: context.workflowId,
        queries: plan.queries,
      },
    );

    // Step 2: Execute searches
    const allResults: SearchResult[] = [];
    let totalTokens = 0;

    for (const query of plan.queries) {
      this.notifications.emitToProject(
        context.projectId,
        'research:searching',
        {
          workflowId: context.workflowId,
          query,
        },
      );

      const result = await this.search({ query, maxResults: 5 });
      allResults.push(...result.results);
      totalTokens += result.tokensUsed;
    }

    // Step 3: Synthesize findings
    const synthesis = await this.synthesizeFindings(context, allResults);
    totalTokens += synthesis.tokensUsed;

    this.notifications.emitToProject(context.projectId, 'research:completed', {
      workflowId: context.workflowId,
      sourceCount: allResults.length,
    });

    return {
      findings: synthesis.summary,
      sources: allResults,
      tokensUsed: totalTokens,
    };
  }

  async search(query: ResearchQuery): Promise<ResearchResult> {
    const { query: searchQuery, maxResults = 5 } = query;

    this.logger.log(`Searching: "${searchQuery}" via ${this.searchProvider}`);

    let results: SearchResult[];

    switch (this.searchProvider) {
      case 'tavily':
        results = await this.searchTavily(searchQuery, maxResults);
        break;
      case 'serper':
        results = await this.searchSerper(searchQuery, maxResults);
        break;
      default:
        results = this.getMockResults(searchQuery);
    }

    return {
      query: searchQuery,
      results,
      summary: '',
      tokensUsed: 0,
      searchProvider: this.searchProvider,
    };
  }

  private async generateResearchPlan(
    context: ResearchContext,
  ): Promise<ResearchPlan> {
    const provider = this.agentsService.getProvider();

    const prompt = `You are a research planner. Given a user's project intent, generate a list of search queries that will help gather relevant information.

PROJECT INTENT:
"${context.intent}"

${context.existingKnowledge ? `EXISTING KNOWLEDGE:\n${context.existingKnowledge}\n` : ''}

Generate 3-5 search queries that will help understand:
1. What the user wants to build/accomplish
2. Best practices and approaches
3. Potential challenges and solutions
4. Relevant tools, frameworks, or resources

Respond with JSON only:
{
  "queries": ["query1", "query2", ...],
  "rationale": "Brief explanation of why these queries"
}`;

    try {
      const result = await provider.generate({
        prompt,
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        temperature: 0.3,
        maxTokens: 500,
        metadata: { task: 'research_planning' },
      });

      let parsed: ResearchPlan;
      try {
        let jsonStr = result.text;
        const jsonMatch = result.text.match(/```(?:json)?\s*([\s\S]*?)```/);
        if (jsonMatch) {
          jsonStr = jsonMatch[1];
        }
        parsed = JSON.parse(jsonStr.trim());
      } catch {
        // Default queries if parsing fails
        parsed = {
          queries: [
            context.intent,
            `${context.intent} best practices`,
            `${context.intent} how to`,
          ],
          rationale: 'Generated default queries from intent',
        };
      }

      return parsed;
    } catch (error) {
      this.logger.error(`Failed to generate research plan: ${error}`);
      return {
        queries: [context.intent],
        rationale: 'Fallback to direct intent search',
      };
    }
  }

  private async synthesizeFindings(
    context: ResearchContext,
    results: SearchResult[],
  ): Promise<{ summary: string; tokensUsed: number }> {
    if (results.length === 0) {
      return {
        summary: 'No relevant information found from web search.',
        tokensUsed: 0,
      };
    }

    const provider = this.agentsService.getProvider();

    const sourceSummaries = results
      .map((r, i) => `[${i + 1}] ${r.title}\n${r.snippet}\nSource: ${r.url}`)
      .join('\n\n');

    const prompt = `You are a research analyst. Synthesize the following search results into a coherent summary for the project.

IMPORTANT: Write in plain language without markdown formatting symbols (no #, ##, **, \`\`\`, etc).
Use simple numbered lists, dashes for bullet points, and clear paragraph breaks.

IMPORTANT: Respond in the same language as the PROJECT INTENT. If the user wrote in Dutch, French, German, etc., respond in that language.

PROJECT INTENT:
"${context.intent}"

SEARCH RESULTS:
${sourceSummaries}

Create a structured summary that includes:
1. Key findings relevant to the project
2. Recommended approaches based on research
3. Potential challenges identified
4. Useful resources or tools mentioned

Keep the summary concise (300-500 words) and actionable.`;

    try {
      const result = await provider.generate({
        prompt,
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        temperature: 0.4,
        maxTokens: 1000,
        metadata: { task: 'research_synthesis' },
      });

      return {
        summary: result.text,
        tokensUsed: result.usage.totalTokens,
      };
    } catch (error) {
      this.logger.error(`Failed to synthesize findings: ${error}`);
      return {
        summary: `Research found ${results.length} sources. Manual review recommended.`,
        tokensUsed: 0,
      };
    }
  }

  private async searchTavily(
    query: string,
    maxResults: number,
  ): Promise<SearchResult[]> {
    const apiKey = process.env.TAVILY_API_KEY;
    if (!apiKey) {
      this.logger.warn('TAVILY_API_KEY not set');
      return this.getMockResults(query);
    }

    try {
      const response = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          api_key: apiKey,
          query,
          search_depth: 'basic',
          max_results: maxResults,
        }),
      });

      if (!response.ok) {
        throw new Error(`Tavily API error: ${response.status}`);
      }

      const data = await response.json();

      return (data.results || []).map((r: any) => ({
        title: r.title,
        url: r.url,
        snippet: r.content,
        score: r.score,
      }));
    } catch (error) {
      this.logger.error(`Tavily search failed: ${error}`);
      return this.getMockResults(query);
    }
  }

  private async searchSerper(
    query: string,
    maxResults: number,
  ): Promise<SearchResult[]> {
    const apiKey = process.env.SERPER_API_KEY;
    if (!apiKey) {
      this.logger.warn('SERPER_API_KEY not set');
      return this.getMockResults(query);
    }

    try {
      const response = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: {
          'X-API-KEY': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          q: query,
          num: maxResults,
        }),
      });

      if (!response.ok) {
        throw new Error(`Serper API error: ${response.status}`);
      }

      const data = await response.json();

      return (data.organic || []).map((r: any) => ({
        title: r.title,
        url: r.link,
        snippet: r.snippet,
      }));
    } catch (error) {
      this.logger.error(`Serper search failed: ${error}`);
      return this.getMockResults(query);
    }
  }

  private getMockResults(query: string): SearchResult[] {
    this.logger.log(`Returning mock results for: "${query}"`);

    // Return reasonable mock results for development
    return [
      {
        title: `${query} - Best Practices Guide`,
        url: `https://example.com/guide/${encodeURIComponent(query)}`,
        snippet: `A comprehensive guide to ${query}. This covers the essential concepts, common patterns, and recommended approaches for successful implementation.`,
      },
      {
        title: `How to ${query} - Tutorial`,
        url: `https://example.com/tutorial/${encodeURIComponent(query)}`,
        snippet: `Step-by-step tutorial for ${query}. Learn the fundamentals and build a working example from scratch.`,
      },
      {
        title: `${query} - Common Challenges and Solutions`,
        url: `https://example.com/challenges/${encodeURIComponent(query)}`,
        snippet: `Explore common challenges when working with ${query} and discover proven solutions to overcome them.`,
      },
    ];
  }
}
