import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { CreateTurnDto } from './dto/create-turn.dto';
import { TurnsService } from './turns.service';

@ApiTags('turns')
@ApiBearerAuth()
@Controller('api/v1')
export class TurnsController {
  constructor(
    private readonly turnsService: TurnsService,
    private readonly authService: AuthService,
  ) {}

  @Post('projects/:projectId/turns')
  @ApiOperation({ summary: 'Create a new turn for a project' })
  async create(
    @Headers('authorization') authHeader: string,
    @Param('projectId') projectId: string,
    @Body() dto: CreateTurnDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.turnsService.create(user, projectId, dto);
  }

  @Get('projects/:projectId/turns')
  @ApiOperation({ summary: 'List turns for a project' })
  async list(
    @Headers('authorization') authHeader: string,
    @Param('projectId') projectId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.turnsService.list(user, projectId);
  }

  @Get('projects/:projectId/turns/:id')
  @ApiOperation({ summary: 'Get a turn by id' })
  async get(
    @Headers('authorization') authHeader: string,
    @Param('projectId') projectId: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.turnsService.get(user, projectId, id);
  }

  @Get('turns/:id/status')
  @ApiOperation({ summary: 'Get status for a turn' })
  async status(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.turnsService.status(user, id);
  }

  @Post('turns/:id/rollback')
  @ApiOperation({ summary: 'Rollback a turn' })
  async rollback(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.turnsService.rollback(user, id);
  }
}
