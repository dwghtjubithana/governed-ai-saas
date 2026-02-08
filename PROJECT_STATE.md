# PROJECT STATE

> **Last Updated**: 2026-02-08
> **Current Phase**: Platform Cleanup Complete — Moving to AI Copilot Integration
> **Status**: Full execution infrastructure for both trading and sports betting lanes. 11 trading strategy types, real sports data, advanced analytics, alerts, portfolio optimization. Orchestration layer removed. Next: AI Copilot.

---

## Product Vision

**Governed AI** is a **trading and sports betting strategy platform with AI copilot** — a system where users create, test, deploy, and optimize strategies across financial markets and sports betting, assisted by an intelligent AI copilot that analyzes, predicts, brainstorms, and learns from outcomes.

### What This Is

A full strategy lifecycle platform for two lanes:
- **Trading**: Create and backtest strategies with 11 signal types across forex/stocks, paper trade to validate, then go live via MT5 connectors
- **Sports Betting**: Build probabilistic models (ELO, Poisson, Composite), paper bet with real or synthetic odds, then go live via Betfair/bookmaker connectors
- **AI Copilot** (planned): An intelligent assistant that analyzes your performance, suggests strategy improvements, predicts market conditions, brainstorms new approaches, and learns from your trading/betting history

### Core Concept

```
User creates strategy → Backtest → Paper Trade/Bet → Live
                              ↕
                        AI Copilot
                    (analyze, predict,
                  brainstorm, learn, adapt)
```

### Key Differentiators

| Traditional Trading Tools | Governed AI |
|--------------------------|-------------|
| Manual strategy creation | AI-assisted strategy brainstorming |
| Static backtests | Walk-forward optimization with regime detection |
| No learning from results | AI learns from your outcomes and adapts |
| Single asset class | Dual lane: trading + sports betting |
| No risk governance | Lane-aware risk gates + auto-halt |
| Isolated tools | Unified platform with portfolio analytics |

---

## Architecture

**Monorepo**: `apps/api` (NestJS) + `apps/web` (Next.js App Router)
**Database**: PostgreSQL (prod), SQLite (dev) via Prisma ORM
**Queues**: BullMQ on Redis port 6381
**WebSocket**: Socket.IO + Redis pub/sub for real-time notifications
**Auth**: JWT with refresh tokens

### Backend Modules (22 total)

| Module | Purpose |
|--------|---------|
| `auth` | JWT authentication, login/register, refresh tokens |
| `organizations` | Multi-tenant workspaces with roles (owner/admin/member) |
| `strategies` | Strategy CRUD, versioning, portfolios, deployments |
| `backtest` | Backtest engine with 11 signal types, indicators, regime detection, walk-forward, position sizing, correlation |
| `market-data` | Alpha Vantage + Twelve Data OHLCV fetching + caching |
| `paper-trading` | BullMQ tick loop paper trading engine |
| `live-trading` | MetaApi SDK + REST Bridge live trading |
| `paper-betting` | BullMQ tick loop paper betting engine |
| `live-betting` | Betfair Exchange + REST Bridge live betting |
| `sports-data` | The Odds API integration, ELO/Poisson/Composite models, odds tracking |
| `analytics` | Performance metrics, drawdown analysis, version comparison, portfolio analytics, betting analytics |
| `alerts` | Configurable alert rules, event notifications, WebSocket push |
| `lanes` | Lane registry, trading/sports profile management, validation |
| `agents` | LLM providers (Anthropic/OpenAI/Gemini), load balancing, rate limiting |
| `admin` | System stats, user/org management, feature flags, provider keys |
| `notifications` | WebSocket notification bus |
| `audit` | Audit event logging |
| `usage` | Token/cost tracking |
| `feedback` | User feedback collection |
| `knowledge` | Knowledge base with embeddings |
| `preferences` | User display preferences |
| `health` | Health check endpoints |

### Frontend Routes

| Route | Purpose |
|-------|---------|
| `/overview` | User command center dashboard |
| `/strategies` | Strategy list, create, detail (with analytics) |
| `/portfolios` | Portfolio management with analytics |
| `/deployments` | Active deployment management |
| `/organizations` | Organization management |
| `/settings` | User preferences |
| `/admin` | Admin dashboard (stats, health, quick actions) |
| `/admin/users` | User management |
| `/admin/organizations` | Organization management |
| `/admin/agents` | AI agent configuration |
| `/admin/ai-management` | LLM provider management |
| `/admin/lanes/*` | Trading/sports profile management |
| `/admin/feature-flags` | Feature flag management |
| `/admin/rate-limits` | Rate limit monitoring |
| `/admin/logs` | Audit and security logs |
| `/admin/settings` | System settings |
| `/admin/provider-performance` | Provider analytics |

---

## What Works End-to-End Right Now

### Trading Lane

| Flow | Status | Notes |
|------|--------|-------|
| Create trading strategy (11 types) | ✅ Works | SMA, RSI, Breakout, MACD, Bollinger, EMA Ribbon, Stochastic RSI, Supertrend, Volume Breakout, Multi-Indicator, Mean Reversion |
| Backtest with friction modeling | ✅ Works | Spread, slippage, commission per trade |
| Backtest with regime filter | ✅ Works | ADX/volatility/slope-based market regime detection |
| Backtest with dynamic position sizing | ✅ Works | Fixed/ATR/percent risk/Kelly criterion |
| Walk-forward optimization | ✅ Works | Grid search + degradation ratio for robustness |
| Multi-timeframe analysis | ✅ Works | Higher-timeframe trend alignment (EMA/ADX/SMA200) |
| Paper trade a strategy | ✅ Works | BullMQ tick loop, equity tracking, position management |
| Live trade via MetaApi | ✅ Needs config | `META_API_TOKEN` + MT5 account |
| Live trade via REST Bridge | ✅ Needs config | Custom bridge URL |

