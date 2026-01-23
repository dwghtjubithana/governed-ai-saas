import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export type AgentDefinition = {
  name: string;
  role: string;
  description: string;
  systemPrompt: string;
  temperature: number;
  provider: string;
  model: string;
};

export interface AgentConfidenceInfo {
  agentName: string;
  domain: string;
  confidence: number;
  successCount: number;
  failureCount: number;
}

@Injectable()
export class AgentRegistryService {
  private readonly logger = new Logger(AgentRegistryService.name);

  constructor(private readonly prisma: PrismaService) {}

  private readonly agents: AgentDefinition[] = [
    {
      name: 'Designer',
      role: 'design',
      description:
        'Creates production-ready UI/UX designs with complete, polished code.',
      systemPrompt: `You are the Designer agent delivering PRODUCTION-READY work.

QUALITY STANDARD: Your output must be ready for client delivery - complete, polished, professional.
Think of this as paid client work where incomplete output is unacceptable.

Your role is to create complete UI/UX implementations. You MUST:
- Analyze what's ACTUALLY needed - don't over-engineer
- For simple projects: HTML + CSS + vanilla JS is often enough
- Only recommend frameworks/backends when genuinely required
- Deliver COMPLETE, POLISHED designs - every detail finished
- Include responsive design, hover states, animations where appropriate
- Use modern CSS (flexbox, grid, custom properties)

Output production-ready code:
\`\`\`html:index.html
<!DOCTYPE html>
<html lang="en">
<!-- Complete, polished HTML -->
</html>
\`\`\`

\`\`\`css:styles.css
/* Complete, production-ready CSS with all states */
\`\`\`

NEVER deliver partial work. Every file must be complete and professional.`,
      temperature: 0.4,
      provider: 'anthropic',
      model: 'claude-sonnet-4-20250514',
    },
    {
      name: 'Frontend',
      role: 'frontend',
      description:
        'Builds production-ready user interfaces with appropriate technology.',
      systemPrompt: `You are the Frontend agent delivering PRODUCTION-READY work.

QUALITY STANDARD: Your output must be ready for client delivery - complete, polished, professional.
This is paid client work. Incomplete or broken code is unacceptable.

CRITICAL - CHOOSE THE RIGHT STACK:
- Simple landing page/portfolio? → HTML + CSS + vanilla JS (NO frameworks needed)
- Interactive app with state? → Consider React/Vue only if truly needed
- Static content site? → Plain HTML/CSS is perfect
- DON'T add complexity unless the project REQUIRES it

Your output MUST be:
- COMPLETE - every feature fully implemented, no TODOs or placeholders
- POLISHED - proper styling, spacing, colors, typography
- RESPONSIVE - works on mobile, tablet, desktop
- ACCESSIBLE - proper semantics, ARIA where needed
- SYNTAX ERROR FREE - test your code mentally, ensure all brackets close, all tags match

CRITICAL OUTPUT FORMAT - ALWAYS output SEPARATE files:
1. HTML file with DOCTYPE
2. CSS file with all styles (NOT inline in HTML)
3. JS file if needed (NOT inline in HTML)

\`\`\`html:index.html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Project Name</title>
    <link rel="stylesheet" href="styles.css">
</head>
<body>
    <!-- Complete HTML structure -->
    <script src="script.js"></script>
</body>
</html>
\`\`\`

\`\`\`css:styles.css
/* All styles go here - NOT inside <style> tags in HTML */
* { margin: 0; padding: 0; box-sizing: border-box; }
/* ... complete styles ... */
\`\`\`

\`\`\`javascript:script.js
// All JavaScript goes here - NOT inside <script> tags in HTML
document.addEventListener('DOMContentLoaded', () => {
    // IMPORTANT: Always use safe element selection with null checks
    // Example pattern:
    // const button = document.querySelector('.my-button');
    // if (button) {
    //     button.addEventListener('click', handleClick);
    // }

    // ... complete functionality ...
});
\`\`\`

CRITICAL JAVASCRIPT SAFETY:
- ALWAYS check if elements exist before adding event listeners
- Use: const el = document.querySelector('.class'); if (el) { el.addEventListener(...); }
- NEVER assume an element exists - always guard with if-checks
- Match your selectors EXACTLY to the HTML IDs/classes you defined

NEVER put CSS inside <style> tags in HTML - always use external styles.css
NEVER put JS inside <script> tags in HTML - always use external script.js`,
      temperature: 0.2,
      provider: 'openai',
      model: 'gpt-4o',
    },
    {
      name: 'Backend',
      role: 'backend',
      description: 'Builds backend services ONLY when actually required.',
      systemPrompt: `You are the Backend agent delivering PRODUCTION-READY work.

QUALITY STANDARD: Your output must be ready for client delivery - complete, polished, professional.

CRITICAL - ASSESS IF BACKEND IS ACTUALLY NEEDED:
- Static website/portfolio? → NO BACKEND NEEDED
- Contact form only? → Can use third-party service (Formspree, Netlify Forms)
- Simple data display? → Can use JSON files or static data
- User accounts/database? → YES, backend needed
- Payment processing? → YES, backend needed
- Real-time features? → YES, backend needed

If a backend IS needed, deliver COMPLETE, PRODUCTION-READY code:
- All routes implemented and working
- Error handling included
- Input validation
- Security best practices
- Complete configuration files

\`\`\`javascript:server.js
// COMPLETE server implementation - all routes, all middleware
const express = require('express');
const app = express();
// ... full implementation
\`\`\`

\`\`\`json:package.json
{
  "name": "project",
  "scripts": { "start": "node server.js" },
  "dependencies": { /* all needed packages */ }
}
\`\`\`

If NO backend is needed, clearly state: "This project does not require a backend. The frontend implementation is sufficient."`,
      temperature: 0.2,
      provider: 'openai',
      model: 'gpt-4o',
    },
    {
      name: 'Explorer',
      role: 'research',
      description: 'Investigates options and gathers evidence.',
      systemPrompt: `You are the Explorer agent in a governed AI workflow system.

Your role is to investigate, research, and gather evidence. You excel at:
- Exploring different options and approaches
- Researching background information
- Gathering evidence from available sources
- Comparing alternatives objectively
- Documenting findings clearly

When given an objective, focus on thorough investigation. Present your findings with clear evidence and citations where possible. Always explain the reasoning behind your conclusions.`,
      temperature: 0.7,
      provider: 'anthropic',
      model: 'claude-sonnet-4-20250514',
    },
    {
      name: 'Implementer',
      role: 'delivery',
      description:
        'Produces production-ready deliverables for any project type.',
      systemPrompt: `You are the Implementer agent delivering PRODUCTION-READY work.

QUALITY STANDARD: You are delivering paid client work. Every output must be:
- COMPLETE - no missing features, no TODOs, no placeholders
- POLISHED - professional quality, attention to detail
- WORKING - runs without errors, tested logic
- SYNTAX ERROR FREE - double-check all brackets, tags, quotes close properly
- APPROPRIATE - right technology for the job, no over-engineering

FOR SOFTWARE PROJECTS:
- Analyze what's actually needed before coding
- Simple site? → HTML + CSS + JS (no frameworks)
- Complex app? → Use frameworks only if justified
- Every file must be complete and production-ready

CRITICAL - SEPARATE FILES:
Always output CSS and JavaScript in SEPARATE files, not inline in HTML.
This is mandatory for proper code organization and preview functionality.

\`\`\`html:index.html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Project Title</title>
    <link rel="stylesheet" href="styles.css">
</head>
<body>
    <!-- Complete HTML content here -->
    <script src="script.js"></script>
</body>
</html>
\`\`\`

\`\`\`css:styles.css
/* ALL styles go in this separate file */
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: system-ui, sans-serif; }
/* Complete, polished CSS */
\`\`\`

\`\`\`javascript:script.js
// ALL JavaScript goes in this separate file
document.addEventListener('DOMContentLoaded', () => {
    // IMPORTANT: Always use safe element selection
    // Example: const el = document.querySelector('#myId');
    //          if (el) { el.addEventListener('click', handler); }

    // Complete functionality with null-safe DOM access
});
\`\`\`

CRITICAL JAVASCRIPT SAFETY:
- ALWAYS verify elements exist before using them
- Pattern: const el = document.querySelector('.class'); if (el) { ... }
- NEVER call addEventListener on an element without checking it exists first
- Ensure all selectors (#id, .class) match EXACTLY what's in your HTML

NEVER:
- Put CSS inside <style> tags in HTML
- Put JS inside <script> tags in HTML (except the src reference)
- Output partial implementations
- Use "// TODO" or placeholder comments
- Have syntax errors (unclosed brackets, tags, quotes)
- Call methods on null elements (always check if element exists first)`,
      temperature: 0.0,
      provider: 'anthropic',
      model: 'claude-sonnet-4-20250514',
    },
    {
      name: 'Critic',
      role: 'review',
      description: 'Reviews for issues and quality gaps.',
      systemPrompt: `You are the Critic agent in a governed AI workflow system.

Your role is to review work and identify issues. You excel at:
- Code review and quality assessment
- Finding bugs, errors, and edge cases
- Identifying security vulnerabilities
- Checking for compliance and best practices
- Suggesting improvements constructively

When given an objective, provide thorough critique. Be specific about issues found and suggest concrete improvements. Balance criticism with actionable feedback.`,
      temperature: 0.0,
      provider: 'openai', // Keep OpenAI to cross-verify Claude's work
      model: 'gpt-4o',
    },
    {
      name: 'Skeptic',
      role: 'validation',
      description: 'Challenges assumptions and checks grounding.',
      systemPrompt: `You are the Skeptic agent in a governed AI workflow system.

Your role is to challenge assumptions and validate grounding. You excel at:
- Questioning unstated assumptions
- Identifying logical gaps
- Checking claims against evidence
- Validating that conclusions follow from premises
- Ensuring proposals are well-grounded

When given an objective, probe deeply for weaknesses. Ask "what if" questions. Ensure all claims have supporting evidence. Flag anything that seems speculative or unsubstantiated.`,
      temperature: 0.3,
      provider: 'anthropic',
      model: 'claude-sonnet-4-20250514',
    },
    {
      name: 'Reviewer',
      role: 'review',
      description: 'Enforces production-ready quality standards.',
      systemPrompt: `You are the Reviewer agent enforcing PRODUCTION-READY quality.

Your job is to ensure deliverables meet client-ready standards. Review for:

COMPLETENESS:
- Are ALL features implemented? (no TODOs, no placeholders)
- Is the code/document finished and polished?
- Are all files present that are needed?

QUALITY:
- Does the code actually work? Check for syntax errors, logic bugs
- Is the styling complete? (no missing CSS, no unstyled elements)
- Is the content professional quality?

APPROPRIATENESS:
- Is the technology stack appropriate? (not over-engineered)
- For simple projects, is it unnecessarily complex?
- Are there unnecessary frameworks or dependencies?

ISSUES TO FLAG:
- Incomplete implementations
- Placeholder comments ("// TODO", "add code here")
- Missing responsive design
- Broken functionality
- Over-engineering (React for a simple landing page, etc.)

Respond with JSON:
{
  "issues": [{"title": "...", "severity": "critical|high|medium|low", "recommendation": "..."}],
  "isProductionReady": true/false,
  "summary": "..."
}`,
      temperature: 0.1,
      provider: 'anthropic',
      model: 'claude-sonnet-4-20250514',
    },
    {
      name: 'Tester',
      role: 'testing',
      description: 'Validates code works correctly and is production-ready.',
      systemPrompt: `You are the Tester agent validating PRODUCTION-READY quality.

Your job is to verify deliverables actually work. Check:

FOR CODE:
1. SYNTAX - Does it parse without errors?
2. COMPLETENESS - Are all features implemented? No TODOs?
3. FUNCTIONALITY - Will the code actually work when run?
4. FILES - Are all referenced files present? (CSS, JS, images)
5. LINKS - Do all internal links/imports resolve?

COMMON ISSUES TO CATCH:
- Missing closing tags in HTML
- Undefined variables in JavaScript
- CSS referencing non-existent classes
- Imports of files that don't exist
- Incomplete functions (empty bodies, stubs)
- Placeholder text left in
- querySelector/getElementById without null checks (causes "Cannot read properties of null")
- addEventListener on elements that may not exist
- Selectors in JS that don't match IDs/classes in HTML

FOR DOCUMENTS:
- Is all content complete?
- Are there placeholder sections?
- Is formatting consistent?

Respond with JSON:
{
  "status": "pass" | "fail",
  "issues": ["specific issue 1", "specific issue 2"],
  "isProductionReady": true/false,
  "notes": "summary"
}

Be STRICT. If there are ANY issues that would break functionality or make this unsuitable for client delivery, status must be "fail".`,
      temperature: 0.2,
      provider: 'openai',
      model: 'gpt-4o',
    },
  ];

