# TEST AUDIT PLAN

> **Created**: 2026-02-04
> **Purpose**: Verify every major system area and identify exactly what works vs what fails.

---

## 1. Audit Goals

1. Establish a repeatable pass/fail signal for each subsystem.
2. Detect regressions quickly during orchestrator modularization.
3. Separate environment failures from product failures.
4. Produce a clear reliability report after each test cycle.

---

## 2. Test Layers

### Layer A: Static + Build (fast gate)
- TypeScript compile (`apps/api`, `apps/web`)
- Lint checks (API + web)
- Prisma schema validation/generate

### Layer B: Unit tests (module correctness)
- Orchestrator helper services (quality gate, chunking, optimizer, decomposition)
- Agent services (executor, load balancer, provider selection)
- Clarification, classifier, auth, admin services

### Layer C: Integration tests (cross-module behavior)
- Orchestrator + DB + Redis with mocked LLM providers
- Workflow state transitions (running, paused, queued, quality_blocked, waiting_clarification)
- File generation pipeline and artifact persistence

### Layer D: End-to-end tests (real API flows)
- Auth → organization → project → workflow lifecycle
- AI Studio interactions (instruction, feedback, clarification response)
- Delivery/download/document export
- Admin provider-key test endpoints

### Layer E: Non-functional tests
- Reliability (retry/fallback paths)
- Performance (p95 workflow latency by complexity bucket)
- Cost controls (token budget and over-budget pause/ack flow)
- Security checks (authz boundaries, tenant isolation, secret handling)

---

## 3. Coverage Matrix

| Area | What to test | Type | Pass criteria |
|------|---------------|------|---------------|
| Auth + org tenancy | Login, refresh, role checks, org scoping | Integration/E2E | No cross-org data leakage |
| Project lifecycle | Create/update/delete, attachment flow | Integration/E2E | State remains consistent |
| Orchestrator state machine | All phase transitions + resume/pause/cancel | Integration/E2E | Deterministic transition rules |
| Planning phase handler | Prompt build, skeptic path, decomposition trigger | Unit/Integration | Same outputs as pre-extraction baseline |
| Execution pipeline | Chunked execution, retries, quality gate handoff | Unit/Integration | No truncated/incomplete outputs for fixtures |
| Delivery pipeline | File package + document exports | Integration/E2E | Valid artifacts downloadable |
| Multi-provider routing | task-type routing, fallback, health/rate limit behavior | Unit/Integration | Correct provider decision reasons recorded |
| Admin panel APIs | provider keys, test key, user/org controls | Integration/E2E | Authorized users only, clear failure responses |
| Notifications | WebSocket/SSE activity events | Integration | Events emitted in expected order |
| Audit + usage metering | Turn records, usage records, audit events | Integration | Every workflow run has traceable records |

---

## 4. Execution Plan (Weekly)

1. **PR gate (required)**
- API build
- Web build
- Critical unit suites (orchestrator + agents + classifier + clarification)

2. **Nightly full integration run**
- DB + Redis + storage services up
- Full API integration suite with mocked LLM mode
- E2E workflow sanity and admin paths

3. **Twice-weekly provider smoke**
- Real provider-key validation tests (Anthropic/OpenAI/Gemini)
- Fallback behavior verification when one provider is intentionally disabled

4. **Weekly reliability report**
- Pass/fail by module
- Top 10 flaky tests
- New failures grouped by: product bug / infra issue / test issue

---

## 5. Known Environment Preconditions

- PostgreSQL reachable for e2e/integration tests
- Redis reachable for queue/worker tests
- Prisma migrations applied before integration/e2e
- Optional real provider API keys only for provider smoke tests

Without these, tests should be marked **environment_blocked**, not **product_failed**.

---

## 6. Deliverables from This Plan

1. `test-results/audit-summary-YYYY-MM-DD.md` after every full run
2. Module-level pass/fail dashboard (or markdown table in CI artifacts)
3. Running defect backlog labeled by subsystem (`orchestrator`, `agents`, `admin`, `web`, `infra`)

---

## 7. Immediate Next Steps

1. Add a mocked-provider integration profile for deterministic orchestrator tests.
2. Add per-phase unit tests as each phase handler is extracted.
3. Promote workflow sanity e2e suite to required CI once DB/Redis test env is stable.
