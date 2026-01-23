# SCOPE

> **Last Updated**: 2026-01-06
> **Purpose**: Prevent scope creep by explicitly defining what this product IS and IS NOT

This document is the scope guard. Before adding any feature, check this document. If a feature falls under "What This Product Is NOT", it requires explicit approval and scope change process.

---

## What This Product IS

### Core Identity

**Governed AI** is a **SaaS platform for governed, auditable, evidence-based AI workflows**.

It is:
- A **governance platform** — Human authority over AI execution
- An **audit system** — Immutable trails for every decision
- A **workflow orchestrator** — Structured turn-based AI execution
- A **compliance tool** — Evidence-based validation and accountability
- A **B2B SaaS** — Multi-tenant, usage-based billing
- An **API-first product** — Web UI is just one client

### Core Capabilities

| Capability | Description |
|------------|-------------|
| **Turn Execution** | Execute AI work in discrete, atomic units |
| **Multi-Agent Routing** | Route work to appropriate specialized agents |
| **Approval Workflows** | Human gates for phase transitions and critical actions |
| **Phase Management** | Structured progression through Framing → Exploration → Convergence → Execution → Review |
| **Grounding Validation** | Evidence-based validation linking decisions to source artifacts |
| **Immutable Audit** | Every action logged with timestamps and actor information |
| **Artifact Management** | Store, version, and track all work products |
| **Usage Metering** | Track turns, tokens, validations for billing |
| **Multi-Tenancy** | Organization-scoped data isolation |
| **Role-Based Access** | Control who can do what within organizations |

### Target Users

| User Type | Description |
|-----------|-------------|
| **Compliance Teams** | Need auditable AI for regulated decisions |
| **Enterprise Architects** | Need governed AI for system design |
| **Product Managers** | Need traceable AI for requirement analysis |
| **Quality Assurance** | Need evidence-based AI for validation |
| **Technical Leads** | Need accountable AI for technical decisions |
| **Audit/Legal** | Need immutable records for compliance |

### Target Industries

| Industry | Use Case |
|----------|----------|
| **Financial Services** | Regulated decision documentation |
| **Healthcare** | Compliant clinical workflows |
| **Government** | Auditable policy analysis |
| **Consulting** | Traceable client deliverables |
| **Software Development** | Governed architecture decisions |
| **Manufacturing** | Quality and safety documentation |

### Business Model

| Aspect | Definition |
|--------|------------|
| **Model** | Usage-based (Model B) |
| **Primary Unit** | Turns executed |
| **Secondary Units** | Tokens processed, validation passes, artifacts stored |
| **Plans** | Free (limited), Starter, Pro, Enterprise |
| **Delivery** | Cloud SaaS (no self-hosted) |

---

## What This Product Is NOT

### Explicit Non-Goals

| NOT This | Reason |
|----------|--------|
| **Chatbot / Conversational AI** | We execute governed turns, not conversations |
| **AI Playground / Sandbox** | This is production governance, not experimentation |
| **Prompt Engineering Tool** | Prompts are implementation detail, not user-facing |
| **Model Fine-Tuning Platform** | We use models, not train them |
| **AI Agent Marketplace** | We provide agents, not a marketplace |
| **Real-Time Collaboration Tool** | Turns are atomic, not collaborative editing |
| **Project Management Tool** | We govern AI, not manage projects |
| **Document Editor** | Artifacts are outputs, not editing targets |
| **Code Generation Tool** | We may output code, but we're not a code generator |
| **Consumer/B2C Product** | Enterprise B2B only |

### Features That Will Never Be Built

| Feature | Reason |
|---------|--------|
| **Chat Interface** | Contradicts turn-based governance model |
| **Model Training/Fine-Tuning** | Out of scope, different product |
| **Prompt Marketplace** | Out of scope, different product |
| **Real-Time Co-Editing** | Contradicts atomic turn model |
| **Social Features** | B2B, not social |
| **Gamification** | Not appropriate for compliance tool |
| **Consumer Mobile App** | B2B only |
| **Offline Mode** | SaaS, cloud-required |
| **Peer-to-Peer** | Centralized governance required |

### Features Deferred Indefinitely

| Feature | Reason |
|---------|--------|
| **Self-Hosted Deployment** | Operational complexity, maybe enterprise tier later |
| **White-Labeling** | Maybe enterprise tier later |
| **Multi-Region** | Complexity, maybe later for compliance |
| **Custom LLM Integration** | Maybe later, but not priority |
| **Marketplace for Playbooks** | Maybe later if community grows |

---

## Scope Boundaries by Phase

### Phase 0 Boundary

**IN SCOPE:**
- Auth, Orgs, Projects, Turns (single agent)
- Job queue, Audit, Usage metering
- Basic API, Basic error handling
- Local development setup

**OUT OF SCOPE:**
- Everything in Phase 1, 2, 3
- See ROADMAP.md for details

### Phase 1 Boundary

