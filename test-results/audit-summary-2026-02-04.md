# Audit Summary - 2026-02-04

## Scope
- Orchestrator flow and extracted phase handlers
- Agent execution/load balancing support services
- Clarification/classifier robustness paths
- API/Web build health for current branch state

## Result
- Overall status: **PASS (with one non-blocking warning)**
- Blocking failures: **0**
- Environment blockers: **0**

## Checks Run
1. API build
- Command: `npm run build` (in `apps/api`)
- Result: PASS

2. Web build
- Command: `npm run build` (in `apps/web`)
- Result: PASS after admin page suspense fix

3. Targeted orchestrator+adjacent unit suite
- Command: `npm run test -- --runInBand ...`
- Result: PASS
- Suites: 12 passed
- Tests: 287 passed

## Fixes Applied During Audit
1. Next.js CSR boundary/build failure
- Problem: `useSearchParams()` not wrapped in suspense for admin pages
- Fixes:
  - `apps/web/src/app/admin/organizations/page.tsx`
  - `apps/web/src/app/admin/users/page.tsx`

2. Missing skip-path coverage in orchestrator delegation tests
- Added tests to verify optimization-driven skips do not invoke handlers:
  - `apps/api/src/modules/orchestrator/orchestrator.delegation.spec.ts`
  - Covers `skipResearch` and `skipBrainstorm`

## Observations (non-blocking)
1. Next.js warning about workspace root lockfiles
- Both root `package-lock.json` and `apps/web/package-lock.json` are present.
- Build succeeds, but warning persists.

## Recommended Next Audit Cycle
1. Add orchestrator integration tests with mocked providers + DB/Redis profile
2. Add e2e workflow sanity path (start -> phases -> delivery -> download)
3. Track per-phase token spend in a single consolidated workflow report to spot token waste

---

## Update - 2026-02-04 (Workstream A: Lane Contracts)

### Implemented
1. Added lane contract scaffolding under `apps/api/src/modules/lanes/`:
   - `lane.types.ts`
   - `lane-registry.service.ts`
   - `lane.module.ts`
2. Extended workflow start DTOs with lane metadata:
   - `lane` (`trading` | `sports`)
   - `executionProfile` (`deterministic` | `balanced` | `exploratory`)
   - `riskPolicyVersion`
   - `domainContext`
3. Orchestrator now normalizes lane runtime config at workflow start and persists lane metadata in `teamConfig`.
4. Workflow status/progress payloads now include lane metadata (derived from stored team config).
5. Added unit coverage for lane normalization and validation:
   - `apps/api/src/modules/lanes/lane-registry.service.spec.ts`

### Compatibility Notes
1. `lane` currently defaults to `trading` when omitted for backward compatibility.
2. Existing workflow history remains resumable; missing lane metadata is normalized to default lane config.

### Validation Run
1. API build: PASS (`npm run build` in `apps/api`)
2. Core e2e profile: PASS (`npm run test:e2e:core` in `apps/api`)
3. Web build: PASS (`npm run build` in `apps/web`)

---

## Update - 2026-02-04 (Workstream B + C Skeleton)

### Implemented
1. Added trading lane skeleton:
   - `apps/api/src/modules/lanes/trading/trading-lane.types.ts`
   - `apps/api/src/modules/lanes/trading/trading-lane.service.ts`
   - Deterministic gates: spread/slippage and lot-size/lot-step validation
2. Added sports lane skeleton:
   - `apps/api/src/modules/lanes/sports/sports-lane.types.ts`
   - `apps/api/src/modules/lanes/sports/sports-lane.service.ts`
   - Deterministic gates: odds normalization, implied probability/EV threshold, bankroll stake cap
3. Added lane preflight validator:
   - `apps/api/src/modules/lanes/lane-validation.service.ts`
   - Orchestrator start flows now run lane preflight before workflow execution.

### Tests Added
1. `apps/api/src/modules/lanes/trading/trading-lane.service.spec.ts`
2. `apps/api/src/modules/lanes/sports/sports-lane.service.spec.ts`
3. `apps/api/src/modules/lanes/lane-validation.service.spec.ts`

