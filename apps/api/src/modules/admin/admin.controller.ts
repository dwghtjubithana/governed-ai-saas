import {
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Put,
  Body,
  Param,
  Query,
  Headers,
  UseGuards,
  ParseIntPipe,
  DefaultValuePipe,
  ParseBoolPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { AuthService } from '../auth/auth.service';
import { AdminService } from './admin.service';
import { RolesGuard, Roles } from '../../common/guards';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { ToggleUserStatusDto } from './dto/toggle-user-status.dto';
import { UpdateAgentConfidenceDto } from './dto/update-agent-confidence.dto';
import { StartImpersonationDto } from './dto/start-impersonation.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { CreateTradingBrokerProfileDto } from './dto/create-trading-broker-profile.dto';
import { CreateSportsBookmakerProfileDto } from './dto/create-sports-bookmaker-profile.dto';
import { UpdateTradingBrokerProfileDto } from './dto/update-trading-broker-profile.dto';
import { UpdateSportsBookmakerProfileDto } from './dto/update-sports-bookmaker-profile.dto';
import { ToggleProfileActiveDto } from './dto/toggle-profile-active.dto';
import { RollbackProfileVersionDto } from './dto/rollback-profile-version.dto';
import {
  SuspendOrganizationDto,
  BanOrganizationDto,
} from './dto/suspend-organization.dto';
import {
  EnableMaintenanceModeDto,
  UpdateSystemSettingsDto,
} from './dto/maintenance-mode.dto';
import {
  CreateFeatureFlagDto,
  UpdateFeatureFlagDto,
} from './dto/feature-flag.dto';

@ApiTags('admin')
@ApiBearerAuth()
@Controller('api/v1/admin')
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly authService: AuthService,
  ) {}

  // ============================================================================
  // Dashboard & Stats
  // ============================================================================

  @Get('stats')
  @ApiOperation({ summary: 'Get system-wide statistics (admin only)' })
  async getStats(@Headers('authorization') authHeader: string) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getSystemStats(user);
  }

  @Get('health')
  @ApiOperation({ summary: 'Get real-time system health metrics (admin only)' })
  async getHealth(@Headers('authorization') authHeader: string) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getSystemHealth(user);
  }

  // ============================================================================
  // User Management
  // ============================================================================

  @Get('users')
  @ApiOperation({ summary: 'List all users with pagination (admin only)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  async listUsers(
    @Headers('authorization') authHeader: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('search') search?: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.listUsers(user, { page, limit, search });
  }

  @Post('users')
  @ApiOperation({ summary: 'Create a new user (admin only)' })
  async createUser(
    @Headers('authorization') authHeader: string,
    @Body() dto: CreateUserDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.createUser(admin, dto);
  }

  @Get('users/:id')
  @ApiOperation({ summary: 'Get detailed user information (admin only)' })
  async getUser(
    @Headers('authorization') authHeader: string,
    @Param('id') userId: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getUser(user, userId);
  }

  @Patch('users/:id/role')
  @ApiOperation({ summary: 'Update user role (super_admin only)' })
  async updateUserRole(
    @Headers('authorization') authHeader: string,
    @Param('id') userId: string,
    @Body() dto: UpdateUserRoleDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.updateUserRole(user, userId, dto.role);
  }

  @Post('users/:id/toggle-status')
  @ApiOperation({ summary: 'Enable/disable user account (admin only)' })
  async toggleUserStatus(
    @Headers('authorization') authHeader: string,
    @Param('id') userId: string,
    @Body() dto: ToggleUserStatusDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.toggleUserStatus(user, userId, dto.disabled);
  }

  // ============================================================================
  // Organization Management
  // ============================================================================

  @Get('organizations')
  @ApiOperation({ summary: 'List all organizations with stats (admin only)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  async listOrganizations(
    @Headers('authorization') authHeader: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('search') search?: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.listOrganizations(user, { page, limit, search });
  }

  @Post('organizations')
  @ApiOperation({ summary: 'Create a new organization (admin only)' })
  async createOrganization(
    @Headers('authorization') authHeader: string,
    @Body() dto: CreateOrganizationDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.createOrganization(admin, dto);
  }

  // ============================================================================
  // Lane Profile Management
  // ============================================================================

  @Post('lanes/trading/profiles')
  @ApiOperation({ summary: 'Create trading broker profile (admin only)' })
  async createTradingBrokerProfile(
    @Headers('authorization') authHeader: string,
    @Body() dto: CreateTradingBrokerProfileDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.createTradingBrokerProfile(admin, dto);
  }

  @Get('lanes/trading/profiles')
  @ApiOperation({ summary: 'List trading broker profiles (admin only)' })
  @ApiQuery({ name: 'organizationId', required: true, type: String })
  async listTradingBrokerProfiles(
    @Headers('authorization') authHeader: string,
    @Query('organizationId') organizationId: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.listTradingBrokerProfiles(admin, organizationId);
  }

  @Post('lanes/sports/profiles')
  @ApiOperation({ summary: 'Create sports bookmaker profile (admin only)' })
  async createSportsBookmakerProfile(
    @Headers('authorization') authHeader: string,
    @Body() dto: CreateSportsBookmakerProfileDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.createSportsBookmakerProfile(admin, dto);
  }

  @Get('lanes/sports/profiles')
  @ApiOperation({ summary: 'List sports bookmaker profiles (admin only)' })
  @ApiQuery({ name: 'organizationId', required: true, type: String })
  async listSportsBookmakerProfiles(
    @Headers('authorization') authHeader: string,
    @Query('organizationId') organizationId: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.listSportsBookmakerProfiles(admin, organizationId);
  }

  @Put('lanes/trading/profiles/:id')
  @ApiOperation({ summary: 'Update trading broker profile (admin only)' })
  async updateTradingBrokerProfile(
    @Headers('authorization') authHeader: string,
    @Param('id') profileId: string,
    @Body() dto: UpdateTradingBrokerProfileDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.updateTradingBrokerProfile(admin, profileId, dto);
  }

  @Patch('lanes/trading/profiles/:id/toggle-active')
  @ApiOperation({ summary: 'Toggle trading broker profile active state (admin only)' })
  async toggleTradingBrokerProfile(
    @Headers('authorization') authHeader: string,
    @Param('id') profileId: string,
    @Body() dto: ToggleProfileActiveDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.toggleTradingBrokerProfile(admin, profileId, dto.active);
  }

  @Delete('lanes/trading/profiles/:id')
  @ApiOperation({ summary: 'Delete trading broker profile (admin only)' })
  async deleteTradingBrokerProfile(
    @Headers('authorization') authHeader: string,
    @Param('id') profileId: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.deleteTradingBrokerProfile(admin, profileId);
  }

  @Get('lanes/trading/profiles/:id/versions')
  @ApiOperation({ summary: 'List trading broker profile versions (admin only)' })
  async listTradingBrokerProfileVersions(
    @Headers('authorization') authHeader: string,
    @Param('id') profileId: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.listTradingBrokerProfileVersions(admin, profileId);
  }

  @Post('lanes/trading/profiles/:id/rollback')
  @ApiOperation({ summary: 'Rollback trading broker profile to a prior version (admin only)' })
  async rollbackTradingBrokerProfile(
    @Headers('authorization') authHeader: string,
    @Param('id') profileId: string,
    @Body() dto: RollbackProfileVersionDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.rollbackTradingBrokerProfileVersion(
      admin,
      profileId,
      dto.version,
    );
  }

  @Put('lanes/sports/profiles/:id')
  @ApiOperation({ summary: 'Update sports bookmaker profile (admin only)' })
  async updateSportsBookmakerProfile(
    @Headers('authorization') authHeader: string,
    @Param('id') profileId: string,
    @Body() dto: UpdateSportsBookmakerProfileDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.updateSportsBookmakerProfile(admin, profileId, dto);
  }

  @Patch('lanes/sports/profiles/:id/toggle-active')
  @ApiOperation({ summary: 'Toggle sports bookmaker profile active state (admin only)' })
  async toggleSportsBookmakerProfile(
    @Headers('authorization') authHeader: string,
    @Param('id') profileId: string,
    @Body() dto: ToggleProfileActiveDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.toggleSportsBookmakerProfile(admin, profileId, dto.active);
  }

  @Delete('lanes/sports/profiles/:id')
  @ApiOperation({ summary: 'Delete sports bookmaker profile (admin only)' })
  async deleteSportsBookmakerProfile(
    @Headers('authorization') authHeader: string,
    @Param('id') profileId: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.deleteSportsBookmakerProfile(admin, profileId);
  }

  @Get('lanes/sports/profiles/:id/versions')
  @ApiOperation({ summary: 'List sports bookmaker profile versions (admin only)' })
  async listSportsBookmakerProfileVersions(
    @Headers('authorization') authHeader: string,
    @Param('id') profileId: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.listSportsBookmakerProfileVersions(admin, profileId);
  }

  @Post('lanes/sports/profiles/:id/rollback')
  @ApiOperation({ summary: 'Rollback sports bookmaker profile to a prior version (admin only)' })
  async rollbackSportsBookmakerProfile(
    @Headers('authorization') authHeader: string,
    @Param('id') profileId: string,
    @Body() dto: RollbackProfileVersionDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.rollbackSportsBookmakerProfileVersion(
      admin,
      profileId,
      dto.version,
    );
  }

  // ============================================================================
  // Logs & Monitoring
  // ============================================================================

  @Get('logs/security')
  @ApiOperation({ summary: 'Get security audit logs (admin only)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({
    name: 'severity',
    required: false,
    enum: ['low', 'medium', 'high', 'critical'],
  })
  async getSecurityLogs(
    @Headers('authorization') authHeader: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
    @Query('severity') severity?: 'low' | 'medium' | 'high' | 'critical',
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getSecurityLogs(user, { page, limit, severity });
  }

  @Get('logs/errors')
  @ApiOperation({ summary: 'Get error logs from system events (admin only)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({
    name: 'level',
    required: false,
    enum: ['error', 'warn', 'critical'],
  })
  async getErrorLogs(
    @Headers('authorization') authHeader: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
    @Query('level') level?: 'error' | 'warn' | 'critical',
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getErrorLogs(user, { page, limit, level });
  }

  // ============================================================================
  // Agent Management
  // ============================================================================

  @Get('agents')
  @ApiOperation({ summary: 'Get all AI agents with stats (admin only)' })
  async getAgents(@Headers('authorization') authHeader: string) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getAgents(user);
  }

  @Get('agents/summary')
  @ApiOperation({ summary: 'Get agent performance summary (admin only)' })
  async getAgentSummary(@Headers('authorization') authHeader: string) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getAgentPerformanceSummary(user);
  }

  @Get('agents/:name')
  @ApiOperation({
    summary: 'Get detailed stats for a specific agent (admin only)',
  })
  async getAgentDetails(
    @Headers('authorization') authHeader: string,
    @Param('name') agentName: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getAgentDetails(user, agentName);
  }

  @Patch('agents/:name/confidence')
  @ApiOperation({
    summary: 'Update agent confidence for a domain (super_admin only)',
  })
  async updateAgentConfidence(
    @Headers('authorization') authHeader: string,
    @Param('name') agentName: string,
    @Body() dto: UpdateAgentConfidenceDto,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.updateAgentConfidence(
      user,
      agentName,
      dto.domain,
      dto.confidence,
    );
  }

  // ============================================================================
  // LLM Settings
  // ============================================================================

  @Get('llm/settings')
  @ApiOperation({ summary: 'Get LLM provider configurations (admin only)' })
  async getLLMSettings(@Headers('authorization') authHeader: string) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getLLMSettings(user);
  }

  @Get('llm/provider-usage')
  @ApiOperation({ summary: 'Get actual LLM provider usage stats (admin only)' })
  @ApiQuery({ name: 'days', required: false, type: Number, description: 'Number of days to look back (default 7)' })
  async getProviderUsage(
    @Headers('authorization') authHeader: string,
    @Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getProviderUsageStats(user, days);
  }

  // ============================================================================
  // Impersonation
  // ============================================================================

  @Post('impersonation/start')
  @ApiOperation({ summary: 'Start impersonating a user (super_admin only)' })
  async startImpersonation(
    @Headers('authorization') authHeader: string,
    @Body() dto: StartImpersonationDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.startImpersonation(
      admin,
      dto.targetUserId,
      dto.reason,
      dto.targetOrgId,
    );
  }

  @Post('impersonation/:sessionId/end')
  @ApiOperation({ summary: 'End an impersonation session (super_admin only)' })
  async endImpersonation(
    @Headers('authorization') authHeader: string,
    @Param('sessionId') sessionId: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.endImpersonation(admin, sessionId);
  }

  @Get('impersonation/sessions')
  @ApiOperation({ summary: 'List impersonation sessions (super_admin only)' })
  @ApiQuery({ name: 'active', required: false, type: Boolean })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getImpersonationSessions(
    @Headers('authorization') authHeader: string,
    @Query('active') active?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit?: number,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.getImpersonationSessions(admin, {
      active: active === 'true',
      page,
      limit,
    });
  }

  // ============================================================================
  // Tenant Management (Suspend/Ban)
  // ============================================================================

  @Get('organizations/:id')
  @ApiOperation({ summary: 'Get organization details (admin only)' })
  async getOrganizationDetails(
    @Headers('authorization') authHeader: string,
    @Param('id') organizationId: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.getOrganizationDetails(admin, organizationId);
  }

  @Post('organizations/:id/suspend')
  @ApiOperation({ summary: 'Suspend an organization (super_admin only)' })
  async suspendOrganization(
    @Headers('authorization') authHeader: string,
    @Param('id') organizationId: string,
    @Body() dto: SuspendOrganizationDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.suspendOrganization(
      admin,
      organizationId,
      dto.reason,
    );
  }

  @Post('organizations/:id/ban')
  @ApiOperation({
    summary: 'Ban an organization permanently (super_admin only)',
  })
  async banOrganization(
    @Headers('authorization') authHeader: string,
    @Param('id') organizationId: string,
    @Body() dto: BanOrganizationDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.banOrganization(admin, organizationId, dto.reason);
  }

  @Post('organizations/:id/reactivate')
  @ApiOperation({
    summary: 'Reactivate a suspended/banned organization (super_admin only)',
  })
  async reactivateOrganization(
    @Headers('authorization') authHeader: string,
    @Param('id') organizationId: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.reactivateOrganization(admin, organizationId);
  }

  // ============================================================================
  // System Settings & Maintenance Mode
  // ============================================================================

  @Get('settings')
  @ApiOperation({ summary: 'Get system settings (admin only)' })
  async getSystemSettings(@Headers('authorization') authHeader: string) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.getSystemSettings(admin);
  }

  @Patch('settings')
  @ApiOperation({ summary: 'Update system settings (super_admin only)' })
  async updateSystemSettings(
    @Headers('authorization') authHeader: string,
    @Body() dto: UpdateSystemSettingsDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.updateSystemSettings(admin, dto);
  }

  @Post('maintenance/enable')
  @ApiOperation({ summary: 'Enable maintenance mode (super_admin only)' })
  async enableMaintenanceMode(
    @Headers('authorization') authHeader: string,
    @Body() dto: EnableMaintenanceModeDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.enableMaintenanceMode(
      admin,
      dto.message,
      dto.endTime ? new Date(dto.endTime) : undefined,
    );
  }

  @Post('maintenance/disable')
  @ApiOperation({ summary: 'Disable maintenance mode (super_admin only)' })
  async disableMaintenanceMode(@Headers('authorization') authHeader: string) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.disableMaintenanceMode(admin);
  }

  // ============================================================================
  // Feature Flags
  // ============================================================================

  @Get('feature-flags')
  @ApiOperation({ summary: 'List all feature flags (admin only)' })
  async getFeatureFlags(@Headers('authorization') authHeader: string) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.getFeatureFlags(admin);
  }

  @Post('feature-flags')
  @ApiOperation({ summary: 'Create a new feature flag (super_admin only)' })
  async createFeatureFlag(
    @Headers('authorization') authHeader: string,
    @Body() dto: CreateFeatureFlagDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.createFeatureFlag(admin, dto);
  }

  @Patch('feature-flags/:id')
  @ApiOperation({ summary: 'Update a feature flag (super_admin only)' })
  async updateFeatureFlag(
    @Headers('authorization') authHeader: string,
    @Param('id') flagId: string,
    @Body() dto: UpdateFeatureFlagDto,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.updateFeatureFlag(admin, flagId, dto);
  }

  @Delete('feature-flags/:id')
  @ApiOperation({ summary: 'Delete a feature flag (super_admin only)' })
  async deleteFeatureFlag(
    @Headers('authorization') authHeader: string,
    @Param('id') flagId: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.deleteFeatureFlag(admin, flagId);
  }

  // ============================================================================
  // Provider Key Management
  // ============================================================================

  @Get('provider-keys')
  @ApiOperation({ summary: 'List configured LLM provider keys (admin only)' })
  async getProviderKeys(@Headers('authorization') authHeader: string) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getProviderKeys(user);
  }

  @Put('provider-keys/:provider')
  @ApiOperation({ summary: 'Set an LLM provider API key (super_admin only)' })
  async setProviderKey(
    @Headers('authorization') authHeader: string,
    @Param('provider') provider: string,
    @Body() body: { apiKey: string },
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.setProviderKey(user, provider, body.apiKey);
  }

  @Delete('provider-keys/:provider')
  @ApiOperation({ summary: 'Remove an LLM provider API key (super_admin only)' })
  async deleteProviderKey(
    @Headers('authorization') authHeader: string,
    @Param('provider') provider: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.deleteProviderKey(user, provider);
  }

  @Patch('provider-keys/:provider/toggle')
  @ApiOperation({ summary: 'Enable or disable an LLM provider (super_admin only)' })
  async toggleProvider(
    @Headers('authorization') authHeader: string,
    @Param('provider') provider: string,
    @Body() body: { enabled: boolean },
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.toggleProvider(user, provider, body.enabled);
  }

  @Get('provider-keys/health')
  @ApiOperation({ summary: 'Get provider health status with warnings (admin only)' })
  async getProviderHealthStatus(@Headers('authorization') authHeader: string) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getProviderHealthStatus(user);
  }

  @Post('provider-keys/migrate')
  @ApiOperation({ summary: 'Migrate environment variable keys to database (super_admin only)' })
  async migrateEnvKeysToDb(@Headers('authorization') authHeader: string) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.migrateEnvKeysToDb(user);
  }

  @Post('provider-keys/:provider/test')
  @ApiOperation({ summary: 'Test an LLM provider API key by making a minimal API call (admin only)' })
  async testProviderKey(
    @Headers('authorization') authHeader: string,
    @Param('provider') provider: string,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.testProviderKey(user, provider);
  }

  // ============================================================================
  // Provider Usage Breakdown
  // ============================================================================

  @Get('usage/by-provider')
  @ApiOperation({ summary: 'Get usage breakdown by LLM provider (admin only)' })
  @ApiQuery({ name: 'days', required: false, type: Number })
  async getUsageByProvider(
    @Headers('authorization') authHeader: string,
    @Query('days', new DefaultValuePipe(30), ParseIntPipe) days: number,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getProviderUsageSummary(user, days);
  }

  // ============================================================================
  // Load Balancer Weights
  // ============================================================================

  @Get('load-balancer/weights')
  @ApiOperation({ summary: 'Get load balancer base and effective weights (admin only)' })
  async getLoadBalancerWeights(@Headers('authorization') authHeader: string) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getLoadBalancerWeights(user);
  }

  @Patch('load-balancer/toggle')
  @ApiOperation({ summary: 'Enable or disable load balancing (super_admin only)' })
  async toggleLoadBalancing(
    @Headers('authorization') authHeader: string,
    @Body('enabled') enabled: boolean,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.toggleLoadBalancing(user, enabled);
  }

  @Put('load-balancer/weights')
  @ApiOperation({ summary: 'Update load balancer weights (super_admin only)' })
  async updateLoadBalancerWeights(
    @Headers('authorization') authHeader: string,
    @Body() body: { anthropic: number; openai: number; gemini: number },
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.updateLoadBalancerWeights(user, body);
  }

  // ============================================================================
  // Provider Performance Analytics
  // ============================================================================

  @Get('provider-performance')
  @ApiOperation({ summary: 'Get provider performance analytics - shows which AI performs best (admin only)' })
  @ApiQuery({ name: 'days', required: false, type: Number, description: 'Number of days to analyze (default: 7)' })
  async getProviderPerformance(
    @Headers('authorization') authHeader: string,
    @Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number,
  ) {
    const user = await this.authService.authenticate(authHeader);
    return this.adminService.getProviderPerformance(user, days);
  }
}
