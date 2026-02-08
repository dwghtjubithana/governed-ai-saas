import { Injectable, OnModuleDestroy } from '@nestjs/common';
import {
  closeNotificationsBus,
  publishNotification,
} from './notifications.bus';

@Injectable()
export class NotificationsService implements OnModuleDestroy {
  emit(event: string, payload: unknown) {
    void publishNotification(event, payload);
  }

  async onModuleDestroy() {
    await closeNotificationsBus();
  }
}
