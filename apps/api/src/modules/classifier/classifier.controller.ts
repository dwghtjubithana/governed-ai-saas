import { Body, Controller, Headers, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { ClassifierService } from './classifier.service';
import { ClassifyDto } from './dto/classify.dto';

@ApiTags('Classifier')
@ApiBearerAuth()
@Controller('api/v1/classify')
export class ClassifierController {
  constructor(
    private readonly classifierService: ClassifierService,
    private readonly authService: AuthService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Preview project classification',
    description:
      'Analyze user intent and return classification without creating a workflow. ' +
      'Useful for showing users what team and phases will be used before starting.',
  })
  async classify(
    @Headers('authorization') authHeader: string,
    @Body() dto: ClassifyDto,
  ) {
    await this.authService.authenticate(authHeader);
    const classification = await this.classifierService.classify(dto.intent);
    const teamConfig = this.classifierService.buildTeamConfig(classification);

    return {
      classification,
      teamConfig: {
        teamType: teamConfig.teamType,
        agentCount: teamConfig.agents.length,
        agents: teamConfig.agents.map((a) => ({
          name: a.name,
          role: a.role,
          phases: a.phase,
        })),
        debateConfig: teamConfig.debateConfig,
      },
    };
  }
}
