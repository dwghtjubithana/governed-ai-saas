import { Controller, Get, Headers, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { DebateService } from './debate.service';

@ApiTags('Debates')
@ApiBearerAuth()
@Controller('api/v1/debates')
export class DebateController {
  constructor(
    private readonly debateService: DebateService,
    private readonly authService: AuthService,
  ) {}

  @Get(':id')
  @ApiOperation({
    summary: 'Get debate details',
    description: 'Returns a debate with all messages and outcome.',
  })
  async getDebate(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.debateService.getDebate(id);
  }

  @Get(':id/messages')
  @ApiOperation({
    summary: 'Get debate messages',
    description: 'Returns all messages in a debate, ordered by time.',
  })
  async getDebateMessages(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.debateService.getDebateMessages(id);
  }
}
