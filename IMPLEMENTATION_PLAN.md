# IMPLEMENTATION PLAN

> **Last Updated**: 2026-01-07
> **Purpose**: Detailed code changes to transform infrastructure into autonomous system

---

## Overview

This document details the specific code changes needed to implement Phase 2 (Autonomous Orchestration) on top of our existing Phase 0-1 infrastructure.

```
EXISTING CODE                    NEW CODE
─────────────────────────────────────────────────────────────────────
apps/api/src/modules/
├── auth/         ✅ Keep
├── organizations/✅ Keep
├── projects/     ✅ Keep       → Add workflow relation
├── turns/        ✅ Modify     → Orchestrator creates turns
├── agents/       ✅ Extend     → Add team definitions
├── governance/   ✅ Keep
├── validation/   ✅ Keep
├── artifacts/    ✅ Keep
├── audit/        ✅ Keep
├── usage/        ✅ Keep
├── notifications/✅ Extend     → Add workflow events
└── NEW MODULES:
    ├── orchestrator/           → The brain
    ├── classifier/             → Project classification
    ├── debate/                 → Multi-agent discussions
    ├── checkpoint/             → State persistence
    └── research/               → Web search integration
```

---

## Step 1: Database Schema Updates

### 1.1 New Prisma Models

Add to `apps/api/prisma/schema.prisma`:

```prisma
// ============================================
// PHASE 2: AUTONOMOUS ORCHESTRATION
// ============================================

enum ProjectType {
  software_development
  legal
  research
  creative
  hybrid
}

enum WorkflowPhase {
  classification
  research
  brainstorm
  planning
  execution
  delivery
  complete
  failed
  paused
}

enum WorkflowStatus {
  running
  paused
  completed
  failed
  cancelled
}

model Workflow {
  id            String          @id @default(uuid())
  projectId     String          @unique
  project       Project         @relation(fields: [projectId], references: [id], onDelete: Cascade)

  // Classification results
  type          ProjectType
  complexity    String?         // low, medium, high
  scope         Json?           // { features: [], technologies: [], deliverables: [] }

  // Current state
  currentPhase  WorkflowPhase   @default(classification)
  status        WorkflowStatus  @default(running)

  // Team configuration
  teamConfig    Json            // { teamType: string, agents: [], roles: {} }

  // Phase tracking
  phaseHistory  Json[]          @default([])

  // Relations
  checkpoints   Checkpoint[]
  debates       Debate[]
  turns         Turn[]          // Turns created by this workflow

  // Timestamps
  startedAt     DateTime        @default(now())
  completedAt   DateTime?

  createdAt     DateTime        @default(now())
  updatedAt     DateTime        @updatedAt
}

model Checkpoint {
  id            String          @id @default(uuid())
  workflowId    String
  workflow      Workflow        @relation(fields: [workflowId], references: [id], onDelete: Cascade)

  phase         WorkflowPhase

  // Compressed summary for LLM context
  summary       Json            // { objective, completedPhases, keyDecisions, currentState }

  // Full state stored for recovery
  fullState     Json            // { researchFindings, brainstormLog, plan, artifacts }

  // Resume prompt for LLM
  resumePrompt  String          @db.Text

  createdAt     DateTime        @default(now())

  @@index([workflowId])
}

model Debate {
  id            String          @id @default(uuid())
  workflowId    String
  workflow      Workflow        @relation(fields: [workflowId], references: [id], onDelete: Cascade)

  topic         String
  phase         WorkflowPhase

  // Array of debate rounds
  rounds        Json[]          @default([])

  // Final outcome
  outcome       Json?           // { decision, confidence, rationale, dissents }

  // Status
  status        String          @default("in_progress") // in_progress, consensus, tiebreak, failed

  createdAt     DateTime        @default(now())
  updatedAt     DateTime        @updatedAt

  messages      AgentMessage[]

  @@index([workflowId])
}

model AgentMessage {
  id            String          @id @default(uuid())

  // Can belong to debate or standalone turn
  debateId      String?
  debate        Debate?         @relation(fields: [debateId], references: [id], onDelete: Cascade)
  turnId        String?
  turn          Turn?           @relation(fields: [turnId], references: [id], onDelete: Cascade)

  agentName     String          // e.g., "visionary", "realist"
  role          String          // e.g., "brainstorm_team", "dev_team"
  content       String          @db.Text

  // For threaded discussions
  replyToId     String?
  replyTo       AgentMessage?   @relation("MessageReplies", fields: [replyToId], references: [id])
  replies       AgentMessage[]  @relation("MessageReplies")

  createdAt     DateTime        @default(now())

  @@index([debateId])
  @@index([turnId])
}

// Knowledge storage for learning (Phase 3 prep)
model Knowledge {
  id            String          @id @default(uuid())

  // Scope
  organizationId String?
  userId        String?
  global        Boolean         @default(false)

  // Content
  type          String          // pattern, mistake, preference, domain_knowledge
  category      String          // e.g., "react", "nestjs", "legal_belgian"
  content       String          @db.Text
  embedding     Float[]?        // For vector search (Phase 3)

  // Metadata
  confidence    Float           @default(0.5)
  usageCount    Int             @default(0)
  lastUsed      DateTime?

  // Source
  sourceProjectId String?
  sourceWorkflowId String?

  createdAt     DateTime        @default(now())
  updatedAt     DateTime        @updatedAt

  @@index([type, category])
  @@index([organizationId])
  @@index([userId])
}
```

