# ROADMAP

> **Last Updated**: 2026-01-23
> **Vision**: Autonomous AI Team Orchestration Platform
> **Current Phase**: Phase 7.9 (Dynamic Load Balancing & Admin Provider Keys UI) Complete

---

## Overview

This roadmap outlines the journey from infrastructure to a fully autonomous AI team orchestration system.

```
COMPLETED                                                                                          FUTURE
─────────────────────────────────────────────────────────────────────────────────────────────────────────────
[Phase 0-1]     [Phase 2-4]    [Phase 5]      [Phase 6]    [Phase 7]    [Phase 7.8-9]        [Phase 8+]
Infrastructure → Orchestration → Multi-Agent → Export    → Learning  → Performance &       → Tooling
Foundation       + UI            Execution     System      Adaptation   Dynamic LB + Admin
─────────────────────────────────────────────────────────────────────────────────────────────────────────────
✅ Auth          ✅ Orchestrator ✅ Review Loop ✅ PDF/DOCX ✅ Preferences ✅ Timeouts         🎯 Docker
✅ Projects      ✅ Classifier   ✅ Tester      ✅ Excel    ✅ Feedback    ✅ Dynamic LB       🎯 Deploy
✅ Turns         ✅ Debate       ✅ Cross-verify✅ Templates✅ Knowledge   ✅ Provider Keys UI 📋 Enterprise
✅ Artifacts     ✅ UI Redesign  ✅ Model Upgrade✅ Preview ✅ Reflection  ✅ Health Scoring
```

| Phase | Name | Goal | Status |
|-------|------|------|--------|
| 0-1 | Infrastructure | Working SaaS with governed turns | ✅ Complete |
| 2 | Autonomous Orchestration | System runs projects autonomously | ✅ Complete |
| 3 | File Generation & Preview | ZIP download, live code preview | ✅ Complete |
| 4 | UI Redesign | Modern cohesive interface | ✅ Complete |
| 5 | Multi-Agent Execution | Specialized agents with review + cross-verification | ✅ Complete |
| 6 | Multi-Format Export | PDF, Excel, document generation with templates | ✅ Complete |
| 7 | Learning & Adaptation | Knowledge graph, user preferences, feedback loop | ✅ Complete |
| 7.5 | Admin Panel | User management, org management, system settings | ✅ Complete |
| 7.6 | Preview & Quality | StackBlitz preview fixes, agent output quality | ✅ Complete |
| 7.7 | Quality & Reliability | Quality gates, blocking validation, error handling | ✅ Complete |
| 7.8 | Performance & Load Distribution | LLM timeouts, load balancer, parallel execution | ✅ Complete |
| 7.9 | Dynamic Load Balancing & Admin UI | Dynamic weight redistribution, provider keys page | ✅ Complete |
| 8 | Advanced Tooling | Docker, deployment, automation | 🎯 Next |
| 9 | Billing & Usage Limits | Account tiers, usage limits, overage billing | 📋 Planned |
| 10 | Enterprise & Scale | SSO, team features, advanced security | 📋 Planned |

---

## Phase 0-1: Infrastructure Foundation ✅ COMPLETE

### What We Built

| Component | Description | Status |
|-----------|-------------|--------|
| User Authentication | JWT + refresh tokens | ✅ |
| Organizations | Multi-tenant with roles | ✅ |
| Projects | Container for workflows | ✅ |
| Turns | Task execution unit | ✅ |
| Agent System | Explorer, Implementer, Critic, Skeptic | ✅ |
| LLM Integration | Claude + OpenAI with fallback | ✅ |
| Artifact Storage | S3/MinIO with versioning | ✅ |
| Audit Logging | Complete action trail | ✅ |
| Usage Metering | Token tracking | ✅ |
| WebSocket | Real-time notifications | ✅ |
| Grounding Validation | Claim verification | ✅ |

---

## Phase 2: Autonomous Orchestration ✅ COMPLETE

**Goal**: User provides single input, system delivers complete output autonomously.

### Components Built

