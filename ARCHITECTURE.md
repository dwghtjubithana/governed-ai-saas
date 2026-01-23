# ARCHITECTURE

> **Last Updated**: 2026-01-07
> **Version**: 0.1.0
> **Status**: Planning

This is the source of truth for system structure. No feature may be added without updating this document.

---

## System Overview

Governed AI is a **modular monolith** with the following characteristics:

- **API-first**: All functionality exposed via REST API
- **Event-driven internally**: Modules communicate via events
- **Background job driven**: Long operations are async (BullMQ)
- **Multi-tenant**: Organization-scoped data isolation
- **SaaS-ready**: Metering, quotas, and billing hooks built in

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           CLIENT LAYER                                   │
├─────────────────────────────────────────────────────────────────────────┤
│  Next.js 14 Frontend (App Router)                                       │
│  ├─ /app/(dashboard)/           Dashboard pages                         │
│  ├─ /app/(auth)/                Auth pages                              │
│  └─ WebSocket Client            Real-time updates (Phase 1+)            │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼ HTTPS + WebSocket
┌─────────────────────────────────────────────────────────────────────────┐
│                           API GATEWAY LAYER                              │
├─────────────────────────────────────────────────────────────────────────┤
│  NestJS Application (Port 3000)                                         │
│  ├─ Auth Middleware (Passport + JWT)                                    │
│  ├─ Rate Limiting Middleware (Redis)                                    │
│  ├─ Tenant Context Middleware                                           │
│  ├─ API Routes (/api/v1/...)                                           │
│  └─ WebSocket Gateway (Phase 1+)                                        │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
          ┌─────────────────────────┼─────────────────────────┐
          │                         │                         │
          ▼                         ▼                         ▼
┌─────────────────┐    ┌─────────────────────┐    ┌──────────────────────┐
│  CORE MODULES   │    │   INFRASTRUCTURE    │    │    EXTERNAL APIs     │
├─────────────────┤    ├─────────────────────┤    ├──────────────────────┤
│ • Auth          │    │ • PostgreSQL        │    │ • Anthropic Claude   │
│ • Organizations │    │ • Redis             │    │ • OpenAI (Phase 1+)  │
│ • Projects      │    │ • BullMQ            │    │ • Azure OpenAI       │
│ • Turns         │    │ • S3 (MinIO local)  │    │ • (Pluggable)        │
│ • Agents        │    │ • Prometheus        │    └──────────────────────┘
│ • Governance    │    │ • Winston Logger    │
│ • Validation    │    └─────────────────────┘
│ • Artifacts     │
│ • Audit         │
│ • Usage         │
│ • Notifications │
│ • Playbooks     │
└─────────────────┘
```

---

## Module List

### Phase 0 Modules

| Module | Responsibility | Dependencies |
|--------|---------------|--------------|
| **Auth** | Authentication, JWT tokens, sessions | Redis |
| **Organizations** | Multi-tenancy, org CRUD, membership | Auth |
| **Projects** | Project lifecycle, CRUD | Organizations |
| **Turns** | Turn execution, job dispatch | Projects, Agents, Audit |
| **Audit** | Immutable event logging | - |
| **Usage** | Metering, quota tracking | Organizations |

### Phase 1 Modules

| Module | Responsibility | Dependencies |
|--------|---------------|--------------|
| **Agents** | Agent registry, LLM provider abstraction | - |
| **Governance** | Approvals, phase gates, proposals | Projects, Audit |
| **Validation** | Schema validation, grounding validation | Artifacts |
| **Artifacts** | File storage, checksums, versioning | S3 |
| **Notifications** | Real-time updates, WebSocket | Redis |

---

## Phase 1 Prep Notes

### Data Model Additions (Planned)
- `Agent` (registry/config), `Approval`, `Proposal`
- `Artifact`, `ArtifactVersion`
- `GroundingValidation`, `RoutingDecision`

### Phase 1 Migration Checklist (Planned)
- Add new tables with nullable fields where possible
- Backfill `Turn.routingDecisionId` and `Project.proposalId` as optional
- Add indexes for `Approval.status`, `Artifact.projectId`, `GroundingValidation.turnId`
- Introduce feature flags for approvals/grounding/artifacts
- Deploy API changes behind flags before enabling UI
- Run data backfill and verify counts in staging
- Enable flags in production in stages (approvals → routing → grounding → artifacts)
- Monitor audit/usage events for regression

### API Additions (Planned)
- Agents listing and routing suggestions
- Approvals create/approve/reject
- Proposals create/review
- Convergence evaluation endpoints
- Artifacts list/download
- Rollback endpoints
- WebSocket updates

### Provider Abstraction (Planned)
- Define a common `LLMProvider` interface (`generate`, `stream`, `countTokens`)
- Implement `AnthropicProvider` and `OpenAIProvider` behind the interface
- Configure provider selection via `LLM_PROVIDER` env and per-project override (future)
- Normalize usage metrics (tokens in/out, latency, cost estimate) for billing

### Provider API Shapes (Planned)

`LLMProvider` interface (conceptual):
```
generate(input: {
  prompt: string
  model: string
  temperature: number
  maxTokens?: number
  metadata?: Record<string, string>
}): Promise<{
  text: string
  usage: {
    promptTokens: number
    completionTokens: number
    totalTokens: number
    latencyMs: number
    costEstimateUsd?: number
  }
  raw?: unknown
}>

