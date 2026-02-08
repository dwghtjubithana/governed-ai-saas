import {
  Controller,
  Get,
  Param,
  NotFoundException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { BookmakerFactoryService } from './bookmaker-factory.service';

@ApiTags('bookmakers')
@Controller('api/v1/bookmakers')
export class BookmakersInfoController {
  constructor(
    private readonly bookmakerFactory: BookmakerFactoryService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List available bookmaker connectors' })
  getConnectorsList() {
    return this.bookmakerFactory.getConnectorsList();
  }

  @Get(':type')
  @ApiOperation({ summary: 'Get detailed info for a bookmaker connector' })
  getConnectorInfo(@Param('type') type: string) {
    const info = this.bookmakerFactory.getConnectorInfo(type);
    if (!info) {
      throw new NotFoundException(`Connector type "${type}" not found`);
    }
    return info;
  }
}
