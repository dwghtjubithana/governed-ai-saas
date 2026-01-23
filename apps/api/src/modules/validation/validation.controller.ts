import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { ConvergenceEvaluateDto } from './dto/convergence-evaluate.dto';
import { ValidationService } from './validation.service';

@ApiTags('convergence')
@ApiBearerAuth()
@Controller('api/v1')
export class ValidationController {
  constructor(
    private readonly authService: AuthService,
    private readonly validationService: ValidationService,
  ) {}

  @Post('projects/:projectId/convergence/evaluate')
  @ApiOperation({
    summary: 'Evaluate convergence for a turn',
    description:
      'Analyzes the turn output and artifacts using LLM to validate claims and grounding. Returns a detailed report with individual claim assessments.',
  })
  async evaluate(
    @Headers('authorization') authHeader: string,
    @Param('projectId') projectId: string,
    @Body() dto: ConvergenceEvaluateDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.validationService.evaluateConvergence(
      user,
      projectId,
      dto.turnId,
    );
  }

  @Get('projects/:projectId/convergence')
  @ApiOperation({
    summary: 'List convergence validations for a project',
    description:
      'Returns the most recent 50 grounding validations for a project.',
  })
  async list(
    @Headers('authorization') authHeader: string,
    @Param('projectId') projectId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.validationService.listForProject(user, projectId);
  }

  @Get('convergence/:turnId')
  @ApiOperation({
    summary: 'Get latest convergence report for a turn',
    description:
      'Returns the most recent grounding validation report for a specific turn.',
  })
  async get(
    @Headers('authorization') authHeader: string,
    @Param('turnId') turnId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.validationService.getLatestForTurn(user, turnId);
  }
}
