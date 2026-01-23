import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { CreateFeedbackDto } from './dto/create-feedback.dto';
import { FeedbackService } from './feedback.service';

@ApiTags('feedback')
@ApiBearerAuth()
@Controller('api/v1/feedback')
export class FeedbackController {
  constructor(
    private readonly feedbackService: FeedbackService,
    private readonly authService: AuthService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Submit feedback for a workflow' })
  async create(
    @Headers('authorization') authHeader: string,
    @Body() dto: CreateFeedbackDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.feedbackService.create(user, dto);
  }

  @Get('workflow/:workflowId')
  @ApiOperation({ summary: 'Get feedback for a workflow' })
  async getByWorkflow(
    @Headers('authorization') authHeader: string,
    @Param('workflowId') workflowId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.feedbackService.getByWorkflow(user, workflowId);
  }

  @Get('workflow/:workflowId/average')
  @ApiOperation({ summary: 'Get average rating for a workflow' })
  async getAverageRating(
    @Headers('authorization') authHeader: string,
    @Param('workflowId') workflowId: string,
  ) {
    await this.authService.authenticate(authHeader);
    const average = await this.feedbackService.getAverageRating(workflowId);
    return { averageRating: average };
  }
}
