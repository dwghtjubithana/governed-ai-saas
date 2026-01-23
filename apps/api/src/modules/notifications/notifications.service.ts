import { Injectable, OnModuleDestroy } from '@nestjs/common';
import {
  closeNotificationsBus,
  publishNotification,
} from './notifications.bus';

export type TurnStatusEvent = {
  turnId: string;
  projectId: string;
  status: string;
  phase: number;
  updatedAt: string;
};

export type ApprovalStatusEvent = {
  approvalId: string;
  projectId: string;
  status: string;
  decidedById?: string | null;
  decidedAt?: string | null;
};

export type ProposalStatusEvent = {
  proposalId: string;
  projectId: string;
  status: string;
  reviewedById?: string | null;
  reviewedAt?: string | null;
};

export type ConvergenceReportEvent = {
  turnId: string;
  projectId: string;
  status: string;
  reportId: string;
  updatedAt: string;
};

export type ArtifactCreatedEvent = {
  artifactId: string;
  projectId: string;
  path: string;
  checksum: string;
  sizeBytes: number;
  createdAt: string;
};

@Injectable()
export class NotificationsService implements OnModuleDestroy {
  emitTurnStatus(payload: TurnStatusEvent) {
    this.emit('turn.status', payload);
  }

  emitApprovalStatus(payload: ApprovalStatusEvent) {
    this.emit('approval.status', payload);
  }

  emitProposalStatus(payload: ProposalStatusEvent) {
    this.emit('proposal.status', payload);
  }

  emitConvergenceReport(payload: ConvergenceReportEvent) {
    this.emit('convergence.report', payload);
  }

  emitArtifactCreated(payload: ArtifactCreatedEvent) {
    this.emit('artifact.created', payload);
  }

  private emit(event: string, payload: unknown) {
    void publishNotification(event, payload);
  }

  async onModuleDestroy() {
    await closeNotificationsBus();
  }
}
