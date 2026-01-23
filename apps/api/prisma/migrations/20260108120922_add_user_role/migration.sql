-- CreateExtension (skip if not available - pgvector needs to be installed separately)
-- CREATE EXTENSION IF NOT EXISTS "vector";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('user', 'admin', 'super_admin');

-- CreateEnum
CREATE TYPE "ExplanationDetail" AS ENUM ('brief', 'detailed');

-- CreateEnum
CREATE TYPE "DocumentationLevel" AS ENUM ('minimal', 'standard', 'comprehensive');

-- CreateEnum
CREATE TYPE "FeedbackCategory" AS ENUM ('quality', 'speed', 'accuracy', 'relevance', 'documentation', 'code_quality', 'general');

-- CreateEnum
CREATE TYPE "LearningCategory" AS ENUM ('best_practice', 'anti_pattern', 'domain_knowledge', 'user_preference', 'tool_usage');

-- CreateEnum
CREATE TYPE "LearningSource" AS ENUM ('debate_outcome', 'feedback_positive', 'feedback_negative', 'reflection', 'grounding_pass');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "role" "UserRole" NOT NULL DEFAULT 'user';

-- AlterTable
ALTER TABLE "Workflow" ADD COLUMN     "reflection" JSONB;

-- CreateTable
CREATE TABLE "UserPreferences" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "explanationDetail" "ExplanationDetail" NOT NULL DEFAULT 'detailed',
    "preferredLanguages" TEXT[],
    "preferredFrameworks" TEXT[],
    "qualityVsSpeed" DOUBLE PRECISION NOT NULL DEFAULT 0.7,
    "documentationLevel" "DocumentationLevel" NOT NULL DEFAULT 'standard',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPreferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Feedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "category" "FeedbackCategory" NOT NULL,
    "comment" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Learning" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workflowId" TEXT,
    "category" "LearningCategory" NOT NULL,
    "content" TEXT NOT NULL,
    "embedding" TEXT,
    "sourceType" "LearningSource" NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Learning_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentConfidence" (
    "id" TEXT NOT NULL,
    "agentName" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "successCount" INTEGER NOT NULL DEFAULT 0,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentConfidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserPreferences_userId_key" ON "UserPreferences"("userId");

-- CreateIndex
CREATE INDEX "Feedback_workflowId_idx" ON "Feedback"("workflowId");

-- CreateIndex
CREATE INDEX "Feedback_userId_idx" ON "Feedback"("userId");

-- CreateIndex
CREATE INDEX "Learning_organizationId_idx" ON "Learning"("organizationId");

-- CreateIndex
CREATE INDEX "Learning_workflowId_idx" ON "Learning"("workflowId");

-- CreateIndex
CREATE INDEX "Learning_category_idx" ON "Learning"("category");

-- CreateIndex
CREATE INDEX "AgentConfidence_agentName_idx" ON "AgentConfidence"("agentName");

-- CreateIndex
CREATE INDEX "AgentConfidence_domain_idx" ON "AgentConfidence"("domain");

-- CreateIndex
CREATE UNIQUE INDEX "AgentConfidence_agentName_domain_key" ON "AgentConfidence"("agentName", "domain");

-- AddForeignKey
ALTER TABLE "UserPreferences" ADD CONSTRAINT "UserPreferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Learning" ADD CONSTRAINT "Learning_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Learning" ADD CONSTRAINT "Learning_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE SET NULL ON UPDATE CASCADE;