### Sports Betting Lane

| Flow | Status | Notes |
|------|--------|-------|
| Create sports strategy | ✅ Works | ELO/Poisson/Composite/Market models |
| Paper bet with real odds | ✅ Needs `THE_ODDS_API_KEY` | Free tier: 500 req/month |
| Paper bet with synthetic odds | ✅ Works | No config needed |
| Sports backtesting | ✅ Works | Historical event simulation |
| Odds movement tracking | ✅ Needs API key | BullMQ job every 30 min |
| Live bet via Betfair | ✅ Needs config | Betfair API credentials |

### Platform Features

| Feature | Status |
|---------|--------|
| Strategy version comparison | ✅ Works |
| Performance analytics (Sharpe, Sortino, Calmar, etc.) | ✅ Works |
| Drawdown analysis | ✅ Works |
| Time analysis (P&L by hour/day/month) | ✅ Works |
| Risk metrics (VaR 95%, MAE) | ✅ Works |
| Betting analytics (league ROI, odds ranges, model accuracy) | ✅ Works |
| Portfolio analytics (correlations, weight optimization) | ✅ Works |
| Alert configuration + WebSocket notifications | ✅ Works |
| Cross-pair correlation analysis | ✅ Works |
| Admin panel (users, orgs, agents, feature flags) | ✅ Works |

### Configuration Summary

| Feature | Env Variable | Free Tier | Without Key |
|---------|-------------|-----------|-------------|
| Trading market data | `ALPHA_VANTAGE_API_KEY` | 500 req/day | Uses demo/cached data |
| Trading market data (alt) | `TWELVE_DATA_API_KEY` | 800 req/day | Optional alternative |
| Sports odds & events | `THE_ODDS_API_KEY` | 500 req/month | Falls back to synthetic events |
| LLM providers | `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` | Varies | Stored in DB via admin panel |

**Everything builds and runs without any API keys** — all data sources have synthetic/demo fallbacks.

---

## Recent Changes: Orchestration Removal (2026-02-08)

The entire AI project orchestration pipeline was removed as the product pivoted to focus purely on trading + sports betting with AI copilot assistance.

### What Was Removed

**13 backend modules deleted:**
- `orchestrator/` (multi-phase workflow engine)
- `clarification/` (intent analysis)
- `file-generator/` (code/document generation)
- `context/` (context management)
- `research/` (web research)
- `classifier/` (project type classification)
- `turns/` (agent execution turns)
- `debate/` (multi-agent debate)
- `reflection/` (post-workflow learning)
- `validation/` (turn convergence validation)
- `projects/` (project management)
- `governance/` (approvals/proposals)
- `artifacts/` (artifact storage/versioning)

**~30 Prisma models + enums deleted:**
- Workflow, Checkpoint, Debate, AgentMessage, WorkflowTask, ContentChunk, Project, ProjectAttachment, Turn, Artifact, ArtifactVersion, GroundingValidation, Approval, Proposal, RoutingDecision
- ProjectStatus, TurnStatus, WorkflowPhase, WorkflowStatus, DebateStatus, TaskStatus, TaskType, ProjectType, ApprovalType, ApprovalStatus, ProposalStatus, ArtifactStorageType, GroundingStatus, ChunkType

**Frontend pages deleted:**
- `/new`, `/new/clarify`, `/workflows/[id]/*`, `/admin/projects`, `/admin/workflows`, `/admin/provider-keys`
- 15+ orchestration components (AIStudioLayout, ChatInput, DocumentEditor, etc.)

**All cascading references fixed in:**
- `audit.service.ts`, `admin.service.ts`, `admin.controller.ts`, `organizations.service.ts`
- `feedback.service.ts`, `notifications.service.ts`, `knowledge.service.ts`
- `agents.controller.ts`, `agents.module.ts`, `agent-executor.service.ts`
- `usage.service.ts`, `usage.controller.ts`, `strategies.service.ts`
- `Sidebar.tsx`, `admin-api.ts`, `admin/page.tsx`
- All organization pages, user pages, seed file

### What Was Kept

- **agents module** — LLM providers, load balancing, rate limiting (reused for AI copilot)
- **feedback module** — user feedback (now user-centric, no workflow dependency)
- **knowledge module** — knowledge base with embeddings (foundation for AI learning)
- **preferences module** — user preferences
- All trading/betting/analytics/alerts/strategy infrastructure

---

## Next Phase: AI Copilot Integration

See `AI_COPILOT_PLAN.md` for the detailed implementation plan.

**Vision**: The AI copilot acts as an intelligent assistant embedded throughout the platform — not a separate workflow engine, but a contextual helper that:
1. **Analyzes** — Reviews your strategy performance, identifies patterns, spots weaknesses
2. **Predicts** — Forecasts market conditions, regime changes, expected performance
3. **Brainstorms** — Suggests new strategy ideas, parameter variations, portfolio compositions
4. **Learns** — Adapts recommendations based on your outcomes, preferences, and history
5. **Advises** — Provides real-time decision support during live trading/betting

The existing `agents` module (LLM providers + load balancing) and `knowledge` module (embeddings) provide the infrastructure foundation for the AI copilot.
