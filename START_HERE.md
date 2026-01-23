# START HERE

> **This is the canonical entry point for the Governed AI SaaS project.**
> Any human or AI working on this project MUST read this file first.

---

## What Is This Project?

**Governed AI** is a SaaS platform for governed, auditable, evidence-based AI workflows.

It provides organizations with a system where AI agents execute work in **turns** — atomic units of governed execution — with human approval gates, immutable audit trails, and evidence-based validation.

This is NOT a chatbot. This is NOT an AI playground. This is a **compliance-grade decision system** where every action is logged, validated, and traceable.

---

## What This Product Does

1. **Executes governed AI turns** — AI agents perform work in discrete, auditable units
2. **Enforces approval workflows** — Human gates control phase transitions and critical actions
3. **Maintains immutable audit trails** — Every decision, every artifact, every approval is logged
4. **Validates with evidence** — Grounding validation ensures AI outputs are traceable to source artifacts
5. **Supports multi-tenant organizations** — Teams collaborate with role-based access
6. **Meters usage for billing** — Turns, tokens, and validations are tracked for usage-based pricing

---

## What This Product Is NOT

- NOT a chatbot or conversational AI interface
- NOT a generic agent playground or sandbox
- NOT a prompt engineering tool
- NOT a model fine-tuning platform
- NOT a real-time collaboration tool (like Google Docs)
- NOT a low-code/no-code builder

See [SCOPE.md](./SCOPE.md) for the complete scope guard.

---

## Current Phase

**PHASE 0 — Foundation** ✅ Complete
**PHASE 1 — Scaffolding** ✅ Complete

Current Goal: Implement real LLM integration and full Phase 1 features.

See [PROJECT_STATE.md](./PROJECT_STATE.md) for detailed current state.
See [ROADMAP.md](./ROADMAP.md) for the full delivery plan.

---

## Project Memory Documents

| Document | Purpose |
|----------|---------|
| [START_HERE.md](./START_HERE.md) | Entry point (this file) |
| [PROJECT_STATE.md](./PROJECT_STATE.md) | Current state, decisions, risks |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | System structure and data flow |
| [ROADMAP.md](./ROADMAP.md) | Phased delivery plan |
| [SCOPE.md](./SCOPE.md) | Scope guard (what IS and IS NOT in scope) |
| [CHANGELOG.md](./CHANGELOG.md) | All changes logged |
| [PRD.md](./PRD.md) | Full Product Requirements Document |

---

## Rules of This Project

### Golden Rules

1. **Always read START_HERE.md and PROJECT_STATE.md first** — Before any work
2. **Never change architecture without updating ARCHITECTURE.md** — Structure is documented
3. **Never change scope without updating SCOPE.md** — Scope creep is prevented
4. **Never move roadmap items without updating ROADMAP.md** — Phases are explicit
5. **Every meaningful change goes into CHANGELOG.md** — History is preserved
6. **Assumptions are written down** — In PROJECT_STATE.md under "Assumptions"

### Non-Negotiable Constraints

- This is a **SaaS** product
- This is **API-first** — The web UI is just a client
- This is **multi-tenant by design**
- This is **usage-based billing** (Model B)
- Architecture must support: metering, quotas, rate limits, usage tracking, billing export

---

## Philosophy of the System

### Core Beliefs

1. **Governance is not overhead** — It's the product's core value
2. **Auditability is non-negotiable** — Every action must be traceable
3. **Humans remain in control** — AI cannot bypass approval gates
4. **Evidence over assertion** — Claims must be grounded in artifacts
5. **Transparency is trust** — State is always visible to users

### Design Principles

1. **API-first** — Every feature is an API; UI consumes APIs
2. **Event-driven internally** — Modules communicate via events
3. **Background job driven** — Long operations are async
4. **Modular monolith** — Clear boundaries, single deployable
5. **SaaS-ready from day 1** — Multi-tenancy, metering, quotas built in

---

## How to Continue Work Safely

### For Humans

1. Read this file and PROJECT_STATE.md
2. Check ROADMAP.md for current phase scope
3. Check ARCHITECTURE.md before making structural changes
4. Update CHANGELOG.md after completing work
5. Update PROJECT_STATE.md if state changes

### For AI Assistants

1. **ALWAYS** read START_HERE.md and PROJECT_STATE.md before any work
2. **ALWAYS** check SCOPE.md before adding features
3. **ALWAYS** check ROADMAP.md for phase boundaries
4. **NEVER** implement features outside current phase without explicit approval
5. **ALWAYS** update relevant documents after changes
6. **ALWAYS** log changes in CHANGELOG.md
7. If anything is ambiguous, make a reasonable assumption and **write it down** in PROJECT_STATE.md

---

## Quick Links

- **Current Phase**: PHASE 1 — Implementation (Phase 0 + Scaffolding Complete)
- **Primary Billing Unit**: Turns executed
- **Tech Stack**: NestJS + Next.js 14 + PostgreSQL + Redis + BullMQ
- **Test Status**: All tests passing (1 unit, 4 e2e)
- **Repository Structure**: See ARCHITECTURE.md

---

## Contact / Ownership

- **Product Owner**: [To be assigned]
- **Tech Lead**: [To be assigned]
- **Last Updated**: 2026-01-07

---

*This file must always be kept in sync with PROJECT_STATE.md.*
