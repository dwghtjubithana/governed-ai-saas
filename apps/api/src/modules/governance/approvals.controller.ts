import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApprovalStatus } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { ApprovalsService } from './approvals.service';
import { CreateApprovalDto } from './dto/create-approval.dto';
import { ApprovalDecisionDto } from './dto/approval-decision.dto';

@ApiTags('approvals')
@ApiBearerAuth()
@Controller('api/v1')
export class ApprovalsController {
  constructor(
    private readonly authService: AuthService,
    private readonly approvalsService: ApprovalsService,
  ) {}

  @Post('projects/:projectId/approvals')
  @ApiOperation({ summary: 'Create an approval request' })
  async create(
    @Headers('authorization') authHeader: string,
    @Param('projectId') projectId: string,
    @Body() dto: CreateApprovalDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.approvalsService.create(user, projectId, dto);
  }

  @Get('approvals')
  @ApiOperation({ summary: 'List approvals' })
  async list(
    @Headers('authorization') authHeader: string,
    @Query('status') status?: ApprovalStatus,
    @Query('projectId') projectId?: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.approvalsService.list(user, { status, projectId });
  }

  @Get('approvals/:id')
  @ApiOperation({ summary: 'Get approval by id' })
  async get(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.approvalsService.get(user, id);
  }

  @Post('approvals/:id/approve')
  @ApiOperation({ summary: 'Approve a request' })
  async approve(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Body() dto: ApprovalDecisionDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.approvalsService.approve(user, id, dto);
  }

  @Post('approvals/:id/reject')
  @ApiOperation({ summary: 'Reject a request' })
  async reject(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Body() dto: ApprovalDecisionDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.approvalsService.reject(user, id, dto);
  }
}
