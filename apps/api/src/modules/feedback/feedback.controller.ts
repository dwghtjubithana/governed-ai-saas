import { Body, Controller, Get, Headers, Post } from '@nestjs/common';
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
  @ApiOperation({ summary: 'Submit platform feedback' })
  async create(
    @Headers('authorization') authHeader: string,
    @Body() dto: CreateFeedbackDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.feedbackService.create(user, dto);
  }

  @Get('mine')
  @ApiOperation({ summary: 'Get my feedback' })
  async getMyFeedback(@Headers('authorization') authHeader: string) {
    const user = await this.authService.authenticate(authHeader);
    return this.feedbackService.getMyFeedback(user);
  }
}
