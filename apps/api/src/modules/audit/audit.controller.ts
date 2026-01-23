import { Controller, Get, Headers, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { AuditService } from './audit.service';

@ApiTags('audit')
@ApiBearerAuth()
@Controller('api/v1/audit')
export class AuditController {
  constructor(
    private readonly auditService: AuditService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List audit events' })
  async list(
    @Headers('authorization') authHeader: string,
    @Query('organizationId') organizationId?: string,
    @Query('projectId') projectId?: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.auditService.list(user, { organizationId, projectId });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an audit event by id' })
  async get(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.auditService.get(user, id);
  }
}
