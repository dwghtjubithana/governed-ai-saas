# PROJECT STATE

> **Last Updated**: 2026-01-23
> **Current Phase**: PHASE 7.9 COMPLETE — Dynamic Load Balancing & Admin Provider Keys UI
> **Next Phase**: PHASE 8 — Advanced Tooling
> **Status**: Phase 7.9 complete - Dynamic weight redistribution, provider health scoring, admin UI for API key management

---

## Product Vision

**Governed AI** is an **autonomous AI team orchestration platform** — not a turn-by-turn tool, but a system where users provide a high-level goal and AI teams take over completely.

### What This Is

Think of it as hiring a full team that works autonomously:
- **For software**: A complete development team (architect, frontend, backend, QA, security)
- **For legal**: A legal team (researcher, compliance expert, drafter, reviewer)
- **For research**: A research team (analyst, critic, synthesizer)
- **For content**: A creative team (writer, editor, fact-checker)

### Core Concept

```
User Input: "Build Uber"
     │
     ▼
┌─────────────────────────────────────────────────────────┐
│  System automatically:                                   │
│  1. Classifies project type and assembles team          │
│  2. Researches what Uber is (features, competitors)     │
│  3. Brainstorms with multiple AI personas (debate)      │
│  4. Creates detailed implementation plan                 │
│  5. Executes with specialized agents                     │
│  6. Delivers packaged result with instructions          │
└─────────────────────────────────────────────────────────┘
     │
     ▼
User receives: Complete project + documentation + setup guide
```

### Key Differentiators

| Traditional AI Tools | Governed AI |
|---------------------|-------------|
| User guides each step | System runs autonomously |
| Single AI perspective | Multiple AI personas debate & compromise |
| Context lost after long sessions | Persistent memory across entire project |
| Generic responses | Learns user preferences over time |
| One-shot execution | Phased approach with reflection |

---

## Current System State

### ✅ Completed Phases

| Phase | Name | Description | Status |
|-------|------|-------------|--------|
| 0-1 | Infrastructure | Auth, Projects, Turns, Storage, WebSocket | ✅ Complete |
| 2 | Autonomous Orchestration | 6-phase workflow engine with debate system | ✅ Complete |
| 3 | File Generation & Preview | ZIP download, StackBlitz live preview | ✅ Complete |
| 4 | UI Redesign | Modern dark theme, cohesive design system | ✅ Complete |
| 5 | Multi-Agent Execution | Specialized agents with review + cross-verification | ✅ Complete |
| 6 | Multi-Format Export | PDF, Excel, document generation with templates | ✅ Complete |
| 7 | Learning & Adaptation | Knowledge graph, preferences, feedback, reflection | ✅ Complete |
| 7.5 | Admin Panel | User/org management, feature flags, settings | ✅ Complete |
| 7.6 | Preview & Quality | StackBlitz preview fixes, agent output quality | ✅ Complete |
| 7.7 | Quality & Reliability | Quality gates, rate limits, hierarchical decomposition | ✅ Complete |
| 7.8 | Performance & Load Distribution | LLM timeouts, load balancer, parallel execution | ✅ Complete |
| 7.9 | Dynamic Load Balancing & Admin UI | Dynamic weight redistribution, provider keys admin page | ✅ Complete |

### ✅ Phase 7.9 Complete

**All Phase 7.9 dynamic load balancing and admin UI improvements completed:**
- ✅ Dynamic weight redistribution when providers go unavailable
- ✅ Health-score-based gradual recovery (33% per consecutive error)
- ✅ Admin UI page for provider key management (`/admin/provider-keys`)
- ✅ Load balancer weights API endpoint for real-time monitoring
- ✅ Fixed pre-existing E2E test failure (debate cleanup race condition)
- ✅ All 17/17 E2E tests now pass

**Recent fixes applied:**
- ✅ Secured workflow activity SSE stream with auth check
- ✅ Scoped attachment processing to selected attachment IDs
- ✅ Attachment processing handles storage-disabled environments gracefully
- ✅ Attachment deletion now returns not found when missing
- ✅ Provider env keys now override cached DB keys

### ✅ Phase 7.8 Complete

**All Phase 7.8 performance improvements completed:**
- ✅ LLM call timeouts on all providers (prevents indefinite hanging)
- ✅ Load balancer service for provider distribution
- ✅ Parallel review + tester execution
- ✅ Parallel file generation with dependency layers
- ✅ Event-driven debate completion (replaces 5s polling)
- ✅ Removed cosmetic delays (850ms+ per workflow cycle)

### ✅ Phase 7.7 Complete

**All Phase 7.7 reliability improvements completed:**
- ✅ Quality Gate Enforcement (blocking validation before delivery)
- ✅ Fixed false completion criteria
- ✅ Fixed empty artifact silent failure
- ✅ Execution phase fixes (retry logic, context management, validation)
- ✅ Tester agent improvements (blocking, cross-reference validation)
- ✅ Rate limit management (failover, backoff, provider switching)
- ✅ Complex project handling (hierarchical decomposition, task tracking)

### 🎯 Next Phase

