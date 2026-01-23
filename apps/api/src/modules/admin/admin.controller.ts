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
  // Project & Workflow Administration
  // ============================================================================

  @Get('projects')
  @ApiOperation({ summary: 'List all projects with pagination (admin only)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiQuery({ name: 'organizationId', required: false, type: String })
  async listProjects(
    @Headers('authorization') authHeader: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('organizationId') organizationId?: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.listProjects(admin, {
      page,
      limit,
      search,
      status,
      organizationId,
    });
  }

  @Get('projects/:id')
  @ApiOperation({ summary: 'Get project details (admin only)' })
  async getProjectDetails(
    @Headers('authorization') authHeader: string,
    @Param('id') projectId: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.getProjectDetails(admin, projectId);
  }

  @Post('projects/:id/archive')
  @ApiOperation({ summary: 'Archive a project (admin only)' })
  async archiveProject(
    @Headers('authorization') authHeader: string,
    @Param('id') projectId: string,
    @Body() body: { reason?: string },
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.archiveProject(admin, projectId, body.reason);
  }

  @Post('projects/:id/restore')
  @ApiOperation({ summary: 'Restore an archived project (admin only)' })
  async restoreProject(
    @Headers('authorization') authHeader: string,
    @Param('id') projectId: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.restoreProject(admin, projectId);
  }

  @Get('workflows')
  @ApiOperation({ summary: 'List all workflows with pagination (admin only)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['active', 'completed', 'failed'],
  })
  @ApiQuery({ name: 'phase', required: false, type: String })
  @ApiQuery({ name: 'projectId', required: false, type: String })
  async listWorkflows(
    @Headers('authorization') authHeader: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('status') status?: 'active' | 'completed' | 'failed',
    @Query('phase') phase?: string,
    @Query('projectId') projectId?: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.listWorkflows(admin, {
      page,
      limit,
      status,
      phase,
      projectId,
    });
  }

  @Get('workflows/:id')
  @ApiOperation({ summary: 'Get workflow details (admin only)' })
  async getWorkflowDetails(
    @Headers('authorization') authHeader: string,
    @Param('id') workflowId: string,
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.getWorkflowDetails(admin, workflowId);
  }

  @Post('workflows/:id/cancel')
  @ApiOperation({ summary: 'Force-cancel a workflow (admin only)' })
  async cancelWorkflow(
    @Headers('authorization') authHeader: string,
    @Param('id') workflowId: string,
    @Body() body: { reason?: string },
  ) {
    const admin = await this.authService.authenticate(authHeader);
    return this.adminService.cancelWorkflow(admin, workflowId, body.reason);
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
}
