# Full-Flow Audit - 2026-02-04

## Scope
- API e2e workflow/admin flow health
- Orchestrator-related flow behavior under real app wiring
- Environment readiness checks (DB schema, local infra)

## What was run
1. `npm run test:e2e` (apps/api)
2. `npx prisma migrate status` (apps/api)
3. `npx prisma migrate deploy` (apps/api)
4. `npx prisma db push` (apps/api)
5. `npm run test:e2e:core` (apps/api)
6. `npx jest --config ./test/jest-e2e-llm.json --listTests` (apps/api)
7. `npx jest --config ./test/jest-e2e.json test/admin.e2e-spec.ts -t "should reject invalid role"`
8. `npx jest --config ./test/jest-e2e-core.json --detectOpenHandles --runInBand` (apps/api)

## Results
- Initial e2e run: blocked by schema drift (`WorkflowTask` table and `User.role` mismatch).
- After migrations + db push: schema blockers resolved.
- Deterministic e2e profile (`test:e2e:core`) status:
  - `app.e2e-spec.ts`: PASS
  - `phase0.e2e-spec.ts`: PASS
  - `phase1.e2e-spec.ts`: PASS
  - `admin.e2e-spec.ts`: PASS
  - `workflow-sanity.mocked.e2e-spec.ts`: PASS
  - Aggregate (core): **5 passed suites, 42 passed tests**
- LLM-heavy profile (`test:e2e:llm`) is intentionally separate and provider-key dependent.
- Core e2e no longer emits Jest one-second open-handle warning after teardown hardening.

## Code/test fixes applied during audit
- File: `apps/api/src/modules/admin/admin.service.ts`
- Change: defensive enum validation in `updateUserRole`.
- Outcome: invalid-role case now returns 400 instead of Prisma 500.
- Verification: targeted e2e case passes.

- File: `apps/api/test/admin.e2e-spec.ts`
- Change: aligned assertions with current API contracts (response shapes, status codes, permission behavior).
- Outcome: admin e2e now matches real API and passes in core profile.

- Files:
  - `apps/api/test/workflow-sanity.mocked.e2e-spec.ts`
  - `apps/api/test/jest-e2e-core.json`
  - `apps/api/test/jest-e2e-llm.json`
  - `apps/api/src/modules/notifications/notifications.bus.ts`
  - `apps/api/package.json`
- Change: split e2e into deterministic core vs provider-dependent LLM profile and added provider-mocked orchestrator sanity flow.
- Outcome: CI-ready deterministic flow coverage without external provider keys.

- File: `apps/api/test/workflow-sanity.mocked.e2e-spec.ts`
- Change: added API-level integration checks for skip-path behavior, budget pause-reason guard, and token-usage assertions.
- Outcome: orchestrator hardening coverage added without real LLM dependency.

## Key findings
1. Environment/schema drift was real and material.
2. Admin e2e expectations had drifted from current endpoint contracts.
3. External provider dependency remains a flakiness source for LLM-heavy tests.

## Practical next steps
1. Keep `test:e2e:core` as required CI gate.
2. Run `test:e2e:llm` only in environments with valid provider keys.
3. Add a small provider-smoke suite for Anthropic/OpenAI/Gemini key validation.