| Component | Description | Status |
|-----------|-------------|--------|
| Project Classifier | Team type from user intent | ✅ |
| Orchestrator Engine | Phase state machine | ✅ |
| Research Phase | Web search integration | ✅ |
| Brainstorm Phase | 5-agent debate system | ✅ |
| Planning Phase | Architecture design | ✅ |
| Execution Phase | Code generation | ✅ |
| Delivery Phase | Output packaging | ✅ |
| Checkpoint System | Resume capability | ✅ |
| Debate Protocol | Consensus detection | ✅ |

### Workflow Phases

```
Classification → Research → Brainstorm → Planning → Execution → Delivery
      │             │           │            │           │           │
      │             │           │            │           │           │
   Classify      Web Search   5-Agent      Create     Generate    Package
   Project       & Analysis    Debate       Plan       Code        Output
```

### API Endpoints

```
POST   /api/v1/orchestrator/start         # Start workflow
POST   /api/v1/orchestrator/:id/resume    # Resume paused
POST   /api/v1/orchestrator/:id/pause     # Pause running
POST   /api/v1/orchestrator/:id/cancel    # Cancel workflow
GET    /api/v1/orchestrator/:id/status    # Get status
GET    /api/v1/orchestrator/:id/progress  # Detailed progress
```

---

## Phase 3: File Generation & Preview ✅ COMPLETE

**Goal**: Generate downloadable files and provide live code preview.

### Components Built

| Component | Description | Status |
|-----------|-------------|--------|
| Code Block Parser | Extract files from LLM output | ✅ |
| File Generator Service | ZIP creation, package.json | ✅ |
| StackBlitz Integration | WebContainer preview | ✅ |
| Delivery UI | Split view with explorer | ✅ |

### API Endpoints

```
GET    /api/v1/workflows/:id/files           # List files
GET    /api/v1/workflows/:id/files/:path     # Single file
GET    /api/v1/workflows/:id/download        # ZIP archive
GET    /api/v1/workflows/:id/preview-data    # StackBlitz data
```

---

## Phase 4: UI Redesign ✅ COMPLETE

**Goal**: Modern, cohesive interface with deprecated UI removed.

### Components Built

| Component | Description | Status |
|-----------|-------------|--------|
| Design System | CSS variables, dark theme | ✅ |
| Component Library | Button, Card, Badge, Modal, Input | ✅ |
| Landing Page | Hero, features, agent avatars | ✅ |
| Dashboard | Stats, projects, organizations | ✅ |
| New Project Page | Intent form with launch | ✅ |
| Workflow Progress | Timeline, activity feed | ✅ |
| Delivery Page | Tabs, files, preview | ✅ |
| Project Deletion | Cascade delete with modal | ✅ |

### Design System

**Colors** (CSS Variables):
- Primary: `#3B82F6` (Blue)
- Secondary: `#8B5CF6` (Purple)
- Tertiary: `#06B6D4` (Cyan)
- Success: `#10B981` (Green)
- Warning: `#F59E0B` (Amber)
- Error: `#EF4444` (Red)

**Components**:
- `Button` - Primary, secondary, ghost, danger + shimmer
- `Card` - Hover effects, glass morphism
- `Badge` - Status with colored dots
- `Modal` - Standard and confirm variants
- `AppLayout` - Consistent page structure

### Deleted (Deprecated)

| File | Reason |
|------|--------|
| `/projects/[id]/page.tsx` | Old project detail |
| `/turns/[id]/page.tsx` | Turn-by-turn view |

---

## Phase 5: Multi-Agent Execution Teams ✅ COMPLETE

**Goal**: Specialized agents collaborate within execution, with review, testing, and cross-provider verification.

### What Was Built

1. **Dynamic Agent Selection System** ✅
   - Agents selected based on project type and plan analysis
   - Capability-based matching
   - Context passing between agents

2. **Review Loop** ✅
   - Reviewer agent analyzes output
   - Issues reported with severity levels
   - Iteration until quality threshold met

3. **Tester Agent** ✅
   - Validates deliverables after review
   - Returns pass/fail/needs_attention status
   - Sandbox validation with retry logic

4. **Cross-Provider Verification System** ✅ (NEW)
   - Both Claude and GPT independently assess outputs
   - Hallucination detection using grounding context
   - Real-time notifications for discrepancies
   - Provider fallback on failure

