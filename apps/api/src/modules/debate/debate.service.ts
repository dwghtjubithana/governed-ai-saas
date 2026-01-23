import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter } from 'events';
import { DebateStatus, WorkflowPhase } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AgentsService } from '../agents/agents.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import {
  DebateParticipant,
  DebateMessage,
  DebateOutcome,
  StartDebateInput,
  DebateConfig,
  DEFAULT_DEBATE_CONFIG,
  AgentDebatePrompt,
} from './debate.types';

@Injectable()
export class DebateService {
  private readonly logger = new Logger(DebateService.name);
  private readonly debateEvents = new EventEmitter();

  constructor(
    private readonly prisma: PrismaService,
    private readonly agentsService: AgentsService,
    private readonly notifications: NotificationsGateway,
  ) {}

  async startDebate(input: StartDebateInput): Promise<string> {
    const { workflowId, topic, phase, participants, context, maxRounds } =
      input;

    // Get workflow to find projectId
    const workflow = await this.prisma.workflow.findUnique({
      where: { id: workflowId },
    });
    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    // Create debate record
    const debate = await this.prisma.debate.create({
      data: {
        workflowId,
        topic,
        phase,
        status: 'active',
        maxRounds: maxRounds || DEFAULT_DEBATE_CONFIG.maxRounds,
        currentRound: 0,
        participants: participants as any,
      },
    });

    this.logger.log(`Started debate ${debate.id} on topic: "${topic}"`);

    // Emit debate started event
    this.notifications.emitToProject(workflow.projectId, 'debate:started', {
      debateId: debate.id,
      workflowId,
      topic,
      participants: participants.map((p) => p.name),
    });

    // Start the debate execution asynchronously
    this.executeDebate(debate.id, participants, context);

    return debate.id;
  }

  async getDebate(debateId: string) {
    const debate = await this.prisma.debate.findUnique({
      where: { id: debateId },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        workflow: { select: { projectId: true } },
      },
    });

    if (!debate) {
      throw new NotFoundException('Debate not found');
    }

