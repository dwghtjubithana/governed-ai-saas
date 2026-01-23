import { Worker } from 'bullmq';
import {
  ActorType,
  ArtifactStorageType,
  Prisma,
  PrismaClient,
  TurnStatus,
  UsageType,
} from '@prisma/client';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import {
  S3Client,
  PutObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
} from '@aws-sdk/client-s3';
import { createHash } from 'crypto';
import { shutdownTurnQueue, turnQueue } from './turns.queue';
import { publishNotification } from '../notifications/notifications.bus';

const prisma = new PrismaClient();

// Agent definitions (matching agent-registry.service.ts)
const AGENTS = {
  Explorer: {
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
  Implementer: {
    name: 'Implementer',
    role: 'delivery',
    description: 'Executes and produces deliverables.',
    systemPrompt: `You are the Implementer agent in a governed AI workflow system.

Your role is to execute tasks and produce concrete deliverables. You excel at:
- Writing code, documentation, or other artifacts
- Building upon research and plans
- Executing step-by-step implementation
- Producing high-quality, production-ready output
- Following specifications precisely

When given an objective, focus on producing tangible results. Be precise, thorough, and follow best practices. If you need to make assumptions, state them clearly.`,
    temperature: 0.0,
    provider: 'openai',
    model: 'gpt-4o-mini',
  },
  Critic: {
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
    provider: 'openai',
    model: 'gpt-4o-mini',
  },
  Skeptic: {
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
};

// Routing rules for fallback
const ROUTING_RULES = [
  {
    agent: 'Explorer',
    keywords: [
      'explore',
      'investigate',
      'research',
      'compare',
      'options',
      'evaluate',
      'find',
      'discover',
    ],
  },
  {
    agent: 'Implementer',
    keywords: [
      'implement',
      'build',
      'create',
      'code',
      'deliver',
      'execute',
      'write',
      'develop',
    ],
  },
  {
    agent: 'Critic',
    keywords: [
      'review',
      'critique',
      'assess',
      'audit',
      'analyze',
      'check',
      'examine',
    ],
  },
  {
    agent: 'Skeptic',
    keywords: [
      'challenge',
      'risk',
      'assumption',
      'gap',
      'evidence',
      'validate',
      'verify',
    ],
  },
];

// LLM clients (lazy initialization)
let anthropicClient: Anthropic | null = null;
let openaiClient: OpenAI | null = null;
let s3Client: S3Client | null = null;
let s3Bucket: string = 'governed-artifacts';
let s3Enabled = false;

function getAnthropicClient(): Anthropic | null {
  if (anthropicClient) return anthropicClient;
  const apiKey = process.env.CLAUDE_API_KEY;
  if (apiKey) {
    anthropicClient = new Anthropic({ apiKey });
  }
  return anthropicClient;
}

function getOpenAIClient(): OpenAI | null {
  if (openaiClient) return openaiClient;
  const apiKey = process.env.OPENAI_API_KEY;
  if (apiKey) {
    openaiClient = new OpenAI({ apiKey });
  }
  return openaiClient;
}

async function getS3Client(): Promise<S3Client | null> {
  if (s3Client) return s3Client;

  const endpoint = process.env.S3_ENDPOINT;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  const region = process.env.S3_REGION || 'us-east-1';
  s3Bucket = process.env.S3_BUCKET || 'governed-artifacts';

  if (endpoint && accessKeyId && secretAccessKey) {
    s3Client = new S3Client({
      endpoint,
      region,
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: true,
    });
    s3Enabled = true;
  } else if (accessKeyId && secretAccessKey) {
    s3Client = new S3Client({
      region,
      credentials: { accessKeyId, secretAccessKey },
    });
    s3Enabled = true;
  }

  if (s3Client) {
    try {
      await s3Client.send(new HeadBucketCommand({ Bucket: s3Bucket }));
    } catch (error: unknown) {
      const err = error as { name?: string };
      if (err.name === 'NotFound' || err.name === 'NoSuchBucket') {
        await s3Client.send(new CreateBucketCommand({ Bucket: s3Bucket }));
      }
    }
  }

  return s3Client;
}

// Create an artifact from agent output
async function createArtifact(
  projectId: string,
  turnId: string,
  agentName: string,
  content: string,
): Promise<{ artifactId: string; versionId: string } | null> {
  const buffer = Buffer.from(content);
  const checksum = createHash('sha256').update(buffer).digest('hex');
  const sizeBytes = buffer.length;
  const path = `turns/${turnId}/${agentName.toLowerCase()}-output.md`;

  const client = await getS3Client();
  const storageType = s3Enabled
    ? ArtifactStorageType.s3
    : ArtifactStorageType.db;

  // Create or get artifact
  let artifact = await prisma.artifact.findUnique({
    where: { projectId_path: { projectId, path } },
    include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
  });

  if (!artifact) {
    artifact = await prisma.artifact.create({
      data: { projectId, path, storageType },
      include: { versions: true },
    });
  }

  // Check if content changed
  const latestVersion = artifact.versions[0];
  if (latestVersion && latestVersion.checksum === checksum) {
    return { artifactId: artifact.id, versionId: latestVersion.id };
  }

  const nextVersion = latestVersion ? latestVersion.version + 1 : 1;

  // Upload to S3 if enabled
  if (client && s3Enabled) {
    const key = `projects/${projectId}/artifacts/${artifact.id}/v${nextVersion}`;
    await client.send(
      new PutObjectCommand({
        Bucket: s3Bucket,
        Key: key,
        Body: buffer,
        ContentType: 'text/markdown',
        Metadata: { checksum },
      }),
    );
  }

  // Create version (store content in DB if not using S3)
  const version = await prisma.artifactVersion.create({
    data: {
      artifactId: artifact.id,
      turnId,
      checksum,
      sizeBytes,
      version: nextVersion,
      content: s3Enabled ? null : new Uint8Array(buffer),
    },
  });

  return { artifactId: artifact.id, versionId: version.id };
}

// Route to best agent using LLM or fallback to rules
async function routeToAgent(objective: string): Promise<{
  agent: string;
  confidence: number;
  rationale: string;
  usedLlm: boolean;
}> {
  const client = getAnthropicClient();

  if (client) {
    try {
      const agentsSummary = Object.values(AGENTS)
        .map((a) => `- ${a.name} (${a.role}): ${a.description}`)
        .join('\n');

      const response = await client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 256,
        messages: [
          {
            role: 'user',
            content: `You are a routing supervisor. Select the best agent for this objective.

Available agents:
${agentsSummary}

Respond with ONLY valid JSON:
{
  "agent": "<agent name>",
  "confidence": <0-1>,
  "rationale": "<brief explanation>"
}

Objective: ${objective}`,
          },
        ],
      });

      const text =
        response.content[0].type === 'text' ? response.content[0].text : '';
      let jsonText = text.trim();
      if (jsonText.startsWith('```')) {
        jsonText = jsonText.replace(/```json?\n?/g, '').replace(/```/g, '');
      }

      const parsed = JSON.parse(jsonText) as {
        agent: string;
        confidence: number;
        rationale: string;
      };

      if (AGENTS[parsed.agent as keyof typeof AGENTS]) {
        return {
          agent: parsed.agent,
          confidence: Math.min(1, Math.max(0, parsed.confidence)),
          rationale: parsed.rationale,
          usedLlm: true,
        };
      }
    } catch {
      // Fall through to rule-based routing
    }
  }

  // Rule-based fallback
  const normalized = objective.toLowerCase();
  for (const rule of ROUTING_RULES) {
    if (rule.keywords.some((kw) => normalized.includes(kw))) {
      return {
        agent: rule.agent,
        confidence: 0.65,
        rationale: `Matched keywords for ${rule.agent} role.`,
        usedLlm: false,
      };
    }
  }

  return {
    agent: 'Explorer',
    confidence: 0.4,
    rationale: 'Default fallback to Explorer.',
    usedLlm: false,
  };
}

