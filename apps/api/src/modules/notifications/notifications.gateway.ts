import { OnModuleInit } from '@nestjs/common';
import { OnModuleDestroy } from '@nestjs/common';
import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import {
  closeNotificationsBus,
  getSubscriber,
  NOTIFICATIONS_CHANNEL,
} from './notifications.bus';

@WebSocketGateway({
  namespace: '/ws',
  cors: {
    origin: process.env.CORS_ORIGINS
      ? process.env.CORS_ORIGINS.split(',')
      : [
          'http://localhost:3000',
          'http://localhost:3001',
          'http://localhost:3002',
        ],
    credentials: true,
  },
})
export class NotificationsGateway implements OnModuleInit, OnModuleDestroy {
  @WebSocketServer()
  server!: Server;
  private subscriber = getSubscriber();
  private readonly handleMessage = (channel: string, message: string) => {
    if (channel !== NOTIFICATIONS_CHANNEL) {
      return;
    }
    try {
      const parsed = JSON.parse(message) as {
        event?: string;
        payload?: unknown;
        projectId?: string;
      };
      if (!parsed.event) {
        return;
      }
      // If projectId is specified, emit to that room only
      if (parsed.projectId) {
        console.log(
          `[WS-Redis] Emitting ${parsed.event} to project:${parsed.projectId}`,
        );
        this.server
          .to(`project:${parsed.projectId}`)
          .emit(parsed.event, parsed.payload);
      } else {
        this.server.emit(parsed.event, parsed.payload);
      }
    } catch {
      // Ignore malformed messages.
    }
  };

  onModuleInit() {
    console.log(
      '[WS] Gateway initialized, subscribing to Redis channel:',
      NOTIFICATIONS_CHANNEL,
    );
    void this.subscriber.subscribe(NOTIFICATIONS_CHANNEL);
    this.subscriber.on('message', this.handleMessage);

    // Log when clients connect/disconnect
    this.server?.on('connection', (socket: Socket) => {
      console.log(`[WS] Client connected: ${socket.id}`);
      socket.on('disconnect', (reason) => {
        console.log(
          `[WS] Client disconnected: ${socket.id}, reason: ${reason}`,
        );
      });
    });
  }

  async onModuleDestroy() {
    this.subscriber.off('message', this.handleMessage);
    await closeNotificationsBus();
  }

  /**
   * Allow clients to join a project room to receive project-specific events
   * Returns acknowledgment to client via callback
   */
  @SubscribeMessage('join:project')
  handleJoinProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: string | { projectId: string },
  ): { success: boolean; room: string } {
    const projectId = typeof data === 'string' ? data : data.projectId;
    if (!projectId) {
      console.error(`[WS] Client ${client.id} tried to join without projectId`);
      return { success: false, room: '' };
    }
    client.join(`project:${projectId}`);
    const room = `project:${projectId}`;
    // Check how many clients are in the room after joining
    const socketsInRoom = this.server?.sockets?.adapter?.rooms?.get(room);
    const clientCount = socketsInRoom?.size || 0;
    console.log(
      `[WS] Client ${client.id} joined ${room} (now ${clientCount} clients in room)`,
    );
    return { success: true, room };
  }

  /**
   * Allow clients to leave a project room
   */
  @SubscribeMessage('leave:project')
  handleLeaveProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: string | { projectId: string },
  ) {
    const projectId = typeof data === 'string' ? data : data.projectId;
    client.leave(`project:${projectId}`);
    console.log(`[WS] Client ${client.id} left project:${projectId}`);
    return { success: true };
  }

  /**
   * Emit an event to all clients watching a specific project
   */
  emitToProject(projectId: string, event: string, payload: unknown) {
    const room = `project:${projectId}`;
    const socketsInRoom = this.server?.sockets?.adapter?.rooms?.get(room);
    const clientCount = socketsInRoom?.size || 0;
    console.log(
      `[WS] Emitting ${event} to ${room} (${clientCount} clients in room)`,
    );
    this.server.to(room).emit(event, payload);
  }

  /**
   * Emit an event to all connected clients
   */
  emitToAll(event: string, payload: unknown) {
    this.server.emit(event, payload);
  }
}