5. **Model Upgrades for Quality** ✅ (NEW)
   - Upgraded from `gpt-4o-mini` to `gpt-4o`
   - Implementer uses Claude (72.7% SWE-bench)
   - Strategic provider distribution for mutual verification

### Agent-Provider Distribution

| Agent | Provider | Model | Role |
|-------|----------|-------|------|
| Designer | Anthropic | claude-sonnet-4 | Creative/UX |
| Frontend | OpenAI | gpt-4o | Code generation |
| Backend | OpenAI | gpt-4o | Code generation |
| Explorer | Anthropic | claude-sonnet-4 | Research |
| Implementer | Anthropic | claude-sonnet-4 | Code delivery |
| Critic | OpenAI | gpt-4o | Cross-verifies Claude |
| Skeptic | Anthropic | claude-sonnet-4 | Assumption validation |
| Reviewer | Anthropic | claude-sonnet-4 | Code review |
| Tester | OpenAI | gpt-4o | Cross-verifies Claude |

### Success Criteria

- [x] Code projects pass through reviewer
- [x] Agents reference each other's outputs
- [x] Tester validates generated code
- [x] Cross-provider hallucination detection
- [x] Model upgrades for quality
- [ ] Reduced preview failures (testing needed)

---

## Phase 6: Multi-Format Export ✅ COMPLETE

**Goal**: Support non-programming deliverables.

### What Was Built

1. **Document Generation Service** ✅
   - PDF generation using pdfkit with sections, headers, footers
   - DOCX generation using docx library with headings, paragraphs
   - Excel generation using exceljs with styled headers
   - Automatic markdown stripping for clean output
   - Content parsing into sections based on headers

2. **Document Download Endpoints** ✅
   - `GET /api/v1/workflows/:id/document?format=pdf|docx|xlsx`
   - `GET /api/v1/workflows/:id/document-formats`
   - `GET /api/v1/workflows/templates` - List all templates
   - `GET /api/v1/workflows/:id/document-with-template` - Download with template
   - Format recommendation based on project type
   - Automatic content aggregation from workflow phases

3. **Delivery UI Enhancements** ✅
   - Export Document dropdown button with PDF, DOCX, XLSX options
   - Format-specific icons and descriptions
   - Recommended format indicator based on project type
   - Loading states during document generation

4. **Document Preview System** ✅
   - PDF viewer using react-pdf with zoom and pagination
   - Excel viewer using xlsx with sheet tabs
   - DOCX fallback with download option
   - Full-screen preview modal

5. **Template System** ✅
   - 6 document templates: Standard, Legal, Finance, Research, Creative, Technical
   - Template-specific sections and styling
   - Auto-template selection based on project type
   - Template selector in UI with preview of structure

### Components Built

| Component | Description | Status |
|-----------|-------------|--------|
| PDF Generation | pdfkit with sections | ✅ |
| Excel Generation | exceljs library | ✅ |
| DOCX Generation | docx library | ✅ |
| Document Downloads | API endpoints | ✅ |
| UI Export Buttons | Dropdown menu | ✅ |
| Document Preview | PDF/spreadsheet viewer | ✅ |
| Template System | Per-document-type templates | ✅ |

### Export by Project Type

| Type | Primary Export | Preview |
|------|---------------|---------|
| Software | ZIP (code) | StackBlitz |
| Legal | PDF, DOCX | Document viewer |
| Finance | Excel, PDF | Spreadsheet viewer |
| Research | PDF, Markdown | Document viewer |
| Creative | PDF, EPUB | Document viewer |

---

## Phase 7: Learning & Adaptation ✅ COMPLETE

**Goal**: System improves over time and adapts to users.

### What Was Built

1. **Knowledge Graph with pgvector** ✅
   - Vector embeddings for semantic search (1536 dimensions, OpenAI)
   - Learning storage with categories (best_practice, anti_pattern, domain_knowledge, user_preference, tool_usage)
   - Source tracking (debate_outcome, feedback_positive, feedback_negative, reflection, grounding_pass)
   - Similarity search for relevant context retrieval

2. **User Preferences System** ✅
   - Explanation detail (brief/detailed)
   - Preferred languages and frameworks
   - Quality vs speed slider (0-1)
   - Documentation level (minimal/standard/comprehensive)
   - Settings page UI with real-time updates