stream(input: {
  prompt: string
  model: string
  temperature: number
  maxTokens?: number
  metadata?: Record<string, string>
}): AsyncIterable<{ delta: string; done: boolean }>

countTokens(input: { prompt: string; model: string }): Promise<number>
```

Normalized usage record (example):
```
{
  "type": "token",
  "quantity": 1234,
  "metadata": {
    "provider": "anthropic",
    "model": "claude-3-5-sonnet-20240620",
    "promptTokens": 800,
    "completionTokens": 434,
    "latencyMs": 1820,
    "costEstimateUsd": 0.0123
  }
}
```

### Event/Realtime (Planned)
- Turn lifecycle events (queued/executing/completed/failed)
- Approval state change events

### WebSocket Event Payloads (Planned)

```
event: "turn.status"
{
  "turnId": "turn_...",
  "projectId": "proj_...",
  "status": "executing",
  "phase": 1,
  "updatedAt": "2026-01-06T12:03:12Z"
}
```

```
event: "approval.status"
{
  "approvalId": "appr_...",
  "projectId": "proj_...",
  "status": "approved",
  "decidedById": "user_...",
  "decidedAt": "2026-01-06T12:05:00Z"
}
```

```
event: "convergence.report"
{
  "turnId": "turn_...",
  "projectId": "proj_...",
  "status": "pass",
  "reportId": "gv_...",
  "updatedAt": "2026-01-06T12:07:00Z"
}
```

```
event: "artifact.created"
{
  "artifactId": "artifact_...",
  "projectId": "proj_...",
  "path": "outputs/summary.md",
  "checksum": "sha256:...",
  "sizeBytes": 1204,
  "createdAt": "2026-01-06T12:20:00Z"
}
```

### API Error Shapes (Planned)

Standard error envelope:
```
{
  "error": {
    "code": "approval_invalid_state",
    "message": "Approval is already decided",
    "details": {
      "approvalId": "appr_...",
      "status": "approved"
    }
  }
}
```

Common Phase 1 error codes:
- `approval_invalid_state`
- `approval_not_authorized`
- `routing_not_supported`
- `convergence_missing_artifacts`
- `artifact_not_found`
- `provider_unavailable`

### Phase 1 API Shapes (Planned)

Approvals:
```
POST /api/v1/projects/:projectId/approvals
{
  "type": "phase_transition",
  "reason": "Move to Phase 1 for exploration",
  "metadata": { "fromPhase": 0, "toPhase": 1 }
}
```
```
201 Created
{
  "id": "appr_...",
  "projectId": "proj_...",
  "type": "phase_transition",
  "status": "pending",
  "requestedById": "user_...",
  "createdAt": "2026-01-06T12:00:00Z"
}
```
```
POST /api/v1/approvals/:id/approve
{ "reason": "Approved by owner" }
```
```
200 OK
{
  "id": "appr_...",
  "status": "approved",
  "decidedAt": "2026-01-06T12:05:00Z"
}
```

### Provider Rollout Plan (Planned)
- Implement provider abstraction behind `LLM_PROVIDER`
- Add per-request override header (admin-only)
- Log provider choice and usage metadata for every turn
- Add fallback provider for transient failures (optional)
- Gradually enable new provider by org allowlist

### Event Taxonomy (Planned)
- `turn.*` (queued, executing, completed, failed, rolled_back)
- `approval.*` (requested, approved, rejected, expired)
- `proposal.*` (created, reviewed, accepted, rejected)
- `artifact.*` (created, versioned, deleted)
- `routing.*` (suggested, overridden)
- `usage.*` (recorded, aggregated)

Proposals:
```
POST /api/v1/projects/:projectId/proposals
{
  "title": "Phase 0 framing proposal",
  "summary": "Define scope and success criteria",
  "artifacts": ["artifact_..."]
}
```
```
201 Created
{
  "id": "prop_...",
  "projectId": "proj_...",
  "status": "pending_review",
  "createdAt": "2026-01-06T12:10:00Z"
}
```

Routing suggestion:
```
POST /api/v1/projects/:projectId/routing/suggest
{ "objective": "Evaluate options for storage encryption" }
```
```
200 OK
{
  "agent": "Explorer",
  "confidence": 0.78,
  "rationale": "Objective implies investigation and comparison"
}
```

Convergence evaluation:
```
POST /api/v1/projects/:projectId/convergence/evaluate
{ "turnId": "turn_..." }
```
```
200 OK
{
  "turnId": "turn_...",
  "status": "pass",
  "reportId": "gv_..."
}
```

Artifacts:
```
GET /api/v1/projects/:projectId/artifacts
```
```
200 OK
{
  "items": [
    {
      "id": "artifact_...",
      "path": "outputs/summary.md",
      "checksum": "sha256:...",
      "sizeBytes": 1204,
      "createdAt": "2026-01-06T12:20:00Z"
    }
  ]
}
```

### Phase 2+ Modules

| Module | Responsibility | Dependencies |
|--------|---------------|--------------|
| **Analytics** | Usage analytics, dashboards | Usage |
| **Playbooks** | Domain knowledge management | Projects |
| **Search** | Full-text search | PostgreSQL FTS |

---

## Folder Structure

```
governed-ai-saas/
├── START_HERE.md              # Entry point (read first)
├── PROJECT_STATE.md           # Current state
├── ARCHITECTURE.md            # This file
├── ROADMAP.md                 # Delivery phases
├── SCOPE.md                   # Scope guard
├── CHANGELOG.md               # Change history
├── PRD.md                     # Product requirements
│
├── apps/
│   ├── api/                   # NestJS Backend
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   ├── modules/
│   │   │   │   ├── auth/
│   │   │   │   │   ├── auth.module.ts
│   │   │   │   │   ├── auth.controller.ts
│   │   │   │   │   ├── auth.service.ts
│   │   │   │   │   ├── strategies/
│   │   │   │   │   │   ├── jwt.strategy.ts
│   │   │   │   │   │   └── local.strategy.ts
│   │   │   │   │   ├── guards/
│   │   │   │   │   │   ├── jwt-auth.guard.ts
│   │   │   │   │   │   └── roles.guard.ts
│   │   │   │   │   └── dto/
│   │   │   │   │       ├── login.dto.ts
│   │   │   │   │       └── register.dto.ts
│   │   │   │   │
│   │   │   │   ├── organizations/
│   │   │   │   │   ├── organizations.module.ts
│   │   │   │   │   ├── organizations.controller.ts
│   │   │   │   │   ├── organizations.service.ts
│   │   │   │   │   └── dto/
│   │   │   │   │
│   │   │   │   ├── projects/
│   │   │   │   │   ├── projects.module.ts
│   │   │   │   │   ├── projects.controller.ts
│   │   │   │   │   ├── projects.service.ts
│   │   │   │   │   └── dto/
│   │   │   │   │
│   │   │   │   ├── turns/
│   │   │   │   │   ├── turns.module.ts
│   │   │   │   │   ├── turns.controller.ts
│   │   │   │   │   ├── turns.service.ts
│   │   │   │   │   ├── turn-executor.service.ts
│   │   │   │   │   ├── turn-executor.processor.ts  # BullMQ processor
│   │   │   │   │   └── dto/
│   │   │   │   │
│   │   │   │   ├── agents/                         # Phase 1
│   │   │   │   │   ├── agents.module.ts
│   │   │   │   │   ├── agent-registry.service.ts
│   │   │   │   │   ├── supervisor.service.ts
│   │   │   │   │   └── providers/
│   │   │   │   │       ├── llm-provider.interface.ts
│   │   │   │   │       ├── anthropic.provider.ts
│   │   │   │   │       └── openai.provider.ts
│   │   │   │   │
│   │   │   │   ├── governance/                     # Phase 1
│   │   │   │   │   ├── governance.module.ts
│   │   │   │   │   ├── approval.service.ts
│   │   │   │   │   ├── proposal.service.ts
│   │   │   │   │   └── grounding.service.ts
│   │   │   │   │
│   │   │   │   ├── validation/                     # Phase 1
│   │   │   │   │   ├── validation.module.ts
│   │   │   │   │   ├── schema-validator.service.ts
│   │   │   │   │   └── grounding-validator.service.ts
│   │   │   │   │
│   │   │   │   ├── artifacts/                      # Phase 1
│   │   │   │   │   ├── artifacts.module.ts
│   │   │   │   │   ├── artifacts.service.ts
│   │   │   │   │   └── storage.service.ts
│   │   │   │   │
│   │   │   │   ├── audit/
│   │   │   │   │   ├── audit.module.ts
│   │   │   │   │   ├── audit.service.ts
│   │   │   │   │   ├── audit.controller.ts
│   │   │   │   │   └── audit.interceptor.ts
│   │   │   │   │
│   │   │   │   ├── usage/
│   │   │   │   │   ├── usage.module.ts
│   │   │   │   │   ├── usage.service.ts
│   │   │   │   │   ├── usage.controller.ts
│   │   │   │   │   └── metering.service.ts
│   │   │   │   │
│   │   │   │   ├── notifications/                  # Phase 1+
│   │   │   │   │   ├── notifications.module.ts
│   │   │   │   │   ├── notifications.gateway.ts
│   │   │   │   │   └── notifications.service.ts
│   │   │   │   │
│   │   │   │   └── playbooks/                      # Phase 3
│   │   │   │       ├── playbooks.module.ts
│   │   │   │       ├── playbooks.controller.ts
│   │   │   │       └── playbooks.service.ts
│   │   │   │
│   │   │   ├── common/
│   │   │   │   ├── decorators/
│   │   │   │   │   ├── current-user.decorator.ts
│   │   │   │   │   └── tenant.decorator.ts
│   │   │   │   ├── filters/
│   │   │   │   │   └── http-exception.filter.ts
│   │   │   │   ├── interceptors/
│   │   │   │   │   ├── logging.interceptor.ts
│   │   │   │   │   └── tenant.interceptor.ts
│   │   │   │   ├── guards/
│   │   │   │   │   └── tenant.guard.ts
│   │   │   │   └── utils/
│   │   │   │
│   │   │   ├── config/
│   │   │   │   ├── database.config.ts
│   │   │   │   ├── redis.config.ts
│   │   │   │   ├── auth.config.ts
│   │   │   │   └── llm.config.ts
│   │   │   │
│   │   │   └── prisma/
│   │   │       ├── schema.prisma
│   │   │       ├── migrations/
│   │   │       └── seed.ts
│   │   │
│   │   ├── test/
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── web/                   # Next.js Frontend
│       ├── src/
│       │   ├── app/
│       │   │   ├── (auth)/
│       │   │   │   ├── login/page.tsx
│       │   │   │   └── register/page.tsx
│       │   │   ├── (dashboard)/
│       │   │   │   ├── layout.tsx
│       │   │   │   ├── page.tsx
│       │   │   │   ├── projects/
│       │   │   │   │   ├── page.tsx
│       │   │   │   │   ├── [id]/
│       │   │   │   │   │   ├── page.tsx
│       │   │   │   │   │   ├── turns/page.tsx
│       │   │   │   │   │   └── settings/page.tsx
│       │   │   │   │   └── new/page.tsx
│       │   │   │   ├── governance/
│       │   │   │   │   ├── approvals/page.tsx
│       │   │   │   │   └── audit/page.tsx
│       │   │   │   └── settings/page.tsx
│       │   │   └── api/                           # BFF routes if needed
│       │   │
│       │   ├── components/
│       │   │   ├── ui/                            # shadcn/ui components
│       │   │   ├── turn-viewer/
│       │   │   ├── approval-widget/
│       │   │   └── audit-table/
│       │   │
│       │   ├── lib/
│       │   │   ├── api-client.ts
│       │   │   └── utils.ts
│       │   │
│       │   └── hooks/
│       │       ├── use-auth.ts
│       │       └── use-projects.ts
│       │
│       ├── package.json
│       └── tsconfig.json
│
├── packages/                  # Shared packages (optional)
│   └── shared-types/          # Shared TypeScript types
│
├── docker/
│   ├── docker-compose.yml     # Local development
│   ├── Dockerfile.api
│   └── Dockerfile.web
│
├── scripts/
│   ├── setup.sh
│   └── seed.ts
│
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── deploy.yml
│
├── package.json               # Monorepo root (workspaces)
├── turbo.json                 # Turborepo config (optional)
└── README.md
```

---

## Responsibility of Each Module

### Auth Module
**Location**: `apps/api/src/modules/auth/`

**Responsibility**:
- User registration and login
- JWT token generation and validation
- Password hashing and verification
- Session management (refresh tokens)
- OAuth provider integration (Phase 2+)

**Exports**:
- `JwtAuthGuard` — Protects routes
- `CurrentUser` decorator — Injects user into request
- `AuthService` — Auth operations

**Dependencies**:
- Redis (session storage)
- Prisma (user persistence)

---

### Organizations Module
**Location**: `apps/api/src/modules/organizations/`

**Responsibility**:
- Organization CRUD operations
- Membership management (invite, remove users)
- Plan/tier management
- Tenant context injection

**Exports**:
- `TenantGuard` — Ensures org context
- `CurrentOrg` decorator — Injects org into request
- `OrganizationsService` — Org operations

**Dependencies**:
- Auth (user context)
- Prisma (persistence)

---

### Projects Module
**Location**: `apps/api/src/modules/projects/`

**Responsibility**:
- Project CRUD operations
- Project lifecycle (phase management)
- Intent management
- Project-level settings

**Exports**:
- `ProjectsService` — Project operations

**Dependencies**:
- Organizations (scoping)
- Audit (logging)
- Usage (metering)

---

### Turns Module
**Location**: `apps/api/src/modules/turns/`

**Responsibility**:
- Turn creation and queuing
- Turn execution dispatch (BullMQ)
- Turn status tracking
- Turn result handling
- Manifest parsing

**Exports**:
- `TurnsService` — Turn CRUD
- `TurnExecutorService` — Execution logic
- `TurnExecutorProcessor` — BullMQ processor

**Dependencies**:
- Projects (parent relationship)
- Agents (LLM invocation)
- Audit (logging)
- Usage (metering)
- Validation (output validation)

---

### Agents Module (Phase 1)
**Location**: `apps/api/src/modules/agents/`

**Responsibility**:
- Agent registry (Explorer, Implementer, Critic, Skeptic)
- LLM provider abstraction
- Supervisor routing logic
- Agent capability management
- Temperature and permission settings

**Exports**:
- `AgentRegistryService` — Agent lookup
- `SupervisorService` — Routing decisions
- `LLMProvider` interface — Provider abstraction

**Dependencies**:
- External LLM APIs

---

### Governance Module (Phase 1)
**Location**: `apps/api/src/modules/governance/`

**Responsibility**:
- Approval workflow management
- Phase transition gates
- Proposal generation and review
- Grounding validation orchestration
- HMAC signature generation

**Exports**:
- `ApprovalService` — Approval CRUD
- `ProposalService` — Proposal workflow
- `GroundingService` — Convergence validation

**Dependencies**:
- Projects (phase state)
- Turns (convergence evaluation)
- Audit (logging)
- Validation (grounding checks)

---

### Validation Module (Phase 1)
**Location**: `apps/api/src/modules/validation/`

**Responsibility**:
- JSON schema validation
- Manifest validation
- Grounding validation (evidence checking)
- Checksum verification
- Quote verification

**Exports**:
- `SchemaValidatorService` — Schema checks
- `GroundingValidatorService` — Evidence checks

**Dependencies**:
- Artifacts (file access)

---

### Artifacts Module (Phase 1)
**Location**: `apps/api/src/modules/artifacts/`

**Responsibility**:
- File storage (S3)
- Checksum generation
- Version tracking
- File retrieval and streaming

**Exports**:
- `ArtifactsService` — Artifact CRUD
- `StorageService` — S3 abstraction

**Dependencies**:
- S3 (object storage)

---

### Audit Module
**Location**: `apps/api/src/modules/audit/`

**Responsibility**:
- Immutable event logging
- Audit trail queries
- Event correlation
- Export functionality

**Exports**:
- `AuditService` — Logging and queries
- `AuditInterceptor` — Auto-logging

**Dependencies**:
- Prisma (persistence)

---

### Usage Module
**Location**: `apps/api/src/modules/usage/`

**Responsibility**:
- Usage metering (turns, tokens, validations)
- Quota tracking and enforcement
- Usage queries and summaries
- Billing export

**Exports**:
- `UsageService` — Metering operations
- `MeteringService` — Real-time tracking

**Dependencies**:
- Redis (real-time counters)
- Prisma (persistence)

---

## Data Flow

### Turn Execution Flow

```
┌─────────┐     ┌─────────────┐     ┌───────────┐     ┌─────────┐
│  User   │────▶│   API       │────▶│  BullMQ   │────▶│ Worker  │
│         │     │  /turns     │     │  Queue    │     │         │
└─────────┘     └─────────────┘     └───────────┘     └────┬────┘
                      │                                     │
                      │ 1. Validate request                 │
                      │ 2. Create Turn record               │
                      │ 3. Enqueue job                      │
                      │ 4. Return turnId                    │
                      │                                     │
                      ▼                                     │
               ┌─────────────┐                              │
               │   Response  │                              │
               │  { turnId } │                              │
               └─────────────┘                              │
                                                            │
                      ┌─────────────────────────────────────┘
                      │
                      ▼