    return debate;
  }

  async getDebateMessages(debateId: string): Promise<DebateMessage[]> {
    const messages = await this.prisma.agentMessage.findMany({
      where: { debateId },
      orderBy: { createdAt: 'asc' },
    });

    return messages.map((m, index) => ({
      id: m.id,
      agentName: m.agentName,
      content: m.content,
      position: m.position as 'for' | 'against' | 'neutral' | 'compromise',
      replyToId: m.replyToId || undefined,
      confidence: m.confidence || 0,
      round: Math.floor(index / 5) + 1, // Approximate round based on message position
    }));
  }

  private async executeDebate(
    debateId: string,
    participants: DebateParticipant[],
    context: string,
  ): Promise<void> {
    // Get the debate to use its configured maxRounds, not the default
    const debateRecord = await this.prisma.debate.findUnique({
      where: { id: debateId },
    });

    const config: DebateConfig = {
      ...DEFAULT_DEBATE_CONFIG,
      maxRounds: debateRecord?.maxRounds || DEFAULT_DEBATE_CONFIG.maxRounds,
    };

    let currentRound = 1;
    const messages: DebateMessage[] = [];

    try {
      while (currentRound <= config.maxRounds) {
        this.logger.log(`Debate ${debateId}: Starting round ${currentRound}`);

        // Each participant contributes to the round
        for (const participant of participants) {
          const debate = await this.prisma.debate.findUnique({
            where: { id: debateId },
            include: { workflow: { select: { projectId: true } } },
          });

          if (!debate || debate.status !== 'active') {
            this.logger.log(`Debate ${debateId} is no longer active`);
            return;
          }

          // Generate agent's response
          const response = await this.generateAgentResponse({
            agentName: participant.name,
            persona: participant.persona,
            topic: debate.topic,
            context,
            previousMessages: messages,
            round: currentRound,
            isInitial: messages.length === 0,
          });

          // Save message
          const savedMessage = await this.prisma.agentMessage.create({
            data: {
              debateId,
              agentName: participant.name,
              agentRole: participant.role,
              content: response.content,
              position: response.position,
              confidence: response.confidence,
              tokensUsed: response.tokensUsed,
            },
          });

          messages.push({
            id: savedMessage.id,
            agentName: participant.name,
            content: response.content,
            position: response.position as
              | 'for'
              | 'against'
              | 'neutral'
              | 'compromise',
            confidence: response.confidence,
            round: currentRound,
          });

          // Emit message event
          this.notifications.emitToProject(
            debate.workflow.projectId,
            'debate:message',
            {
              debateId,
              message: {
                agentName: participant.name,
                content: response.content,
                position: response.position,
                round: currentRound,
              },
            },
          );
        }

        // Update round count
        await this.prisma.debate.update({
          where: { id: debateId },
          data: { currentRound },
        });

        // Check for consensus
        const consensusResult = this.checkConsensus(
          messages,
          config.consensusThreshold,
        );

        if (consensusResult.hasConsensus) {
          await this.finalizeDebate(debateId, {
            consensus: true,
            decision: consensusResult.decision,
            rationale: consensusResult.rationale,
            agreement: consensusResult.agreement,
            dissent: consensusResult.dissent,
            tiebreakerUsed: false,
          });
          return;
        }

        currentRound++;
      }

      // No consensus reached - use tiebreaker
      this.logger.log(
        `Debate ${debateId}: No consensus after ${config.maxRounds} rounds, using tiebreaker`,
      );
      const tiebreakerResult = await this.runTiebreaker(
        debateId,
        messages,
        context,
        config,
      );
      await this.finalizeDebate(debateId, tiebreakerResult);
    } catch (error) {
      this.logger.error(`Debate ${debateId} failed: ${error}`);
      try {
        await this.prisma.debate.update({
          where: { id: debateId },
          data: {
            status: 'failed',
            completedAt: new Date(),
          },
        });
      } catch (updateError) {
        // Record may have been deleted (e.g. workflow cancelled during debate)
        this.logger.warn(`Could not mark debate ${debateId} as failed: record not found`);
      }
      // Emit internal event for waitForCompletion listeners
      this.debateEvents.emit(`debate:${debateId}`, { status: 'failed' });
    }
  }

  private async generateAgentResponse(prompt: AgentDebatePrompt): Promise<{
    content: string;
    position: string;
    confidence: number;
    tokensUsed: number;
  }> {
    const provider = this.agentsService.getProvider();

    const systemPrompt = this.buildAgentPrompt(prompt);

    try {
      const result = await provider.generate({
        prompt: systemPrompt,
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        temperature: 0.7, // Higher temperature for diverse opinions
        maxTokens: 1000,
        metadata: { task: 'debate', agent: prompt.agentName },
      });

      const parsed = this.parseAgentResponse(result.text);

      return {
        content: parsed.content,
        position: parsed.position,
        confidence: parsed.confidence,
        tokensUsed: result.usage.totalTokens,
      };
    } catch (error) {
      this.logger.error(
        `Failed to generate response for ${prompt.agentName}: ${error}`,
      );
      // Return a fallback response
      return {
        content: `[${prompt.agentName}] I need more information to form a complete opinion on this topic.`,
        position: 'neutral',
        confidence: 0.3,
        tokensUsed: 0,
      };
    }
  }

  private buildAgentPrompt(prompt: AgentDebatePrompt): string {
    const previousMessagesText =
      prompt.previousMessages.length > 0
        ? prompt.previousMessages
            .map((m) => `[${m.agentName}] (${m.position}): ${m.content}`)
            .join('\n\n')
        : 'No previous messages - you are starting the discussion.';

    return `You are ${prompt.agentName}, participating in a team discussion.

YOUR PERSONA:
${prompt.persona}

TOPIC FOR DISCUSSION:
${prompt.topic}

CONTEXT:
${prompt.context}

PREVIOUS MESSAGES IN THIS DISCUSSION:
${previousMessagesText}

ROUND: ${prompt.round}

YOUR TASK:
Provide your perspective on this topic. You should:
1. Stay true to your persona and expertise
2. Respond to or build upon previous messages
3. Be constructive and aim for team progress
4. Express your position clearly

Respond with a JSON object (and nothing else):
{
  "content": "Your response (2-4 sentences, focused and substantive)",
  "position": "for" | "against" | "neutral" | "compromise",
  "confidence": 0.0-1.0,
  "reasoning": "Brief explanation of why you hold this position"
}`;
  }

  private parseAgentResponse(response: string): {
    content: string;
    position: string;
    confidence: number;
  } {
    try {
      // Extract JSON from response
      let jsonStr = response;
      const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        jsonStr = jsonMatch[1];
      }

      const parsed = JSON.parse(jsonStr.trim());

      return {
        content: parsed.content || response,
        position: this.normalizePosition(parsed.position),
        confidence: Math.min(Math.max(parsed.confidence || 0.5, 0), 1),
      };
    } catch {
      // If parsing fails, return the raw response
      return {
        content: response,
        position: 'neutral',
        confidence: 0.5,
      };
    }
  }

  private normalizePosition(position: string): string {
    const normalized = position?.toLowerCase();
    const validPositions = ['for', 'against', 'neutral', 'compromise'];
    return validPositions.includes(normalized) ? normalized : 'neutral';
  }

  private checkConsensus(
    messages: DebateMessage[],
    threshold: number,
  ): {
    hasConsensus: boolean;
    decision: string;
    rationale: string;
    agreement: number;
    dissent: string[];
  } {
    if (messages.length < 2) {
      return {
        hasConsensus: false,
        decision: '',
        rationale: '',
        agreement: 0,
        dissent: [],
      };
    }

    // Get the most recent messages (last round)
    const uniqueAgents = new Set(messages.map((m) => m.agentName));
    const recentMessages = messages.slice(-uniqueAgents.size);

    // Count positions
    const positionCounts: Record<string, number> = {};
    const agentPositions: Record<string, string> = {};

    for (const msg of recentMessages) {
      positionCounts[msg.position] = (positionCounts[msg.position] || 0) + 1;
      agentPositions[msg.agentName] = msg.position;
    }

    // Find majority position
    const total = recentMessages.length;
    let majorityPosition = 'neutral';
    let majorityCount = 0;

    for (const [position, count] of Object.entries(positionCounts)) {
      if (count > majorityCount) {
        majorityCount = count;
        majorityPosition = position;
      }
    }

    const agreement = majorityCount / total;
    const hasConsensus = agreement >= threshold;

    // Find dissenters
    const dissent = Object.entries(agentPositions)
      .filter(([_, pos]) => pos !== majorityPosition)
      .map(([agent]) => agent);

    // Build decision from compromise or majority messages
    const compromiseMessages = recentMessages.filter(
      (m) => m.position === 'compromise',
    );
    const majorityMessages = recentMessages.filter(
      (m) => m.position === majorityPosition,
    );

    let decision = '';
    let rationale = '';

    if (compromiseMessages.length > 0) {
      decision = compromiseMessages[compromiseMessages.length - 1].content;
      rationale = 'Team reached a compromise position.';
    } else if (majorityMessages.length > 0) {
      decision = majorityMessages[majorityMessages.length - 1].content;
      rationale = `${Math.round(agreement * 100)}% of the team agreed on this approach.`;
    }

    return {
      hasConsensus,
      decision,
      rationale,
      agreement,
      dissent,
    };
  }

  private async runTiebreaker(
    debateId: string,
    messages: DebateMessage[],
    context: string,
    config: DebateConfig,
  ): Promise<DebateOutcome> {
    const debate = await this.prisma.debate.findUnique({
      where: { id: debateId },
    });

    if (!debate) {
      throw new NotFoundException('Debate not found');
    }

    const provider = this.agentsService.getProvider();

    const tiebreakerPrompt = `You are the ${config.tiebreakerAgent}, responsible for making a final decision when the team cannot reach consensus.

TOPIC:
${debate.topic}

CONTEXT:
${context}

DISCUSSION SUMMARY:
${messages.map((m) => `[${m.agentName}] (${m.position}): ${m.content}`).join('\n\n')}

Your job is to synthesize the best elements from all perspectives and make a pragmatic decision that the team can move forward with.

Respond with a JSON object:
{
  "decision": "The final decision (2-3 sentences)",
  "rationale": "Why this is the best path forward (1-2 sentences)",
  "acknowledgedConcerns": ["List of concerns from dissenters that were considered"]
}`;

    try {
      const result = await provider.generate({
        prompt: tiebreakerPrompt,
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-20250514',
        temperature: 0.3, // Lower temperature for decisive response
        maxTokens: 500,
        metadata: { task: 'tiebreaker', debateId },
      });

      let parsed: {
        decision: string;
        rationale: string;
        acknowledgedConcerns: string[];
      };
      try {
        let jsonStr = result.text;
        const jsonMatch = result.text.match(/```(?:json)?\s*([\s\S]*?)```/);
        if (jsonMatch) {
          jsonStr = jsonMatch[1];
        }
        parsed = JSON.parse(jsonStr.trim());
      } catch {
        parsed = {
          decision: result.text,
          rationale: 'Tiebreaker decision made.',
          acknowledgedConcerns: [],
        };
      }

      // Save tiebreaker message
      await this.prisma.agentMessage.create({
        data: {
          debateId,
          agentName: config.tiebreakerAgent,
          agentRole: 'tiebreaker',
          content: parsed.decision,
          position: 'compromise',
          confidence: 0.9,
          tokensUsed: result.usage.totalTokens,
        },
      });

      return {
        consensus: false,
        decision: parsed.decision,
        rationale: parsed.rationale,
        agreement: 0.5, // No natural consensus
        dissent: parsed.acknowledgedConcerns,
        tiebreakerUsed: true,
      };
    } catch (error) {
      this.logger.error(`Tiebreaker failed: ${error}`);
      return {
        consensus: false,
        decision: 'Unable to reach a decision. Manual review required.',
        rationale: 'Tiebreaker process failed.',
        agreement: 0,
        dissent: [],
        tiebreakerUsed: true,
      };
    }
  }

  private async finalizeDebate(
    debateId: string,
    outcome: DebateOutcome,
  ): Promise<void> {
    const debate = await this.prisma.debate.update({
      where: { id: debateId },
      data: {
        status: outcome.tiebreakerUsed
          ? 'tiebreaker_used'
          : 'consensus_reached',
        outcome: outcome as any,
        completedAt: new Date(),
      },
      include: { workflow: { select: { projectId: true } } },
    });

    this.logger.log(
      `Debate ${debateId} completed. Consensus: ${outcome.consensus}, Agreement: ${Math.round(outcome.agreement * 100)}%`,
    );

    this.notifications.emitToProject(
      debate.workflow.projectId,
      'debate:completed',
      {
        debateId,
        outcome: {
          consensus: outcome.consensus,
          decision: outcome.decision,
          agreement: outcome.agreement,
          tiebreakerUsed: outcome.tiebreakerUsed,
        },
      },
    );

    // Emit internal event for waitForCompletion listeners
    this.debateEvents.emit(`debate:${debateId}`, { status: 'completed' });
  }

  /**
   * Wait for a debate to complete without polling.
   * Returns when the debate finishes (success or failure) or when timeout is reached.
   */
  async waitForCompletion(
    debateId: string,
    timeoutMs = 300000,
  ): Promise<void> {
    // Check if already completed
    const debate = await this.getDebate(debateId);
    if (debate.status !== 'active') {
      return;
    }

    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.debateEvents.removeAllListeners(`debate:${debateId}`);
        reject(new Error(`Debate ${debateId} timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.debateEvents.once(`debate:${debateId}`, () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}