3. **Feedback Loop** ✅
   - Star rating system (1-5) on delivery page
   - Category selection (quality, speed, accuracy, relevance, documentation, code_quality, general)
   - Optional comment for detailed feedback
   - Automatic learning extraction from positive/negative feedback
   - Agent confidence updates based on ratings

4. **Agent Confidence Tracking** ✅
   - Per-agent, per-domain confidence scores
   - Success/failure count tracking
   - Confidence adjustment based on feedback (+0.03 positive, -0.05 negative)
   - Used for agent selection and weighting

5. **Reflection Module** ✅
   - Automatic workflow reflection after delivery phase
   - Identifies strengths, improvements, and key insights
   - Stores reflection data in workflow record
   - Extracts learnings for knowledge graph

### Components Built

| Component | Description | Status |
|-----------|-------------|--------|
| Knowledge Service | pgvector similarity search | ✅ |
| Embedding Service | OpenAI text-embedding-3-small | ✅ |
| Preferences Service | User preference management | ✅ |
| Feedback Service | Rating collection & processing | ✅ |
| Reflection Service | Workflow self-evaluation | ✅ |
| Settings Page | User preference UI | ✅ |
| Feedback Modal | Rating UI component | ✅ |

### Database Schema Additions

```prisma
model UserPreferences {
  id                  String             @id @default(uuid())
  userId              String             @unique
  explanationDetail   ExplanationDetail  @default(detailed)
  preferredLanguages  String[]
  preferredFrameworks String[]
  qualityVsSpeed      Float              @default(0.7)
  documentationLevel  DocumentationLevel @default(standard)
}

model Feedback {
  id         String           @id @default(uuid())
  userId     String
  workflowId String
  rating     Int
  category   FeedbackCategory
  comment    String?
  metadata   Json
}

model Learning {
  id             String           @id @default(uuid())
  organizationId String
  workflowId     String?
  category       LearningCategory
  content        String
  embedding      vector(1536)?
  sourceType     LearningSource
  confidence     Float
  usageCount     Int
}

model AgentConfidence {
  id           String   @id @default(uuid())
  agentName    String
  domain       String
  confidence   Float
  successCount Int
  failureCount Int
  @@unique([agentName, domain])
}
```

### API Endpoints

```
GET    /api/v1/preferences           # Get user preferences
PUT    /api/v1/preferences           # Update user preferences
POST   /api/v1/feedback              # Submit workflow feedback
GET    /api/v1/feedback/:workflowId  # Get feedback for workflow
GET    /api/v1/feedback/stats        # Get organization feedback stats
```

### Success Criteria

- [x] User preferences stored and retrieved
- [x] Feedback collection with ratings
- [x] Knowledge graph with vector search
- [x] Agent confidence tracking
- [x] Automatic reflection after delivery
- [x] Settings page UI
- [x] Feedback modal on delivery page

---

## Phase 7.6: Preview & Quality ✅ COMPLETE

**Goal**: Reliable code preview and production-ready agent output.

### What Was Built

1. **Agent Output Quality** ✅
   - Removed 4096 token limit causing truncated code
   - Model-specific max tokens (Claude: 16K, GPT-4o: 16K)
   - Production-ready agent prompts with strict quality standards
   - Agents avoid over-engineering (right tool for the job)

2. **StackBlitz Preview Fixes** ✅
   - HTML/CSS/JS projects render immediately without user action
   - CSS/JS inlined into HTML (fixes MIME type errors)
   - Node projects auto-run start scripts
   - Template detection for appropriate preview mode

3. **Code Block Parsing** ✅
   - Colon format support (`\`\`\`html:index.html`)
   - Regex state management fixes
   - Special character escaping in filenames

### Files Modified

| File | Changes |
|------|---------|
| `agent-executor.service.ts` | `getMaxTokensForModel()` helper, removed token cap |
| `agent-registry.service.ts` | Production-ready agent prompts |
| `file-generator.service.ts` | Colon pattern for code blocks |
| `file-generator.controller.ts` | CSS/JS inlining for HTML templates |
| `StackBlitzPreview.tsx` | Template-specific view modes, auto-start scripts |