┌──────────────────────────────────────────────────────────────────────┐
│  Turn Executor (Background Job)                                       │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │ 1. Load project context                                       │   │
│  │ 2. Route to agent (Supervisor) [Phase 1]                      │   │
│  │ 3. Build prompt with context                                  │   │
│  │ 4. Call LLM API                                               │   │
│  │ 5. Parse manifest from response                               │   │
│  │ 6. Validate output                                            │   │
│  │ 7. Store artifacts [Phase 1]                                  │   │
│  │ 8. Update turn status                                         │   │
│  │ 9. Log audit event                                            │   │
│  │ 10. Record usage                                              │   │
│  │ 11. Emit completion event                                     │   │
│  └──────────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────────┘
                      │
                      ▼
               ┌─────────────┐     ┌─────────────┐
               │  WebSocket  │────▶│   Client    │
               │   Event     │     │   Update    │
               └─────────────┘     └─────────────┘
```

### Request Flow (API)

```
Request
   │
   ▼
┌─────────────────────────────────────────────────────┐
│  Global Middleware                                   │
│  ├─ Request logging                                  │
│  ├─ Rate limiting (Redis)                            │
│  └─ CORS handling                                    │
└─────────────────────────────────────────────────────┘
   │
   ▼
┌─────────────────────────────────────────────────────┐
│  Auth Middleware                                     │
│  ├─ Extract JWT from header                          │
│  ├─ Validate token                                   │
│  └─ Attach user to request                           │
└─────────────────────────────────────────────────────┘
   │
   ▼
