import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { RoutingSuggestDto } from './dto/routing-suggest.dto';
import { AgentsService } from './agents.service';
import { SupervisorService } from './supervisor.service';
import {
  RateLimitManagerService,
  ProviderName,
} from './rate-limit-manager.service';

@ApiTags('agents')
@ApiBearerAuth()
@Controller('api/v1')
export class AgentsController {
  constructor(
    private readonly authService: AuthService,
    private readonly agentsService: AgentsService,
    private readonly supervisorService: SupervisorService,
    private readonly rateLimitManager: RateLimitManagerService,
  ) {}

  @Get('agents')
  @ApiOperation({ summary: 'List agents' })
  async list(@Headers('authorization') authHeader: string) {
    await this.authService.authenticate(authHeader);
    return this.agentsService.listAgents();
  }

  @Get('agents/:name')
  @ApiOperation({ summary: 'Get agent by name' })
  async get(
    @Headers('authorization') authHeader: string,
    @Param('name') name: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.agentsService.getAgent(name);
  }

  @Post('routing/suggest')
  @ApiOperation({ summary: 'Suggest an agent for an objective' })
  async suggest(
    @Headers('authorization') authHeader: string,
    @Body() dto: RoutingSuggestDto,
  ) {
    await this.authService.authenticate(authHeader);
    return this.supervisorService.suggestAgent(dto.objective);
  }

  // Rate limit management endpoints
  @Get('admin/rate-limits')
  @ApiOperation({ summary: 'Get rate limit usage stats (admin only)' })
  async getRateLimitStats(@Headers('authorization') authHeader: string) {
    const user = await this.authService.authenticate(authHeader);

    // Check if user is admin
    if (user.role !== 'admin' && user.role !== 'super_admin') {
      throw new Error('Admin access required');
    }

    return {
      providers: this.rateLimitManager.getUsageStats(),
      timestamp: new Date().toISOString(),
    };
  }

  @Post('admin/rate-limits/:provider/reset')
  @ApiOperation({
    summary: 'Reset rate limit state for a provider (admin only)',
  })
  async resetRateLimitProvider(
    @Headers('authorization') authHeader: string,
    @Param('provider') provider: string,
  ) {
    const user = await this.authService.authenticate(authHeader);

    // Check if user is admin
    if (user.role !== 'admin' && user.role !== 'super_admin') {
      throw new Error('Admin access required');
    }

    // Validate provider name
    if (provider !== 'anthropic' && provider !== 'openai') {
      throw new Error('Invalid provider name');
    }

    this.rateLimitManager.resetProvider(provider as ProviderName);

    return {
      success: true,
      provider,
      message: `Rate limit state reset for ${provider}`,
    };
  }
}
