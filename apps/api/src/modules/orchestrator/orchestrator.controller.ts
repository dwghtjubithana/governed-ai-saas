import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Sse,
  MessageEvent,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Observable, interval, map, takeWhile, merge } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { OrchestratorService } from './orchestrator.service';
import { ClarificationService } from '../clarification/clarification.service';
import { DocumentGeneratorService } from '../file-generator/document-generator.service';
import { StartWorkflowDto } from './dto/start-workflow.dto';
import { AnalyzeIntentDto } from './dto/analyze-intent.dto';
import { StartWithContextDto } from './dto/start-with-context.dto';
import { ApprovePhaseDto } from './dto/approve-phase.dto';
import { SendInstructionDto } from './dto/send-instruction.dto';
import { ApplyFeedbackDto } from './dto/apply-feedback.dto';
import { RespondClarificationDto } from './dto/respond-clarification.dto';

@ApiTags('Workflows')
@ApiBearerAuth()
@Controller('api/v1/workflows')
export class OrchestratorController {
  constructor(
    private readonly orchestratorService: OrchestratorService,
    private readonly authService: AuthService,
    private readonly clarificationService: ClarificationService,
    private readonly documentGenerator: DocumentGeneratorService,
  ) {}

  @Post('analyze')
  @ApiOperation({
    summary: 'Analyze intent and check if clarification is needed',
    description:
      'Analyzes the user intent and returns clarification questions if the request is ambiguous. ' +
      'If no clarification is needed, returns a preview of the classification.',
  })
  async analyzeIntent(
    @Headers('authorization') authHeader: string,
    @Body() dto: AnalyzeIntentDto,
  ) {
    await this.authService.authenticate(authHeader);
    return this.clarificationService.analyzeIntent(dto.intent);
  }

  @Post('start-with-context')
  @ApiOperation({
    summary: 'Start workflow with clarification context',
    description:
      'Starts a workflow with enriched context from clarification answers. ' +
      'Use this after the analyze endpoint if clarification was needed.',
  })
  async startWithContext(
    @Headers('authorization') authHeader: string,
    @Body() dto: StartWithContextDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.orchestratorService.startWorkflowWithContext({
      projectId: dto.projectId,
      intent: dto.intent,
      organizationId: dto.organizationId,
      userId: user.id,
      tokenBudget: dto.tokenBudget,
      answers: dto.answers,
      skipped: dto.skipped,
      qualityMode: dto.qualityMode,
      attachmentIds: dto.attachmentIds,
    });
  }

  @Post()
  @ApiOperation({
    summary: 'Start autonomous workflow',
    description:
      'Creates a new autonomous workflow for a project. ' +
      'The system will classify the project, assemble a team, and execute all phases autonomously.',
  })
  async startWorkflow(
    @Headers('authorization') authHeader: string,
    @Body() dto: StartWorkflowDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.orchestratorService.startWorkflow({
      projectId: dto.projectId,
      intent: dto.intent,
      organizationId: dto.organizationId,
      userId: user.id,
      tokenBudget: dto.tokenBudget,
      qualityMode: dto.qualityMode,
    });
  }

  // IMPORTANT: Non-parameterized routes must come BEFORE parameterized routes
  // Otherwise NestJS treats 'templates' as an :id parameter

