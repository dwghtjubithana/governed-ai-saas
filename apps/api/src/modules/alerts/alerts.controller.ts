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
import { AlertsService } from './alerts.service';
import type { CreateAlertConfigDto } from './alerts.service';

@ApiTags('alerts')
@ApiBearerAuth()
@Controller('api/v1/alerts')
export class AlertsController {
  constructor(
    private readonly alertsService: AlertsService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get alerts for the current user' })
  async getAlerts(
    @Headers('authorization') auth: string,
    @Query('unreadOnly') unreadOnly?: string,
    @Query('limit') limit?: string,
  ) {
    const user = await this.authService.authenticate(auth);
    return this.alertsService.getAlerts(user.id, {
      unreadOnly: unreadOnly === 'true',
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Get unread alert count' })
  async getUnreadCount(@Headers('authorization') auth: string) {
    const user = await this.authService.authenticate(auth);
    const count = await this.alertsService.getUnreadCount(user.id);
    return { count };
  }

  @Post('configs')
  @ApiOperation({ summary: 'Create an alert configuration' })
  async createConfig(
    @Headers('authorization') auth: string,
    @Body() body: CreateAlertConfigDto,
  ) {
    const user = await this.authService.authenticate(auth);
    return this.alertsService.createAlertConfig(user.id, body);
  }

  @Get('configs')
  @ApiOperation({ summary: 'Get alert configurations for the current user' })
  async getConfigs(@Headers('authorization') auth: string) {
    const user = await this.authService.authenticate(auth);
    return this.alertsService.getAlertConfigs(user.id);
  }

  @Patch('configs/:id')
  @ApiOperation({ summary: 'Update an alert configuration' })
  async updateConfig(
    @Headers('authorization') auth: string,
    @Param('id') id: string,
    @Body() body: Partial<CreateAlertConfigDto>,
  ) {
    const user = await this.authService.authenticate(auth);
    return this.alertsService.updateAlertConfig(id, user.id, body);
  }

  @Delete('configs/:id')
  @ApiOperation({ summary: 'Delete an alert configuration' })
  async deleteConfig(
    @Headers('authorization') auth: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(auth);
    await this.alertsService.deleteAlertConfig(id, user.id);
    return { deleted: true };
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark an alert as read' })
  async markRead(
    @Headers('authorization') auth: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(auth);
    await this.alertsService.markRead(id, user.id);
    return { success: true };
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all alerts as read' })
  async markAllRead(@Headers('authorization') auth: string) {
    const user = await this.authService.authenticate(auth);
    await this.alertsService.markAllRead(user.id);
    return { success: true };
  }
}
