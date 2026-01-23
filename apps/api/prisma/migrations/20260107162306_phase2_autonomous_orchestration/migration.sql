-- CreateEnum
CREATE TYPE "ProjectType" AS ENUM ('software_development', 'legal', 'research', 'creative', 'hybrid');

-- CreateEnum
CREATE TYPE "WorkflowPhase" AS ENUM ('classification', 'research', 'brainstorm', 'planning', 'execution', 'delivery', 'complete', 'failed', 'paused');

-- CreateEnum
CREATE TYPE "DebateStatus" AS ENUM ('active', 'consensus_reached', 'tiebreaker_used', 'failed');

-- CreateTable
CREATE TABLE "Workflow" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "type" "ProjectType" NOT NULL,
    "currentPhase" "WorkflowPhase" NOT NULL DEFAULT 'classification',
    "teamConfig" JSONB NOT NULL,
    "phaseHistory" JSONB[],
    "tokenBudget" INTEGER NOT NULL DEFAULT 100000,
    "tokensUsed" INTEGER NOT NULL DEFAULT 0,
    "errorCount" INTEGER NOT NULL DEFAULT 0,
    "maxRetries" INTEGER NOT NULL DEFAULT 3,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "failureReason" TEXT,

    CONSTRAINT "Workflow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Checkpoint" (
    "id" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "phase" "WorkflowPhase" NOT NULL,
    "summary" JSONB NOT NULL,
    "fullState" JSONB NOT NULL,
    "resumePrompt" TEXT NOT NULL,
    "artifactIds" TEXT[],
    "tokensUsed" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Checkpoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Debate" (
    "id" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "phase" "WorkflowPhase" NOT NULL,
    "status" "DebateStatus" NOT NULL DEFAULT 'active',
    "maxRounds" INTEGER NOT NULL DEFAULT 5,
    "currentRound" INTEGER NOT NULL DEFAULT 0,
    "participants" JSONB NOT NULL,
    "outcome" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "Debate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentMessage" (
    "id" TEXT NOT NULL,
    "debateId" TEXT,
    "turnId" TEXT,
    "agentName" TEXT NOT NULL,
    "agentRole" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "replyToId" TEXT,
    "position" TEXT,
    "confidence" DOUBLE PRECISION,
    "tokensUsed" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Workflow_projectId_key" ON "Workflow"("projectId");

-- CreateIndex
CREATE INDEX "Workflow_currentPhase_idx" ON "Workflow"("currentPhase");

-- CreateIndex
CREATE INDEX "Workflow_type_idx" ON "Workflow"("type");

-- CreateIndex
CREATE INDEX "Checkpoint_workflowId_idx" ON "Checkpoint"("workflowId");

-- CreateIndex
CREATE INDEX "Checkpoint_phase_idx" ON "Checkpoint"("phase");

-- CreateIndex
CREATE INDEX "Debate_workflowId_idx" ON "Debate"("workflowId");

-- CreateIndex
CREATE INDEX "Debate_status_idx" ON "Debate"("status");

-- CreateIndex
CREATE INDEX "AgentMessage_debateId_idx" ON "AgentMessage"("debateId");

-- CreateIndex
CREATE INDEX "AgentMessage_turnId_idx" ON "AgentMessage"("turnId");

-- CreateIndex
CREATE INDEX "AgentMessage_agentName_idx" ON "AgentMessage"("agentName");

-- AddForeignKey
ALTER TABLE "Workflow" ADD CONSTRAINT "Workflow_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Checkpoint" ADD CONSTRAINT "Checkpoint_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Debate" ADD CONSTRAINT "Debate_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMessage" ADD CONSTRAINT "AgentMessage_debateId_fkey" FOREIGN KEY ("debateId") REFERENCES "Debate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMessage" ADD CONSTRAINT "AgentMessage_turnId_fkey" FOREIGN KEY ("turnId") REFERENCES "Turn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMessage" ADD CONSTRAINT "AgentMessage_replyToId_fkey" FOREIGN KEY ("replyToId") REFERENCES "AgentMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