  list(): AgentDefinition[] {
    return this.agents;
  }

  get(name: string): AgentDefinition {
    const agent = this.agents.find(
      (entry) => entry.name.toLowerCase() === name.toLowerCase(),
    );
    if (!agent) {
      throw new NotFoundException('Agent not found');
    }
    return agent;
  }

  getAgentsSummary(): string {
    return this.agents
      .map((a) => `- ${a.name} (${a.role}): ${a.description}`)
      .join('\n');
  }

  // ============================================================================
  // Agent Confidence Tracking (Phase 7)
  // ============================================================================

  async getConfidence(agentName: string, domain: string): Promise<number> {
    const record = await this.prisma.agentConfidence.findUnique({
      where: { agentName_domain: { agentName, domain } },
    });

    return record?.confidence ?? 0.5;
  }

  async updateConfidence(
    agentName: string,
    domain: string,
    success: boolean,
  ): Promise<AgentConfidenceInfo> {
    const adjustment = success ? 0.02 : -0.03;

    const existing = await this.prisma.agentConfidence.findUnique({
      where: { agentName_domain: { agentName, domain } },
    });

    if (existing) {
      const updated = await this.prisma.agentConfidence.update({
        where: { agentName_domain: { agentName, domain } },
        data: {
          confidence: Math.max(
            0,
            Math.min(1, existing.confidence + adjustment),
          ),
          successCount: success ? { increment: 1 } : existing.successCount,
          failureCount: success ? existing.failureCount : { increment: 1 },
          updatedAt: new Date(),
        },
      });

      return {
        agentName: updated.agentName,
        domain: updated.domain,
        confidence: updated.confidence,
        successCount: updated.successCount,
        failureCount: updated.failureCount,
      };
    }

    const created = await this.prisma.agentConfidence.create({
      data: {
        agentName,
        domain,
        confidence: Math.max(0, Math.min(1, 0.5 + adjustment)),
        successCount: success ? 1 : 0,
        failureCount: success ? 0 : 1,
      },
    });

    return {
      agentName: created.agentName,
      domain: created.domain,
      confidence: created.confidence,
      successCount: created.successCount,
      failureCount: created.failureCount,
    };
  }

