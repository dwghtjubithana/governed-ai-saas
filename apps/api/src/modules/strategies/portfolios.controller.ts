import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { StrategiesService } from './strategies.service';
import { CreatePortfolioDto } from './dto/create-portfolio.dto';
import { UpdatePortfolioItemDto } from './dto/update-portfolio-item.dto';

@ApiTags('portfolios')
@ApiBearerAuth()
@Controller('api/v1/portfolios')
export class PortfoliosController {
  constructor(
    private readonly strategiesService: StrategiesService,
    private readonly authService: AuthService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a strategy portfolio' })
  async create(
    @Headers('authorization') authHeader: string,
    @Body() dto: CreatePortfolioDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.createPortfolio(user, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List portfolios for an organization' })
  async list(
    @Headers('authorization') authHeader: string,
    @Query('organizationId') organizationId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.listPortfolios(user, organizationId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a portfolio with items' })
  async get(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.getPortfolio(user, id);
  }

  @Get(':id/deployments')
  @ApiOperation({ summary: 'List deployments for a portfolio' })
  async listDeployments(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.listDeploymentsForPortfolio(user, id);
  }

  @Post(':id/items')
  @ApiOperation({ summary: 'Add a strategy version to a portfolio' })
  async addItem(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Body() dto: UpdatePortfolioItemDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.addPortfolioItem(user, id, dto);
  }

  @Patch(':id/items/:itemId')
  @ApiOperation({ summary: 'Update a portfolio item' })
  async updateItem(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() dto: UpdatePortfolioItemDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.updatePortfolioItem(user, id, itemId, dto);
  }

  @Delete(':id/items/:itemId')
  @ApiOperation({ summary: 'Remove a portfolio item' })
  async removeItem(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.removePortfolioItem(user, id, itemId);
  }
}
