import { Controller, Get, Headers, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { ConnectorFactoryService } from './connector-factory.service';

@ApiTags('connectors')
@ApiBearerAuth()
@Controller('api/v1/connectors')
export class ConnectorsInfoController {
  constructor(
    private readonly connectorFactory: ConnectorFactoryService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List available connectors with features and limitations' })
  async getConnectorsList(@Headers('authorization') authHeader: string) {
    await this.authService.authenticate(authHeader);
    return this.connectorFactory.getConnectorsList();
  }

  @Get(':type')
  @ApiOperation({ summary: 'Get detailed info for a specific connector type' })
  async getConnectorInfo(
    @Headers('authorization') authHeader: string,
    @Param('type') type: string,
  ) {
    await this.authService.authenticate(authHeader);
    const info = this.connectorFactory.getConnectorInfo(type);
    if (!info) {
      return { error: 'Unknown connector type', type };
    }
    return info;
  }
}