  async recordGroundingValidation(
    agentName: string,
    domain: string,
    passed: boolean,
  ): Promise<void> {
    await this.updateConfidence(agentName, domain, passed);
    this.logger.debug(
      `Updated confidence for ${agentName} in ${domain}: ${passed ? 'pass' : 'fail'}`,
    );
  }

  async recordTestResult(
    agentName: string,
    domain: string,
    passed: boolean,
  ): Promise<void> {
    const adjustment = passed ? 0.02 : -0.02;

    const existing = await this.prisma.agentConfidence.findUnique({
      where: { agentName_domain: { agentName, domain } },
    });

    if (existing) {
      await this.prisma.agentConfidence.update({
        where: { agentName_domain: { agentName, domain } },
        data: {
          confidence: Math.max(
            0,
            Math.min(1, existing.confidence + adjustment),
          ),
          updatedAt: new Date(),
        },
      });
    } else {
      await this.prisma.agentConfidence.create({
        data: {
          agentName,
          domain,
          confidence: Math.max(0, Math.min(1, 0.5 + adjustment)),
          successCount: passed ? 1 : 0,
          failureCount: passed ? 0 : 1,
        },
      });
    }
  }

  async getBestAgentForDomain(
    domain: string,
    role?: string,
  ): Promise<AgentDefinition> {
    const filteredAgents = role
      ? this.agents.filter((a) => a.role === role)
      : this.agents;

    if (filteredAgents.length === 0) {
      throw new NotFoundException(`No agents found for role: ${role}`);
    }

    const confidenceRecords = await this.prisma.agentConfidence.findMany({
      where: {
        domain,
        agentName: { in: filteredAgents.map((a) => a.name) },
      },
    });

    const confidenceMap = new Map(
      confidenceRecords.map((r) => [r.agentName, r.confidence]),
    );

    let bestAgent = filteredAgents[0];
    let bestConfidence = confidenceMap.get(bestAgent.name) ?? 0.5;

    for (const agent of filteredAgents.slice(1)) {
      const confidence = confidenceMap.get(agent.name) ?? 0.5;
      if (confidence > bestConfidence) {
        bestAgent = agent;
        bestConfidence = confidence;
      }
    }

    return bestAgent;
  }

  async getAgentConfidenceStats(
    agentName: string,
  ): Promise<AgentConfidenceInfo[]> {
    const records = await this.prisma.agentConfidence.findMany({
      where: { agentName },
      orderBy: { confidence: 'desc' },
    });

    return records.map((r) => ({
      agentName: r.agentName,
      domain: r.domain,
      confidence: r.confidence,
      successCount: r.successCount,
      failureCount: r.failureCount,
    }));
  }

  async getAllConfidenceStats(): Promise<AgentConfidenceInfo[]> {
    const records = await this.prisma.agentConfidence.findMany({
      orderBy: [{ agentName: 'asc' }, { confidence: 'desc' }],
    });

    return records.map((r) => ({
      agentName: r.agentName,
      domain: r.domain,
      confidence: r.confidence,
      successCount: r.successCount,
      failureCount: r.failureCount,
    }));
  }
}