---

## Phase 7.5: Admin Panel ✅ COMPLETE

**Goal**: Complete admin dashboard for platform management.

### What Was Built

1. **User Management** ✅
   - List all users with search/filter
   - View user details (activity, organizations)
   - Role management (user, admin, super_admin)
   - Account enable/disable
   - User impersonation (super_admin only)

2. **Organization Management** ✅
   - List all organizations with search/filter
   - View organization details (members, projects, events)
   - Suspend/ban/reactivate organizations
   - Detailed member list

3. **System Settings** ✅
   - Maintenance mode toggle
   - Global settings management (registration, max projects, etc.)
   - System configuration

4. **Feature Flags** ✅
   - Create/update/delete feature flags
   - Enable/disable globally or by organization
   - Rollout percentage support

5. **AI Agent Management** ✅
   - View AI agent configurations
   - Adjust confidence thresholds

6. **User-Facing Organizations** ✅
   - Organizations sidebar navigation
   - Organization list page for users
   - Organization detail page with member management
   - Create/edit/delete organizations
   - Add/remove organization members

### Components Built

| Component | Description | Status |
|-----------|-------------|--------|
| AdminModule | NestJS admin module with guards | ✅ |
| Admin Dashboard | Stats and quick links | ✅ |
| User Management | Full CRUD + impersonation | ✅ |
| Organization Admin | Suspend/ban/reactivate | ✅ |
| Feature Flags | Toggle features | ✅ |
| System Settings | Maintenance mode | ✅ |
| Organizations Page | User organization list | ✅ |
| Organization Detail | Manage single org | ✅ |

### API Endpoints

```
GET    /api/v1/admin/users                    # List users
GET    /api/v1/admin/users/:id                # Get user detail
PATCH  /api/v1/admin/users/:id/role           # Update role
POST   /api/v1/admin/users/:id/toggle-status  # Enable/disable
POST   /api/v1/admin/impersonation/start      # Start impersonation
POST   /api/v1/admin/impersonation/:id/end    # End impersonation
GET    /api/v1/admin/impersonation/sessions   # List sessions
GET    /api/v1/admin/organizations/:id        # Org details
POST   /api/v1/admin/organizations/:id/suspend
POST   /api/v1/admin/organizations/:id/ban
POST   /api/v1/admin/organizations/:id/reactivate
GET    /api/v1/admin/settings                 # Get settings
PATCH  /api/v1/admin/settings                 # Update settings
POST   /api/v1/admin/maintenance/enable
POST   /api/v1/admin/maintenance/disable
GET    /api/v1/admin/feature-flags            # List flags
POST   /api/v1/admin/feature-flags            # Create flag
PATCH  /api/v1/admin/feature-flags/:id        # Update flag
DELETE /api/v1/admin/feature-flags/:id        # Delete flag
GET    /api/v1/organizations/:id/members      # List org members
```

### Success Criteria

- [x] Admin-only routes protected by role guards
- [x] User management with impersonation
- [x] Organization suspend/ban functionality
- [x] Feature flag system
- [x] System settings management
- [x] User-facing organization management
- [x] Organization member management

---

## Phase 7.7: Quality & Reliability ✅ COMPLETE

**Goal**: Ensure workflows produce complete, working deliverables every time.

### What Was Built

1. **Quality Gate Service** ✅
   - Gate 1: File Generation (all planned files exist, none empty)
   - Gate 2: Syntax Validation (HTML/CSS/JS/JSON parse without errors)
   - Gate 3: Completeness Check (no TODOs, placeholders, incomplete code)
   - Gates BLOCK delivery, not just warn
   - `quality_blocked` workflow state with resume capability

2. **Execution Phase Fixes** ✅
   - Retry logic for truncated outputs (up to 3 retries with token increase)
   - Better context management (smart prioritization, MAX 8K chars)
   - Progressive file generation with validation
   - Output validation before accepting

3. **Tester Agent Improvements** ✅
   - Tester failures BLOCK delivery
   - Cross-reference validation between files
   - Max retries before giving up
   - Blocking status tracking

