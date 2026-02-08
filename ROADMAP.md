# ROADMAP

> **Last Updated**: 2026-02-08
> **Vision**: Trading + Sports Betting Strategy Platform with AI Copilot
> **Current Phase**: AI Copilot Integration (Phase 9)

---

## Overview

Governed AI is a dual-lane strategy platform (trading + sports betting) with an AI copilot that helps users analyze, predict, brainstorm, and optimize their strategies. The platform provides the full strategy lifecycle — create, backtest, paper trade/bet, go live — with intelligent AI assistance at every step.

```
COMPLETED                                                    CURRENT                  FUTURE
─────────────────────────────────────────────────────────────────────────────────────────────────
[Phase 1-7]        [Phase 8]                   [Phase 8.5]       [Phase 9]         [Phase 10+]
Infrastructure  →  Dual-Lane Execution      →  Cleanup        →  AI Copilot     →  Enterprise
& Admin            & Intelligence               & Pivot           Integration       & Scale
─────────────────────────────────────────────────────────────────────────────────────────────────
✅ Auth           ✅ 11 Strategy Types       ✅ Orchestration  🎯 Chat Interface  📋 Billing
✅ Organizations  ✅ Paper/Live Trading       Removal          🎯 Analysis        📋 SSO
✅ Audit/Usage    ✅ Paper/Live Betting      ✅ Schema Cleanup 🎯 Prediction      📋 Docker
✅ Agents/LLM     ✅ Analytics + Alerts                       🎯 Brainstorm      📋 Mobile
✅ Admin Panel    ✅ Portfolios                                🎯 Learning
✅ WebSocket      ✅ Walk-Forward/Regime                       🎯 Real-time
```

---

## Completed Phases

| Phase | Name | What Was Built | Status |
|-------|------|----------------|--------|
| 1 | Infrastructure | Auth, organizations, audit, usage, WebSocket | ✅ Complete |
| 2-4 | Admin & UI | Admin panel, user/org management, feature flags, dark theme UI | ✅ Complete |
| 5-7 | AI Infrastructure | LLM providers (Anthropic/OpenAI/Gemini), load balancing, rate limiting, provider keys | ✅ Complete |
| 8.1 | Lane Architecture | Lane registry, trading/sports profiles, lane validation, profile versioning | ✅ Complete |
| 8.2 | Trading Execution | 11 strategy types, backtest engine (friction, regime, position sizing, walk-forward), paper/live trading (MetaApi + REST Bridge) | ✅ Complete |
| 8.3 | Sports Execution | ELO/Poisson/Composite/Market models, odds tracking, paper/live betting (Betfair + REST Bridge), sports backtesting | ✅ Complete |
| 8.4 | Intelligence Layer | Performance analytics, drawdown analysis, version comparison, portfolio analytics, betting analytics, alert system | ✅ Complete |
| 8.5 | Platform Cleanup | Removed orchestration layer (13 modules, ~30 models), pivoted to pure trading/betting + AI copilot | ✅ Complete |

---

## Phase 9: AI Copilot Integration 🎯 CURRENT

**Goal**: Add an intelligent AI assistant embedded throughout the platform that helps users make better trading and betting decisions.

See `AI_COPILOT_PLAN.md` for the detailed implementation plan.

### Phase 9.1: Copilot Chat Interface
- Conversational AI chat panel accessible from any page
- Context-aware: knows which strategy/deployment/portfolio you're looking at
- Streaming responses via Server-Sent Events
- Chat history persistence per user
- Quick action suggestions ("Analyze this strategy", "Suggest improvements")

### Phase 9.2: Strategy Analysis & Insights
- AI reviews backtest results and identifies patterns
- Automated performance reports with natural language summaries
- Weakness detection ("Your strategy underperforms in ranging markets")
- Parameter sensitivity analysis ("RSI period 14 vs 21 shows X difference")
- Comparative analysis across strategy versions
- **Auto trade/bet journal** with AI weekly behavioral review
- **Discipline tracking** — rule adherence scoring, P&L on compliant vs violating trades
- **Performance attribution** — identify what's driving profits (entry timing, exits, market conditions)
- **Equity curve quality** — R-squared, linearity ratio, smoothness scoring