  @Get('templates')
  @ApiOperation({
    summary: 'Get all document templates',
    description:
      'Returns all available document templates with their configurations.',
  })
  async getTemplates(@Headers('authorization') authHeader: string) {
    await this.authService.authenticate(authHeader);

    const templates = this.documentGenerator.getAvailableTemplates();

    return {
      templates: templates.map((t) => ({
        id: t.id,
        name: t.name,
        description: t.description,
        recommendedFormats: t.recommendedFormats,
        primaryFormat: t.primaryFormat,
        sections: t.sections.map((s) => ({
          id: s.id,
          title: s.title,
          required: s.required,
          description: s.description,
        })),
      })),
    };
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get workflow status',
    description: 'Returns the current status and progress of a workflow.',
  })
  async getWorkflowStatus(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.orchestratorService.getWorkflowStatus(id);
  }

  @Get(':id/progress')
  @ApiOperation({
    summary: 'Get detailed workflow progress',
    description:
      'Returns detailed progress including phases, checkpoints, debates, and artifacts.',
  })
  async getWorkflowProgress(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.orchestratorService.getWorkflowProgress(id);
  }

  @Post(':id/pause')
  @ApiOperation({
    summary: 'Pause workflow',
    description: 'Pauses a running workflow. Can be resumed later.',
  })
  async pauseWorkflow(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.orchestratorService.pauseWorkflow(id);
  }

  @Post(':id/resume')
  @ApiOperation({
    summary: 'Resume workflow',
    description:
      'Resumes a paused or failed workflow from the last checkpoint.',
  })
  async resumeWorkflow(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.orchestratorService.resumeWorkflow(id);
  }

  @Post(':id/cancel')
  @ApiOperation({
    summary: 'Cancel workflow',
    description: 'Cancels a workflow. This action cannot be undone.',
  })
  async cancelWorkflow(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    await this.authService.authenticate(authHeader);
    await this.orchestratorService.cancelWorkflow(id);
    return { success: true, message: 'Workflow cancelled' };
  }

  @Post(':id/acknowledge-budget')
  @ApiOperation({
    summary: 'Acknowledge budget exceeded and continue',
    description:
      'Acknowledges that the user wants to continue the workflow past the token budget. ' +
      'This resumes a workflow that was paused due to budget exceeded. ' +
      'In the future, this will be tied to payment/upgrade flows.',
  })
  async acknowledgeBudgetExceeded(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.orchestratorService.acknowledgeBudgetExceeded(id);
  }

  // Phase 7.7: Task Progress Endpoints

  @Get(':id/tasks')
  @ApiOperation({
    summary: 'Get hierarchical task progress',
    description:
      'Returns the hierarchical task breakdown and progress for complex projects. ' +
      'Includes task tree, completion percentages, and estimated remaining tokens.',
  })
  async getTaskProgress(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.orchestratorService.getTaskProgress(id);
  }

  @Get(':id/tasks/executable')
  @ApiOperation({
    summary: 'Get executable tasks',
    description:
      'Returns tasks that are ready to execute (all dependencies completed). ' +
      'Useful for parallel execution planning.',
  })
  async getExecutableTasks(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.orchestratorService.getExecutableTasks(id);
  }

  // AI Studio: Phase Approval and Live Streaming Endpoints

  @Post(':id/phases/:phase/approve')
  @ApiOperation({
    summary: 'Approve a phase and continue',
    description:
      'Approves the current phase for complex projects that require phase-by-phase approval. ' +
      'The workflow will then proceed to the next phase.',
  })
  async approvePhase(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Param('phase') phase: string,
    @Body() dto: ApprovePhaseDto,
  ) {
    await this.authService.authenticate(authHeader);
    return this.orchestratorService.approvePhase(id, phase, dto.feedback);
  }

  @Post(':id/instruction')
  @ApiOperation({
    summary: 'Send instruction to AI during workflow',
    description:
      'Sends a user instruction to the AI during an active workflow. ' +
      'The AI will incorporate this feedback into its current work.',
  })
  async sendInstruction(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Body() dto: SendInstructionDto,
  ) {
    await this.authService.authenticate(authHeader);
    return this.orchestratorService.addUserInstruction(id, dto.message);
  }

  @Post(':id/apply-feedback')
  @ApiOperation({
    summary: 'Apply user feedback and regenerate files',
    description:
      'Applies user feedback to the generated code and immediately regenerates ' +
      'the affected files. This is the interactive mode - changes happen instantly. ' +
      'The updated files are pushed via WebSocket events.',
  })
  async applyFeedback(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Body() dto: ApplyFeedbackDto,
  ) {
    await this.authService.authenticate(authHeader);
    return this.orchestratorService.applyUserFeedback(
      id,
      dto.message,
      dto.targetFiles,
    );
  }

  @Post(':id/clarification')
  @ApiOperation({
    summary: 'Respond to a clarification request',
    description:
      'Responds to a pending clarification question from the AI. ' +
      'The workflow will resume with the provided answer incorporated into the context. ' +
      'Use this when the workflow is in waiting_clarification state.',
  })
  async respondToClarification(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Body() dto: RespondClarificationDto,
  ) {
    await this.authService.authenticate(authHeader);
    return this.orchestratorService.respondToClarification(id, {
      clarificationId: dto.clarificationId,
      selectedOptionId: dto.selectedOptionId,
      customResponse: dto.customResponse,
      additionalContext: dto.additionalContext,
    });
  }

  @Sse(':id/activity-stream')
  @ApiOperation({
    summary: 'Stream agent activity in real-time',
    description:
      'Server-Sent Events endpoint for streaming real-time agent activity. ' +
      'Returns agent thoughts, file changes, and progress updates as they happen.',
  })
  async streamActivity(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ): Promise<Observable<MessageEvent>> {
    await this.authService.authenticate(authHeader);
    // Get the activity stream from the orchestrator
    const activityStream = this.orchestratorService.getActivityStream(id);

    // Keep-alive ping every 15 seconds to prevent connection timeout
    const keepAlive = interval(15000).pipe(
      map(
        () =>
          ({
            data: JSON.stringify({
              type: 'ping',
              timestamp: new Date().toISOString(),
            }),
          }) as MessageEvent,
      ),
    );

    // Merge the activity stream with keep-alive pings
    return merge(activityStream, keepAlive).pipe(
      // Stop when workflow completes or fails (signaled by 'complete' event)
      takeWhile((event) => {
        const data = JSON.parse((event as MessageEvent).data as string);
        return (
          data.type !== 'workflow_complete' && data.type !== 'workflow_failed'
        );
      }, true), // inclusive - emit the final event
    );
  }

  @Get(':id/activity')
  @ApiOperation({
    summary: 'Get recent activity log',
    description:
      'Returns the recent activity log for a workflow. ' +
      'Useful for catching up on activity when reconnecting to the stream.',
  })
  async getActivityLog(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.orchestratorService.getActivityLog(id);
  }
}
