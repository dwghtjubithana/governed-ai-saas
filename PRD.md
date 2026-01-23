# Product Requirements Document (PRD)

# Governed AI Platform

> **Version**: 1.0.0
> **Last Updated**: 2026-01-06
> **Status**: Approved for Development
> **Author**: Product & Architecture Team

---

## Table of Contents

1. [Product Overview](#1-product-overview)
2. [Core Concepts](#2-core-concepts)
3. [System Requirements](#3-system-requirements)
4. [UX Principles](#4-ux-principles)
5. [Phased Delivery Plan](#5-phased-delivery-plan)
6. [Risks](#6-risks)
7. [Instructions for AI Continuation](#7-instructions-for-any-ai-continuing-this-project)

---

## 1. Product Overview

### 1.1 Vision

**Governed AI** is the platform organizations trust to run AI workflows with complete accountability.

We provide governed, auditable, evidence-based AI execution for enterprises that cannot afford AI drift, hallucination, or loss of control. Every AI action is a discrete "turn" that is logged, validated, and traceable — with human approval gates ensuring authority never transfers to machines.

### 1.2 Problem Statement

Organizations face a critical challenge with AI adoption:

1. **Loss of Control**: AI systems make autonomous decisions without human oversight
2. **Unauditable Actions**: No clear trail of what AI did, why, and based on what evidence
3. **Hallucination Risk**: AI outputs cannot be traced to source materials
4. **Compliance Gaps**: Regulatory requirements demand auditability that current AI tools don't provide
5. **Accountability Void**: When AI makes mistakes, no one knows what went wrong or how to prevent recurrence

**The Result**: Organizations either avoid AI (losing competitive advantage) or use AI recklessly (accumulating compliance and quality risk).

### 1.3 Solution

Governed AI solves this with:

| Problem | Solution |
|---------|----------|
| Loss of Control | **Approval Gates** — Humans must approve phase transitions and critical actions |
| Unauditable Actions | **Immutable Audit Trail** — Every turn, every decision, every approval logged |
| Hallucination Risk | **Grounding Validation** — AI must cite verbatim quotes from source artifacts |
| Compliance Gaps | **Phase-Based Governance** — Structured workflow with evidence checkpoints |
| Accountability Void | **Turn-Based Execution** — Atomic units of work with clear inputs, outputs, and actors |

### 1.4 Target Users

#### Primary Users

| Role | Pain Point | Value We Deliver |
|------|------------|------------------|
| **Compliance Officers** | Can't audit AI decisions | Complete audit trail with evidence |
| **Enterprise Architects** | AI recommendations lack traceability | Grounded architectural decisions |
| **Technical Leads** | No visibility into AI reasoning | Turn-by-turn execution logs |
| **Quality Assurance** | Can't validate AI outputs | Evidence-based validation gates |

#### Secondary Users

| Role | Pain Point | Value We Deliver |
|------|------------|------------------|
| **Product Managers** | Requirements drift during AI analysis | Phase-gated convergence |
| **Legal/Audit Teams** | No records for compliance | Exportable audit logs |
| **Executives** | AI risk exposure unknown | Governance dashboards |

### 1.5 Non-Goals

What we explicitly **will not** build:

| Non-Goal | Rationale |
|----------|-----------|
| Chatbot / Conversational Interface | Contradicts turn-based governance model |
| AI Playground / Sandbox | We're for production governance, not experimentation |
| Prompt Engineering Tool | Prompts are implementation, not user-facing |
| Model Fine-Tuning | We use models, we don't train them |
| Real-Time Collaboration | Turns are atomic, not collaborative |
| Consumer (B2C) Product | Enterprise B2B only |
| Self-Hosted (Phase 0-3) | Cloud SaaS for operational simplicity |

### 1.6 Differentiation

#### Competitive Landscape

| Competitor Type | Their Approach | Our Approach |
|-----------------|----------------|--------------|
| **AI Assistants** (ChatGPT, Claude) | Conversational, no governance | Turn-based with approval gates |
| **AI Agent Frameworks** (LangChain, AutoGen) | Developer tools, no compliance | Built-in audit and validation |
| **Enterprise AI Platforms** (Azure AI, AWS Bedrock) | Infrastructure, governance optional | Governance is the product |
| **GRC Tools** (ServiceNow, Archer) | Manual compliance, no AI integration | AI-native compliance |

#### Our Unique Value

```
┌─────────────────────────────────────────────────────────────────────┐
│                    GOVERNED AI UNIQUE VALUE                         │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌────────────┐ │
│  │   TURNS     │  │  APPROVAL   │  │  GROUNDING  │  │  IMMUTABLE │ │
│  │  Atomic AI  │  │   GATES     │  │ VALIDATION  │  │   AUDIT    │ │
│  │  execution  │  │  Human      │  │  Evidence   │  │   Every    │ │
│  │  units      │  │  authority  │  │  linking    │  │   action   │ │
│  │             │  │  preserved  │  │  required   │  │   logged   │ │
│  └─────────────┘  └─────────────┘  └─────────────┘  └────────────┘ │
│                                                                     │
│  "The only AI platform where governance is the feature,            │
│   not an afterthought."                                            │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 2. Core Concepts

### 2.1 Turn

**Definition**: A Turn is the atomic unit of governed AI execution.

Every AI action in the platform is executed as a Turn. A Turn has:

| Property | Description |
|----------|-------------|
| **Objective** | What the AI should accomplish (user-provided) |
| **Agent** | Which AI agent executes the turn (routed by Supervisor) |
| **Context** | Project state, artifacts, and history provided to the agent |
| **Manifest** | Structured output declaring what was done and produced |
| **Artifacts** | Files created or modified by the turn |
| **Status** | queued → executing → completed/failed → (rolled_back) |

**Turn Lifecycle**:
```
User submits objective
        │
        ▼
   ┌─────────┐
   │ QUEUED  │──────────────────────────────────┐
   └────┬────┘                                  │
        │ Job picked up                         │
        ▼                                       │
   ┌───────────┐                                │
   │ EXECUTING │                                │
   └─────┬─────┘                                │
         │                                      │
    ┌────┴────┬───────────┐                     │
    │         │           │                     │
    ▼         ▼           ▼                     │
┌───────┐ ┌───────┐ ┌─────────┐                 │
│COMPLETE│ │FAILED │ │ TIMEOUT │                │
└───────┘ └───┬───┘ └────┬────┘                 │
              │          │                      │
              └────┬─────┘                      │
                   │ Retry or rollback          │
                   ▼                            │
           ┌─────────────┐                      │
           │ ROLLED_BACK │◀─────────────────────┘
           └─────────────┘     Manual rollback
```

**Billing Impact**: Turns are the primary billing unit.

### 2.2 Project

**Definition**: A Project is a container for related work with its own governance state.

| Property | Description |
|----------|-------------|
| **Name** | Human-readable identifier |
| **Intent** | What the project aims to achieve (markdown) |
| **Phase** | Current governance phase (0-4) |
| **Turns** | All turns executed in this project |
| **Artifacts** | All files produced by turns |
| **Proposals** | Framing and other proposals |
| **Approvals** | Approval requests and decisions |

**Project Types**:
- **External**: User-facing work (standard governance)
- **Internal**: System evolution (stricter governance)

### 2.3 Phase

**Definition**: A Phase represents a stage in the governance workflow with specific rules and gates.

| Phase | Name | Purpose | Gate to Next |
|-------|------|---------|--------------|
| **0** | Framing | Define objectives and scope | Proposal approved |
| **1** | Exploration | Investigate options and gather evidence | Grounding validation |
| **2** | Convergence | Narrow to specific approach | Phase 2 approval |
| **3** | Execution | Implement the chosen approach | Completion criteria |
| **4** | Review | Validate and close | Project closure |

**Phase Flow**:
```
┌─────────┐     ┌─────────────┐     ┌─────────────┐     ┌───────────┐     ┌────────┐
│ Phase 0 │────▶│   Phase 1   │────▶│   Phase 2   │────▶│  Phase 3  │────▶│ Phase 4│
│ Framing │     │ Exploration │     │ Convergence │     │ Execution │     │ Review │
└─────────┘     └─────────────┘     └─────────────┘     └───────────┘     └────────┘
     │                │                    │                  │               │
     │                │                    │                  │               │
     ▼                ▼                    ▼                  ▼               ▼
  Proposal         Evidence            Grounding          Deliverable      Closure
  Approval         Gathering           Validation         Completion       Approval
```

### 2.4 Agent

**Definition**: An Agent is a specialized AI executor with defined capabilities and constraints.

| Agent | Role | Temperature | Primary Use |
|-------|------|-------------|-------------|
| **Explorer** | Investigate, research, explore options | 0.7 | Phase 1 exploration |
| **Implementer** | Execute, build, produce deliverables | 0.0 | Phase 3 execution |
| **Critic** | Validate, review, identify issues | 0.0 | Quality validation |
| **Skeptic** | Challenge assumptions, find gaps | 0.3 | Grounding evaluation |

**Agent Contract**:
Each agent declares:
- `permissions_requested`: What it needs to do
- `permissions_granted`: What it's allowed to do
- `artifacts_produced`: What it created
- `evidence_provided`: Grounding for decisions

### 2.5 Approval

**Definition**: An Approval is a human decision gate that must be passed to proceed.

| Property | Description |
|----------|-------------|
| **Type** | What is being approved (phase_transition, convergence, rollback) |
| **Requester** | Who requested the approval |
| **Approver** | Who must approve (or has approved) |
| **Status** | pending → approved/rejected |
| **Reason** | Why the request was made |
| **Signature** | HMAC signature for integrity |

**Approval Types**:
- `phase_transition`: Moving between phases
- `convergence`: Phase 1 → 2 grounding gate (special)
- `rollback`: Reverting a turn
- `execution`: High-risk turn execution (future)

### 2.6 Grounding

**Definition**: Grounding is the process of validating that AI outputs are traceable to source artifacts.

**Grounding Rules** (GE-1 through GE-6):
| Rule | Validation |
|------|------------|
| GE-1 | Checksums match actual files |
| GE-2 | Quotes are verbatim (whitespace-normalized) |
| GE-3 | File paths exist |
| GE-4 | Requirements map to source sections |
| GE-5 | Evidence provided for all claims |
| GE-6 | Deterministic pass/fail (no partial) |

**Grounding Evidence Structure**:
```json
{
  "artifacts_evaluated": [
    {
      "path": "shared/requirements.md",
      "checksum": "sha256:abc123...",
      "quotes": [
        {
          "text": "The system must support multi-tenant...",
          "line_start": 45,
          "line_end": 67
        }
      ]
    }
  ],
  "requirements_mapping": [
    {
      "requirement": "REQ-001: Multi-tenant support",
      "source_path": "shared/requirements.md",
      "source_section": "3.1 Core Requirements"
    }
  ]
}
```

### 2.7 Artifact

**Definition**: An Artifact is a file produced or referenced by turns.

| Property | Description |
|----------|-------------|
| **Path** | Location in project namespace |
| **Checksum** | SHA-256 hash for integrity |
| **Version** | Monotonic version number |
| **Type** | File type (markdown, code, etc.) |
| **Turn** | Which turn produced this version |

**Artifact Storage**:
- Small artifacts (< 1MB): Stored in PostgreSQL
- Large artifacts (≥ 1MB): Stored in S3, reference in PostgreSQL

### 2.8 Audit Event

**Definition**: An Audit Event is an immutable log entry recording an action.

| Property | Description |
|----------|-------------|
| **Timestamp** | When the action occurred (UTC) |
| **Action** | What happened (e.g., `turn:completed`, `approval:approved`) |
| **Actor** | Who did it (user, system, or agent) |
| **Resource** | What was affected (turn, project, approval) |
| **Metadata** | Action-specific details (JSON) |

**Audit Event Categories**:
- `auth:*` — Authentication events
- `org:*` — Organization events
- `project:*` — Project lifecycle events
- `turn:*` — Turn execution events
- `approval:*` — Approval workflow events
- `governance:*` — Phase transition events

### 2.9 Organization

**Definition**: An Organization is the multi-tenancy boundary for data isolation.

| Property | Description |
|----------|-------------|
| **Name** | Organization display name |
| **Slug** | URL-safe identifier |
| **Plan** | Billing tier (free, starter, pro, enterprise) |
| **Members** | Users belonging to this org |
| **Projects** | Projects owned by this org |
| **Quotas** | Usage limits based on plan |

**Organization Roles**:
| Role | Capabilities |
|------|--------------|
| **Owner** | Full control, billing, delete org |
| **Admin** | Manage members, projects, settings |
| **Member** | Create projects, execute turns |

### 2.10 Usage Unit

**Definition**: Usage Units are the billable quantities tracked for monetization.

| Unit | Description | Billing Weight |
|------|-------------|----------------|
| **Turn** | One turn execution | Primary (1x) |
| **Token** | LLM tokens consumed | Secondary (0.001x) |
| **Validation** | One grounding validation | Secondary (0.1x) |
| **Artifact** | One artifact stored | Secondary (0.01x) |

**Usage Tracking**:
- Real-time: Redis counters for current period
- Historical: PostgreSQL for billing records
- Export: Stripe-compatible usage events

---

## 3. System Requirements

### 3.1 Scalability Targets

| Metric | Phase 0 | Phase 2 | Phase 3+ |
|--------|---------|---------|----------|
| **Concurrent Users** | 100 | 1,000 | 10,000 |
| **Turns/Day** | 1,000 | 10,000 | 100,000 |
| **Projects** | 1,000 | 10,000 | 100,000 |
| **Orgs** | 100 | 1,000 | 10,000 |
| **API Latency (p99)** | < 500ms | < 200ms | < 100ms |
| **Turn Duration (p99)** | < 5min | < 3min | < 2min |
| **Uptime SLA** | 99% | 99.9% | 99.95% |

### 3.2 Security Requirements

| Requirement | Implementation |
|-------------|----------------|
| **Authentication** | JWT with refresh tokens, bcrypt password hashing |
| **Authorization** | Role-based access control (RBAC) |
| **Data Isolation** | Organization-scoped queries, row-level security (Phase 2+) |
| **Transport Security** | TLS 1.3 for all connections |
| **Data at Rest** | AES-256 encryption for sensitive fields |
| **Secrets Management** | Environment variables (Phase 0), Vault (Phase 2+) |
| **Input Validation** | class-validator for all DTOs |
| **SQL Injection** | Prisma ORM with parameterized queries |
| **XSS Prevention** | React escaping, CSP headers |
| **CSRF Protection** | SameSite cookies, CSRF tokens |
| **Rate Limiting** | Redis-based, per-user and per-IP |
| **Audit Logging** | All security events logged |

### 3.3 Compliance Posture

| Standard | Phase 0 | Phase 2 | Phase 3+ |
|----------|---------|---------|----------|
| **OWASP Top 10** | Compliant | Compliant | Compliant |
| **SOC 2 Type I** | Preparing | Audit | Certified |
| **SOC 2 Type II** | - | Preparing | Certified |
| **GDPR** | Data minimization | Full compliance | Full compliance |
| **HIPAA** | - | - | BAA available |

### 3.4 Data Retention

| Data Type | Retention | Rationale |
|-----------|-----------|-----------|
| **Audit Events** | 7 years | Compliance requirement |
| **Turns** | 2 years | Business need + compliance |
| **Artifacts** | 2 years | Tied to turns |
| **Usage Records** | 7 years | Billing audit |
| **Sessions** | 30 days | Security |
| **Soft-Deleted Data** | 90 days | Recovery window |

### 3.5 Audit Guarantees

| Guarantee | Implementation |
|-----------|----------------|
| **Immutability** | Append-only audit_events table, no UPDATE/DELETE |
| **Completeness** | All state changes logged via interceptor |
| **Integrity** | HMAC signatures on critical events |
| **Availability** | Read replicas for audit queries |
| **Searchability** | Indexed on timestamp, actor, action, resource |
| **Export** | CSV/JSON export for compliance audits |

### 3.6 Failure Handling

| Scenario | Handling |
|----------|----------|
| **LLM API Timeout** | 5-minute hard limit, mark turn as timed_out |
| **LLM API Error** | Retry with exponential backoff (3 attempts) |
| **Database Down** | Queue requests, return 503, alert |
| **Redis Down** | Degrade gracefully (no caching, no real-time) |
| **S3 Down** | Queue artifact writes, retry, alert |
| **Job Worker Crash** | BullMQ auto-retry, mark turn as failed after 3 attempts |
| **Validation Failure** | Block turn completion, return detailed error |

### 3.7 Idempotency Rules

| Operation | Idempotency Key | Behavior |
|-----------|-----------------|----------|
| **Create Turn** | `projectId + objective + timestamp` | Deduplicate within 5 seconds |
| **Approval Decision** | `approvalId + action` | First decision wins |
| **Usage Recording** | `turnId + type` | Deduplicate, sum quantities |
| **Webhook Delivery** | `webhookId + eventId` | Retry same payload |

---

## 4. UX Principles

### 4.1 Core UX Principles

| Principle | Implementation |
|-----------|----------------|
| **Governance is Visible** | Phase badges, approval status, audit links always shown |
| **Nothing Destructive Without Confirmation** | Modals for delete, rollback, phase transition |
| **Everything Leaves a Trail** | "View Audit Log" link on all major entities |
| **User Always Sees System State** | Turn status, job queue depth, system health visible |
| **Failures are Recoverable** | Rollback option, retry button, clear error messages |

### 4.2 Information Hierarchy

```
Dashboard
├── My Pending Actions           ← Highest priority
│   ├── Approvals waiting
│   └── Failed turns to retry
├── Recent Activity              ← What happened
│   ├── Turn completions
│   └── Phase transitions
└── System Status                ← Health check
    ├── Job queue depth
    └── API status

Project View
├── Status Bar                   ← Always visible
│   ├── Phase indicator
│   ├── Turn count
│   └── Governance state
├── Turn History                 ← Primary content
│   ├── Live turn (if any)
│   └── Completed turns
└── Governance Panel             ← Secondary content
    ├── Pending approvals
    └── Phase gate status
```

### 4.3 Error Handling UX

| Error Type | UX Treatment |
|------------|--------------|
| **Validation Error** | Inline field errors, highlight invalid inputs |
| **Permission Denied** | Toast + explain what permission needed |
| **Turn Failed** | Modal with error details + "Retry" button |
| **Rate Limited** | Toast + countdown to retry |
| **System Error** | Full-page error with support contact |

### 4.4 Real-Time Updates

| Event | UX Update |
|-------|-----------|
| **Turn Started** | Progress bar appears, "Executing..." status |
| **Turn Progress** | Progress bar updates with step name |
| **Turn Completed** | Success toast, turn card updates |
| **Turn Failed** | Error toast, "Retry" button appears |
| **Approval Created** | Badge count increments, notification |
| **Approval Decided** | Toast notification, UI updates |

### 4.5 Accessibility

| Requirement | Implementation |
|-------------|----------------|
| **WCAG 2.1 AA** | shadcn/ui primitives with Radix |
| **Keyboard Navigation** | Full keyboard support, focus management |
| **Screen Reader** | ARIA labels, live regions for updates |
| **Color Contrast** | 4.5:1 minimum ratio |
| **Motion Sensitivity** | Respect prefers-reduced-motion |

---

## 5. Phased Delivery Plan

### 5.1 PHASE 0 — Foundation

#### Objective

Build a working SaaS skeleton that can execute one governed turn.

**Success Metric**: New user can register → create org → create project → execute turn → see result.

#### Features Included

| Feature | Description | Priority |
|---------|-------------|----------|
| User Authentication | Register, login, JWT, refresh | P0 |
| Organization Management | Create org, invite users, roles | P0 |
| Project CRUD | Create, read, update, delete projects | P0 |
| Single-Agent Turn Execution | Execute turns with hardcoded agent | P0 |
| Job Queue (BullMQ) | Background turn processing | P0 |
| Audit Logging | Immutable event log | P0 |
| Usage Metering | Track turns for billing | P0 |
| Database Schema | Core entities in PostgreSQL | P0 |
| API Skeleton | RESTful endpoints, OpenAPI docs | P0 |
| Error Handling | Standardized error responses | P1 |
| Basic Frontend | Login, project list, turn form | P1 |
| Local Development | Docker Compose setup | P0 |
| CI Pipeline | GitHub Actions for tests | P1 |

#### Features Explicitly Excluded

- Multi-agent routing (Phase 1)
- Approvals workflow (Phase 1)
- Phase transitions (Phase 1)
- Grounding validation (Phase 1)
- Artifact storage in S3 (Phase 1)
- Real-time updates (Phase 1)
- Rollback (Phase 1)
- Playbooks (Phase 3)
- Full-text search (Phase 3)
- SSO (Phase 3)
- Billing integration (Phase 2)
- Rate limiting (Phase 2)

#### Architecture Changes

| Change | Description |
|--------|-------------|
| Initialize monorepo | `apps/api`, `apps/web` structure |
| Set up Prisma | PostgreSQL schema, migrations |
| Configure Redis | Sessions, BullMQ backend |
| Set up BullMQ | Turn execution queue |
| Create modules | Auth, Orgs, Projects, Turns, Audit, Usage |

#### Data Model Changes

New entities:
- `User`
- `Organization`
- `OrganizationMember`
- `Project`
- `Turn`
- `AuditEvent`
- `UsageRecord`

#### API Changes

```
POST   /api/v1/auth/register
POST   /api/v1/auth/login
POST   /api/v1/auth/refresh
POST   /api/v1/auth/logout
GET    /api/v1/auth/me

POST   /api/v1/organizations
GET    /api/v1/organizations
GET    /api/v1/organizations/:id
PATCH  /api/v1/organizations/:id
DELETE /api/v1/organizations/:id
POST   /api/v1/organizations/:id/members
DELETE /api/v1/organizations/:id/members/:userId

POST   /api/v1/projects
GET    /api/v1/projects
GET    /api/v1/projects/:id
PATCH  /api/v1/projects/:id
DELETE /api/v1/projects/:id

POST   /api/v1/projects/:projectId/turns
GET    /api/v1/projects/:projectId/turns
GET    /api/v1/projects/:projectId/turns/:id
GET    /api/v1/turns/:id/status

GET    /api/v1/audit
GET    /api/v1/audit/:id

GET    /api/v1/usage
GET    /api/v1/usage/summary
```

#### Acceptance Criteria

- [ ] User can register with email and password
- [ ] User can login and receive JWT token
- [ ] User can create an organization
- [ ] User can invite another user to organization
- [ ] User can create a project in their organization
- [ ] User can submit a turn with an objective
- [ ] Turn executes in background (BullMQ job)
- [ ] Turn completes and result is stored
- [ ] Turn result is retrievable via API
- [ ] All actions are logged to audit_events table
- [ ] Usage is recorded (turn count)
- [ ] API documentation is generated (Swagger)
- [ ] Docker Compose starts all services locally
- [ ] CI pipeline runs tests and linting

#### Exit Criteria

Phase 0 is complete when:
1. End-to-end flow works: register → org → project → turn → result
2. Audit log captures all actions
3. Usage metering records turns
4. Tests pass with > 70% coverage
5. Documentation updated

---

### 5.2 PHASE 1 — Governed Core

#### Objective

Implement the full governance loop end-to-end in web UI.

**Success Metric**: User can complete Phase 0 → Phase 2 transition with approval gates and grounding validation.

#### Features Included

| Feature | Description | Priority |
|---------|-------------|----------|
| Multi-Agent System | Explorer, Implementer, Critic, Skeptic | P0 |
| Supervisor Routing | Keyword-based agent selection | P0 |
| LLM Provider Abstraction | Pluggable Anthropic/OpenAI | P0 |
| Approval Workflow | Request, approve, reject transitions | P0 |
| Phase Transitions | Move projects through phases | P0 |
| Grounding Validation | Evidence-based convergence gate | P0 |
| Artifact Storage (S3) | Turn outputs and files | P0 |
| Artifact Versioning | Checksums, history | P0 |
| Rollback Mechanism | Revert turns, archive bad state | P0 |
| Real-Time Updates | WebSocket for turn progress | P1 |
| Proposal Generation | AI-assisted framing | P1 |
| Basic Governance UI | Approvals dashboard, turn viewer | P1 |
| Agent Contracts | Permission validation | P1 |
| Turn Retry | Manual retry failed turns | P1 |

#### Features Explicitly Excluded

- Rate limiting (Phase 2)
- Billing integration (Phase 2)
- Cost tracking (Phase 2)
- Email notifications (Phase 2)
- Admin panel (Phase 2)
- Playbooks (Phase 3)
- Search (Phase 3)
- SSO (Phase 3)

#### Architecture Changes

| Change | Description |
|--------|-------------|
| Add Agents module | Agent registry, provider abstraction |
| Add Governance module | Approvals, phase gates |
| Add Validation module | Grounding validation |
| Add Artifacts module | S3 integration |
| Add Notifications module | WebSocket gateway |
| Implement event bus | Internal module communication |

#### Data Model Changes

New entities:
- `Approval`
- `Proposal`
- `Artifact`
- `ArtifactVersion`
- `GroundingValidation`
- `RoutingDecision`

Updated entities:
- `Turn` — Add artifacts relation, routingDecision
- `Project` — Add proposals relation, phase gates

#### API Changes

```
# Agents
GET    /api/v1/agents
GET    /api/v1/agents/:name

# Routing
POST   /api/v1/projects/:projectId/routing/suggest

# Approvals
POST   /api/v1/projects/:projectId/approvals
GET    /api/v1/approvals
GET    /api/v1/approvals/:id
POST   /api/v1/approvals/:id/approve
POST   /api/v1/approvals/:id/reject

# Proposals
POST   /api/v1/projects/:projectId/proposals
GET    /api/v1/proposals/:id
POST   /api/v1/proposals/:id/review

# Convergence
POST   /api/v1/projects/:projectId/convergence/evaluate
GET    /api/v1/convergence/:turnId

# Artifacts
GET    /api/v1/projects/:projectId/artifacts
GET    /api/v1/artifacts/:id
GET    /api/v1/artifacts/:id/download

# Rollback
POST   /api/v1/turns/:turnId/rollback
GET    /api/v1/projects/:projectId/rollbacks

# WebSocket
WS     /ws
```

#### Acceptance Criteria

- [ ] Supervisor routes to correct agent based on objective keywords
- [ ] User can override agent selection
- [ ] User can request phase transition (Phase 0 → Phase 1)
- [ ] Approver receives notification of pending approval
- [ ] Approver can approve or reject with reason
- [ ] Phase updates after approval
- [ ] User can request convergence evaluation at Phase 1
- [ ] Skeptic agent evaluates evidence and provides grounding report
- [ ] Grounding validation checks GE-1 through GE-6
- [ ] Grounding report shows pass/fail with evidence details
- [ ] Phase 1 → 2 blocked if grounding fails
- [ ] Artifacts stored in S3 with checksums
- [ ] User can view artifact history and diffs
- [ ] User can rollback a turn
- [ ] Rolled back turn is archived
- [ ] State reverts to previous good state
- [ ] WebSocket delivers real-time turn progress
- [ ] Turn status updates in UI without refresh
- [ ] Basic governance UI shows pending approvals
- [ ] Turn viewer shows execution details

#### Exit Criteria

Phase 1 is complete when:
1. Full governance loop works: Phase 0 → Phase 2 with gates
2. Grounding validation gates Phase 1 → 2
3. Rollback recovers from bad turns
4. Real-time updates work
5. Tests pass with > 75% coverage
6. Documentation updated

---

### 5.3 PHASE 2 — SaaS Hardening

#### Objective

Make the platform production-ready with billing, limits, and observability.

**Success Metric**: Platform can accept paying customers with usage-based billing and 99.9% uptime.

#### Features Included

| Feature | Description | Priority |
|---------|-------------|----------|
| Rate Limiting | Per-user, per-org, per-endpoint | P0 |
| Quota Enforcement | Turn limits per plan | P0 |
| Billing Integration | Stripe usage-based billing | P0 |
| Cost Tracking | Token usage, estimated costs | P0 |
| Notification System | Email + in-app notifications | P1 |
| Admin Panel | User and org management | P1 |
| Enhanced Audit UI | Filters, export, search | P1 |
| Metrics & Monitoring | Prometheus, Grafana | P0 |
| Error Alerting | PagerDuty/Slack integration | P1 |
| Performance Optimization | Query optimization, caching | P1 |
| Backup & Recovery | Automated DB backups | P0 |
| Security Audit | OWASP review, pen test | P0 |

#### Features Explicitly Excluded

- Playbooks (Phase 3)
- Full-text search (Phase 3)
- Project templates (Phase 3)
- SSO (Phase 3)
- Webhooks (Phase 3)
- Scheduled turns (Phase 3)

#### Architecture Changes

| Change | Description |
|--------|-------------|
| Add rate limiting middleware | Redis-based throttling |
| Add quota enforcement | Service-level checks |
| Integrate Stripe | Usage sync, webhooks |
| Add Prometheus endpoint | /metrics |
| Set up Grafana | Dashboards |
| Add email provider | SendGrid/SES |

#### Data Model Changes

New entities:
- `BillingAccount`
- `Invoice`
- `Notification`
- `NotificationPreference`

Updated entities:
- `Organization` — Add billingAccountId, quota fields
- `UsageRecord` — Add costEstimate field

#### API Changes

```
# Billing
GET    /api/v1/billing
GET    /api/v1/billing/invoices
POST   /api/v1/billing/portal-session

# Notifications
GET    /api/v1/notifications
PATCH  /api/v1/notifications/:id/read
GET    /api/v1/notifications/preferences
PATCH  /api/v1/notifications/preferences

# Admin
GET    /api/v1/admin/users
GET    /api/v1/admin/organizations
GET    /api/v1/admin/system-health
```

#### Acceptance Criteria

- [ ] Rate limiting blocks requests exceeding limits
- [ ] Rate limit errors include retry-after header
- [ ] Org hitting turn quota cannot execute turns
- [ ] Quota warning shown at 80% usage
- [ ] Usage syncs to Stripe hourly
- [ ] Invoices generated correctly
- [ ] Customer can access Stripe billing portal
- [ ] Email notifications sent for approvals
- [ ] Email notifications sent for turn failures
- [ ] Users can configure notification preferences
- [ ] Admin can view all users
- [ ] Admin can disable/enable users
- [ ] Admin can view system health
- [ ] Grafana shows: API latency, turn duration, error rate
- [ ] Alerts fire on > 1% error rate
- [ ] Daily backups run automatically
- [ ] Backup restore tested
- [ ] Security audit completed
- [ ] All critical vulnerabilities fixed

#### Exit Criteria

Phase 2 is complete when:
1. Billing works end-to-end
2. Rate limiting and quotas enforced
3. 99.9% uptime achievable
4. Security audit passed
5. Tests pass with > 80% coverage
6. Documentation updated

---

### 5.4 PHASE 3 — Power Features

#### Objective

Add enterprise features and productivity multipliers.

**Success Metric**: Enterprise customers can use SSO; power users have search, playbooks, and automation.

#### Features Included

| Feature | Description | Priority |
|---------|-------------|----------|
| Full-Text Search | Search turns, artifacts, logs | P1 |
| Playbooks | Domain knowledge management | P1 |
| Project Templates | Quick-start templates | P2 |
| Diff Viewer | Artifact change visualization | P2 |
| Analytics Dashboards | Usage insights, trends | P1 |
| Webhooks | Event notifications to external systems | P1 |
| Scheduled Turns | Automated recurring turns | P2 |
| SSO Integration | SAML, OIDC | P0 |
| Advanced RBAC | Custom roles, permissions | P1 |
| API Keys | Programmatic access | P1 |
| Bulk Operations | Batch turn execution | P2 |

#### Features Explicitly Excluded

- Mobile app (Future)
- On-premise (Future)
- White-labeling (Future)
- Multi-region (Future)

#### Architecture Changes

| Change | Description |
|--------|-------------|
| Add PostgreSQL FTS indexes | Full-text search |
| Add Playbooks module | CRUD + injection |
| Add Templates module | Project cloning |
| Add Webhooks delivery | Retry queue |
| Add scheduled jobs | Cron triggers |
| Integrate SSO providers | SAML, OIDC |

#### Data Model Changes

New entities:
- `Playbook`
- `PlaybookItem`
- `Template`
- `Webhook`
- `WebhookDelivery`
- `ScheduledTurn`
- `ApiKey`
- `CustomRole`
- `RolePermission`

#### API Changes

```
# Search
GET    /api/v1/search

# Playbooks
POST   /api/v1/playbooks
GET    /api/v1/playbooks
GET    /api/v1/playbooks/:id
PATCH  /api/v1/playbooks/:id
DELETE /api/v1/playbooks/:id
POST   /api/v1/playbooks/:id/items
DELETE /api/v1/playbooks/:id/items/:itemId

# Templates
GET    /api/v1/templates
POST   /api/v1/projects/from-template/:templateId

# Webhooks
POST   /api/v1/webhooks
GET    /api/v1/webhooks
DELETE /api/v1/webhooks/:id
GET    /api/v1/webhooks/:id/deliveries

# Scheduled Turns
POST   /api/v1/projects/:projectId/scheduled-turns
GET    /api/v1/projects/:projectId/scheduled-turns
DELETE /api/v1/scheduled-turns/:id

# API Keys
POST   /api/v1/api-keys
GET    /api/v1/api-keys
DELETE /api/v1/api-keys/:id

# SSO
GET    /api/v1/auth/sso/:provider
POST   /api/v1/auth/sso/:provider/callback
```

#### Acceptance Criteria

- [ ] Search returns relevant turns, artifacts, audit events
- [ ] Search results ranked by relevance
- [ ] Playbooks can be created with terminology, processes, risks
- [ ] Playbook context injected into turn prompts
- [ ] Templates create projects with pre-filled intent
- [ ] Diff viewer shows artifact changes between versions
- [ ] Analytics shows: turns per day, top agents, failure rates
- [ ] Webhooks deliver events to configured URLs
- [ ] Webhook failures retried with exponential backoff
- [ ] Scheduled turns execute on schedule
- [ ] SSO login works with Okta, Azure AD
- [ ] Custom roles can be created with specific permissions
- [ ] API keys provide authenticated access
- [ ] API key usage tracked and rate-limited

#### Exit Criteria

Phase 3 is complete when:
1. Enterprise customers can use SSO
2. Power users have productivity tools
3. Integration via webhooks/API possible
4. Tests pass with > 80% coverage
5. Documentation updated

---

## 6. Risks

### 6.1 Market Risk

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Market doesn't value governance | Medium | High | Validate with early adopters, pivot messaging |
| Competitors add governance features | Medium | Medium | Move fast, build moat with grounding |
| AI regulation changes | Low | High | Design for compliance flexibility |
| Enterprise sales cycle too long | High | Medium | Offer self-serve, expand up |

### 6.2 Technical Risk

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| LLM API costs unpredictable | High | High | Token budgets, cost tracking, alerts |
| LLM provider lock-in | Medium | Medium | Provider abstraction layer |
| Context window limits | Medium | Medium | Summarization, chunking |
| Grounding validation accuracy | Medium | High | Iterative improvement, manual override |
| Scaling bottlenecks | Medium | Medium | Load testing, profiling |
| Data migration complexity | Low | High | Schema versioning, migration testing |

### 6.3 Cost Risk

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| LLM costs exceed revenue | Medium | High | Usage-based pricing, cost pass-through |
| Infrastructure costs grow faster than revenue | Medium | Medium | Optimize, right-size, reserved capacity |
| Development takes longer than planned | High | Medium | Phased delivery, MVP focus |

### 6.4 Adoption Risk

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Governance seen as overhead | High | High | UX focus, demonstrate value early |
| Learning curve too steep | Medium | Medium | Onboarding wizard, templates, docs |
| Existing workflows hard to change | High | Medium | Integration options, gradual adoption |
| Users bypass governance | Low | High | Strict enforcement, audit visibility |

---

## 7. Instructions for Any AI Continuing This Project

> **CRITICAL**: Read this section before doing any work on this project.

### 7.1 First Steps — Always

1. **Read `START_HERE.md`** — Understand what this project is
2. **Read `PROJECT_STATE.md`** — Understand current state
3. **Check `ROADMAP.md`** — Know what phase we're in and what's in scope
4. **Check `SCOPE.md`** — Know what's NOT in scope

### 7.2 Before Making Changes

1. **Check SCOPE.md** — Is the feature in scope for current phase?
2. **Check ARCHITECTURE.md** — Does your change affect structure?
3. **Plan first** — Write down what you'll change before changing it

### 7.3 After Making Changes

1. **Update PROJECT_STATE.md** — If state changed
2. **Update ARCHITECTURE.md** — If structure changed
3. **Update ROADMAP.md** — If scope/phase changed
4. **Update CHANGELOG.md** — Log what you changed

### 7.4 Golden Rules

| Rule | Consequence of Violation |
|------|--------------------------|
| Always read START_HERE.md first | You'll make wrong assumptions |
| Never change architecture without updating ARCHITECTURE.md | Structure diverges from docs |
| Never change scope without updating SCOPE.md | Scope creep, lost focus |
| Always update ROADMAP.md when phases change | Roadmap becomes fiction |
| Always log changes in CHANGELOG.md | History is lost |

### 7.5 Handling Ambiguity

If something is unclear:
1. Make a reasonable assumption
2. **Write it down** in PROJECT_STATE.md under "Assumptions"
3. Continue with the assumption
4. Flag it for human review

### 7.6 What NOT to Do

- **Don't skip reading the docs** — They exist for a reason
- **Don't add features outside current phase** — Check ROADMAP.md
- **Don't change structure without documenting** — Update ARCHITECTURE.md
- **Don't delete scope guard items** — SCOPE.md is sacred
- **Don't batch documentation updates** — Update docs immediately after changes

### 7.7 Context Recovery

If context is lost (new conversation):
1. Read START_HERE.md
2. Read PROJECT_STATE.md (especially "What Is Implemented" and "What Is In Progress")
3. Read recent entries in CHANGELOG.md
4. Check any in-progress branches in git
5. Continue from where things left off

---

## Appendix A: Glossary

| Term | Definition |
|------|------------|
| **Turn** | Atomic unit of governed AI execution |
| **Phase** | Stage in governance workflow (0-4) |
| **Agent** | Specialized AI executor (Explorer, Implementer, Critic, Skeptic) |
| **Supervisor** | Routing logic that selects agents |
| **Approval** | Human decision gate |
| **Grounding** | Evidence-based validation of AI outputs |
| **Artifact** | File produced by turns |
| **Manifest** | Structured turn output declaration |
| **Organization** | Multi-tenancy boundary |
| **Audit Event** | Immutable log entry |
| **Usage Unit** | Billable quantity (turn, token, validation) |

## Appendix B: Document Versions

| Document | Version | Last Updated |
|----------|---------|--------------|
| START_HERE.md | 1.0.0 | 2026-01-06 |
| PROJECT_STATE.md | 1.0.0 | 2026-01-06 |
| ARCHITECTURE.md | 0.1.0 | 2026-01-06 |
| ROADMAP.md | 1.0.0 | 2026-01-06 |
| SCOPE.md | 1.0.0 | 2026-01-06 |
| CHANGELOG.md | 1.0.0 | 2026-01-06 |
| PRD.md | 1.0.0 | 2026-01-06 |

---

*End of Product Requirements Document*