┌─────────────────────────────────────────────────────┐
│  Tenant Middleware                                   │
│  ├─ Extract org from header/path                     │
│  ├─ Validate user membership                         │
│  └─ Attach org context to request                    │
└─────────────────────────────────────────────────────┘
   │
   ▼
┌─────────────────────────────────────────────────────┐
│  Route Handler (Controller)                          │
│  ├─ DTO validation (class-validator)                 │
│  ├─ Call service method                              │
│  └─ Return response                                  │
└─────────────────────────────────────────────────────┘
   │
   ▼
┌─────────────────────────────────────────────────────┐
│  Response Interceptor                                │
│  ├─ Standardize response format                      │
│  ├─ Log audit event                                  │
│  └─ Handle errors                                    │
└─────────────────────────────────────────────────────┘
   │
   ▼
Response
```

---

## Governance Flow

### Phase Transition Flow

```
┌─────────────────────────────────────────────────────────────────────┐
│                         PHASE TRANSITION                             │
└─────────────────────────────────────────────────────────────────────┘

Phase 0 (Framing)
     │
     │ User clicks "Request Phase 1"
     ▼
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│ Create Approval │────▶│  Notify         │────▶│  Pending        │
│ Request         │     │  Approver       │     │  State          │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                                                        │
                              ┌──────────────────────────┤
                              │                          │
                              ▼                          ▼
                    ┌─────────────────┐       ┌─────────────────┐
                    │    APPROVE      │       │    REJECT       │
                    └────────┬────────┘       └────────┬────────┘
                             │                          │
                             ▼                          ▼
                    ┌─────────────────┐       ┌─────────────────┐
                    │ Update Phase    │       │ Log Rejection   │
                    │ 0 → 1           │       │ Notify User     │
                    │ Log Event       │       └─────────────────┘
                    │ Notify User     │
                    └─────────────────┘
                             │
                             ▼
                       Phase 1 (Exploration)
