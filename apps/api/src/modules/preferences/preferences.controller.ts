import { Body, Controller, Get, Headers, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';
import { PreferencesService } from './preferences.service';

@ApiTags('preferences')
@ApiBearerAuth()
@Controller('api/v1/preferences')
export class PreferencesController {
  constructor(
    private readonly preferencesService: PreferencesService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get user preferences' })
  async get(@Headers('authorization') authHeader: string) {
    const user = await this.authService.authenticate(authHeader);
    return this.preferencesService.get(user);
  }

  @Put()
  @ApiOperation({ summary: 'Update user preferences' })
  async update(
    @Headers('authorization') authHeader: string,
    @Body() dto: UpdatePreferencesDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.preferencesService.update(user, dto);
  }
}