**IN SCOPE:**
- Multi-agent, Supervisor routing
- Approvals, Phase transitions
- Grounding validation, Artifacts
- Real-time updates, Basic UI
- Rollback

**OUT OF SCOPE:**
- Billing, Rate limiting, Quotas
- Notifications (email)
- Admin panel
- Search, Playbooks, Templates
- SSO, Webhooks, Scheduled turns

### Phase 2 Boundary

**IN SCOPE:**
- Rate limiting, Quotas
- Billing integration, Cost tracking
- Notifications
- Admin panel
- Observability, Security audit

**OUT OF SCOPE:**
- Search, Playbooks, Templates
- SSO, Webhooks, Scheduled turns
- Analytics dashboards

### Phase 3 Boundary

**IN SCOPE:**
- Search, Playbooks, Templates
- SSO, Webhooks, Scheduled turns
- Analytics dashboards
- API keys, Advanced RBAC

**OUT OF SCOPE:**
- Self-hosted, White-labeling
- Multi-region
- Features in "Never" list

---

## Scope Change Process

### How to Change Scope

1. **Identify the change** — What feature/capability?
2. **Check this document** — Is it in the "NOT" list?
3. **If in "NOT" list**:
   - Requires explicit product decision
   - Document rationale for exception
   - Update this document
   - Update ROADMAP.md
   - Update CHANGELOG.md
4. **If not in "NOT" list**:
   - Assign to appropriate phase
   - Update ROADMAP.md
   - Update CHANGELOG.md

### Scope Change Template

```markdown
## Scope Change Request

**Date**: YYYY-MM-DD
**Requested By**: [Name]
**Feature**: [Description]

### Current Status
- [ ] In "What This Product IS"
- [ ] In "What This Product Is NOT"
- [ ] Not mentioned

### Rationale
[Why should this be added/removed?]

### Impact
- Phase affected: [Phase N]
- Architecture changes: [Yes/No]
- Data model changes: [Yes/No]

### Decision
- [ ] Approved
- [ ] Rejected
- [ ] Deferred to Phase [N]

**Decided By**: [Name]
**Decision Date**: YYYY-MM-DD
```

---

## Differentiation

### What Makes Us Different

| Aspect | Us | Alternatives |
|--------|-----|--------------|
| **Governance** | First-class citizen | Afterthought |
| **Audit Trail** | Immutable, comprehensive | Limited or optional |
| **Evidence-Based** | Grounding validation | Trust AI output |
| **Human Control** | Approval gates mandatory | Autonomous execution |
| **Compliance-Ready** | Built for regulated industries | General purpose |
| **Phase Structure** | Enforced workflow | Freeform |

### Competitive Positioning

```
                    ↑ Governance Strength
                    │
                    │          ┌─────────────────┐
                    │          │  GOVERNED AI    │ ← Us
                    │          │  (This Product) │
                    │          └─────────────────┘
                    │
                    │   ┌─────────────┐
                    │   │ Enterprise  │
                    │   │ AI Platforms│
                    │   └─────────────┘
                    │
                    │          ┌─────────────┐
                    │          │  AI Agent   │
                    │          │  Frameworks │
                    │          └─────────────┘
                    │
          ┌─────────┼─────────────────────────────→
          │         │                    Flexibility
          │
    ┌─────────────┐ │
    │  ChatGPT /  │ │
    │  Consumer   │ │
    │  AI Tools   │ │
    └─────────────┘ │
```

---

## Frequently Asked Questions

### "Can we add a chat interface?"
**No.** This contradicts our core model. We are turn-based, not conversational. Every AI interaction must be a discrete, auditable turn.

### "Can users customize their own agents?"
**Not in Phase 0-2.** We provide pre-defined agents (Explorer, Implementer, Critic, Skeptic). Custom agents may be Phase 3+ enterprise feature.

### "Can we support self-hosted?"
**Not in Phase 0-3.** Self-hosted requires significant operational changes. May be enterprise tier in future phases.

### "Can we add a marketplace for prompts/playbooks?"
**Not in Phase 0-3.** Focus on core platform first. May consider if community grows.

### "Can we support real-time collaboration?"
**No.** Turns are atomic. Multiple users can work on same project, but not same turn simultaneously.

### "Can we add model fine-tuning?"
**No.** We use models, we don't train them. This is a different product entirely.

### "Can we make it work offline?"
**No.** This is a cloud SaaS. Governance, audit, and metering require central authority.

---

## Scope Guard Checklist

Before proposing any feature, answer these questions:

- [ ] Is this feature in the "What This Product IS" section?
- [ ] Is this feature NOT in the "What This Product Is NOT" section?
- [ ] Does this feature support governance, audit, or evidence-based validation?
- [ ] Does this feature maintain human control over AI execution?
- [ ] Is this feature appropriate for B2B enterprise users?
- [ ] Does this feature fit within the turn-based execution model?
- [ ] Can this feature be metered for usage-based billing?

If any answer is "No", the feature likely doesn't belong. Escalate for product decision.

---

*This document prevents scope creep. Update it only through the formal scope change process.*