4. **Rate Limit Management** ✅
   - `RateLimitManagerService` with sliding window tracking
   - Automatic failover to alternate provider
   - Exponential backoff retry logic
   - Provider state management

5. **Complex Project Handling** ✅
   - Hierarchical decomposition for large projects
   - `WorkflowTask` model with parent-child hierarchy
   - Task status tracking and dependency management

6. **Workflow Status Separation** ✅
   - `WorkflowStatus` separates phase vs state (running/paused/queued/failed/complete)
   - Queued workflows auto-start when capacity frees
   - Clarification responses validate `clarificationId`

### Success Criteria

- [x] Quality gates block incomplete deliveries
- [x] Empty artifacts throw errors
- [x] Tester failures block delivery
- [x] Rate limits handled gracefully (auto-failover, backoff)
- [x] Complex projects decomposed automatically

---

## Phase 7.8: Performance & Load Distribution ✅ COMPLETE

**Goal**: Prevent LLM call hanging, distribute load across providers, eliminate delays.

### Problem Statement

Critical issues identified:
- LLM API calls had NO timeout — unresponsive calls blocked workflows indefinitely
- 85-90% of traffic routed to Anthropic (OpenAI/Gemini barely used)
- Review + Tester ran sequentially (15-45s wasted)
- File generation purely sequential (even independent files)
- Debate completion used 5s polling loop
- 850ms+ of cosmetic delays per workflow cycle

### What Was Built

1. **LLM Call Timeouts** ✅
   - AbortController + signal on Anthropic and OpenAI SDKs
   - Promise.race timeout on Gemini SDK
   - Phase-based timeout: 90s default, 120s for code generation
   - Timeout errors trigger provider fallback

2. **Load Balancer Service** ✅
   - Weighted round-robin: 50% Anthropic, 40% OpenAI, 10% Gemini
   - Utilization-based routing
   - Feature-flagged via `LLM_LOAD_BALANCE_ENABLED`

3. **Parallel Review + Tester** ✅
   - `Promise.allSettled()` — runs both concurrently
   - Different providers = no rate limit contention
   - Savings: 15-45s per workflow

4. **Parallel File Generation** ✅
   - Dependency-layer partitioning
   - Bounded concurrency (default 3)
   - Circular dependency fallback
   - Savings: 30-120s for multi-file projects

5. **Event-Driven Debate** ✅
   - Node.js EventEmitter + `waitForCompletion()`
   - No more 5s polling loop
   - Events on both success and failure paths

6. **Removed Cosmetic Delays** ✅
   - 4 UX delays removed (750ms total)
   - WebSocket join: 300ms → 50ms
   - Savings: 850ms+ per cycle

### Environment Variables

| Variable | Default | Purpose |
|----------|---------|---------|
| `LLM_DEFAULT_TIMEOUT_MS` | 90000 | Normal LLM call timeout |
| `LLM_CODEGEN_TIMEOUT_MS` | 120000 | Code generation timeout |
| `DEBATE_TIMEOUT_MS` | 300000 | Debate completion timeout |
| `LLM_LOAD_BALANCE_ENABLED` | false | Enable load balancing |
| `LB_WEIGHT_ANTHROPIC` | 50 | Anthropic traffic weight % |
| `LB_WEIGHT_OPENAI` | 40 | OpenAI traffic weight % |
| `LB_WEIGHT_GEMINI` | 10 | Gemini traffic weight % |
| `FILE_GEN_CONCURRENCY` | 3 | Parallel file gen limit |

### Components Built

| Component | Description | Status |
|-----------|-------------|--------|
| LoadBalancerService | Weighted provider distribution | ✅ |
| Provider Timeouts | AbortController/Promise.race on all 3 providers | ✅ |
| Parallel Review+Tester | Promise.allSettled execution | ✅ |
| Dependency Layers | File generation partitioning | ✅ |
| Event-Driven Debate | EventEmitter + waitForCompletion | ✅ |
| Delay Removal | Cosmetic delays eliminated | ✅ |

### Success Criteria

- [x] LLM calls never hang indefinitely
- [x] Timeout triggers automatic provider fallback
- [x] Load balancer distributes across enabled providers
- [x] Review and tester run in parallel
- [x] Independent files generated in parallel
- [x] Debate uses event-driven completion
- [x] TypeScript compiles with 0 errors
- [x] E2E tests pass (16/17 — remaining failure fixed in Phase 7.9)