// Execute agent with real LLM call
async function executeAgent(
  agent: (typeof AGENTS)[keyof typeof AGENTS],
  objective: string,
): Promise<{
  output: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  costEstimateUsd: number;
}> {
  const startTime = Date.now();
  const prompt = `${agent.systemPrompt}

## Your Objective
${objective}

## Instructions
Complete the objective above according to your role as ${agent.name}. Provide a thorough, well-structured response.`;

  if (agent.provider === 'anthropic') {
    const client = getAnthropicClient();
    if (client) {
      const response = await client.messages.create({
        model: agent.model,
        max_tokens: 4096,
        messages: [{ role: 'user', content: prompt }],
      });

      const text =
        response.content[0].type === 'text' ? response.content[0].text : '';
      const latencyMs = Date.now() - startTime;
      const promptTokens = response.usage.input_tokens;
      const completionTokens = response.usage.output_tokens;
      // Claude Sonnet 4 pricing: $3/1M input, $15/1M output
      const costEstimateUsd =
        (promptTokens * 3) / 1_000_000 + (completionTokens * 15) / 1_000_000;

      return {
        output: text,
        promptTokens,
        completionTokens,
        latencyMs,
        costEstimateUsd,
      };
    }
  } else if (agent.provider === 'openai') {
    const client = getOpenAIClient();
    if (client) {
      const response = await client.chat.completions.create({
        model: agent.model,
        max_tokens: 4096,
        temperature: agent.temperature,
        messages: [{ role: 'user', content: prompt }],
      });

      const text = response.choices[0]?.message?.content ?? '';
      const latencyMs = Date.now() - startTime;
      const promptTokens = response.usage?.prompt_tokens ?? 0;
      const completionTokens = response.usage?.completion_tokens ?? 0;
      // GPT-4o-mini pricing: $0.15/1M input, $0.60/1M output
      const costEstimateUsd =
        (promptTokens * 0.15) / 1_000_000 +
        (completionTokens * 0.6) / 1_000_000;

      return {
        output: text,
        promptTokens,
        completionTokens,
        latencyMs,
        costEstimateUsd,
      };
    }
  }

  // Stub fallback if no API keys
  const latencyMs = Date.now() - startTime;
  return {
    output: `[${agent.name} stub response] Objective: ${objective}. Set API keys to enable real execution.`,
    promptTokens: Math.ceil(prompt.length / 4),
    completionTokens: 20,
    latencyMs,
    costEstimateUsd: 0,
  };
}