| Phase | Name | Description | Status |
|-------|------|-------------|--------|
| 8 | Advanced Tooling | Docker, deployment, automation | 🎯 Next |

---

## Phase 4: UI Redesign ✅ COMPLETE

**Goal**: Modern, cohesive interface with old UI removed.

### 4A. Design System ✅

1. **Color Palette** ✅
   - Dark theme with CSS custom properties
   - Primary: Blue (#3B82F6), Secondary: Purple (#8B5CF6), Tertiary: Cyan (#06B6D4)
   - Success: Green, Warning: Amber, Error: Red
   - Background layers: Primary, Secondary, Tertiary with subtle gradients

2. **Component Library** ✅
   - `Button` - Primary, secondary, ghost, danger variants with shimmer effect
   - `Card` - Hover states, padding options, glass morphism
   - `Badge` - Status indicators with colored dots
   - `Modal` - Standard and confirmation dialogs
   - `Input`, `Textarea`, `Select` - Form controls
   - `Skeleton` - Loading placeholders
   - `AppLayout` - Consistent page structure with sidebar

3. **Typography & Effects** ✅
   - Inter font family
   - Gradient text effects
   - Stagger animations for lists
   - Subtle hover transitions

### 4B. Page Redesigns ✅

1. **Landing Page** (`/`) ✅
   - Hero section with gradient text
   - Agent avatar visualization (Classifier, Researcher, Architect, Developer, Reviewer)
   - 6-phase workflow diagram
   - Features grid with icons
   - Call-to-action sections

2. **Dashboard** (`/dashboard`) ✅
   - Quick stats cards (Organizations, Projects, Active Workflows, Completed)
   - Recent projects grid with hover effects
   - Delete project functionality with confirmation modal
   - Organizations list
   - WebSocket status indicator

3. **New Project** (`/new`) ✅
   - Large intent textarea
   - Project name input
   - Organization selector
   - Advanced options (collapsed by default)
   - Launch button with shimmer effect

4. **Workflow Progress** (`/workflows/[id]`) ✅
   - Interactive phase timeline with animations
   - Stats cards (Progress, Time Elapsed, Tokens Used)
   - Live agent activity feed
   - Pause/Resume/Cancel controls
   - WebSocket real-time updates

5. **Delivery Page** (`/workflows/[id]/delivery`) ✅
   - Tabbed interface (Summary, Files, Live Preview, All Phases)
   - File explorer with icons
   - StackBlitz integration
   - ZIP download
   - Phase timeline visualization

### 4C. Infrastructure Improvements ✅

1. **Project Deletion** ✅
   - Cascade delete for all related records
   - Handles: Workflows, Debates, AgentMessages, Checkpoints
   - Handles: Turns, RoutingDecisions, GroundingValidations
   - Handles: Artifacts, ArtifactVersions, UsageRecords
   - Handles: Proposals, Approvals, AuditEvents
   - Transaction-based for data integrity

2. **Removed Deprecated UI** ✅
   - Deleted `/projects/[id]` old project detail page
   - Deleted `/turns/[id]` turn-by-turn view
   - Consolidated to autonomous workflow UI only

---

## Phase 2: Autonomous Orchestration ✅ COMPLETE

**Goal**: System runs projects autonomously from a single user input.

### Components Built

1. **Project Classifier Service** ✅
   - LLM-based intent analysis
   - Team type classification (software_development, legal, research, creative, hybrid)
   - Complexity and scope estimation
   - Team configuration builder

2. **Orchestrator Engine** ✅
   - Phase state machine: Classification → Research → Brainstorm → Plan → Execute → Deliver
   - Automatic phase transitions with real LLM calls
   - Checkpoint/resume capability
   - Error recovery with retry logic
   - Token budget management

3. **Agent Teams** ✅
   - Research Team: Web search with Tavily/Serper/mock fallback
   - Brainstorm Team: Visionary, Realist, Risk Analyst, Innovator, Pragmatist
   - Development Team: Architect, Frontend, Backend, DevOps, Security, QA
   - Legal Team: Researcher, Compliance, Drafter, Reviewer
   - Creative Team: Writer, Editor, Fact-Checker, Designer

4. **Debate System** ✅
   - Multi-agent conversation protocol with rounds
   - Consensus detection (80% agreement threshold)
   - Tiebreaker logic for deadlocks
   - AgentMessage persistence

5. **Context Management** ✅
   - Checkpoint model with phase summaries
   - Resume prompts for context recovery
   - Full state persistence in database

---

## Phase 3: File Generation & Preview ✅ COMPLETE

**Goal**: Generate real downloadable files and provide live code preview.

### Components Built

1. **Code Block Parser** ✅
   - Multiple regex patterns for file extraction
   - Auto-generates package.json from imports

2. **File Generator Service** ✅
   - `parseCodeBlocks()`, `generateReadme()`, `createZipStream()`
   - Streaming ZIP archive generation

3. **StackBlitz Integration** ✅
   - Live coding environment in browser
   - Auto-detects project template

4. **Delivery UI** ✅
   - Split view layout
   - File explorer with icons
   - Download and copy functionality

---

## Phase 5: Multi-Agent Execution Teams ✅ COMPLETE

**Goal**: Specialized roles collaborate within each phase, with code review and testing.

### ✅ Completed

1. **Execution Phase Multi-Agent** ✅
   - Dynamic pipeline based on project type and plan analysis
   - Context passing between agents ("Building on Frontend Agent's work...")
   - Review loop with Reviewer agent
   - Tester agent for validation

2. **Dynamic Agent Selection** ✅

   Agents are now selected dynamically based on:
   - **Project Type**: Software, Legal, Research, Creative, Hybrid
   - **Plan Analysis**: Capability detection from planning phase output
   - **Team Configuration**: Each team type has specialized agents
   - **Capability Matching**: Pattern-based detection of required skills

   How it works:
   ```
   Plan Content Analysis → Detect Required Capabilities → Match to Agents → Build Steps
        │                         │                           │              │
        "Add API endpoints"   ["api_design",             Backend Agent    Execute
        "React components"     "database_design"]        in logical order
   ```

3. **Review Loop** ✅
   - Reviewer agent analyzes generated code
   - Issues reported with severity levels (low/medium/high)
   - Implementer agent applies fixes when needed
   - Iteration until quality threshold met

4. **Tester Agent** ✅
   - Validates deliverables after review
   - Returns pass/fail/needs_attention status
   - Provides validation summary

### ✅ Additional Completions (2026-01-08)

5. **Cross-Provider Verification System** ✅
   - New `CrossVerificationService` for hallucination detection
   - Both Claude and GPT independently assess outputs
   - Grounding context from research phase used for verification
   - Real-time notifications when discrepancies found
   - Provider fallback on failure

6. **Model Upgrades for Quality** ✅
   - Upgraded from `gpt-4o-mini` to `gpt-4o` for code generation
   - Implementer now uses Claude (best code quality: 72.7% SWE-bench)
   - Strategic provider distribution for mutual verification

7. **Agent-Provider Distribution** ✅
   | Agent | Provider | Model | Purpose |
   |-------|----------|-------|---------|
   | Designer | Anthropic | claude-sonnet-4 | UX/Design (creative) |
   | Frontend | OpenAI | gpt-4o | UI code generation |
   | Backend | OpenAI | gpt-4o | API code generation |
   | Explorer | Anthropic | claude-sonnet-4 | Research (nuanced) |
   | Implementer | Anthropic | claude-sonnet-4 | Code delivery (best quality) |
   | Critic | OpenAI | gpt-4o | Cross-verifies Claude's work |
   | Skeptic | Anthropic | claude-sonnet-4 | Challenges assumptions |
   | Reviewer | Anthropic | claude-sonnet-4 | Thorough code review |
   | Tester | OpenAI | gpt-4o | Cross-verifies Claude's implementation |

### Success Criteria
- [x] Dynamic agent selection based on plan analysis
- [x] Code projects pass through reviewer before delivery
- [x] Agents receive context from previous agents
- [x] Tester agent validates generated code
- [x] Cross-provider verification for hallucination detection
- [x] Model upgrades for quality (gpt-4o, claude-sonnet-4)
- [ ] Reduced sandbox/preview failures (needs testing)

---

## Phase 6: Multi-Format Export ✅ COMPLETE

**Goal**: Support non-programming deliverables with document export.

### Components Built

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
   - Content aggregation from workflow phases

3. **Delivery UI Export Button** ✅
   - Dropdown with PDF, DOCX, XLSX options
   - Format-specific icons and descriptions
   - Recommended format indicator
   - Loading states during generation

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

---

## Phase 7: Learning & Adaptation ✅ COMPLETE

**Goal**: System improves over time and adapts to users.

### Components Built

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

### Files Created

| File | Description |
|------|-------------|
| `apps/api/src/modules/preferences/*` | Preferences module (service, controller, DTOs) |
| `apps/api/src/modules/feedback/*` | Feedback module (service, controller, DTOs) |
| `apps/api/src/modules/knowledge/*` | Knowledge graph (service, embedding service) |
| `apps/api/src/modules/reflection/*` | Reflection module (service) |
| `apps/web/src/app/settings/page.tsx` | Settings page UI |
| `apps/web/src/components/feedback/*` | FeedbackModal, RatingStars components |

---

## Phase 7.6: Preview & Quality ✅ COMPLETE

**Goal**: Reliable code preview and production-ready agent output.

### What Was Fixed

1. **Agent Output Truncation** ✅
   - Problem: 4096 token limit caused JavaScript classes to be cut off mid-definition
   - Solution: `getMaxTokensForModel()` helper returns model-specific limits
   - Claude Sonnet 4: 16,000 tokens
   - GPT-4o: 16,384 tokens
   - Default: 8,192 tokens

2. **StackBlitz Preview Not Working** ✅
   - Problem: MIME type errors ("text/html is not a supported stylesheet MIME type")
   - Root cause: StackBlitz HTML template returns 404 as HTML for external CSS/JS
   - Solution: Inline CSS and JavaScript directly into HTML file
   - HTML projects now show preview immediately without user action

3. **Complex Project Preview** ✅
   - Problem: React/Vue/Node projects sat at blank screen
   - Solution: Auto-detect `package.json` scripts and run `npm run dev` automatically
   - Template detection chooses `create-react-app`, `vue`, `node` appropriately

4. **Code Block Parsing** ✅
   - Problem: Agent output format `\`\`\`html:index.html` wasn't being parsed
   - Solution: Added colon pattern at top of parseCodeBlocks()
   - Fixed regex state bug (global flag lastIndex issue)

5. **Production-Ready Agent Prompts** ✅
   - Designer, Frontend, Backend, Implementer prompts emphasize COMPLETE output
   - Agents instructed to avoid over-engineering
   - Output format specified for reliable file extraction
   - Reviewer/Tester enforce quality gates

### Files Modified

| File | Description |
|------|-------------|
| `apps/api/src/modules/agents/agent-executor.service.ts` | `getMaxTokensForModel()` helper |
| `apps/api/src/modules/agents/agent-registry.service.ts` | Production-ready prompts |
| `apps/api/src/modules/file-generator/file-generator.service.ts` | Colon pattern parsing |
| `apps/api/src/modules/file-generator/file-generator.controller.ts` | CSS/JS inlining |
| `apps/web/src/components/StackBlitzPreview.tsx` | View modes, auto-start |

---

## Phase 7.5: Admin Panel ✅ COMPLETE

**Goal**: Complete admin dashboard for platform management.

### Components Built

1. **Admin Module (Backend)** ✅
   - `AdminService` - Core admin operations
   - `AdminController` - Admin API endpoints
   - Role-based guards (admin, super_admin)
   - User listing with search/pagination
   - User detail with activity history
   - Role management (promote/demote)
   - Account enable/disable
   - User impersonation sessions

2. **Organization Admin** ✅
   - Organization listing with search
   - Organization details (members, projects, events)
   - Suspend/ban/reactivate actions
   - Reason tracking for moderation

3. **System Settings** ✅
   - Global settings management
   - Maintenance mode toggle
   - Configuration storage

4. **Feature Flags** ✅
   - Create/update/delete flags
   - Enable/disable globally
   - Organization-specific overrides
   - Rollout percentage support

5. **AI Agent Management** ✅
   - View agent configurations
   - Confidence threshold adjustments

6. **Frontend Admin Pages** ✅
   - `/admin` - Dashboard with stats
   - `/admin/users` - User management
   - `/admin/organizations` - Organization admin
   - `/admin/settings` - System settings
   - `/admin/feature-flags` - Feature flag management
   - `/admin/agents` - AI agent configuration

7. **User-Facing Organizations** ✅
   - Organizations in sidebar navigation
   - `/organizations` - List user's organizations
   - `/organizations/[id]` - Organization detail page
   - Create new organization modal
   - Edit organization name
   - Add/remove organization members
   - Delete organization (owner only)

### API Endpoints Added

```
# Admin Users
GET    /api/v1/admin/users
GET    /api/v1/admin/users/:id
PATCH  /api/v1/admin/users/:id/role
POST   /api/v1/admin/users/:id/toggle-status

# Admin Impersonation
POST   /api/v1/admin/impersonation/start
POST   /api/v1/admin/impersonation/:id/end
GET    /api/v1/admin/impersonation/sessions

# Admin Organizations
GET    /api/v1/admin/organizations/:id
POST   /api/v1/admin/organizations/:id/suspend
POST   /api/v1/admin/organizations/:id/ban
POST   /api/v1/admin/organizations/:id/reactivate

# Admin Settings
GET    /api/v1/admin/settings
PATCH  /api/v1/admin/settings
POST   /api/v1/admin/maintenance/enable
POST   /api/v1/admin/maintenance/disable

# Admin Feature Flags
GET    /api/v1/admin/feature-flags
POST   /api/v1/admin/feature-flags
PATCH  /api/v1/admin/feature-flags/:id
DELETE /api/v1/admin/feature-flags/:id

# User Organizations
GET    /api/v1/organizations/:id/members
```

### Files Created

| File | Description |
|------|-------------|
| `apps/api/src/modules/admin/*` | Admin module (service, controller) |
| `apps/web/src/app/admin/page.tsx` | Admin dashboard |
| `apps/web/src/app/admin/users/page.tsx` | User management |
| `apps/web/src/app/admin/organizations/page.tsx` | Organization admin |
| `apps/web/src/app/admin/settings/page.tsx` | System settings |
| `apps/web/src/app/admin/feature-flags/page.tsx` | Feature flags |
| `apps/web/src/app/admin/agents/page.tsx` | AI agent config |
| `apps/web/src/app/organizations/page.tsx` | User organizations list |
| `apps/web/src/app/organizations/[id]/page.tsx` | Organization detail |
| `apps/web/src/lib/admin-api.ts` | Admin API client |

---

## Phase 7.7: Quality & Reliability ✅ COMPLETE

**Goal**: Ensure workflows produce complete, working deliverables every time.

### Problem Statement

The system was marking projects as "completed" even when:
- Code files were empty or truncated
- Syntax errors existed in generated code
- TODO placeholders remained in output
- Tester identified issues but delivery proceeded anyway
- Rate limits caused crashes instead of graceful handling

### ✅ Completed

1. **Quality Gate Service** ✅
   - New `QualityGateService` with BLOCKING validation
   - Gate 1: File Generation (all planned files exist, none empty)
   - Gate 2: Syntax Validation (HTML/CSS/JS/JSON parse without errors)
   - Gate 3: Completeness Check (no TODOs, placeholders, incomplete code)
   - Emits `workflow:quality_gates` event with detailed results

2. **Fixed False Completion** ✅
   - Changed success criteria from `filesGenerated > 0`
   - To `qualityValidation.canProceedToDelivery && filesGenerated > 0`
   - Execution phase now fails if quality gates don't pass

3. **Fixed Empty Artifact Issue** ✅
   - Changed silent `return` to throwing error
   - Empty deliveries are now blocked with clear error message

4. **New Workflow State** ✅
   - Added `quality_blocked` to WorkflowPhase enum
   - Allows proper tracking of blocked workflows

5. **Execution Phase Improvements** ✅
   - [x] Retry logic for truncated outputs (up to 3 retries with token increase)
   - [x] Better context management (smart context prioritization, MAX 8K chars)
   - [x] Progressive file generation with validation (validates each file as generated)
   - [x] Output validation before accepting (truncation detection, syntax check)
   - [x] File content summarization for large files

6. **Delivery Phase Improvements** ✅
   - [x] Pre-delivery validation using QualityGateService
   - [x] Block delivery if validation fails (returns detailed errors)
   - [x] Emit `workflow:delivery_validation` and `workflow:delivery_blocked` events
   - [x] Clear error reporting with `workflow:delivery_error` event
   - [x] `isRecoverableDeliveryError()` helper to identify transient vs fatal errors

7. **Workflow State Management** ✅
   - [x] `quality_blocked` state in WorkflowPhase enum
   - [x] Resume workflow from `quality_blocked` state
   - [x] `handlePhaseFailure` transitions to `quality_blocked` on quality gate failure
   - [x] `workflow:quality_blocked` and `workflow:quality_retry` WebSocket events
   - [x] Frontend UI for quality_blocked state with retry button
   - [x] Quality Blocked Modal with error details
   - [x] StatusBadge "blocked" status variant

8. **Rate Limit Management** ✅
   - [x] `RateLimitManagerService` with sliding window tracking
   - [x] Token and request usage per provider (TPM/RPM limits)
   - [x] Automatic failover to alternate provider on rate limits
   - [x] Exponential backoff retry logic
   - [x] Rate limit error detection (429, quota exceeded)
   - [x] Provider state management (available/unavailable)
   - [x] Environment variable overrides for limits
   - [x] Admin endpoints for rate limit stats and reset
   - [x] Model mapping between Claude and OpenAI

9. **Complex Project Handling** ✅
   - [x] Hierarchical decomposition for large projects
   - [x] `WorkflowTask` Prisma model with parent-child hierarchy
   - [x] `HierarchicalDecompositionService` for plan decomposition
   - [x] Task status tracking (pending, blocked, in_progress, completed, failed, retry_queued)
   - [x] Dependency management between tasks
   - [x] Automatic decomposition for high/very_high complexity projects
   - [x] Task progress API endpoints
   - [x] WebSocket events for task hierarchy updates

10. **Workflow Status Separation (Post 7.7)** ✅
    - [x] Added `WorkflowStatus` to separate phase vs state (running/paused/queued/failed/complete)
    - [x] API and UI now read `workflow.status` for terminal/paused states
    - [x] Resume normalizes non-phase `currentPhase` from history when needed

11. **Queue + Clarification Hardening (Post 7.7)** ✅
    - [x] Queued workflows auto-start when capacity frees
    - [x] Clarification responses accept/validate `clarificationId`

### Files Created/Modified

| File | Description |
|------|-------------|
| `apps/api/src/modules/orchestrator/quality-gate.service.ts` | NEW - Quality gate validation |
| `apps/api/src/modules/orchestrator/orchestrator.service.ts` | Quality gate integration, task progress methods |
| `apps/api/src/modules/orchestrator/orchestrator.module.ts` | Added QualityGateService, HierarchicalDecompositionService |
| `apps/api/src/modules/orchestrator/orchestrator.controller.ts` | Task progress endpoints |
| `apps/api/src/modules/orchestrator/hierarchical-decomposition.service.ts` | NEW - Task hierarchy management |
| `apps/api/prisma/schema.prisma` | Added `quality_blocked` state, `WorkflowTask` model |
| `apps/api/src/modules/orchestrator/chunked-execution.service.ts` | Retry logic, context management, validation |
| `apps/api/src/modules/agents/rate-limit-manager.service.ts` | NEW - Rate limit management |
| `apps/api/src/modules/agents/agent-executor.service.ts` | Retry with failover logic |
| `apps/api/src/modules/agents/agents.controller.ts` | Admin rate limit endpoints |
| `apps/api/src/modules/agents/agents.module.ts` | Added RateLimitManagerService |
| `apps/web/src/app/workflows/[id]/page.tsx` | Quality blocked UI |
| `apps/web/src/components/ui/Badge.tsx` | Added blocked status |

### Quality Gate Details

**Gate 1: File Generation**
- All planned files exist (compared against execution plan)
- No empty files (content.trim().length > 0)
- Minimum viable content size (50+ chars for code files)

**Gate 2: Syntax Validation**
- JSON: `JSON.parse()` succeeds
- HTML: Balanced tags, proper structure
- CSS: Balanced braces, valid syntax
- JavaScript: Balanced brackets, complete statements

**Gate 3: Completeness**
- No `TODO`, `FIXME`, `XXX` markers
- No "add code here", "implement this" placeholders
- No lorem ipsum or example.com placeholders
- No empty/stub functions

### Success Criteria

- [x] Quality gates block incomplete deliveries
- [x] Empty artifacts throw errors instead of silent failure
- [x] Success criteria based on quality validation
- [x] Tester failures block delivery (quality_blocked state)
- [x] Resume from quality_blocked state retries execution
- [x] Frontend shows quality issues with retry option
- [x] Rate limits handled gracefully (auto-failover, backoff)
- [x] Complex projects decomposed automatically

---

## Phase 7.8: Performance & Load Distribution ✅ COMPLETE

**Goal**: Prevent LLM call hanging, distribute load across providers, eliminate unnecessary delays.

### Problem Statement

Critical issues identified:
- LLM API calls had NO timeout — a single unresponsive call blocked the entire workflow indefinitely
- 85-90% of traffic routed to Anthropic (other providers barely used despite being available)
- Review + Tester ran sequentially (15-45s wasted per workflow)
- File generation was purely sequential (even independent files)
- Debate completion used 5s polling loop (up to 60 attempts = 5 min max)
- 850ms+ of cosmetic delays added per workflow cycle for "UX" with no real benefit

### ✅ Completed

1. **LLM Call Timeouts (Tier 1)** ✅
   - AbortController + signal on Anthropic and OpenAI SDKs
   - Promise.race timeout on Gemini SDK (signal support inconsistent)
   - Phase-based timeout selection: 90s default, 120s for code generation
   - Timeout errors trigger provider fallback (same as rate limit errors)
   - Configurable via `LLM_DEFAULT_TIMEOUT_MS` and `LLM_CODEGEN_TIMEOUT_MS`

2. **Load Balancer Service (Tier 2)** ✅
   - Weighted round-robin distribution: 50% Anthropic, 40% OpenAI, 10% Gemini
   - Utilization-based routing (under-used providers get more traffic)
   - Per-minute request tracking per provider
   - Configurable weights via env vars (`LB_WEIGHT_ANTHROPIC`, `LB_WEIGHT_OPENAI`, `LB_WEIGHT_GEMINI`)
   - Feature-flagged via `LLM_LOAD_BALANCE_ENABLED`

3. **Parallel Review + Tester (Tier 3)** ✅
   - Review loop and tester step now run via `Promise.allSettled()`
   - Uses different providers (Reviewer=Anthropic, Tester=OpenAI) — no rate limit contention
   - Graceful fallback on individual failure (other still completes)
   - Estimated savings: 15-45s per workflow

4. **Parallel File Generation (Tier 4)** ✅
   - Files partitioned into dependency layers (independent files run in parallel)
   - Bounded concurrency limit (default 3, configurable via `FILE_GEN_CONCURRENCY`)
   - Circular dependency detection with fallback to sequential
   - Removed unconditional 500ms cooldown between requests
   - Estimated savings: 30-120s for multi-file projects

5. **Event-Driven Debate (Tier 5)** ✅
   - Added Node.js `EventEmitter` to DebateService
   - `waitForCompletion()` method blocks until debate finishes (no polling)
   - Events emitted on both success (`finalizeDebate`) and failure paths
   - Configurable timeout via `DEBATE_TIMEOUT_MS` (default 5 min)
   - Eliminates up to 5s latency per poll iteration

6. **Removed Cosmetic Delays (Tier 6)** ✅
   - Removed 4 unnecessary UX delays: 200ms + 200ms + 200ms + 150ms = 750ms
   - Reduced WebSocket join delay from 300ms to 50ms
   - Kept 2s retry backoff (legitimate error recovery delay)
   - Total savings: ~850ms per workflow cycle

### Environment Variables Added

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

### Files Created/Modified

| File | Description |
|------|-------------|
| `apps/api/src/modules/agents/load-balancer.service.ts` | NEW - Weighted round-robin load balancer |
| `apps/api/src/modules/agents/providers/llm-provider.interface.ts` | Added `timeoutMs` to `LlmGenerateInput` |
| `apps/api/src/modules/agents/providers/anthropic.provider.ts` | AbortController timeout |
| `apps/api/src/modules/agents/providers/openai.provider.ts` | AbortController timeout |
| `apps/api/src/modules/agents/providers/gemini.provider.ts` | Promise.race timeout |
| `apps/api/src/modules/agents/agent-executor.service.ts` | Phase-based timeout, load balancer integration, `isTimeoutError()` |
| `apps/api/src/modules/agents/agents.module.ts` | Registered LoadBalancerService |
| `apps/api/src/modules/orchestrator/orchestrator.service.ts` | Parallel review+tester, event-driven debate, removed delays |
| `apps/api/src/modules/orchestrator/chunked-execution.service.ts` | Parallel file gen with dependency layers |
| `apps/api/src/modules/debate/debate.service.ts` | EventEmitter + `waitForCompletion()` |

### Success Criteria

- [x] LLM calls timeout after configurable duration (never hang indefinitely)
- [x] Timeout triggers automatic provider fallback
- [x] Load balancer distributes traffic across all enabled providers
- [x] Review and tester run in parallel (different providers, no contention)
- [x] Independent files generated in parallel within each batch
- [x] Debate uses event-driven completion (no polling)
- [x] Cosmetic delays removed (850ms+ saved per cycle)
- [x] TypeScript compiles with 0 errors
- [x] E2E tests pass (16/17, 1 pre-existing DB cleanup issue — fixed in Phase 7.9)

---

## Phase 7.9: Dynamic Load Balancing & Admin Provider Keys UI ✅ COMPLETE

**Goal**: Make load balancing dynamic (auto-redistribute when providers go down), provide admin UI for API key management.

### Problem Statement

- Load balancer used static weights — when a provider hit rate limits or errors, its weight share was wasted
- No admin UI page for managing LLM provider API keys (backend existed but no frontend)
- Pre-existing E2E test failure from debate cleanup race condition

### ✅ Completed

1. **Dynamic Weight Redistribution** ✅
   - `ProviderAvailability` interface with `healthScore` (0-1 scale)
   - `computeEffectiveWeights()` redistributes lost weight proportionally to healthy providers
   - Health score calculation: `max(0, 1 - consecutiveErrors * 0.33)`
   - 1 error → 67% health, 2 errors → 34%, 3+ errors → 0% (fully redistributed)
   - When all providers are unhealthy, falls back to equal weight distribution
   - Example: Anthropic down (50%) → OpenAI ~80%, Gemini ~20%
   - Automatic recovery as errors clear

2. **Load Balancer Weights API** ✅
   - `GET /api/v1/admin/load-balancer/weights` endpoint (admin only)
   - Returns: base weights, effective weights, availability, usage stats
   - Injected `LoadBalancerService` + `RateLimitManagerService` into AdminService

3. **Admin Provider Keys UI Page** ✅
   - New page: `/admin/provider-keys`
   - 3 provider cards: status badge, key source, toggle, set/remove key
   - Set Key modal with AES-256-GCM encryption notice
   - Load Distribution card: table + visual bar showing effective distribution
   - Auto-refresh every 30 seconds
   - Super admin only actions (set key, toggle, remove)

4. **Sidebar Navigation** ✅
   - Added "Provider Keys" nav item in "AI System" section (after Agents)
   - Key icon SVG

5. **Frontend API Functions** ✅
   - `LoadBalancerWeights` interface with full type definitions
   - `getLoadBalancerWeights()` function in `admin-api.ts`

6. **E2E Test Fix** ✅
   - Fixed debate service `executeDebate()` error handler
   - Wrapped `debate.update()` in try-catch for deleted record race condition
   - All 17/17 tests now pass

### Files Created/Modified

| File | Description |
|------|-------------|
| `apps/api/src/modules/agents/load-balancer.service.ts` | Added `ProviderAvailability`, `computeEffectiveWeights()`, `getBaseWeights()`, `getEffectiveWeights()`, `isEnabled()` |
| `apps/api/src/modules/agents/agent-executor.service.ts` | Builds availability from `rateLimitManager.getUsageStats()`, passes to `selectProvider()` |
| `apps/api/src/modules/admin/admin.controller.ts` | Added `GET /api/v1/admin/load-balancer/weights` endpoint |
| `apps/api/src/modules/admin/admin.service.ts` | Added `getLoadBalancerWeights()`, injected LoadBalancerService + RateLimitManagerService |
| `apps/api/src/modules/debate/debate.service.ts` | Fixed race condition in error handler (try-catch for deleted debate) |
| `apps/web/src/lib/admin-api.ts` | Added `LoadBalancerWeights` types + `getLoadBalancerWeights()` |
| `apps/web/src/components/Sidebar.tsx` | Added "Provider Keys" nav item in AI System section |
| `apps/web/src/app/admin/provider-keys/page.tsx` | NEW - Full admin page for provider key management + load distribution |

### Success Criteria

- [x] Load redistributes dynamically when a provider has errors
- [x] Health score gradually degrades (33% per error) and recovers
- [x] Admin endpoint returns base + effective weights + availability
- [x] Provider Keys page shows all 3 providers with status
- [x] Set Key modal encrypts and stores keys via existing backend
- [x] Toggle/remove actions work correctly (super_admin only)
- [x] Load distribution visualization updates in real-time
- [x] Auto-refresh every 30 seconds
- [x] TypeScript compiles with 0 errors (both frontend and backend)
- [x] All 17/17 E2E tests pass (fixed pre-existing failure)

---

## Future Phases

### Phase 8: Advanced Tooling 🎯 NEXT
- Docker generation for Node.js projects
- One-click deployment (Vercel/Railway)
- Git integration
- CI/CD pipeline generation

### Phase 9: Enterprise & Scale
- Billing integration
- SSO/SAML
- Team collaboration
- API access

---

## Technical Stack

| Layer | Technology |
|-------|------------|
| Backend | NestJS (Node.js) |
| Frontend | Next.js 14 |
| Database | PostgreSQL + Prisma |
| Queue | Redis + BullMQ |
| Storage | S3/MinIO |
| LLMs | Anthropic Claude + OpenAI |
| Web Search | Tavily / Serper (mock fallback) |
| Live Preview | StackBlitz WebContainer |

---

## API Endpoints

### Orchestrator
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/orchestrator/start` | Start autonomous workflow |
| POST | `/api/v1/orchestrator/:id/resume` | Resume paused workflow |
| POST | `/api/v1/orchestrator/:id/pause` | Pause running workflow |
| POST | `/api/v1/orchestrator/:id/cancel` | Cancel workflow |
| GET | `/api/v1/orchestrator/:id/status` | Get workflow status |
| GET | `/api/v1/orchestrator/:id/progress` | Get detailed progress |

### File Generation
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v1/workflows/:id/files` | List extracted files |
| GET | `/api/v1/workflows/:id/files/:path` | Download single file |
| GET | `/api/v1/workflows/:id/download` | Download project ZIP |
| GET | `/api/v1/workflows/:id/preview-data` | Get StackBlitz data |

### Projects
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v1/projects` | List user's projects |
| POST | `/api/v1/projects` | Create new project |
| GET | `/api/v1/projects/:id` | Get project details |
| PATCH | `/api/v1/projects/:id` | Update project |
| DELETE | `/api/v1/projects/:id` | Delete project (cascade) |

---

## UI Pages

| Page | Path | Description |
|------|------|-------------|
| Landing | `/` | Marketing page with features |
| Login | `/login` | Authentication |
| Register | `/register` | New account |
| Dashboard | `/dashboard` | Overview with stats |
| New Project | `/new` | Start autonomous workflow |
| Workflow Progress | `/workflows/[id]` | Live progress view |
| Delivery | `/workflows/[id]/delivery` | Final outputs with feedback |
| Settings | `/settings` | User preferences (Phase 7) |
| Organizations | `/organizations` | User's organizations list |
| Organization Detail | `/organizations/[id]` | Manage single organization |
| Admin Dashboard | `/admin` | Admin overview (admin only) |
| Admin Users | `/admin/users` | User management (admin only) |
| Admin Organizations | `/admin/organizations` | Org management (admin only) |
| Admin Settings | `/admin/settings` | System settings (admin only) |
| Admin Feature Flags | `/admin/feature-flags` | Feature flags (admin only) |
| Admin Agents | `/admin/agents` | AI agent config (admin only) |

---

## Files Modified in Phase 4

### UI Components
| File | Description |
|------|-------------|
| `apps/web/src/components/ui/Button.tsx` | Button variants with shimmer |
| `apps/web/src/components/ui/Card.tsx` | Card with hover effects |
| `apps/web/src/components/ui/Badge.tsx` | Status badges |
| `apps/web/src/components/ui/Modal.tsx` | Modal and ConfirmModal |
| `apps/web/src/components/ui/Input.tsx` | Form controls |
| `apps/web/src/components/ui/Skeleton.tsx` | Loading placeholders |
| `apps/web/src/components/AppLayout.tsx` | Page layout wrapper |

### Pages Redesigned
| File | Description |
|------|-------------|
| `apps/web/src/app/page.tsx` | Landing page |
| `apps/web/src/app/dashboard/page.tsx` | Dashboard with delete |
| `apps/web/src/app/new/page.tsx` | New project form |
| `apps/web/src/app/workflows/[id]/page.tsx` | Progress view |
| `apps/web/src/app/workflows/[id]/delivery/page.tsx` | Delivery page |

### Styles
| File | Description |
|------|-------------|
| `apps/web/src/app/globals.css` | CSS variables, animations |

### Backend Changes
| File | Description |
|------|-------------|
| `apps/api/src/modules/projects/projects.service.ts` | Cascade delete |

### Deleted Files
| File | Reason |
|------|--------|
| `apps/web/src/app/projects/[id]/page.tsx` | Deprecated |
| `apps/web/src/app/turns/[id]/page.tsx` | Deprecated |

---

## Quick Start

```bash
# Clone and install
git clone <repo>
cd governed-ai-saas
npm install

# Set up environment
cp .env.example .env
# Edit .env with your API keys

# Start databases
docker compose up -d

# Run migrations
npm run db:migrate

# Start development
npm run dev        # Both API and Web
npm run dev:api    # API only (port 3002)
npm run dev:web    # Web only (port 3000)
```

---

*This is the source of truth for project state. Phase 7.9 (Dynamic Load Balancing & Admin Provider Keys UI) complete 2026-01-23.*
