import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from '../auth/auth.service';
import { AddMemberDto } from './dto/add-member.dto';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { OrganizationsService } from './organizations.service';

@ApiTags('organizations')
@ApiBearerAuth()
@Controller('api/v1/organizations')
export class OrganizationsController {
  constructor(
    private readonly organizationsService: OrganizationsService,
    private readonly authService: AuthService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create an organization' })
  async create(
    @Headers('authorization') authHeader: string,
    @Body() dto: CreateOrganizationDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.organizationsService.create(user, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List organizations for current user' })
  async list(@Headers('authorization') authHeader: string) {
    const user = await this.authService.authenticate(authHeader);
    return this.organizationsService.list(user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an organization by id' })
  async get(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.organizationsService.get(user, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an organization' })
  async update(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Body() dto: UpdateOrganizationDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.organizationsService.update(user, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an organization' })
  async remove(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.organizationsService.remove(user, id);
  }

  @Get(':id/members')
  @ApiOperation({ summary: 'List members of an organization' })
  async listMembers(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.organizationsService.listMembers(user, id);
  }

  @Post(':id/members')
  @ApiOperation({ summary: 'Add a member to an organization' })
  async addMember(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Body() dto: AddMemberDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.organizationsService.addMember(user, id, dto);
  }

  @Delete(':id/members/:userId')
  @ApiOperation({ summary: 'Remove a member from an organization' })
  async removeMember(
    @Headers('authorization') authHeader: string,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.organizationsService.removeMember(user, id, userId);
  }
}
