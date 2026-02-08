import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { StrategiesService } from './strategies.service';
import { CreateDeploymentDto } from './dto/create-deployment.dto';

@ApiTags('deployments')
@ApiBearerAuth()
@Controller('api/v1/deployments')
export class DeploymentsController {
  constructor(
    private readonly strategiesService: StrategiesService,
    private readonly authService: AuthService,
  ) {}

  @Post('strategy/:versionId')
  @ApiOperation({ summary: 'Start a deployment for a strategy version' })
  async deployStrategy(
    @Headers('authorization') authHeader: string,
    @Param('versionId') versionId: string,
    @Body() dto: CreateDeploymentDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.createDeploymentForStrategyVersion(
      user,
      versionId,
      dto,
    );
  }

  @Post('portfolio/:portfolioId')
  @ApiOperation({ summary: 'Start a deployment for a portfolio' })
  async deployPortfolio(
    @Headers('authorization') authHeader: string,
    @Param('portfolioId') portfolioId: string,
    @Body() dto: CreateDeploymentDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.createDeploymentForPortfolio(
      user,
      portfolioId,
      dto,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get deployment details' })
  async getDeployment(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.getDeployment(user, id);
  }

  @Post(':id/pause')
  @ApiOperation({ summary: 'Pause a deployment' })
  async pause(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.updateDeploymentStatus(user, id, 'paused');
  }

  @Post(':id/resume')
  @ApiOperation({ summary: 'Resume a deployment' })
  async resume(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.updateDeploymentStatus(user, id, 'running');
  }

  @Post(':id/stop')
  @ApiOperation({ summary: 'Stop a deployment' })
  async stop(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.updateDeploymentStatus(user, id, 'stopped');
  }

  @Post(':id/heartbeat')
  @ApiOperation({ summary: 'Update deployment heartbeat timestamp' })
  async heartbeat(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.strategiesService.updateDeploymentHeartbeat(user, id);
  }
}