### Validation Run
1. Lane unit suite: PASS (`npx jest src/modules/lanes --runInBand`)
2. API build: PASS (`npm run build` in `apps/api`)
3. Core e2e profile: PASS (`npm run test:e2e:core` in `apps/api`)

---

## Update - 2026-02-04 (Profile Persistence + Resolver)

### Implemented
1. Added persisted profile models in Prisma:
   - `TradingBrokerProfile`
   - `SportsBookmakerProfile`
2. Synced database and regenerated Prisma client:
   - `npx prisma db push`
   - `npx prisma generate`
3. Added profile resolver service:
   - `apps/api/src/modules/lanes/lane-profile.service.ts`
   - Resolves `domainContext.profileId` (and alias keys) to stored profile payloads per organization.
4. Integrated profile resolution into orchestrator start flows before lane preflight validation.
5. Added admin API endpoints for lane profiles:
   - `POST /api/v1/admin/lanes/trading/profiles`
   - `GET /api/v1/admin/lanes/trading/profiles?organizationId=...`
   - `POST /api/v1/admin/lanes/sports/profiles`
   - `GET /api/v1/admin/lanes/sports/profiles?organizationId=...`

### Validation Run
1. API build: PASS
2. Lane unit tests: PASS
3. Core e2e profile: PASS

---

## Update - 2026-02-04 (Profile CRUD + Admin UI)

### Implemented
1. Added profile management endpoints for both lanes:
   - update (`PUT`)
   - toggle active (`PATCH .../toggle-active`)
   - delete (`DELETE`)
2. Added admin DTOs for profile update and active toggling.
3. Added admin web API client methods for profile CRUD/toggle.
4. Added new admin pages:
   - `/admin/lanes/trading-profiles`
   - `/admin/lanes/sports-profiles`
5. Added admin navigation links in sidebar/layout to the new lane profile pages.

### Validation Run
1. API build: PASS
2. Web build: PASS
3. Core e2e profile: PASS

---

## Update - 2026-02-04 (In-Place Profile Editor)

### Implemented
1. Added inline editing on both lane profile admin pages:
   - `/admin/lanes/trading-profiles`
   - `/admin/lanes/sports-profiles`
2. Editor supports:
   - name and description
   - default/active flags
   - full profile JSON editing
3. Save applies `update*Profile` APIs; invalid JSON is surfaced via page error handling.

### Validation Run
1. Web build: PASS

---

## Update - 2026-02-04 (Knowledge Packs End-to-End Wiring)

### Implemented
1. Completed knowledge-pack request plumbing across workflow start flows:
   - `selectedKnowledgePackIds` is now consumed by `startWorkflow` and `startWorkflowWithContext`.
2. Orchestrator now enriches intent with lane-scoped knowledge-pack context before:
   - classification
   - relevant learning retrieval
   - async workflow execution kickoff
3. Persisted and surfaced knowledge-pack metadata for traceability:
   - included in checkpoint state
   - included in workflow audit metadata
   - included in team config/runtime context for resume continuity
4. Completed web-side selection UX in `/new`:
   - fetches lane knowledge packs from `GET /api/v1/workflows/lanes/:lane/knowledge-packs`
   - displays multi-select checklist
   - defaults to all available packs selected
5. Completed handoff from `/new` -> `/new/clarify` -> workflow start:
   - query param `knowledgePackIds`
   - payload field `selectedKnowledgePackIds` in `start-with-context`

### Validation Run
1. API build: PASS (`npm run build` in `apps/api`)
2. Web build: PASS (`npm run build` in `apps/web`)
3. Core e2e profile: PASS (`npm run test:e2e:core` in `apps/api`, 5 suites / 47 tests)

---

## Update - 2026-02-04 (User-Controlled Risk Appetite)

### Implemented
1. Added lane-level risk appetite as a first-class runtime input:
   - supported values: `conservative`, `moderate`, `aggressive`
   - default: `moderate`
2. Extended runtime and start DTO contracts with `riskAppetite`:
   - lane runtime config
   - workflow start and start-with-context payloads
   - workflow context/status/progress metadata
3. Orchestrator now persists and propagates risk appetite through:
   - runtime lane config normalization
   - team config/audit metadata
   - workflow status and progress responses
   - resume context reconstruction