### Phase 9.3: Predictive Intelligence
- Market regime prediction using historical patterns
- Expected strategy performance under different conditions
- Risk forecasting ("Based on current volatility, expect X drawdown")
- Odds value prediction for sports betting
- Confidence scoring on predictions
- **Monte Carlo simulation** — probability distributions for drawdown, profitability, ruin
- **Scenario stress testing** — test portfolio against historical black swan events
- **Compounding & growth projections** — realistic P&L projections with confidence bands
- **Drawdown recovery modeling** — how long to recover based on strategy profile

### Phase 9.4: Strategy Brainstorming
- AI suggests new strategy ideas based on market conditions
- "What if" scenario exploration
- Parameter optimization suggestions
- Portfolio composition recommendations
- Cross-lane insights (patterns from trading applicable to betting)
- **Session/time filtering** — AI identifies profitable time windows and recommends filters
- **Intelligent bankroll management** — variance-adjusted Kelly with context-aware sizing
- **League/market specialization** — identify which markets you're profitable in and focus there

### Phase 9.5: Learning & Adaptation
- AI learns from user's trading/betting history
- Personalized recommendations based on past outcomes
- Strategy performance trend tracking
- User preference learning (risk tolerance, preferred markets)
- Feedback loop: user rates AI suggestions, AI improves
- **Tilt & overtrading detection** — real-time behavioral anomaly alerts
- **Closing Line Value (CLV) tracking** — the #1 metric for long-term sports betting profitability
- **Streak & variance analysis** — "Is this losing streak normal or is the edge gone?"

### Phase 9.6: Real-Time Decision Support
- Live trade/bet advisory during active deployments
- "Should I take this signal?" decision support
- Real-time risk assessment updates
- Market condition commentary during live sessions
- Alert enrichment with AI context
- **News & event awareness** — flag FOMC, NFP, ECB events that affect open strategies
- **Line movement intelligence** — sharp money detection, value decay alerts
- **Correlation & exposure warnings** — real-time correlated position risk alerts
- **EV visualization** — live expected value display for every bet opportunity

---

## Phase 10: Enterprise & Scale 📋 PLANNED

| Feature | Description |
|---------|-------------|
| Billing & Usage Limits | Account tiers, usage limits, overage billing |
| SSO | SAML/OIDC integration for enterprise auth |
| Docker Deployment | Containerized deployment with compose |
| API Rate Limiting per Plan | Tiered rate limits by subscription plan |
| Team Collaboration | Shared strategies, portfolio permissions |
| Audit Export | Compliance-grade audit log export |

---

## Phase 11: Advanced Platform 📋 FUTURE

| Feature | Description |
|---------|-------------|
| Mobile App | iOS/Android companion for monitoring |
| Social/Marketplace | Share/sell strategies with community |
| Advanced AI Models | Custom fine-tuned models for domain-specific predictions |
| Multi-Broker Support | Beyond MT5: Interactive Brokers, Alpaca, etc. |
| Multi-Bookmaker | Beyond Betfair: Bet365, William Hill, etc. |
| Backtesting Cloud | Distributed backtesting for faster optimization |

---

## Technical Debt & Minor Gaps

| Item | Impact | Notes |
|------|--------|-------|
| OddsMovementChart not wired | Low | Component exists but needs dedicated endpoint for historical odds per event |
| Per-strategy correlation API | Low | Needs endpoint for pair correlation matrix for multi-pair strategies |
| List-sports-backtests-per-strategy | Low | Needs list endpoint filtered by strategyId |
| Agent executor still references "turns" | Low | Method name `executeTurn()` could be renamed to `execute()` |
