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
import { AuthService } from '../auth/auth.service';
import { CreateProposalDto } from './dto/create-proposal.dto';
import { ReviewProposalDto } from './dto/review-proposal.dto';
import { ProposalsService } from './proposals.service';

@ApiTags('proposals')
@ApiBearerAuth()
@Controller('api/v1')
export class ProposalsController {
  constructor(
    private readonly authService: AuthService,
    private readonly proposalsService: ProposalsService,
  ) {}

  @Post('projects/:projectId/proposals')
  @ApiOperation({ summary: 'Create a proposal' })
  async create(
    @Headers('authorization') authHeader: string,
    @Param('projectId') projectId: string,
    @Body() dto: CreateProposalDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.proposalsService.create(user, projectId, dto);
  }

  @Get('proposals')
  @ApiOperation({ summary: 'List proposals' })
  async list(
    @Headers('authorization') authHeader: string,
    @Query('projectId') projectId?: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.proposalsService.list(user, projectId);
  }

  @Get('proposals/:id')
  @ApiOperation({ summary: 'Get a proposal by id' })
  async get(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.proposalsService.get(user, id);
  }

  @Post('proposals/:id/review')
  @ApiOperation({ summary: 'Review a proposal' })
  async review(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Body() dto: ReviewProposalDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.proposalsService.review(user, id, dto);
  }
}
