# CHANGELOG

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [Unreleased]

### Fixed (StackBlitz Preview & Agent Output - 2026-01-09)
- **Agent Output Truncation Fix**:
  - Removed arbitrary 4096 token limit that caused incomplete code generation
  - Added `getMaxTokensForModel()` helper for model-specific output limits
  - Claude Sonnet 4: 16,000 tokens, GPT-4o: 16,384 tokens
  - Agents can now generate complete code without truncation
- **StackBlitz Preview Improvements**:
  - HTML/CSS/JS projects now show preview immediately without user action
  - CSS and JavaScript files are inlined into HTML for reliable preview
  - MIME type errors fixed (StackBlitz HTML template doesn't serve external files)
  - Node-based projects auto-run `npm run dev` or appropriate start script
  - Template detection prioritizes simple HTML for static sites
- **Code Block Parsing**:
  - Added colon pattern for parsing `\`\`\`html:index.html` format from agents
  - Fixed regex state bug (lastIndex issue with global flag)
  - Special characters in filenames now properly escaped for regex
- **Production-Ready Agent Prompts**:
  - Designer, Frontend, Backend, Implementer agents updated with strict quality standards
  - Agents instructed to avoid over-engineering (no React for simple landing pages)
  - Output format specified: `\`\`\`language:filepath` for reliable file extraction
  - Reviewer and Tester agents enforce production-ready quality gates

### Added (Phase 6 Complete: Document Templates & Preview - 2026-01-08)
- **Document Template System**:
  - 6 document templates: Standard, Legal, Finance, Research, Creative, Technical
  - Template-specific sections with required/optional markers
  - Auto-template selection based on project type
  - Template-aware document generation (PDF, DOCX, Excel)
  - Styled documents with headers, footers, table of contents
  - Watermark support for draft legal documents
- **Document Preview System**:
  - `DocumentPreview` component with PDF viewer (react-pdf)
  - Excel viewer using xlsx library with sheet tab navigation
  - Full-screen preview modal with zoom controls
  - Pagination for multi-page PDFs
  - DOCX fallback with download prompt
- **New API Endpoints**:
  - `GET /api/v1/workflows/templates` - List all document templates
  - `GET /api/v1/workflows/:id/document-with-template` - Download with specific template
- **Enhanced Delivery UI**:
  - Template selector dropdown with template descriptions
  - Preview button for PDF and Excel formats
  - Separate preview and download actions per format

### Added (Phase 6 Multi-Format Export - 2026-01-08)
- **Document Export System**:
  - PDF generation using pdfkit with sections, headers, footers
  - DOCX generation using docx library with headings, paragraphs
  - Excel generation using exceljs with styled headers
  - Automatic markdown stripping for clean document output
  - Content parsing into sections based on headers
- **Document Download API Endpoints**:
  - `GET /api/v1/workflows/:id/document?format=pdf|docx|xlsx` - Download document in specified format
  - `GET /api/v1/workflows/:id/document-formats` - Get available formats with recommendations
  - Format recommendation based on project type (legal→PDF, finance→Excel, creative→DOCX)
  - Automatic content aggregation from delivery, execution, planning, and research phases
- **Delivery UI Enhancements**:
  - "Export Document" dropdown button with PDF, DOCX, XLSX options
  - Format-specific icons (red for PDF, blue for DOCX, green for Excel)
  - Recommended format indicator based on project type
  - Loading states during document generation
- **UI Component Fixes**:
  - Added `CardSkeleton` component for loading states
  - Added `size` prop to Badge component (sm, md)
  - Added `secondary` variant to Badge
  - Added `className` and `animated` props to ProgressBar
  - Fixed `confirmVariant` → `variant` prop in ConfirmModal usages
  - Fixed `actions` → `action` prop in PageHeader usages
  - Updated AgentActivity to accept both `agent` and `name` props

### Added (Cross-Provider Verification & Model Upgrades - 2026-01-08)
- **Cross-Provider Verification System**:
  - New `CrossVerificationService` for hallucination detection
  - Both Claude and GPT independently assess outputs
  - `detectHallucinations()` compares claims against grounding context
  - `verifyOutput()` gets quality assessments from both providers
  - Real-time notifications when discrepancies found
  - Provider fallback on failure
- **Model Upgrades for Quality**:
  - Frontend/Backend agents: `gpt-4o-mini` → `gpt-4o` (90.2% vs 87.2% HumanEval)
  - Implementer agent: `gpt-4o-mini` → `claude-sonnet-4` (72.7% SWE-bench)
  - Critic/Tester agents: `gpt-4o-mini` → `gpt-4o`
  - Reviewer agent: `gpt-4o-mini` → `claude-sonnet-4`
- **Strategic Provider Distribution**:
  - Claude for implementation/creative tasks
  - OpenAI for code review (cross-verifies Claude's work)
  - Enables mutual verification between providers
- **Environment Configuration**:
  - Fixed CLAUDE_MODEL format (`claude-sonnet-4-20250514`)
  - Updated OPENAI_MODEL to `gpt-4o` (recommended for quality)

### Added (Phase 5 Execution Pipeline Kickoff - 2026-01-08)
- Multi-agent execution pipeline for software projects (Designer → Frontend → Backend)
- Reviewer and Tester agents with structured review/testing prompts
- Initial review loop with fix pass and follow-up review
- Execution phase now aggregates multi-agent outputs into summary

### Added (Enhanced Governance UI - 2026-01-07)
- **Turn Detail Page** (`/turns/[id]`): Comprehensive turn information view:
  - Execution summary (agent, duration, tokens, cost estimate)
  - Routing decision details (confidence, rationale, LLM vs rule-based)
  - Full agent output display
  - Artifact list with download functionality
  - Grounding validation panel with claim-level analysis
  - Timeline showing turn lifecycle events
- **Project Page Enhancements**:
  - Turns now link to detail page with status color indicators
  - Artifact browser showing all project artifacts with download
  - "New Proposal" button with creation modal
  - Current phase displayed in header
  - Agent name shown on turn cards
- **Proposal Creation Modal**: Create proposals directly from project view
- **Phase 1 UI Complete**: All governance workflows accessible from dashboard

### Added (Grounding Validation with LLM Analysis - 2026-01-07)
- **Grounding Analyzer Service**: LLM-powered validation of agent outputs:
  - **Dual Provider Support**: Works with both Anthropic Claude AND OpenAI GPT
  - Provider selection via `LLM_PROVIDER` env var (`claude` or `openai`)
  - Automatic fallback: if preferred provider fails, tries the other
  - Analyzes agent output against objectives and artifacts
  - Extracts and evaluates individual claims
  - Returns confidence scores per claim (supported/unsupported/partial)
  - Provides overall grounding score (0.0-1.0)
  - Graceful fallback to basic validation when no LLM available
  - Tracks which provider was used in results (`provider` field)
- **Validation Service Enhanced**:
  - Integrates with GroundingAnalyzerService
  - Detailed reports with claim-level assessments
  - Tracks LLM usage and latency for analysis
  - New `listForProject()` endpoint
- **Convergence Reports Now Include**:
  - Overall score and status (pass/fail)
  - Individual claims with evidence and explanations
  - Summary of grounding quality
  - Metadata (tokens used, latency, LLM vs basic mode)
- **API Enhancement**: New endpoint `GET /api/v1/projects/:projectId/convergence`

### Added (S3/MinIO Artifact Storage - 2026-01-07)
- **Storage Service**: S3-compatible artifact storage with:
  - Support for AWS S3 and MinIO (local development)
  - Automatic bucket creation on startup
  - SHA-256 checksums for content integrity
  - Presigned URLs for secure downloads
  - Graceful fallback to database storage when S3 not configured
- **Artifacts Module Enhanced**:
  - `StorageService` for S3 upload/download operations
  - `createOrUpdate()` method for versioned artifact creation
  - `downloadContent()` method for streaming artifact content
  - `getDownloadUrl()` method for presigned URL generation
  - Artifact versions tracked with checksums and sizes
- **Turn Processor Integration**:
  - Agent outputs automatically stored as artifacts
  - Artifacts linked to turns in manifest
  - Storage type (S3 vs DB) recorded per artifact
- **Environment Configuration**: Added S3 settings to `.env.example`:
  - `S3_ENDPOINT` for MinIO/custom endpoints
  - `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`
  - `S3_REGION` and `S3_BUCKET` configuration

### Added (Multi-Agent Routing - 2026-01-07)
- **LLM-Based Agent Routing**: Intelligent routing supervisor that selects optimal agent:
  - Uses Claude to analyze objectives and match to agent capabilities
  - Returns confidence scores and rationale for routing decisions
  - Fallback to keyword-based rules when LLM unavailable
  - Stores routing decisions in `RoutingDecision` table
- **Agent Definitions Enhanced**: Added system prompts for each agent:
  - Explorer: Research, investigation, evidence gathering
  - Implementer: Code execution, deliverable production
  - Critic: Quality review, issue identification
  - Skeptic: Assumption challenging, grounding validation
- **Real Agent Execution in Turn Processor**:
  - Turns now execute with dynamically selected agents
  - Each agent has its own system prompt and temperature settings
  - Token usage and cost tracking per turn
  - Agent name stored in turn record and manifest
- **Enhanced Turn Manifest**: Now includes:
  - Routing confidence, rationale, and LLM usage flag
  - Execution stats (tokens, latency, cost estimate)
  - Full agent output stored in manifest
- **Token Usage Metering**: Separate usage records for tokens consumed

### Added (Real LLM Integration - 2026-01-07)
- **Anthropic Provider**: Real Claude API integration with:
  - Full message generation using `@anthropic-ai/sdk`
  - Streaming support via `messages.stream()`
  - Token counting via `messages.countTokens()` endpoint
  - Cost estimation (Claude 3.5 Sonnet: $3/1M input, $15/1M output)
  - Graceful fallback to stub responses when `CLAUDE_API_KEY` not set
- **OpenAI Provider**: Real GPT API integration with:
  - Full chat completion using `openai` SDK
  - Streaming support via `stream: true` option
  - Token estimation (no direct SDK method)
  - Cost estimation (GPT-4o-mini: $0.15/1M input, $0.60/1M output)
  - Graceful fallback to stub responses when `OPENAI_API_KEY` not set
- **Environment Configuration**: Updated `.env.example` with:
  - Documented API key sources (console.anthropic.com, platform.openai.com)
  - Available model options for each provider
  - Clear `LLM_PROVIDER` selector documentation

### Fixed (Quality Check - 2026-01-07)
- **Test Isolation**: Added `maxWorkers: 1` to `jest-e2e.json` to run e2e tests serially
- **TypeScript Errors**: Fixed 7 compilation errors in Phase 1 modules:
  - `artifacts.service.ts`: Added `ArtifactWithVersions` type for proper return type
  - `approvals.service.ts`: Fixed JSON type casting using `Prisma.InputJsonValue`
  - `approvals.service.ts`: Simplified Role enum comparison
  - `proposals.service.ts`: Fixed JSON type casting using `Prisma.InputJsonValue`
  - `proposals.service.ts`: Simplified ProposalStatus enum comparison
  - `proposals.service.ts`: Simplified Role enum comparison
  - `validation.service.ts`: Fixed JSON type casting using `Prisma.InputJsonValue`
- **ESLint Errors**: Resolved source file lint issues:
  - `main.ts`: Added `void` operator for floating bootstrap promise
  - `prisma.service.ts`: Removed async from `enableShutdownHooks` (now synchronous)
  - `anthropic.provider.ts`: Replaced async methods with `Promise.resolve`
  - `openai.provider.ts`: Replaced async methods with `Promise.resolve`
  - Test files: Added proper type annotations for supertest responses

### Status
- ✅ All unit tests passing (1/1)
- ✅ All e2e tests passing (4/4)
- ✅ TypeScript build passing
- ✅ ESLint passing
- ✅ Prisma schema valid

### Added
- Monorepo workspace root with npm workspaces
- NestJS API scaffold in `apps/api`
- Next.js 14 web scaffold in `apps/web`
- Docker Compose skeleton for Postgres, Redis, and MinIO
- GitHub Actions CI workflow skeleton
- Prisma schema for Phase 0 entities in `apps/api/prisma/schema.prisma`
- Prisma dev/runtime dependencies in `apps/api`
- Example env file for database config at `apps/api/.env.example`
- Initial Prisma migration for Phase 0 schema
- NestJS PrismaModule and PrismaService for database access
- Auth module scaffold with register/login/me endpoints and JWT configuration
- Organization, Project, and Turn module scaffolds for Phase 0 endpoints
- Audit and Usage module scaffolds with read endpoints and logging hooks
- BullMQ queue and mock turn processor for Phase 0 turn execution
- Swagger/OpenAPI docs enabled for the API
- Auth audit logging and usage logging for org/project write endpoints
 
### Changed
- Usage metering scoped to turns; removed placeholder org/project usage records

### Added
- Health endpoint with DB/Redis checks
- Global HTTP exception filter for consistent API errors
- Refresh token model and auth refresh/logout support
- Turn completion now persists a manifest stub
- Seed script for demo data
- Swagger decorators added for Phase 0 endpoints
- Claude configuration placeholders added
- OpenAI configuration placeholders and provider switch stub
- Minimal web UI scaffolding for Phase 0 flows
- Phase 0 e2e smoke test for core workflow
- Usage summary now includes zeroed values for missing types
- Express adapter wiring for NestJS bootstrap
- Turn usage metering moved to completion with audit events for execution/completion
- Phase 1 prep notes added to project documentation
- Provider abstraction notes added to `ARCHITECTURE.md`
- Provider API shapes and usage normalization notes added to `ARCHITECTURE.md`
- Phase 1 provider abstraction assumption added to `PROJECT_STATE.md`
- Phase 1 API request/response shapes added to `ARCHITECTURE.md`
- Phase 1 migration checklist and WebSocket event payload shapes added to `ARCHITECTURE.md`
- Phase 1 planning additions for error shapes, provider rollout, and event taxonomy in `ARCHITECTURE.md`
- Phase 1 schema scaffolding for approvals, proposals, artifacts, grounding validation, and routing
- Agents module scaffold with routing suggestion endpoint and provider stubs
- Governance module scaffold with approvals/proposals endpoints
- Artifacts and validation modules scaffolded with convergence endpoints
- Turn rollback endpoint added
- WebSocket gateway and notification events scaffolded for Phase 1 realtime
- Redis pub/sub bridge for WebSocket events with worker-emitted turn status updates
- Project detail UI subscribes to turn status events via Socket.IO
- Phase 1 Prisma migration applied (`20260106235447_phase1_core`)
- Phase 1 e2e tests added for approvals/convergence/rollback
- Fix NestJS module export for ProjectsService to resolve artifacts dependency in tests
- Guard e2e teardown when app boot fails
- Close Redis pub/sub connections on module shutdown to prevent Jest open-handle leaks
- Project UI realtime feed now shows approval/proposal/convergence events
- Dashboard approvals panel added with realtime status updates
- Dashboard approvals actions added for approve/reject
- Dashboard proposals/convergence panel added with realtime updates
- Proposals list endpoint added and dashboard proposal list + project filters wired
- Dashboard approvals now capture decision reasons; proposal modal added
- Fix e2e cleanup order for Phase 1 foreign key constraints
- Serialize e2e cleanup deletes to avoid FK deadlocks
- Ensure audit events are purged after entity deletes to satisfy org FK constraints
- Use upsert for system organization creation to avoid unique slug conflicts
- Add retry fallback for system organization upsert slug race

### Changed
- Docker Compose host ports for local Postgres/Redis to avoid collisions
- Prisma shutdown hook now uses process `beforeExit`
- Test teardown improved for e2e (worker/queue shutdown, app close)

### Planned
- Phase 0 implementation (see ROADMAP.md)

---

## [0.0.1] - 2026-01-06

### Added

#### Project Documentation
- Created `START_HERE.md` — Canonical entry point for all contributors
- Created `PROJECT_STATE.md` — Persistent state document tracking current status
- Created `ARCHITECTURE.md` — System structure and module responsibilities
- Created `ROADMAP.md` — Phased delivery plan with acceptance criteria
- Created `SCOPE.md` — Scope guard defining what IS and IS NOT in scope
- Created `CHANGELOG.md` — This file
- Created `PRD.md` — Full Product Requirements Document

#### Architecture Decisions
- Decided on NestJS for backend framework (modular, DI, TypeScript-first)
- Decided on Next.js 14 for frontend (App Router, RSC, SSR)
- Decided on PostgreSQL + Prisma for database (ACID, JSONB, type-safe)
- Decided on Redis + BullMQ for cache and job queue
- Decided on S3-compatible storage for artifacts
- Decided on modular monolith architecture (not microservices)
- Decided on API-first design (UI is just a client)
- Decided on usage-based billing with turns as primary unit

#### Scope Definitions
- Defined core product identity as "governed, auditable, evidence-based AI workflows"
- Defined explicit non-goals (no chat, no playground, no fine-tuning, no B2C)
- Established phase boundaries for scope control

#### Roadmap
- Defined 4-phase delivery plan (Foundation → Governed Core → SaaS Hardening → Power Features)
- Assigned features to phases with explicit inclusions and exclusions
- Defined acceptance and exit criteria for each phase

### Changed
- N/A (initial release)

### Deprecated
- N/A (initial release)

### Removed
- N/A (initial release)

### Fixed
- N/A (initial release)

### Security
- N/A (initial release)

---

## Change Log Entry Template

```markdown
## [X.Y.Z] - YYYY-MM-DD

### Added
- New feature description

### Changed
- Change description

### Deprecated
- Deprecation notice

### Removed
- Removed feature description

### Fixed
- Bug fix description

### Security
- Security fix description

### Architecture
- Architecture change description

### Data Model
- Schema change description

### API
- API change description
```

---

## Version Numbering

This project uses semantic versioning:

- **MAJOR** (X.0.0): Breaking changes, major phase completion
- **MINOR** (0.X.0): New features, milestone completion
- **PATCH** (0.0.X): Bug fixes, documentation updates

### Phase → Version Mapping

| Phase | Version Range | Description |
|-------|---------------|-------------|
| Phase 0 | 0.1.x - 0.4.x | Foundation |
| Phase 1 | 0.5.x - 0.8.x | Governed Core |
| Phase 2 | 0.9.x - 0.12.x | SaaS Hardening |
| Phase 3 | 0.13.x - 0.16.x | Power Features |
| GA | 1.0.0 | General Availability |

---

## Migration Notes

### Database Migrations

All database migrations are managed through Prisma and documented here when they contain breaking changes.

*No migrations yet.*

### API Breaking Changes

All API breaking changes are documented here with migration paths.

*No breaking changes yet.*

---

*Every feature added, every breaking change, every schema change, every architectural shift must be logged in this file.*