---

## Phase 7.9: Dynamic Load Balancing & Admin Provider Keys UI ✅ COMPLETE

**Goal**: Make load balancing dynamic (auto-redistribute when providers fail) and provide admin UI for API key management.

### What Was Built

| Component | Description | Status |
|-----------|-------------|--------|
| Dynamic Weight Redistribution | Health-score-based weight rebalancing when providers error | ✅ |
| Provider Health Scoring | `healthScore = max(0, 1 - consecutiveErrors * 0.33)` | ✅ |
| Effective Weights API | `GET /api/v1/admin/load-balancer/weights` | ✅ |
| Provider Keys Admin Page | `/admin/provider-keys` with cards, toggles, key management | ✅ |
| Load Distribution Visualization | Visual bars + table showing base vs effective weights | ✅ |
| Sidebar Navigation | "Provider Keys" in AI System section | ✅ |
| E2E Test Fix | Debate cleanup race condition resolved | ✅ |

### How Dynamic Redistribution Works

```
Provider goes down (3+ consecutive errors):
┌────────────────────────────────────────────────────────────┐
│ Before:  Anthropic=50%  OpenAI=40%  Gemini=10%             │
│                                                            │
│ Anthropic hits 3 errors → healthScore = 0                  │
│                                                            │
│ After:   Anthropic=0%   OpenAI=80%  Gemini=20%             │
│          (redistributed proportionally)                    │
│                                                            │
│ Anthropic recovers (0 errors) → healthScore = 1            │
│                                                            │
│ Restored: Anthropic=50%  OpenAI=40%  Gemini=10%            │
└────────────────────────────────────────────────────────────┘
```

### Files Modified/Created

| File | Change |
|------|--------|
| `load-balancer.service.ts` | `ProviderAvailability`, `computeEffectiveWeights()`, `getBaseWeights()`, `getEffectiveWeights()`, `isEnabled()` |
| `agent-executor.service.ts` | Builds availability from `getUsageStats()`, passes to `selectProvider()` |
| `admin.controller.ts` | Added `GET load-balancer/weights` endpoint |
| `admin.service.ts` | Added `getLoadBalancerWeights()`, injected LB + RateLimitManager |
| `debate.service.ts` | Fixed race condition in error handler |
| `admin-api.ts` (frontend) | `LoadBalancerWeights` types + `getLoadBalancerWeights()` |
| `Sidebar.tsx` | Added "Provider Keys" nav item |
| `app/admin/provider-keys/page.tsx` | NEW - Full admin page |

### Success Criteria

- [x] Weight automatically redistributes when provider has consecutive errors
- [x] Gradual recovery as errors clear (33% per step)
- [x] Admin endpoint exposes base + effective weights
- [x] Provider Keys page shows status, key source, toggle, set/remove
- [x] Load distribution visualization with real-time updates
- [x] AES-256-GCM encryption for stored keys (existing backend)
- [x] Auto-refresh every 30 seconds
- [x] TypeScript compiles with 0 errors
- [x] All 17/17 E2E tests pass

---

## Phase 8: Advanced Tooling 🎯 NEXT

**Goal**: Real-world tool integration.

### Tools to Integrate

| Tool | Purpose | Priority |
|------|---------|----------|
| Browser Automation | Web research | High |
| Docker | Container generation | High |
| One-Click Deploy | Vercel/Railway | Medium |
| Git Integration | Version control | Medium |
| CI/CD Generation | Pipeline files | Low |

---

## Phase 9: Billing & Usage Limits 📋 PLANNED

**Goal**: Monetization with account tiers and usage-based limits.

### Account Tiers

| Tier | Token Limit/Month | Projects | Features |
|------|-------------------|----------|----------|
| Free | 50,000 | 3 | Basic agents, standard models |
| Starter | 250,000 | 10 | All agents, priority queue |
| Pro | 1,000,000 | Unlimited | Premium models, advanced export |
| Enterprise | Custom | Unlimited | SSO, dedicated support, SLA |

### Features to Build