### 1.2 Update Existing Models

```prisma
// Update Turn model to link to Workflow
model Turn {
  // ... existing fields ...

  // NEW: Link to workflow that created this turn
  workflowId    String?
  workflow      Workflow?       @relation(fields: [workflowId], references: [id])

  // NEW: Messages from agent discussions
  messages      AgentMessage[]

  // ... rest of existing fields ...
}

// Update Project model
model Project {
  // ... existing fields ...

  // NEW: One-to-one workflow relation
  workflow      Workflow?

  // ... rest of existing fields ...
}
```

### 1.3 Migration

```bash
cd apps/api
npx prisma migrate dev --name phase2_orchestration
```

---

## Step 2: New Module Structure

### 2.1 Create Module Directories

```bash
mkdir -p apps/api/src/modules/orchestrator
mkdir -p apps/api/src/modules/classifier
mkdir -p apps/api/src/modules/debate
mkdir -p apps/api/src/modules/checkpoint
mkdir -p apps/api/src/modules/research
```

### 2.2 Module Files to Create

```
apps/api/src/modules/
├── orchestrator/
│   ├── orchestrator.module.ts
│   ├── orchestrator.service.ts      # Main orchestration logic
│   ├── orchestrator.controller.ts   # API endpoints
│   ├── orchestrator.processor.ts    # BullMQ worker
│   ├── orchestrator.queue.ts        # Queue setup
│   ├── phases/
│   │   ├── research.phase.ts
│   │   ├── brainstorm.phase.ts
│   │   ├── planning.phase.ts
│   │   ├── execution.phase.ts
│   │   └── delivery.phase.ts
│   └── dto/
│       ├── start-workflow.dto.ts
│       └── workflow-status.dto.ts
│
├── classifier/
│   ├── classifier.module.ts
│   ├── classifier.service.ts        # LLM-based classification
│   ├── team-definitions.ts          # Team type configs
│   └── dto/
│       └── classification-result.dto.ts
│
├── debate/
│   ├── debate.module.ts
│   ├── debate.service.ts            # Multi-agent debate logic
│   ├── debate.protocol.ts           # Debate rules and flow
│   ├── personas/
│   │   ├── visionary.persona.ts
│   │   ├── realist.persona.ts
│   │   ├── risk-analyst.persona.ts
│   │   ├── innovator.persona.ts
│   │   └── pragmatist.persona.ts
│   └── dto/
│       └── debate-outcome.dto.ts
│
├── checkpoint/
│   ├── checkpoint.module.ts
│   ├── checkpoint.service.ts        # Save/restore state
│   ├── summarizer.service.ts        # Compress state for LLM
│   └── dto/
│       └── checkpoint.dto.ts
│
└── research/
    ├── research.module.ts
    ├── research.service.ts          # Web search orchestration
    ├── providers/
    │   ├── tavily.provider.ts
    │   └── serper.provider.ts
    └── dto/
        └── search-result.dto.ts
```

---

## Step 3: Core Implementation

### 3.1 Orchestrator Service

`apps/api/src/modules/orchestrator/orchestrator.service.ts`:

```typescript
import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { ClassifierService } from '../classifier/classifier.service';
import { CheckpointService } from '../checkpoint/checkpoint.service';
import { NotificationsService } from '../notifications/notifications.service';
import { WorkflowPhase, WorkflowStatus } from '@prisma/client';

type AuthUser = { id: string; email: string; name: string };

@Injectable()
export class OrchestratorService {
  private readonly logger = new Logger(OrchestratorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly classifier: ClassifierService,
    private readonly checkpoint: CheckpointService,
    private readonly notifications: NotificationsService,
    @InjectQueue('orchestrator') private readonly queue: Queue,
  ) {}

  /**
   * Start a new autonomous workflow from user input
   */
  async startWorkflow(user: AuthUser, projectId: string, objective: string) {
    // 1. Classify the project
    const classification = await this.classifier.classify(objective);

    this.logger.log(
      `Classified "${objective.slice(0, 50)}..." as ${classification.type} (${classification.teamType})`,
    );

    // 2. Create workflow record
    const workflow = await this.prisma.workflow.create({
      data: {
        projectId,
        type: classification.type,
        complexity: classification.complexity,
        scope: classification.scope,
        currentPhase: WorkflowPhase.research,
        status: WorkflowStatus.running,
        teamConfig: {
          teamType: classification.teamType,
          agents: classification.agents,
          roles: classification.roles,
        },
      },
    });

    // 3. Update project intent
    await this.prisma.project.update({
      where: { id: projectId },
      data: { intent: objective },
    });

    // 4. Queue the first phase
    await this.queue.add('run-phase', {
      workflowId: workflow.id,
      phase: WorkflowPhase.research,
    });

    // 5. Notify clients
    this.notifications.emitWorkflowStarted({
      workflowId: workflow.id,
      projectId,
      phase: WorkflowPhase.research,
    });

    return workflow;
  }

  /**
   * Process a workflow phase
   */
  async runPhase(workflowId: string, phase: WorkflowPhase) {
    const workflow = await this.prisma.workflow.findUnique({
      where: { id: workflowId },
      include: { project: true, checkpoints: true },
    });

    if (!workflow || workflow.status !== WorkflowStatus.running) {
      return;
    }

    this.logger.log(`Running phase ${phase} for workflow ${workflowId}`);

    try {
      // Execute phase based on type
      let result;
      switch (phase) {
        case WorkflowPhase.research:
          result = await this.executeResearchPhase(workflow);
          break;
        case WorkflowPhase.brainstorm:
          result = await this.executeBrainstormPhase(workflow);
          break;
        case WorkflowPhase.planning:
          result = await this.executePlanningPhase(workflow);
          break;
        case WorkflowPhase.execution:
          result = await this.executeExecutionPhase(workflow);
          break;
        case WorkflowPhase.delivery:
          result = await this.executeDeliveryPhase(workflow);
          break;
      }

      // Save checkpoint
      await this.checkpoint.save(workflow, phase, result);

      // Update workflow with phase history
      const nextPhase = this.getNextPhase(phase);
      await this.prisma.workflow.update({
        where: { id: workflowId },
        data: {
          currentPhase: nextPhase,
          phaseHistory: {
            push: {
              phase,
              completedAt: new Date().toISOString(),
              summary: result.summary,
            },
          },
          ...(nextPhase === WorkflowPhase.complete && {
            status: WorkflowStatus.completed,
            completedAt: new Date(),
          }),
        },
      });

      // Queue next phase or complete
      if (nextPhase !== WorkflowPhase.complete) {
        await this.queue.add('run-phase', {
          workflowId,
          phase: nextPhase,
        });
      }

      // Notify clients
      this.notifications.emitPhaseCompleted({
        workflowId,
        projectId: workflow.projectId,
        phase,
        nextPhase,
      });

    } catch (error) {
      this.logger.error(`Phase ${phase} failed: ${error.message}`);

      await this.prisma.workflow.update({
        where: { id: workflowId },
        data: {
          status: WorkflowStatus.failed,
          phaseHistory: {
            push: {
              phase,
              failedAt: new Date().toISOString(),
              error: error.message,
            },
          },
        },
      });

      this.notifications.emitWorkflowFailed({
        workflowId,
        projectId: workflow.projectId,
        phase,
        error: error.message,
      });
    }
  }

  private getNextPhase(current: WorkflowPhase): WorkflowPhase {
    const order = [
      WorkflowPhase.research,
      WorkflowPhase.brainstorm,
      WorkflowPhase.planning,
      WorkflowPhase.execution,
      WorkflowPhase.delivery,
      WorkflowPhase.complete,
    ];
    const idx = order.indexOf(current);
    return order[idx + 1] || WorkflowPhase.complete;
  }

  // Phase implementations would be in separate files
  private async executeResearchPhase(workflow) { /* ... */ }
  private async executeBrainstormPhase(workflow) { /* ... */ }
  private async executePlanningPhase(workflow) { /* ... */ }
  private async executeExecutionPhase(workflow) { /* ... */ }
  private async executeDeliveryPhase(workflow) { /* ... */ }
}
```