export const turnWorker = new Worker(
  'turns',
  async (job) => {
    const { turnId } = job.data as { turnId: string };
    const turn = await prisma.turn.findUnique({ where: { id: turnId } });
    if (!turn) {
      return;
    }
    const project = await prisma.project.findUnique({
      where: { id: turn.projectId },
      select: { organizationId: true },
    });
    if (!project) {
      return;
    }

    const startedAt = new Date();
    await prisma.turn.update({
      where: { id: turnId },
      data: {
        status: TurnStatus.executing,
        startedAt,
      },
    });

    await publishNotification('turn.status', {
      turnId,
      projectId: turn.projectId,
      status: TurnStatus.executing,
      phase: turn.phase,
      updatedAt: new Date().toISOString(),
    });

    await prisma.auditEvent.create({
      data: {
        organizationId: project.organizationId,
        projectId: turn.projectId,
        action: 'turn:executing',
        actorId: turn.createdById,
        actorType: ActorType.user,
        resourceType: 'turn',
        resourceId: turnId,
        metadata: { turnNumber: turn.turnNumber } as Prisma.InputJsonValue,
      },
    });

    try {
      // Step 1: Route to the best agent
      const routing = await routeToAgent(turn.objective);
      const agent = AGENTS[routing.agent as keyof typeof AGENTS];

      // Step 2: Store routing decision
      await prisma.routingDecision.upsert({
        where: { turnId },
        create: {
          turnId,
          agent: routing.agent,
          confidence: routing.confidence,
          rationale: routing.rationale,
          metadata: { usedLlm: routing.usedLlm } as Prisma.InputJsonValue,
        },
        update: {
          agent: routing.agent,
          confidence: routing.confidence,
          rationale: routing.rationale,
          metadata: { usedLlm: routing.usedLlm } as Prisma.InputJsonValue,
        },
      });

      // Step 3: Update turn with selected agent
      await prisma.turn.update({
        where: { id: turnId },
        data: { agentName: routing.agent },
      });

      // Step 4: Execute the agent
      const execution = await executeAgent(agent, turn.objective);

      const completedAt = new Date();
      const durationMs = completedAt.getTime() - startedAt.getTime();

      // Step 5: Create artifact from agent output
      const artifactResult = await createArtifact(
        turn.projectId,
        turnId,
        agent.name,
        execution.output,
      );
      const artifacts = artifactResult
        ? [
            {
              id: artifactResult.artifactId,
              versionId: artifactResult.versionId,
              path: `turns/${turnId}/${agent.name.toLowerCase()}-output.md`,
            },
          ]
        : [];

      // Step 6: Complete the turn
      const completedTurn = await prisma.turn.update({
        where: { id: turnId },
        data: {
          status: TurnStatus.completed,
          completedAt,
          durationMs,
          manifest: {
            version: '1.0',
            agent: agent.name,
            provider: agent.provider,
            model: agent.model,
            routing: {
              confidence: routing.confidence,
              rationale: routing.rationale,
              usedLlm: routing.usedLlm,
            },
            execution: {
              promptTokens: execution.promptTokens,
              completionTokens: execution.completionTokens,
              totalTokens: execution.promptTokens + execution.completionTokens,
              latencyMs: execution.latencyMs,
              costEstimateUsd: execution.costEstimateUsd,
            },
            output: execution.output,
            artifacts,
          } as Prisma.InputJsonValue,
        },
      });

      await publishNotification('turn.status', {
        turnId: completedTurn.id,
        projectId: completedTurn.projectId,
        status: completedTurn.status,
        phase: completedTurn.phase,
        updatedAt:
          completedTurn.completedAt?.toISOString() ?? new Date().toISOString(),
      });

      await prisma.auditEvent.create({
        data: {
          organizationId: project.organizationId,
          projectId: completedTurn.projectId,
          action: 'turn:completed',
          actorId: completedTurn.createdById,
          actorType: ActorType.user,
          resourceType: 'turn',
          resourceId: completedTurn.id,
          metadata: {
            durationMs,
            agent: agent.name,
            tokensUsed: execution.promptTokens + execution.completionTokens,
          } as Prisma.InputJsonValue,
        },
      });

      // Record usage for turn
      await prisma.usageRecord.create({
        data: {
          organizationId: project.organizationId,
          projectId: completedTurn.projectId,
          turnId: completedTurn.id,
          type: UsageType.turn,
          quantity: 1,
          metadata: {
            agent: agent.name,
          } as Prisma.InputJsonValue,
        },
      });

      // Record usage for tokens
      if (execution.promptTokens + execution.completionTokens > 0) {
        await prisma.usageRecord.create({
          data: {
            organizationId: project.organizationId,
            projectId: completedTurn.projectId,
            turnId: completedTurn.id,
            type: UsageType.token,
            quantity: execution.promptTokens + execution.completionTokens,
            metadata: {
              promptTokens: execution.promptTokens,
              completionTokens: execution.completionTokens,
              costEstimateUsd: execution.costEstimateUsd,
            } as Prisma.InputJsonValue,
          },
        });
      }
    } catch (error) {
      // Mark turn as failed
      await prisma.turn.update({
        where: { id: turnId },
        data: {
          status: TurnStatus.failed,
          manifest: {
            version: '1.0',
            error: error instanceof Error ? error.message : String(error),
          } as Prisma.InputJsonValue,
        },
      });

      await publishNotification('turn.status', {
        turnId,
        projectId: turn.projectId,
        status: TurnStatus.failed,
        phase: turn.phase,
        updatedAt: new Date().toISOString(),
      });

      await prisma.auditEvent.create({
        data: {
          organizationId: project.organizationId,
          projectId: turn.projectId,
          action: 'turn:failed',
          actorId: turn.createdById,
          actorType: ActorType.user,
          resourceType: 'turn',
          resourceId: turnId,
          metadata: {
            error: error instanceof Error ? error.message : String(error),
          } as Prisma.InputJsonValue,
        },
      });

      throw error;
    }
  },
  { connection: turnQueue.opts.connection },
);

export async function shutdownTurnWorker(): Promise<void> {
  await turnWorker.close();
  await shutdownTurnQueue();
  await prisma.$disconnect();
}
