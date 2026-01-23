-- Add workflow status enum/column if missing, then backfill from legacy currentPhase values
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'WorkflowStatus') THEN
    CREATE TYPE "WorkflowStatus" AS ENUM (
      'running',
      'paused',
      'queued',
      'failed',
      'complete',
      'quality_blocked',
      'waiting_clarification'
    );
  END IF;
END $$;

ALTER TABLE "Workflow"
  ADD COLUMN IF NOT EXISTS "status" "WorkflowStatus" NOT NULL DEFAULT 'running';

UPDATE "Workflow"
SET "status" = CASE
  WHEN "currentPhase"::text = 'complete' THEN 'complete'
  WHEN "currentPhase"::text = 'failed' THEN 'failed'
  WHEN "currentPhase"::text = 'paused' THEN 'paused'
  WHEN "currentPhase"::text = 'quality_blocked' THEN 'quality_blocked'
  WHEN "currentPhase"::text = 'waiting_clarification' THEN 'waiting_clarification'
  ELSE 'running'
END::"WorkflowStatus";