### 3.2 Classifier Service

`apps/api/src/modules/classifier/classifier.service.ts`:

```typescript
import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { ProjectType } from '@prisma/client';
import { TEAM_DEFINITIONS } from './team-definitions';

export interface ClassificationResult {
  type: ProjectType;
  teamType: string;
  complexity: 'low' | 'medium' | 'high';
  scope: {
    features: string[];
    technologies: string[];
    deliverables: string[];
  };
  agents: string[];
  roles: Record<string, string>;
  clarifyingQuestions: string[] | null;
}

@Injectable()
export class ClassifierService {
  private readonly logger = new Logger(ClassifierService.name);
  private readonly client: Anthropic;

  constructor() {
    this.client = new Anthropic({
      apiKey: process.env.CLAUDE_API_KEY,
    });
  }

  async classify(objective: string): Promise<ClassificationResult> {
    const prompt = `You are a project classifier. Analyze this user request and determine the type of project and team needed.

USER REQUEST: "${objective}"

Classify into one of these types:
- software_development: Building apps, websites, APIs, tools
- legal: Contracts, compliance, audits, regulations
- research: Analysis, investigation, reports, studies
- creative: Writing, design, content creation

Respond with ONLY valid JSON:
{
  "type": "software_development|legal|research|creative",
  "teamType": "development|legal|research|creative",
  "complexity": "low|medium|high",
  "scope": {
    "features": ["list", "of", "main", "features"],
    "technologies": ["relevant", "technologies"],
    "deliverables": ["expected", "outputs"]
  },
  "clarifyingQuestions": null or ["questions if truly ambiguous"]
}`;

    const response = await this.client.messages.create({
      model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = response.content[0].type === 'text' ? response.content[0].text : '';
    const parsed = JSON.parse(text.replace(/```json?\n?/g, '').replace(/```/g, ''));

    // Get team definition
    const teamDef = TEAM_DEFINITIONS[parsed.teamType] || TEAM_DEFINITIONS.development;

    return {
      ...parsed,
      agents: teamDef.agents,
      roles: teamDef.roles,
    };
  }
}
```

### 3.3 Team Definitions

`apps/api/src/modules/classifier/team-definitions.ts`:

```typescript
export const TEAM_DEFINITIONS = {
  development: {
    agents: [
      'architect',
      'frontend_developer',
      'backend_developer',
      'qa_engineer',
      'security_engineer',
      'devops_engineer',
    ],
    roles: {
      architect: 'Designs system architecture and makes technical decisions',
      frontend_developer: 'Implements user interfaces and client-side logic',
      backend_developer: 'Implements APIs, business logic, and data layer',
      qa_engineer: 'Tests code and ensures quality standards',
      security_engineer: 'Reviews for vulnerabilities and implements security',
      devops_engineer: 'Handles deployment, CI/CD, and infrastructure',
    },
    brainstormTeam: ['visionary', 'realist', 'risk_analyst', 'pragmatist'],
  },

  legal: {
    agents: [
      'legal_researcher',
      'compliance_expert',
      'document_drafter',
      'legal_reviewer',
    ],
    roles: {
      legal_researcher: 'Researches relevant laws and precedents',
      compliance_expert: 'Ensures regulatory compliance',
      document_drafter: 'Drafts legal documents and contracts',
      legal_reviewer: 'Reviews for accuracy and completeness',
    },
    brainstormTeam: ['cautious_advisor', 'pragmatic_counsel', 'risk_assessor'],
  },

  research: {
    agents: [
      'research_analyst',
      'data_collector',
      'critical_reviewer',
      'synthesizer',
    ],
    roles: {
      research_analyst: 'Analyzes data and identifies patterns',
      data_collector: 'Gathers information from various sources',
      critical_reviewer: 'Challenges assumptions and findings',
      synthesizer: 'Combines findings into coherent conclusions',
    },
    brainstormTeam: ['hypothesis_generator', 'skeptic', 'integrator'],
  },

  creative: {
    agents: [
      'creative_writer',
      'editor',
      'fact_checker',
      'designer',
    ],
    roles: {
      creative_writer: 'Creates original content',
      editor: 'Refines and improves content',
      fact_checker: 'Verifies accuracy of claims',
      designer: 'Creates visual elements and layouts',
    },
    brainstormTeam: ['visionary', 'critic', 'audience_advocate'],
  },
};

export const BRAINSTORM_PERSONAS = {
  visionary: {
    name: 'Visionary',
    systemPrompt: `You are the Visionary in a brainstorming session. Your role is to:
- Think big and propose ambitious solutions
- Focus on long-term potential and innovation
- Challenge the team to aim higher
- Propose cutting-edge approaches

Be enthusiastic but listen to concerns from others.`,
  },

  realist: {
    name: 'Realist',
    systemPrompt: `You are the Realist in a brainstorming session. Your role is to:
- Ground discussions in practical constraints
- Point out implementation challenges
- Suggest achievable alternatives to ambitious ideas
- Focus on what can actually be delivered

Be constructive, not dismissive. Offer solutions, not just problems.`,
  },

  risk_analyst: {
    name: 'Risk Analyst',
    systemPrompt: `You are the Risk Analyst in a brainstorming session. Your role is to:
- Identify potential risks and failure modes
- Consider security, scalability, and maintenance
- Evaluate technical debt implications
- Suggest mitigations for identified risks

Be thorough but not paralyzing. Risk awareness, not risk avoidance.`,
  },

  pragmatist: {
    name: 'Pragmatist',
    systemPrompt: `You are the Pragmatist in a brainstorming session. Your role is to:
- Find the middle ground between ambition and practicality
- Propose phased approaches and MVPs
- Break ties when the team can't agree
- Focus on delivering value incrementally

You have the final say if consensus isn't reached after 5 rounds.`,
  },

  innovator: {
    name: 'Innovator',
    systemPrompt: `You are the Innovator in a brainstorming session. Your role is to:
- Suggest creative and unconventional approaches
- Challenge conventional thinking
- Bring ideas from other domains
- Ask "what if" questions

Push boundaries while remaining relevant to the goal.`,
  },
};
```

### 3.4 Debate Service

`apps/api/src/modules/debate/debate.service.ts`:

```typescript
import { Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { PrismaService } from '../../prisma/prisma.service';
import { BRAINSTORM_PERSONAS } from '../classifier/team-definitions';

interface DebateMessage {
  agent: string;
  content: string;
  replyTo?: string;
}

interface DebateOutcome {
  decision: string;
  confidence: number;
  rationale: string;
  dissents: string[];
}

@Injectable()
export class DebateService {
  private readonly logger = new Logger(DebateService.name);
  private readonly client: Anthropic;
  private readonly MAX_ROUNDS = 5;

  constructor(private readonly prisma: PrismaService) {
    this.client = new Anthropic({
      apiKey: process.env.CLAUDE_API_KEY,
    });
  }

  async runDebate(
    workflowId: string,
    topic: string,
    context: string,
    agents: string[],
  ): Promise<DebateOutcome> {
    // Create debate record
    const debate = await this.prisma.debate.create({
      data: {
        workflowId,
        topic,
        phase: 'brainstorm',
        status: 'in_progress',
      },
    });

    const rounds: DebateMessage[][] = [];
    let consensus = false;

    for (let round = 1; round <= this.MAX_ROUNDS && !consensus; round++) {
      this.logger.log(`Debate ${debate.id}: Round ${round}`);

      const roundMessages: DebateMessage[] = [];

      // Each agent responds
      for (const agentName of agents) {
        const persona = BRAINSTORM_PERSONAS[agentName];
        if (!persona) continue;

        const previousRounds = rounds.flat();
        const response = await this.getAgentResponse(
          persona,
          topic,
          context,
          previousRounds,
          round,
        );

        roundMessages.push({
          agent: agentName,
          content: response,
        });

        // Store message
        await this.prisma.agentMessage.create({
          data: {
            debateId: debate.id,
            agentName,
            role: 'brainstorm_team',
            content: response,
          },
        });
      }

      rounds.push(roundMessages);

      // Check for consensus
      consensus = await this.checkConsensus(topic, rounds);

      // Update debate record
      await this.prisma.debate.update({
        where: { id: debate.id },
        data: { rounds },
      });
    }

    // Synthesize outcome
    const outcome = await this.synthesizeOutcome(topic, rounds, consensus);

    // Update debate with outcome
    await this.prisma.debate.update({
      where: { id: debate.id },
      data: {
        outcome,
        status: consensus ? 'consensus' : 'tiebreak',
      },
    });

    return outcome;
  }

  private async getAgentResponse(
    persona: { name: string; systemPrompt: string },
    topic: string,
    context: string,
    previousMessages: DebateMessage[],
    round: number,
  ): Promise<string> {
    const historyText = previousMessages
      .map((m) => `${m.agent}: ${m.content}`)
      .join('\n\n');

    const prompt = `${context}

TOPIC FOR DISCUSSION: ${topic}

${historyText ? `PREVIOUS DISCUSSION:\n${historyText}\n\n` : ''}

This is round ${round}. Provide your perspective as the ${persona.name}.
${round > 1 ? 'Respond to points made by others and refine your position.' : ''}

Keep your response focused and under 200 words.`;

    const response = await this.client.messages.create({
      model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
      max_tokens: 512,
      system: persona.systemPrompt,
      messages: [{ role: 'user', content: prompt }],
    });

    return response.content[0].type === 'text' ? response.content[0].text : '';
  }

  private async checkConsensus(
    topic: string,
    rounds: DebateMessage[][],
  ): Promise<boolean> {
    const lastRound = rounds[rounds.length - 1];

    const prompt = `Analyze this debate round and determine if there is consensus (80%+ agreement).

TOPIC: ${topic}

LATEST POSITIONS:
${lastRound.map((m) => `${m.agent}: ${m.content}`).join('\n\n')}

Respond with ONLY: "CONSENSUS" or "NO_CONSENSUS"`;

    const response = await this.client.messages.create({
      model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
      max_tokens: 50,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = response.content[0].type === 'text' ? response.content[0].text : '';
    return text.includes('CONSENSUS') && !text.includes('NO_CONSENSUS');
  }

  private async synthesizeOutcome(
    topic: string,
    rounds: DebateMessage[][],
    hadConsensus: boolean,
  ): Promise<DebateOutcome> {
    const allMessages = rounds.flat();

    const prompt = `Synthesize the outcome of this debate.

TOPIC: ${topic}

FULL DISCUSSION:
${allMessages.map((m) => `${m.agent}: ${m.content}`).join('\n\n')}

${hadConsensus ? 'The team reached consensus.' : 'No consensus was reached. The Pragmatist breaks the tie.'}

Respond with ONLY valid JSON:
{
  "decision": "The final decision/approach chosen",
  "confidence": 0.0-1.0,
  "rationale": "Why this decision was made",
  "dissents": ["Any significant disagreements that were noted"]
}`;

    const response = await this.client.messages.create({
      model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
      max_tokens: 512,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = response.content[0].type === 'text' ? response.content[0].text : '';
    return JSON.parse(text.replace(/```json?\n?/g, '').replace(/```/g, ''));
  }
}
```

---

## Step 4: API Endpoints

### 4.1 Orchestrator Controller

`apps/api/src/modules/orchestrator/orchestrator.controller.ts`:

```typescript
import { Body, Controller, Get, Param, Post, Headers } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { OrchestratorService } from './orchestrator.service';
import { StartWorkflowDto } from './dto/start-workflow.dto';

@ApiTags('workflows')
@ApiBearerAuth()
@Controller('api/v1')
export class OrchestratorController {
  constructor(
    private readonly authService: AuthService,
    private readonly orchestratorService: OrchestratorService,
  ) {}

  @Post('workflows')
  @ApiOperation({ summary: 'Start a new autonomous workflow' })
  async startWorkflow(
    @Headers('authorization') authHeader: string,
    @Body() dto: StartWorkflowDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.orchestratorService.startWorkflow(
      user,
      dto.projectId,
      dto.objective,
    );
  }

  @Get('workflows/:id')
  @ApiOperation({ summary: 'Get workflow status' })
  async getWorkflow(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.orchestratorService.getWorkflow(user, id);
  }

  @Get('workflows/:id/progress')
  @ApiOperation({ summary: 'Get detailed workflow progress' })
  async getProgress(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.orchestratorService.getProgress(user, id);
  }

  @Post('workflows/:id/pause')
  @ApiOperation({ summary: 'Pause a running workflow' })
  async pause(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.orchestratorService.pause(user, id);
  }

  @Post('workflows/:id/resume')
  @ApiOperation({ summary: 'Resume a paused workflow' })
  async resume(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.orchestratorService.resume(user, id);
  }

  @Post('workflows/:id/cancel')
  @ApiOperation({ summary: 'Cancel a workflow' })
  async cancel(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.orchestratorService.cancel(user, id);
  }

  @Post('classify')
  @ApiOperation({ summary: 'Preview project classification without starting workflow' })
  async classify(
    @Headers('authorization') authHeader: string,
    @Body() dto: { objective: string },
  ) {
    await this.authService.authenticate(authHeader);
    return this.orchestratorService.previewClassification(dto.objective);
  }
}
```

---

## Step 5: UI Changes

### 5.1 New Start Project Page

`apps/web/src/app/new/page.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { getTokens } from "@/lib/auth";

export default function NewProjectPage() {
  const router = useRouter();
  const [objective, setObjective] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startProject = async () => {
    const tokens = getTokens();
    if (!tokens?.accessToken || !objective.trim()) return;

    setLoading(true);
    setError(null);

    try {
      // First create a project
      const project = await apiFetch<{ id: string }>("/api/v1/projects", {
        token: tokens.accessToken,
        method: "POST",
        body: JSON.stringify({
          name: objective.slice(0, 50),
          intent: objective,
          organizationId: "...", // Get from context
        }),
      });

      // Then start the workflow
      const workflow = await apiFetch<{ id: string }>("/api/v1/workflows", {
        token: tokens.accessToken,
        method: "POST",
        body: JSON.stringify({
          projectId: project.id,
          objective,
        }),
      });

      router.push(`/workflows/${workflow.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start project");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen px-6 py-16">
      <div className="mx-auto max-w-2xl">
        <h1 className="text-4xl font-bold text-center mb-2">
          What do you want to build?
        </h1>
        <p className="text-center text-slate-600 mb-8">
          Describe your project and our AI team will take it from there.
        </p>

        <div className="glass-card p-8">
          <textarea
            className="field min-h-[200px] text-lg"
            placeholder="Build an Uber clone with real-time tracking, driver and rider apps, and Stripe payments..."
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            disabled={loading}
          />

          {error && (
            <p className="text-rose-600 text-sm mt-4">{error}</p>
          )}

          <button
            className="btn-primary w-full mt-6 text-lg py-4"
            onClick={startProject}
            disabled={loading || !objective.trim()}
          >
            {loading ? "Starting..." : "Start Project"}
          </button>

          <p className="text-xs text-slate-500 mt-4 text-center">
            Our AI team will research, brainstorm, plan, build, and deliver your project autonomously.
          </p>
        </div>
      </div>
    </main>
  );
}
```

### 5.2 Workflow Progress Page

`apps/web/src/app/workflows/[id]/page.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiBaseUrl, apiFetch } from "@/lib/api";
import { getTokens } from "@/lib/auth";
import { io, Socket } from "socket.io-client";

type Workflow = {
  id: string;
  currentPhase: string;
  status: string;
  type: string;
  phaseHistory: Array<{ phase: string; completedAt: string; summary: string }>;
  debates: Array<{ id: string; topic: string; status: string }>;
};

const PHASES = ["research", "brainstorm", "planning", "execution", "delivery"];

export default function WorkflowPage() {
  const params = useParams<{ id: string }>();
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [messages, setMessages] = useState<string[]>([]);

  useEffect(() => {
    const tokens = getTokens();
    if (!tokens?.accessToken || !params?.id) return;

    // Load workflow
    apiFetch<Workflow>(`/api/v1/workflows/${params.id}`, {
      token: tokens.accessToken,
    }).then(setWorkflow);

    // Connect to WebSocket for live updates
    const socket: Socket = io(`${apiBaseUrl}/ws`, {
      transports: ["websocket"],
    });

    socket.on("workflow.phase.completed", (event) => {
      if (event.workflowId === params.id) {
        setMessages((prev) => [...prev, `Phase ${event.phase} completed`]);
        // Reload workflow
        apiFetch<Workflow>(`/api/v1/workflows/${params.id}`, {
          token: tokens.accessToken,
        }).then(setWorkflow);
      }
    });

    socket.on("workflow.agent.message", (event) => {
      if (event.workflowId === params.id) {
        setMessages((prev) => [...prev, `${event.agent}: ${event.content.slice(0, 100)}...`]);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [params?.id]);

  if (!workflow) {
    return <div>Loading...</div>;
  }

  const currentPhaseIndex = PHASES.indexOf(workflow.currentPhase);

  return (
    <main className="min-h-screen px-6 py-12">
      <div className="mx-auto max-w-4xl">
        <header className="mb-8">
          <span className="tag">{workflow.type}</span>
          <h1 className="text-3xl font-bold mt-2">Workflow Progress</h1>
          <p className="text-slate-600">Status: {workflow.status}</p>
        </header>

        {/* Phase Progress */}
        <div className="glass-card p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">Phases</h2>
          <div className="flex gap-2">
            {PHASES.map((phase, idx) => (
              <div
                key={phase}
                className={`flex-1 p-3 rounded-lg text-center ${
                  idx < currentPhaseIndex
                    ? "bg-emerald-100 text-emerald-700"
                    : idx === currentPhaseIndex
                    ? "bg-blue-100 text-blue-700"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {phase}
              </div>
            ))}
          </div>
        </div>

        {/* Live Activity */}
        <div className="glass-card p-6">
          <h2 className="text-xl font-semibold mb-4">Live Activity</h2>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {messages.map((msg, idx) => (
              <div key={idx} className="text-sm p-2 bg-slate-50 rounded">
                {msg}
              </div>
            ))}
            {messages.length === 0 && (
              <p className="text-slate-500">Waiting for activity...</p>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
```

---

## Step 6: Environment Variables

Add to `apps/api/.env`:

```env
# Web Search (choose one)
TAVILY_API_KEY=your-tavily-key
# or
SERPER_API_KEY=your-serper-key

# Orchestrator settings
ORCHESTRATOR_MAX_PHASES=5
ORCHESTRATOR_PHASE_TIMEOUT_MS=300000
DEBATE_MAX_ROUNDS=5
```

---

## Step 7: Module Registration

Update `apps/api/src/app.module.ts`:

```typescript
import { OrchestratorModule } from './modules/orchestrator/orchestrator.module';
import { ClassifierModule } from './modules/classifier/classifier.module';
import { DebateModule } from './modules/debate/debate.module';
import { CheckpointModule } from './modules/checkpoint/checkpoint.module';
import { ResearchModule } from './modules/research/research.module';

@Module({
  imports: [
    // ... existing modules ...
    OrchestratorModule,
    ClassifierModule,
    DebateModule,
    CheckpointModule,
    ResearchModule,
  ],
})
export class AppModule {}
```

---

## Implementation Order

1. **Database**: Add Prisma models, run migration
2. **Classifier**: Implement project classification
3. **Orchestrator**: Basic phase state machine
4. **Checkpoint**: Save/restore state
5. **Debate**: Multi-agent discussion
6. **Research**: Web search integration
7. **Phase implementations**: Each phase executor
8. **UI**: New pages for workflow experience
9. **Testing**: E2E tests for autonomous flow

---

## Testing Strategy

### Unit Tests
- Classifier accuracy
- Debate consensus detection
- Checkpoint serialization

### Integration Tests
- Full workflow execution
- Phase transitions
- Failure recovery

### E2E Tests
- "Build a todo app" → working code
- "Write a contract" → legal document
- Pause/resume workflow
- Rollback to checkpoint

---

*This plan provides a concrete path from current infrastructure to autonomous execution.*