4. Lane preflight validators now apply appetite-aware policy scaling:
   - Trading: spread/slippage gates tightened for conservative and relaxed for aggressive
   - Sports: min-edge requirement tightened for conservative and relaxed for aggressive; bankroll stake cap adjusted similarly
5. Web `/new` flow now includes a Risk Appetite selector and passes the value through `/new/clarify` to workflow start.

### Tests Updated
1. `apps/api/src/modules/lanes/lane-registry.service.spec.ts`
2. `apps/api/src/modules/lanes/lane-validation.service.spec.ts`
3. `apps/api/src/modules/lanes/trading/trading-lane.service.spec.ts`
4. `apps/api/src/modules/lanes/sports/sports-lane.service.spec.ts`

### Validation Run
1. API build: PASS (`npm run build` in `apps/api`)
2. Lane unit suite: PASS (`npx jest src/modules/lanes --runInBand`, 6 suites / 19 tests)
3. Web build: PASS (`npm run build` in `apps/web`)
4. Core e2e profile: PASS (`npm run test:e2e:core` in `apps/api`, 5 suites / 47 tests)

---

## Update - 2026-02-04 (JSON Schema Hints + Validation)

### Implemented
1. Added client-side JSON validation helpers for both lane profile pages.
2. Validation now checks required objects/fields and numeric ranges before save.
3. Added inline schema-hint text and per-field validation error lists for create/edit forms.

### Validation Run
1. Web build: PASS

---

## Update - 2026-02-04 (Backend Profile Schema Enforcement)

### Implemented
1. Added backend schema validator service:
   - `apps/api/src/modules/lanes/profile-schema-validator.service.ts`
2. Enforced profile schema validation in admin profile create/update flows (trading + sports).
3. Wired validator via module dependency:
   - `apps/api/src/modules/admin/admin.module.ts` imports `LaneModule`
4. Added validator unit tests:
   - `apps/api/src/modules/lanes/profile-schema-validator.service.spec.ts`

### Validation Run
1. Lane unit suite: PASS (`npx jest src/modules/lanes --runInBand`)
2. API build: PASS
3. Web build: PASS

---

## Update - 2026-02-04 (Next Two: Versioning + MT5 Runtime Baseline)

### Implemented
1. Profile versioning and rollback baseline:
   - Added version models in Prisma for trading/sports profiles
   - Added `currentVersion` tracking on profile records
   - Create/update now write immutable version snapshots
   - Added admin endpoints for list versions and rollback
   - Added web admin client methods and UI actions for versions/rollback
2. MT5 runtime integration baseline:
   - Added trading execution runtime abstraction and health contract
   - Added mock connector and local MT5 connector placeholder
   - Lane validation now verifies trading runtime health before start
   - Added runtime unit tests

### Validation Run
1. API build: PASS
2. Lane unit suite: PASS (`6` suites, `17` tests)
3. Core e2e profile: PASS (`5` suites, `45` tests)
4. Web build: PASS

---

## Update - 2026-02-04 (Version Diff UI + Rollback E2E)

### Implemented
1. Added version snapshot comparison UI in both lane profile admin pages:
   - Select version chips
   - See summary differences vs current profile snapshot
2. Added admin e2e coverage for lane profile versioning and rollback:
   - trading create -> update -> versions -> rollback
   - sports create -> update -> versions -> rollback
3. Added DB cleanup coverage for new profile/version tables in admin e2e setup.

### Validation Run
1. API build: PASS
2. Web build: PASS
3. Core e2e profile: PASS (`5` suites, `47` tests)

---

## Update - 2026-02-04 (Full JSON Diff Table)

### Implemented
1. Upgraded version comparison in both lane profile pages to a full JSON field diff table.
2. Diff now shows path-level `from` -> `to` changes, capped to first 20 rows with overflow note.

### Validation Run
1. Web build: PASS

---

## Update - 2026-02-04 (Personal Flow Simplification)

### Implemented
1. Simplified `/new` experience for personal usage:
   - single-org display card when only one org exists (instead of full selector)
   - quick lane templates for trading and sports intents
   - lane profile guidance text
2. Kept lane and profile selection wired through clarify/start flow.

### Validation Run
1. Web build: PASS