```

### Convergence Gate (Phase 1 → 2)

```
Phase 1 (Exploration)
     │
     │ User clicks "Evaluate Convergence"
     ▼
┌─────────────────┐
│ Execute         │
│ Convergence     │
│ Turn (Skeptic)  │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Grounding       │
│ Validation      │
│ (GE-1 to GE-6)  │
└────────┬────────┘
         │
    ┌────┴────┐
    │         │
    ▼         ▼
┌───────┐  ┌───────┐
│ PASS  │  │ FAIL  │
└───┬───┘  └───┬───┘
    │          │
    ▼          ▼
┌─────────┐ ┌─────────────┐
│ Request │ │ Show Report │
│ Phase 2 │ │ Fix Issues  │
│ Approval│ │ Re-evaluate │
└─────────┘ └─────────────┘
```

---

## Turn Lifecycle

```
┌───────────────────────────────────────────────────────────────────┐
│                        TURN LIFECYCLE                              │
└───────────────────────────────────────────────────────────────────┘

                    ┌─────────────┐
                    │   QUEUED    │ ◀── Turn created, job enqueued
                    └──────┬──────┘
                           │
                           ▼
                    ┌─────────────┐
                    │  EXECUTING  │ ◀── Job picked up by worker
                    └──────┬──────┘
                           │
              ┌────────────┼────────────┐
              │            │            │
              ▼            ▼            ▼
       ┌───────────┐ ┌───────────┐ ┌───────────┐
       │ COMPLETED │ │  FAILED   │ │  TIMEOUT  │
       └─────┬─────┘ └─────┬─────┘ └─────┬─────┘
             │             │             │
             │             ▼             │
             │      ┌───────────┐        │
             │      │  RETRIED  │────────┘
             │      └─────┬─────┘
             │            │
             │            ▼
             │     ┌─────────────┐
             │     │ ROLLED_BACK │ ◀── Manual or auto rollback
             │     └─────────────┘
             │
             ▼
      ┌─────────────┐
      │  ARCHIVED   │ ◀── Old completed turns (retention policy)
      └─────────────┘

