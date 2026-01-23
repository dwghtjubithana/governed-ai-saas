import { Controller, Get, Headers, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { UsageService } from './usage.service';

@ApiTags('usage')
@ApiBearerAuth()
@Controller('api/v1/usage')
export class UsageController {
  constructor(
    private readonly usageService: UsageService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List usage records' })
  async list(
    @Headers('authorization') authHeader: string,
    @Query('organizationId') organizationId?: string,
    @Query('projectId') projectId?: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.usageService.list(user, { organizationId, projectId });
  }

  @Get('summary')
  @ApiOperation({ summary: 'Get usage summary by type' })
  async summary(
    @Headers('authorization') authHeader: string,
    @Query('organizationId') organizationId?: string,
    @Query('projectId') projectId?: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.usageService.summary(user, { organizationId, projectId });
  }
}
