import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  LearningCategory,
  LearningSource,
  WorkflowPhase,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { KnowledgeService } from '../knowledge/knowledge.service';

export interface WorkflowReflection {
  workflowId: string;
  summary: string;
  strengths: string[];
  improvements: string[];
  keyInsights: string[];
  phaseSummaries: PhaseSummary[];
  extractedLearnings: number;
  tokensUsed: number;
}

interface PhaseSummary {
  phase: WorkflowPhase;
  duration?: number;
  debatesCount: number;
  consensusRate: number;
  notes: string;
}

@Injectable()
export class ReflectionService {
  private readonly logger = new Logger(ReflectionService.name);
  private readonly enabled: boolean;
  private readonly tokenBudget: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledgeService: KnowledgeService,
    private readonly configService: ConfigService,
  ) {
    this.enabled = this.configService.get('REFLECTION_ENABLED') !== 'false';
    this.tokenBudget = parseInt(
      this.configService.get('REFLECTION_TOKEN_BUDGET') || '1000',
      10,
    );
  }

  async reflectOnWorkflow(workflowId: string): Promise<WorkflowReflection> {
    if (!this.enabled) {
      this.logger.debug('Reflection disabled, skipping');
      return this.createEmptyReflection(workflowId);
    }

    const workflow = await this.prisma.workflow.findUnique({
      where: { id: workflowId },
      include: {
        project: {
          include: {
            turns: {
              include: { groundingValidations: true },
            },
          },
        },
        checkpoints: true,
        debates: {
          include: { messages: true },
        },
        feedback: true,
      },
    });

    if (!workflow) {
      throw new NotFoundException('Workflow not found');
    }

    const reflection = await this.analyzeWorkflow(workflow);

    await this.prisma.workflow.update({
      where: { id: workflowId },
      data: { reflection: reflection as object },
    });

    const learnings = await this.knowledgeService.extractFromWorkflow(
      workflowId,
      workflow.project.organizationId,
    );

    await this.extractReflectionLearnings(
      workflow.project.organizationId,
      workflowId,
      reflection,
    );

    return {
      ...reflection,
      extractedLearnings: learnings.length,
    };
  }

  private async analyzeWorkflow(workflow: {
    id: string;
    type: string;
    currentPhase: WorkflowPhase;
    tokensUsed: number;
    errorCount: number;
    checkpoints: Array<{
      phase: WorkflowPhase;
      tokensUsed: number;
      createdAt: Date;
    }>;
    debates: Array<{
      topic: string;
      status: string;
      outcome: unknown;
      messages: Array<{ agentName: string; content: string }>;
    }>;
    feedback: Array<{
      rating: number;
      category: string;
      comment: string | null;
    }>;
    project: {
      turns: Array<{
        agentName: string;
        status: string;
        durationMs: number | null;
        groundingValidations: Array<{ status: string }>;
      }>;
    };
  }): Promise<Omit<WorkflowReflection, 'extractedLearnings'>> {
    const phaseSummaries = this.summarizePhases(workflow);
    const strengths = this.identifyStrengths(workflow);
    const improvements = this.identifyImprovements(workflow);
    const keyInsights = this.extractKeyInsights(workflow);

    const summary = this.generateSummary(workflow, phaseSummaries);

    return {
      workflowId: workflow.id,
      summary,
      strengths,
      improvements,
      keyInsights,
      phaseSummaries,
      tokensUsed: Math.min(this.tokenBudget, workflow.tokensUsed),
    };
  }

  private summarizePhases(workflow: {
    checkpoints: Array<{
      phase: WorkflowPhase;
      tokensUsed: number;
      createdAt: Date;
    }>;
    debates: Array<{ status: string }>;
  }): PhaseSummary[] {
    const phaseOrder: WorkflowPhase[] = [
      WorkflowPhase.classification,
      WorkflowPhase.research,
      WorkflowPhase.brainstorm,
      WorkflowPhase.planning,
      WorkflowPhase.execution,
      WorkflowPhase.delivery,
    ];

    const debatesByPhase = new Map<
      string,
      { total: number; consensus: number }
    >();

    for (const debate of workflow.debates) {
      const phase = 'brainstorm';
      const current = debatesByPhase.get(phase) || { total: 0, consensus: 0 };
      current.total++;
      if (debate.status === 'consensus_reached') {
        current.consensus++;
      }
      debatesByPhase.set(phase, current);
    }

    return phaseOrder.map((phase) => {
      const checkpoint = workflow.checkpoints.find((c) => c.phase === phase);
      const debateStats = debatesByPhase.get(phase) || {
        total: 0,
        consensus: 0,
      };

      return {
        phase,
        duration: checkpoint ? checkpoint.tokensUsed : undefined,
        debatesCount: debateStats.total,
        consensusRate:
          debateStats.total > 0 ? debateStats.consensus / debateStats.total : 1,
        notes: checkpoint ? 'Completed' : 'Not reached',
      };
    });
  }

  private identifyStrengths(workflow: {
    debates: Array<{ status: string }>;
    project: {
      turns: Array<{
        agentName: string;
        groundingValidations: Array<{ status: string }>;
      }>;
    };
  }): string[] {
    const strengths: string[] = [];

    const consensusDebates = workflow.debates.filter(
      (d) => d.status === 'consensus_reached',
    );
    if (consensusDebates.length > 0) {
      strengths.push(
        `Achieved consensus in ${consensusDebates.length} debates`,
      );
    }

    const passedValidations = workflow.project.turns.flatMap((t) =>
      t.groundingValidations.filter((v) => v.status === 'pass'),
    );
    if (passedValidations.length > 0) {
      strengths.push(
        `${passedValidations.length} grounding validations passed`,
      );
    }

    const uniqueAgents = new Set(
      workflow.project.turns.map((t) => t.agentName),
    );
    if (uniqueAgents.size >= 3) {
      strengths.push(
        `Diverse agent collaboration (${uniqueAgents.size} agents)`,
      );
    }

    return strengths;
  }

  private identifyImprovements(workflow: {
    errorCount: number;
    debates: Array<{ status: string }>;
    project: {
      turns: Array<{
        status: string;
        groundingValidations: Array<{ status: string }>;
      }>;
    };
  }): string[] {
    const improvements: string[] = [];

    if (workflow.errorCount > 0) {
      improvements.push(
        `Reduce error rate (${workflow.errorCount} errors occurred)`,
      );
    }

    const failedDebates = workflow.debates.filter((d) => d.status === 'failed');
    if (failedDebates.length > 0) {
      improvements.push(
        `Improve debate resolution (${failedDebates.length} debates failed)`,
      );
    }

    const failedValidations = workflow.project.turns.flatMap((t) =>
      t.groundingValidations.filter((v) => v.status === 'fail'),
    );
    if (failedValidations.length > 0) {
      improvements.push(
        `Address grounding failures (${failedValidations.length} validations failed)`,
      );
    }

    const failedTurns = workflow.project.turns.filter(
      (t) => t.status === 'failed',
    );
    if (failedTurns.length > 0) {
      improvements.push(
        `Reduce turn failures (${failedTurns.length} turns failed)`,
      );
    }

    return improvements;
  }

  private extractKeyInsights(workflow: {
    type: string;
    debates: Array<{
      topic: string;
      status: string;
      outcome: unknown;
    }>;
    feedback: Array<{
      rating: number;
      comment: string | null;
    }>;
  }): string[] {
    const insights: string[] = [];

    for (const debate of workflow.debates) {
      if (debate.status === 'consensus_reached' && debate.outcome) {
        const outcomeStr =
          typeof debate.outcome === 'string'
            ? debate.outcome
            : JSON.stringify(debate.outcome);
        insights.push(`Debate "${debate.topic}": ${outcomeStr.slice(0, 200)}`);
      }
    }

    const positiveFeedback = workflow.feedback.filter((f) => f.rating >= 4);
    if (positiveFeedback.length > 0) {
      const avgRating =
        positiveFeedback.reduce((sum, f) => sum + f.rating, 0) /
        positiveFeedback.length;
      insights.push(
        `Positive feedback received (avg rating: ${avgRating.toFixed(1)})`,
      );
    }

    return insights.slice(0, 5);
  }

  private generateSummary(
    workflow: {
      type: string;
      currentPhase: WorkflowPhase;
      tokensUsed: number;
    },
    phaseSummaries: PhaseSummary[],
  ): string {
    const completedPhases = phaseSummaries.filter(
      (p) => p.notes === 'Completed',
    ).length;
    const totalPhases = phaseSummaries.length;

    return (
      `Workflow of type "${workflow.type}" reached ${workflow.currentPhase} phase. ` +
      `Completed ${completedPhases}/${totalPhases} phases using ${workflow.tokensUsed} tokens.`
    );
  }

  private async extractReflectionLearnings(
    organizationId: string,
    workflowId: string,
    reflection: Omit<WorkflowReflection, 'extractedLearnings'>,
  ): Promise<void> {
    for (const strength of reflection.strengths) {
      await this.knowledgeService.addLearning({
        organizationId,
        workflowId,
        category: LearningCategory.best_practice,
        content: `Strength identified: ${strength}`,
        sourceType: LearningSource.reflection,
        confidence: 0.6,
      });
    }

    for (const improvement of reflection.improvements) {
      await this.knowledgeService.addLearning({
        organizationId,
        workflowId,
        category: LearningCategory.anti_pattern,
        content: `Improvement needed: ${improvement}`,
        sourceType: LearningSource.reflection,
        confidence: 0.5,
      });
    }
  }

  private createEmptyReflection(workflowId: string): WorkflowReflection {
    return {
      workflowId,
      summary: 'Reflection disabled',
      strengths: [],
      improvements: [],
      keyInsights: [],
      phaseSummaries: [],
      extractedLearnings: 0,
      tokensUsed: 0,
    };
  }
}