Status Transitions:
  queued     → executing (worker picks up)
  executing  → completed (success)
  executing  → failed (error)
  executing  → timeout (5min limit)
  failed     → queued (retry)
  completed  → rolled_back (manual)
  failed     → rolled_back (manual)
  *          → archived (retention policy)
```

---

## Approval Lifecycle

```
┌───────────────────────────────────────────────────────────────────┐
│                      APPROVAL LIFECYCLE                            │
└───────────────────────────────────────────────────────────────────┘

                    ┌─────────────┐
                    │   PENDING   │ ◀── Request created
                    └──────┬──────┘
                           │
                           │ Approver reviews
                           │
              ┌────────────┼────────────┐
              │            │            │
              ▼            ▼            ▼
       ┌───────────┐ ┌───────────┐ ┌───────────────┐
       │ APPROVED  │ │ REJECTED  │ │ CHANGES_REQ'D │
       └───────────┘ └───────────┘ └───────┬───────┘
                                           │
                                           ▼
                                    ┌─────────────┐
                                    │   PENDING   │ ◀── User addresses changes
                                    └─────────────┘

Approval Types:
  - phase_transition: Moving between phases
  - convergence: Phase 1→2 grounding gate
  - rollback: Reverting a turn
  - execution: High-risk turn execution (Phase 2+)