| Feature | Description | Priority |
|---------|-------------|----------|
| Usage Tracking | Real-time token consumption per org | High |
| Limit Enforcement | Soft/hard limits with warnings | High |
| Overage Handling | User prompt to continue with billing | High |
| Stripe Integration | Subscription + usage-based billing | High |
| Usage Dashboard | Visual breakdown by project/agent | Medium |
| Billing Portal | Invoice history, payment methods | Medium |
| Plan Upgrades | Self-service tier changes | Medium |
| Usage Alerts | Email/notification at thresholds | Low |

### Overage Flow

1. User reaches 80% of limit → Warning notification
2. User reaches 100% → Workflow pauses
3. System prompts: "Continue? Extra usage will be billed at $X/1K tokens"
4. User confirms → Workflow continues with overage tracking
5. End of month → Overage billed automatically

### Implementation Notes

- Token budget removed from project creation (set to max based on tier)
- Usage checked at workflow start and between phases
- Real-time usage updates via WebSocket
- Admin can override limits for specific orgs

---

## Phase 10: Enterprise & Scale 📋 PLANNED

**Goal**: Production-ready for enterprise customers.

### Features

| Feature | Description |
|---------|-------------|
| SSO/SAML | Enterprise auth (Okta, Azure AD) |
| Team Workspaces | Role-based collaboration |
| API Access | Programmatic workflow creation |
| Webhooks | Event notifications to external systems |
| Analytics | Usage dashboards, project insights |
| Rate Limiting | Production hardening |
| Audit Export | Compliance reporting |
| Custom Agents | Organization-specific agent configs |

---

## Success Metrics

### Phase 5 Targets

| Metric | Target |
|--------|--------|
| Review coverage | 100% of code projects |
| Agent references | Present in output |
| Validation pass rate | 80%+ |
| Preview success | 90%+ |

### Phase 6 Targets

| Metric | Target |
|--------|--------|
| PDF generation | Works for legal/research |
| Excel generation | Works for finance |
| Preview accuracy | Format-appropriate |

### Phase 7 Targets ✅

| Metric | Target | Status |
|--------|--------|--------|
| User satisfaction | 4.5/5 | ✅ Feedback system live |
| Preference accuracy | 85%+ | ✅ Preferences integrated |
| Improvement over time | Measurable | ✅ Learning extraction working |

### Phase 8 Targets

| Metric | Target |
|--------|--------|
| Docker generation | Works for Node.js projects |
| One-click deploy | Vercel/Railway integration |
| CI/CD generation | GitHub Actions templates |

### Phase 9 Targets (Billing)

| Metric | Target |
|--------|--------|
| Billing accuracy | 99.9% |
| Overage conversion | 30%+ users continue |
| Plan upgrade rate | 20%+ free → paid |
| Payment success | 98%+ |

### Phase 10 Targets (Enterprise)

| Metric | Target |
|--------|--------|
| Uptime | 99.9% |
| Security | SOC 2 Type II |
| SSO adoption | 80%+ enterprise |

---

## Risk Mitigations

| Risk | Severity | Mitigation |
|------|----------|------------|
| LLM costs | High | Token budgets per phase, load balancer distribution |
| Context limits | High | Checkpoint system |
| LLM hanging | High | AbortController timeouts (90s/120s), provider fallback |
| Provider overload | High | Dynamic load balancer with health-based redistribution, rate limit manager |
| No consensus | Medium | Max rounds, tiebreaker, event-driven debate |
| Hallucinations | Medium | Web search grounding, cross-provider verification |
| High expectations | Medium | Complexity estimates |
| Bad learnings | Medium | Feedback validation |
| Slow workflows | Medium | Parallel execution, delay removal, dependency layers |

---

## Technical Stack

| Layer | Technology |
|-------|------------|
| Backend | NestJS |
| Frontend | Next.js 14 |
| Database | PostgreSQL + Prisma |
| Queue | Redis + BullMQ |
| Storage | S3/MinIO |
| LLMs | Claude + OpenAI + Gemini (dynamic load balanced) |
| Search | Tavily / Serper |
| Preview | StackBlitz |
| Vector DB | pgvector |

---

*This roadmap evolves with implementation and user feedback. Last updated: 2026-01-23*
