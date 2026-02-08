import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { publishNotification } from '../notifications/notifications.bus';

export interface CreateAlertConfigDto {
  deploymentId?: string;
  strategyId?: string;
  alertType: string;
  threshold?: number;
  channel?: string;
}

export interface AlertMetrics {
  currentDrawdown: number;
  dailyPnl: number;
  consecutiveWins: number;
  consecutiveLosses: number;
  riskExposure: number;
  equity: number;
}

export interface AlertEventData {
  alertConfigId?: string;
  userId: string;
  deploymentId?: string;
  alertType: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  data?: Record<string, unknown>;
}

@Injectable()
export class AlertsService {
  constructor(private readonly prisma: PrismaService) {}

  async createAlertConfig(
    userId: string,
    config: CreateAlertConfigDto,
  ): Promise<any> {
    return this.prisma.alertConfig.create({
      data: {
        userId,
        deploymentId: config.deploymentId,
        strategyId: config.strategyId,
        alertType: config.alertType,
        threshold: config.threshold,
        channel: config.channel ?? 'in_app',
        enabled: true,
      },
    });
  }

  async getAlertConfigs(userId: string): Promise<any[]> {
    return this.prisma.alertConfig.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateAlertConfig(
    id: string,
    userId: string,
    data: Partial<CreateAlertConfigDto>,
  ): Promise<any> {
    const existing = await this.prisma.alertConfig.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Alert config not found');
    }
    return this.prisma.alertConfig.update({
      where: { id },
      data: {
        ...(data.deploymentId !== undefined && {
          deploymentId: data.deploymentId,
        }),
        ...(data.strategyId !== undefined && { strategyId: data.strategyId }),
        ...(data.alertType !== undefined && { alertType: data.alertType }),
        ...(data.threshold !== undefined && { threshold: data.threshold }),
        ...(data.channel !== undefined && { channel: data.channel }),
      },
    });
  }

  async deleteAlertConfig(id: string, userId: string): Promise<void> {
    const existing = await this.prisma.alertConfig.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Alert config not found');
    }
    await this.prisma.alertConfig.delete({ where: { id } });
  }

  async checkAlerts(
    deploymentId: string,
    metrics: AlertMetrics,
  ): Promise<void> {
    const configs = await this.prisma.alertConfig.findMany({
      where: { deploymentId, enabled: true },
    });

    for (const config of configs) {
      let triggered = false;

      switch (config.alertType) {
        case 'drawdown_breach':
          triggered =
            config.threshold != null &&
            metrics.currentDrawdown > config.threshold;
          break;
        case 'daily_loss':
          triggered =
            config.threshold != null && metrics.dailyPnl < -config.threshold;
          break;
        case 'win_streak':
          triggered =
            config.threshold != null &&
            metrics.consecutiveWins >= config.threshold;
          break;
        case 'risk_halt':
          triggered =
            config.threshold != null &&
            metrics.riskExposure > config.threshold;
          break;
        case 'signal_fired':
          triggered = true;
          break;
        default:
          break;
      }

      if (triggered) {
        const severity = this.determineSeverity(config.alertType, metrics);
        await this.emitAlert({
          alertConfigId: config.id,
          userId: config.userId,
          deploymentId,
          alertType: config.alertType,
          severity,
          title: this.buildTitle(config.alertType),
          message: this.buildMessage(config.alertType, metrics, config.threshold),
          data: { metrics },
        });
      }
    }
  }

  async emitAlert(event: AlertEventData): Promise<void> {
    await this.prisma.alertEvent.create({
      data: {
        alertConfigId: event.alertConfigId,
        userId: event.userId,
        deploymentId: event.deploymentId,
        alertType: event.alertType,
        severity: event.severity,
        title: event.title,
        message: event.message,
        data: event.data ? JSON.parse(JSON.stringify(event.data)) : undefined,
        read: false,
      },
    });

    await publishNotification('alert:new', event);
  }

  async getAlerts(
    userId: string,
    options?: { unreadOnly?: boolean; limit?: number },
  ): Promise<any[]> {
    return this.prisma.alertEvent.findMany({
      where: {
        userId,
        ...(options?.unreadOnly && { read: false }),
      },
      orderBy: { createdAt: 'desc' },
      ...(options?.limit && { take: options.limit }),
    });
  }

  async markRead(alertId: string, userId: string): Promise<void> {
    const existing = await this.prisma.alertEvent.findFirst({
      where: { id: alertId, userId },
    });
    if (!existing) {
      throw new NotFoundException('Alert not found');
    }
    await this.prisma.alertEvent.update({
      where: { id: alertId },
      data: { read: true },
    });
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.alertEvent.updateMany({
      where: { userId, read: false },
      data: { read: true },
    });
  }

  async getUnreadCount(userId: string): Promise<number> {
    return this.prisma.alertEvent.count({
      where: { userId, read: false },
    });
  }

  private determineSeverity(
    alertType: string,
    metrics: AlertMetrics,
  ): 'info' | 'warning' | 'critical' {
    switch (alertType) {
      case 'drawdown_breach':
        return metrics.currentDrawdown > 20 ? 'critical' : 'warning';
      case 'daily_loss':
        return 'warning';
      case 'risk_halt':
        return 'critical';
      case 'win_streak':
        return 'info';
      case 'signal_fired':
        return 'info';
      default:
        return 'info';
    }
  }

  private buildTitle(alertType: string): string {
    switch (alertType) {
      case 'drawdown_breach':
        return 'Drawdown Breach';
      case 'daily_loss':
        return 'Daily Loss Limit';
      case 'win_streak':
        return 'Win Streak';
      case 'risk_halt':
        return 'Risk Halt';
      case 'signal_fired':
        return 'Signal Fired';
      default:
        return 'Alert';
    }
  }

  private buildMessage(
    alertType: string,
    metrics: AlertMetrics,
    threshold: number | null,
  ): string {
    switch (alertType) {
      case 'drawdown_breach':
        return `Drawdown of ${metrics.currentDrawdown.toFixed(2)}% exceeded threshold of ${threshold}%`;
      case 'daily_loss':
        return `Daily P&L of ${metrics.dailyPnl.toFixed(2)} breached loss limit of -${threshold}`;
      case 'win_streak':
        return `Consecutive wins reached ${metrics.consecutiveWins} (threshold: ${threshold})`;
      case 'risk_halt':
        return `Risk exposure of ${metrics.riskExposure.toFixed(2)} exceeded threshold of ${threshold}`;
      case 'signal_fired':
        return `New trading signal detected`;
      default:
        return `Alert triggered`;
    }
  }
}
