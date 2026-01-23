import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { LearningCategory } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { KnowledgeService } from './knowledge.service';

@ApiTags('knowledge')
@ApiBearerAuth()
@Controller('api/v1/knowledge')
export class KnowledgeController {
  constructor(
    private readonly knowledgeService: KnowledgeService,
    private readonly authService: AuthService,
  ) {}

  @Get('search')
  @ApiOperation({ summary: 'Search similar learnings' })
  @ApiQuery({ name: 'query', required: true })
  @ApiQuery({ name: 'organizationId', required: true })
  @ApiQuery({ name: 'limit', required: false })
  async searchSimilar(
    @Headers('authorization') authHeader: string,
    @Query('query') query: string,
    @Query('organizationId') organizationId: string,
    @Query('limit') limit?: number,
  ) {
    await this.authService.authenticate(authHeader);
    return this.knowledgeService.querySimilar(
      query,
      organizationId,
      limit ? parseInt(String(limit), 10) : 5,
    );
  }

  @Get('category/:category')
  @ApiOperation({ summary: 'Get learnings by category' })
  @ApiQuery({ name: 'organizationId', required: true })
  @ApiQuery({ name: 'limit', required: false })
  async getByCategory(
    @Headers('authorization') authHeader: string,
    @Param('category') category: LearningCategory,
    @Query('organizationId') organizationId: string,
    @Query('limit') limit?: number,
  ) {
    await this.authService.authenticate(authHeader);
    return this.knowledgeService.queryByCategory(
      organizationId,
      category,
      limit ? parseInt(String(limit), 10) : 10,
    );
  }

  @Post('extract/:workflowId')
  @ApiOperation({ summary: 'Extract learnings from a workflow' })
  async extractFromWorkflow(
    @Headers('authorization') authHeader: string,
    @Param('workflowId') workflowId: string,
    @Body('organizationId') organizationId: string,
  ) {
    await this.authService.authenticate(authHeader);
    return this.knowledgeService.extractFromWorkflow(
      workflowId,
      organizationId,
    );
  }
}