Expiration:
  - Approvals expire after 7 days (configurable)
  - Expired → auto-rejected with reason
```

---

## Where Each Major Feature Lives

| Feature | Module | Controller | Service | Phase |
|---------|--------|------------|---------|-------|
| User registration | Auth | `auth.controller` | `auth.service` | 0 |
| JWT authentication | Auth | `auth.controller` | `auth.service` | 0 |
| Org management | Organizations | `organizations.controller` | `organizations.service` | 0 |
| Project CRUD | Projects | `projects.controller` | `projects.service` | 0 |
| Turn execution | Turns | `turns.controller` | `turn-executor.service` | 0 |
| Audit logging | Audit | `audit.controller` | `audit.service` | 0 |
| Usage metering | Usage | `usage.controller` | `metering.service` | 0 |
| Multi-agent routing | Agents | - | `supervisor.service` | 1 |
| Approvals | Governance | `governance.controller` | `approval.service` | 1 |
| Phase transitions | Governance | `governance.controller` | `approval.service` | 1 |
| Grounding validation | Validation | - | `grounding-validator.service` | 1 |
| Artifact storage | Artifacts | `artifacts.controller` | `storage.service` | 1 |
| Real-time updates | Notifications | - | `notifications.gateway` | 1 |
| Rollback | Turns | `turns.controller` | `turns.service` | 1 |
| Rate limiting | Common | - | Middleware | 2 |
| Quotas | Usage | `usage.controller` | `usage.service` | 2 |
| Cost tracking | Usage | `usage.controller` | `usage.service` | 2 |
| Playbooks | Playbooks | `playbooks.controller` | `playbooks.service` | 3 |
| Full-text search | Search | `search.controller` | `search.service` | 3 |

---

## Technology Decisions

| Component | Technology | Rationale |
|-----------|------------|-----------|
| Backend framework | NestJS | Modular, DI, TypeScript-first |
| Frontend framework | Next.js 14 | RSC, App Router, SSR |
| Database | PostgreSQL | ACID, JSONB, FTS |
| ORM | Prisma | Type-safe, migrations |
| Cache | Redis | Fast, pub/sub, BullMQ |
| Job queue | BullMQ | Redis-based, reliable |
| Object storage | S3/MinIO | Scalable, standard API |
| Auth | Passport.js | Flexible, strategies |
| UI components | shadcn/ui | Tailwind, accessible |
| API docs | Swagger | Auto-generated |
| Logging | Winston | Structured, transports |
| Metrics | Prometheus | Standard, Grafana |

---

*This document is the source of truth for system structure. Update it before implementing any structural changes.*
