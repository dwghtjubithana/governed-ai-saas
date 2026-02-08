# AI Copilot Implementation Plan

> **Goal**: Add an intelligent AI assistant that helps users analyze, predict, brainstorm, and optimize their trading and sports betting strategies. The AI acts as a copilot — not automating decisions, but providing context, insights, and suggestions to help users make better decisions.

---

## Design Principles

1. **Copilot, not autopilot** — AI suggests, user decides. Never auto-execute trades/bets.
2. **Context-aware** — AI always knows what the user is looking at (strategy, deployment, portfolio).
3. **Learning system** — AI improves recommendations based on outcomes and user feedback.
4. **Dual-lane fluent** — AI understands both trading and sports betting domains natively.
5. **Streaming-first** — All AI responses stream in real-time for a responsive experience.
6. **Cost-conscious** — Smart context windowing to minimize token usage while maximizing relevance.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        Frontend (Next.js)                        │
│                                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌───────────────────────┐  │
│  │ CopilotPanel │  │ InsightCards │  │ ContextualSuggestions │  │
│  │ (chat UI)    │  │ (inline)     │  │ (action prompts)      │  │
│  └──────┬───────┘  └──────┬───────┘  └───────────┬───────────┘  │
│         │                 │                       │              │
│         └─────────────────┼───────────────────────┘              │
│                           │ SSE / WebSocket                      │
└───────────────────────────┼──────────────────────────────────────┘
                            │
┌───────────────────────────┼──────────────────────────────────────┐
│                     Backend (NestJS)                              │
│                           │                                      │
│  ┌────────────────────────▼───────────────────────────────────┐  │
│  │                   CopilotService                           │  │
│  │  - Message handling & streaming                            │  │
│  │  - Context assembly (strategy/deployment/portfolio data)   │  │
│  │  - Tool routing (analysis/prediction/brainstorm)           │  │
│  │  - Response generation via LLM providers                   │  │
│  └────────┬──────────┬──────────┬──────────┬─────────────────┘  │
│           │          │          │          │                      │
│  ┌────────▼───┐ ┌────▼─────┐ ┌─▼────────┐ ┌▼───────────────┐   │
│  │AnalysisTool│ │PredictTool│ │Brainstorm│ │LearningEngine │   │
│  │            │ │           │ │Tool      │ │               │   │
│  │- Perf review│ │- Regime   │ │- New ideas│ │- Outcome track│   │
│  │- Weakness  │ │  forecast │ │- Params   │ │- Preference   │   │
│  │  detection │ │- Risk     │ │- Portfolio│ │  learning     │   │
│  │- Pattern   │ │  forecast │ │- What-if  │ │- Feedback     │   │
│  │  finding   │ │- Value    │ │  scenarios│ │  integration  │   │
│  └────────────┘ │  predict  │ └──────────┘ └───────────────┘   │
│                 └───────────┘                                    │
│                                                                  │
│  Existing Infrastructure:                                        │
│  [agents] [analytics] [backtest] [sports-data] [knowledge]       │
│  [feedback] [preferences] [notifications]                        │
└──────────────────────────────────────────────────────────────────┘
```

---

## Phase 9.1: Copilot Chat Interface

**Goal**: A conversational AI panel accessible from any page with streaming responses.

### Database Changes (Prisma Schema)

```prisma
model CopilotConversation {
  id             String            @id @default(cuid())
  userId         String
  title          String?
  context        Json?             // { type: "strategy"|"deployment"|"portfolio", id: "..." }
  createdAt      DateTime          @default(now())
  updatedAt      DateTime          @updatedAt
  messages       CopilotMessage[]
  user           User              @relation(fields: [userId], references: [id])

  @@index([userId, updatedAt])
}

model CopilotMessage {
  id              String               @id @default(cuid())
  conversationId  String
  role            CopilotRole          // user | assistant | system
  content         String
  metadata        Json?                // { tokensUsed, model, provider, toolsUsed }
  createdAt       DateTime             @default(now())
  conversation    CopilotConversation  @relation(fields: [conversationId], references: [id], onDelete: Cascade)

  @@index([conversationId, createdAt])
}

enum CopilotRole {
  user
  assistant
  system
}
```

### Backend Module: `apps/api/src/modules/copilot/`

**Files to create:**

| File | Purpose |
|------|---------|
| `copilot.module.ts` | NestJS module (imports: AuthModule, PrismaModule, AgentsModule, AnalyticsModule, BacktestModule, SportsDataModule, KnowledgeModule) |
| `copilot.service.ts` | Core service: conversation CRUD, message handling, context assembly, LLM orchestration |
| `copilot.controller.ts` | REST endpoints + SSE streaming endpoint |
| `copilot.types.ts` | TypeScript interfaces |
| `context-builder.service.ts` | Assembles context from strategy/deployment/portfolio/analytics data |
| `tools/analysis.tool.ts` | Performance analysis, weakness detection, pattern finding |
| `tools/prediction.tool.ts` | Regime forecasting, risk prediction, value prediction |
| `tools/brainstorm.tool.ts` | Strategy ideas, parameter suggestions, portfolio composition |

**API Endpoints:**

```
POST   /api/v1/copilot/conversations                    # Create conversation
GET    /api/v1/copilot/conversations                    # List conversations
GET    /api/v1/copilot/conversations/:id                # Get conversation with messages
DELETE /api/v1/copilot/conversations/:id                # Delete conversation
POST   /api/v1/copilot/conversations/:id/messages       # Send message (returns SSE stream)
POST   /api/v1/copilot/quick-action                     # One-shot analysis (no conversation)
```

**Context Builder Logic:**

The context builder assembles relevant data based on what the user is viewing:

```typescript
interface CopilotContext {
  type: 'strategy' | 'deployment' | 'portfolio' | 'general';
  id?: string;
  // Assembled data
  strategy?: {
    name: string;
    lane: string;
    type: string;
    config: Record<string, unknown>;
    versions: { version: number; status: string; metrics?: unknown }[];
  };
  deployment?: {
    mode: string;
    status: string;
    recentPositions?: unknown[];
    recentBets?: unknown[];
    equityHistory?: unknown[];
  };
  portfolio?: {
    strategies: { name: string; weight: number; metrics?: unknown }[];
    correlations?: unknown;
  };
  analytics?: {
    performance?: unknown;
    drawdowns?: unknown;
    riskMetrics?: unknown;
  };
  marketContext?: {
    currentRegime?: string;
    recentCandles?: unknown[];
    volatility?: number;
  };
}
```

**System Prompt Template:**

```
You are an AI copilot for a trading and sports betting strategy platform.

Your role is to help the user make better decisions — analyze performance, identify patterns,
suggest improvements, brainstorm new strategies, and predict market conditions.

RULES:
- Never recommend specific trades or bets. Provide analysis and suggestions only.
- Always explain your reasoning.
- When uncertain, say so and provide confidence levels.
- Reference specific data points from the user's strategy/portfolio.
- Be concise but thorough.

CURRENT CONTEXT:
{assembled_context}

USER'S LANE: {trading | sports_betting}
```

### Frontend Components

| Component | Purpose |
|-----------|---------|
| `CopilotPanel.tsx` | Sliding panel (right side) with chat interface, input box, message history |
| `CopilotToggle.tsx` | Floating button to open/close copilot panel |
| `CopilotMessage.tsx` | Individual message rendering (markdown, code blocks, charts) |
| `CopilotSuggestions.tsx` | Quick action chips ("Analyze performance", "Suggest improvements", etc.) |
| `copilot-api.ts` | Frontend API client with SSE streaming support |

**SSE Streaming Implementation:**

```typescript
// Frontend: copilot-api.ts
export async function sendMessage(
  token: string,
  conversationId: string,
  content: string,
  onChunk: (chunk: string) => void,
  onDone: () => void,
) {
  const response = await fetch(`${API_URL}/api/v1/copilot/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream',
    },
    body: JSON.stringify({ content }),
  });

  const reader = response.body!.getReader();
  const decoder = new TextDecoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) { onDone(); break; }
    const chunk = decoder.decode(value, { stream: true });
    // Parse SSE format
    const lines = chunk.split('\n');
    for (const line of lines) {
      if (line.startsWith('data: ')) {
        const data = line.slice(6);
        if (data === '[DONE]') { onDone(); return; }
        onChunk(data);
      }
    }
  }
}
```

---

## Phase 9.2: Strategy Analysis & Insights

**Goal**: AI can deeply analyze strategy performance and provide actionable insights.

### Analysis Tool Capabilities

| Capability | How It Works |
|------------|-------------|
| **Performance Review** | Pulls analytics data (Sharpe, drawdowns, win rate), generates natural language summary |
| **Weakness Detection** | Identifies time periods, market regimes, or conditions where strategy underperforms |
| **Pattern Finding** | Detects recurring patterns in wins/losses (time of day, volatility levels, etc.) |
| **Parameter Sensitivity** | Compares versions to identify which parameter changes had the most impact |
| **Risk Assessment** | Evaluates current risk exposure, drawdown probability, tail risk |

### Implementation

The analysis tool calls existing analytics services and formats results for the LLM:

```typescript
// tools/analysis.tool.ts
@Injectable()
export class AnalysisTool {
  constructor(
    private analytics: AnalyticsService,
    private comparison: ComparisonService,
    private backtest: BacktestEngineService,
  ) {}

  async analyzeStrategy(strategyId: string): Promise<AnalysisResult> {
    // Fetch all available data
    const performance = await this.analytics.getPerformanceSummary(deploymentId);
    const drawdowns = await this.analytics.getDrawdownAnalysis(deploymentId);
    const timeAnalysis = await this.analytics.getTimeAnalysis(deploymentId);
    const riskMetrics = await this.analytics.getRiskMetrics(deploymentId);
    const hints = await this.comparison.getOptimizationHints(versionId);

    return {
      performance,
      drawdowns,
      timeAnalysis,
      riskMetrics,
      hints,
      summary: this.buildAnalysisSummary(performance, drawdowns, riskMetrics),
    };
  }
}
```

### Inline Insight Cards (Non-Chat)

In addition to the chat interface, AI insights appear as cards on strategy/portfolio pages:

```typescript
// GET /api/v1/copilot/insights/:strategyId
// Returns pre-computed insight cards without needing a conversation
{
  insights: [
    {
      type: "warning",
      title: "High Drawdown Period Detected",
      body: "Your strategy experienced a 15% drawdown during the last ranging market regime. Consider adding a regime filter.",
      action: { label: "Add Regime Filter", href: "/strategies/xxx?action=edit" }
    },
    {
      type: "suggestion",
      title: "Better Performance in London Session",
      body: "78% of your winning trades occur during 8:00-12:00 UTC. Consider time-filtering to improve win rate.",
      action: { label: "View Time Analysis", href: "/strategies/xxx?tab=analytics" }
    }
  ]
}
```

---

## Phase 9.3: Predictive Intelligence

**Goal**: AI forecasts market conditions and expected strategy performance.

### Prediction Tool Capabilities

| Capability | Data Sources | Output |
|------------|-------------|--------|
| **Regime Prediction** | Historical candles, ADX, volatility, current indicators | Predicted regime + confidence (e.g., "75% likely ranging") |
| **Performance Forecast** | Historical backtests under similar conditions | Expected Sharpe/drawdown range for next N periods |
| **Risk Forecast** | Current positions, volatility, correlation | Probability of drawdown exceeding threshold |
| **Odds Value Prediction** (sports) | ELO/Poisson/Composite models, current odds | Expected edge, recommended stake size |
| **Event Outcome Prediction** (sports) | Team stats, form, ELO ratings | Win/draw/loss probabilities with confidence |

### Implementation

```typescript
// tools/prediction.tool.ts
@Injectable()
export class PredictionTool {
  constructor(
    private regimeDetector: RegimeDetectorService,
    private marketData: MarketDataService,
    private compositeModel: CompositeModelService,
    private prisma: PrismaService,
  ) {}

  async predictRegime(symbol: string, timeframe: string): Promise<RegimePrediction> {
    const candles = await this.marketData.getCandles(symbol, timeframe, 200);
    const currentRegime = this.regimeDetector.detect(candles, { method: 'adx' });

    // Use historical regime transitions to predict next regime
    const history = this.regimeDetector.detectAll(candles, { method: 'adx' });
    const transitions = this.calculateTransitionProbabilities(history);

    return {
      currentRegime: currentRegime.regime,
      confidence: currentRegime.confidence,
      predictedNext: this.mostLikelyTransition(currentRegime.regime, transitions),
      transitionProbabilities: transitions,
    };
  }

  async predictPerformance(strategyId: string, periods: number): Promise<PerformanceForecast> {
    // Pull historical backtest results under similar market conditions
    // Use them to estimate expected performance range
  }
}
```

---

## Phase 9.4: Strategy Brainstorming

**Goal**: AI helps users create new strategies and optimize existing ones.

### Brainstorm Tool Capabilities

| Capability | How It Works |
|------------|-------------|
| **New Strategy Ideas** | Given a market/sport and objectives, suggests strategy configurations |
| **Parameter Tuning** | Given current performance, suggests parameter adjustments with rationale |
| **Portfolio Composition** | Suggests which strategies to combine based on correlation and risk |
| **"What If" Scenarios** | Simulates how strategy would perform under different parameters/conditions |
| **Cross-Lane Insights** | Identifies patterns from trading that apply to betting and vice versa |

### Implementation

```typescript
// tools/brainstorm.tool.ts
@Injectable()
export class BrainstormTool {
  constructor(
    private prisma: PrismaService,
    private backtest: BacktestEngineService,
    private analytics: AnalyticsService,
  ) {}

  async suggestStrategies(input: {
    lane: 'trading' | 'sports';
    objective: string; // "low drawdown", "high win rate", "momentum-based"
    riskTolerance: 'conservative' | 'moderate' | 'aggressive';
  }): Promise<StrategySuggestion[]> {
    // Query existing strategy performance data
    // Use LLM to suggest configurations based on what has worked
    // Return structured suggestions with parameters
  }

  async suggestImprovements(strategyId: string): Promise<Improvement[]> {
    // Pull performance data, identify weaknesses
    // Suggest specific parameter changes with expected impact
  }

  async runWhatIf(strategyId: string, changes: Record<string, unknown>): Promise<WhatIfResult> {
    // Clone strategy config, apply changes, run quick backtest
    // Return comparison: original vs modified
  }
}
```

---

## Phase 9.5: Learning & Adaptation

**Goal**: AI improves over time by learning from outcomes and user preferences.

### Learning System Design

```
User Creates Strategy → AI Suggests Improvements → User Accepts/Rejects
                                                         │
                                                         ▼
                                                  Feedback Stored
                                                         │
                                                         ▼
                                            AI Updates Recommendation Model
                                                         │
                                                         ▼
                                              Next Suggestion Is Better
```

### Database Changes

```prisma
model CopilotFeedback {
  id               String   @id @default(cuid())
  userId           String
  messageId        String   // which AI message this feedback is for
  rating           Int      // 1-5
  useful           Boolean
  applied          Boolean  // did the user apply the suggestion?
  outcome          Json?    // what happened after applying (P&L change, etc.)
  createdAt        DateTime @default(now())

  @@index([userId, createdAt])
}

model UserLearningProfile {
  id               String   @id @default(cuid())
  userId           String   @unique
  riskTolerance    String?  // inferred from trading history
  preferredLane    String?  // trading | sports | both
  preferredStyles  Json?    // ["momentum", "mean_reversion", etc.]
  strengths        Json?    // ["timing", "position_sizing"]
  weaknesses       Json?    // ["over-trading", "chasing_losses"]
  insightHistory   Json?    // summary of past insights and outcomes
  updatedAt        DateTime @updatedAt
  user             User     @relation(fields: [userId], references: [id])
}
```

### Learning Engine

```typescript
// learning-engine.service.ts
@Injectable()
export class LearningEngineService {
  // Track which suggestions were applied and their outcomes
  async trackOutcome(feedbackId: string, outcome: {
    strategyId: string;
    metricsBefore: Record<string, number>;
    metricsAfter: Record<string, number>;
    periodDays: number;
  }): Promise<void>;

  // Build user profile from trading/betting history
  async buildUserProfile(userId: string): Promise<UserLearningProfile>;

  // Use embeddings to find similar past situations and their outcomes
  async findSimilarSituations(context: CopilotContext): Promise<SimilarSituation[]>;

  // Generate personalized system prompt additions based on user profile
  async getPersonalizedPromptContext(userId: string): Promise<string>;
}
```

### How Learning Works

1. **Implicit Learning**: AI observes which strategies user creates, which parameters they prefer, which suggestions they apply
2. **Explicit Feedback**: User rates AI suggestions (thumbs up/down), tells AI what worked
3. **Outcome Tracking**: When user applies a suggestion, system tracks before/after metrics
4. **Profile Building**: Over time, builds a `UserLearningProfile` with inferred preferences, strengths, weaknesses
5. **Personalization**: System prompt includes user profile, so AI gives increasingly relevant suggestions
6. **Knowledge Base**: Successful strategies/suggestions stored in `knowledge` module with embeddings for retrieval

---

## Phase 9.6: Real-Time Decision Support

**Goal**: AI provides live assistance during active trading/betting sessions.

### Features

| Feature | How It Works |
|---------|-------------|
| **Signal Commentary** | When a signal fires, AI explains why and adds confidence context |
| **Risk Monitoring** | AI monitors open positions and alerts about emerging risks |
| **Market Condition Updates** | AI periodically comments on regime changes and what they mean for active strategies |
| **Alert Enrichment** | When alerts fire (drawdown breach, etc.), AI adds context and suggestions |
| **Live Chat** | User can ask questions about current market state during active sessions |

### Implementation

Hooks into existing notification bus:

```typescript
// copilot-live.service.ts
@Injectable()
export class CopilotLiveService {
  constructor(
    private copilotService: CopilotService,
    private notifications: NotificationsService,
  ) {}

  // Called when a new signal fires in paper/live trading
  async commentOnSignal(deploymentId: string, signal: TradeSignal): Promise<void> {
    const commentary = await this.copilotService.quickAnalysis(
      `A ${signal.direction} signal fired on ${signal.symbol} at ${signal.price}. ` +
      `Current regime: ${signal.regime}. Confidence: ${signal.confidence}`,
      { type: 'deployment', id: deploymentId }
    );

    this.notifications.emit('copilot:signal-commentary', {
      deploymentId,
      signal,
      commentary,
    });
  }

  // Called when an alert fires — enrich with AI context
  async enrichAlert(alertEvent: AlertEvent): Promise<void> {
    const enrichment = await this.copilotService.quickAnalysis(
      `Alert fired: ${alertEvent.type} with severity ${alertEvent.severity}. ` +
      `Data: ${JSON.stringify(alertEvent.data)}`,
      { type: 'deployment', id: alertEvent.deploymentId }
    );

    this.notifications.emit('copilot:alert-enrichment', {
      alertEventId: alertEvent.id,
      enrichment,
    });
  }
}
```

---

## Implementation Priority & Dependencies

```
Phase 9.1 (Chat Interface)          ← START HERE, foundation for everything
    │
    ├── Phase 9.2 (Analysis)         ← Can start immediately after 9.1
    │       │
    │       └── Phase 9.3 (Prediction) ← Builds on analysis data
    │
    ├── Phase 9.4 (Brainstorm)       ← Can start in parallel with 9.2
    │
    └── Phase 9.5 (Learning)         ← Needs 9.2 + 9.4 for feedback data
            │
            └── Phase 9.6 (Real-time) ← Needs all above, last to implement
```

### Estimated Scope per Phase

| Phase | New Files | Schema Changes | Complexity |
|-------|-----------|---------------|------------|
| 9.1 Chat Interface | ~12 (backend: 7, frontend: 5) | 2 models, 1 enum | Medium |
| 9.2 Analysis | ~4 (backend: 2, frontend: 2) | None | Medium |
| 9.3 Prediction | ~3 (backend: 2, frontend: 1) | None | High |
| 9.4 Brainstorm | ~3 (backend: 2, frontend: 1) | None | Medium |
| 9.5 Learning | ~5 (backend: 3, frontend: 2) | 2 models | High |
| 9.6 Real-time | ~3 (backend: 2, frontend: 1) | None | Medium |

---

## Practitioner-Focused Features (Performance, Win Rate & Consistency)

> These features come from real trader and sports bettor needs — the things that separate consistently profitable operators from everyone else. They are integrated across the phases above.

### Trading-Specific Enhancements

#### 1. Auto Trade Journal with AI Review
Every trade auto-journaled with entry reasoning, market conditions, regime state, and session timing. AI performs weekly/monthly behavioral reviews:
- "You overtrade on Mondays — 40% more trades, 15% lower win rate"
- "Your win rate drops 30% after a losing streak of 3+"
- "Your best entries are counter-trend pullbacks in trending regimes, but you keep trying breakouts in ranging markets"

**Implementation**: Extends Phase 9.2 analysis tool. `JournalService` captures trade context at execution time. AI review runs as a scheduled weekly digest.

#### 2. Monte Carlo Simulation
Backtest shows one outcome path. Monte Carlo randomizes trade order 1,000+ times to show the *distribution*:
- "There's a 12% chance of hitting 20% drawdown"
- "87% probability this strategy is profitable over 6 months"
- "Worst-case path: -28% drawdown before recovery"

**Implementation**: Extends `BacktestEngineService`. Reuses existing backtest trade list, shuffles entry order, runs N simulations, outputs percentile bands.

```typescript
interface MonteCarloResult {
  simulations: number;
  medianReturn: number;
  percentile5: number;   // worst 5% case
  percentile95: number;  // best 5% case
  maxDrawdownDistribution: { percentile: number; drawdown: number }[];
  probabilityOfProfit: number;
  probabilityOfRuin: number; // hitting max allowed drawdown
}
```

#### 3. Correlation & Exposure Dashboard
Real-time correlated exposure warnings:
- "You have 85% correlated exposure across EUR/USD long + GBP/USD long. Effective risk is 1.7x what your position size suggests"
- "A USD strengthening event would hit 3/4 of your active positions simultaneously"

**Implementation**: Extends existing portfolio correlation analytics. Runs on each new position open via notification bus hook.

#### 4. Session & Time Filtering Recommendations
AI identifies profitable time windows:
- "72% win rate during London/NY overlap vs 38% Asian session. Adding a time filter would improve Sharpe by 0.4"
- "Your strategy loses money on NFP Fridays. Consider auto-pausing 2 hours before high-impact news"

**Implementation**: Extends Phase 9.2 time analysis. Cross-references trade timestamps with economic calendar data.

#### 5. Drawdown Recovery Modeling
Not just "you're in a 15% drawdown" but:
- "Strategies with this win rate and R:R typically need 47 trades to recover from this drawdown"
- "At your current trade frequency, expect recovery in 3-4 weeks (median)"
- "Reducing position size by 50% during drawdowns historically cuts recovery time by 30%"

**Implementation**: Statistical model based on backtest equity curve analysis. Runs when drawdown alert fires.

#### 6. News & Event Awareness
Flag upcoming high-impact events that affect open strategies:
- "FOMC rate decision in 3 hours — your strategy historically loses 2.3x more during rate decisions"
- "ECB press conference tomorrow at 13:45 UTC — consider reducing exposure"
- "Your open EUR/USD position faces event risk in 4 hours"

**Implementation**: Economic calendar integration (free API: ForexFactory RSS or TradingEconomics). `EventRiskService` checks upcoming events against open positions. Hooks into alert system.

---

### Sports Betting-Specific Enhancements

#### 1. Closing Line Value (CLV) Tracking
**THE single most important metric for long-term profitability.** Track odds at bet placement vs closing odds:
- "Your CLV is +2.3% over 500 bets — you're consistently beating the market"
- "Your CLV has been declining over the last month: +4.1% → +1.8% → +0.3%. Your edge may be shrinking"
- "Bets placed >4 hours before kickoff have +3.8% CLV. Bets placed <1 hour have -0.5% CLV"

**Implementation**: Store `closingOdds` alongside `placedOdds` in bet records. BullMQ job snapshots closing odds. New `CLVAnalyticsService` computes rolling CLV with breakdowns.

```prisma
// Add to existing bet model
model PaperBet {
  // ... existing fields
  closingOdds    Float?    // captured just before event start
  clvPercent     Float?    // (closingImplied - placedImplied) / placedImplied
}
```

#### 2. Intelligent Bankroll Management
Live fractional Kelly with AI context:
- "Your edge on this market is 3.2%, Kelly says 4.1% of bankroll"
- "Given your current 8-loss streak (within normal variance), I'd recommend half-Kelly (2.0%)"
- "Your average stake is 3.5% of bankroll. Optimal is 2.1%. You're oversizing by 67%"

**Implementation**: Extends brainstorm tool. `BankrollService` tracks bankroll curve and recommends stake sizing with variance-adjusted Kelly.

#### 3. Streak & Variance Analysis
Bettors massively underestimate variance:
- "A bettor with your win rate (54%) and average odds (1.90) has a 23% chance of hitting a 15-bet losing streak in any 500-bet sample"
- "Your current 8-loss streak is well within normal variance — probability of this happening: 34%"
- "You need a minimum sample of 1,200 bets before your true win rate is statistically significant (current: 340 bets)"

**Implementation**: Statistical variance modeling using binomial distribution. Runs in analysis tool. Key metric: minimum sample size for statistical significance given win rate and odds.

#### 4. Line Movement Intelligence
Sharp money detection and line value decay:
- "Line moved from 2.10 to 1.85 in 20 minutes — likely sharp money on the favorite"
- "Your model had value at 2.10 but the current line (1.85) has no edge. Skip this bet"
- "This is a reverse line movement — public money on the away team but line moving toward home. Sharps disagree with the public"

**Implementation**: Extends existing odds tracking BullMQ job. `LineMovementService` tracks velocity and direction of odds changes. Alerts via notification bus.

#### 5. League & Market Specialization Analysis
Not all leagues are equally beatable:
- "Your model has +8% ROI on Premier League but -3% on Serie A"
- "Drop Serie A and Ligue 1. Focus on PL, Bundesliga, and Championship where you're profitable"
- "Your Over/Under model outperforms your Match Result model: +5.2% vs +1.1% ROI. Consider specializing"

**Implementation**: Extends Phase 9.2 analysis with grouped breakdowns by league, market type, and sport.

#### 6. Expected Value Visualization
Show the EV distribution for every bet opportunity:
- "Your model: 58% probability. Market implies: 52%. Edge: +6%"
- "Over 100 similar bets at this edge level, expected profit: +12 units (95% CI: -5 to +29)"
- "This is a 'B-grade' opportunity. You've had 47 of these — overall ROI: +4.2%"

**Implementation**: Frontend EV gauge component. Backend `EVCalculatorService` computes edge, expected value, and historical performance at similar edge levels.

---

### Cross-Lane Features (Both Trading & Sports Betting)

#### 1. Discipline & Rule Adherence Tracker
The #1 killer of both traders and bettors is breaking their own rules:
- "You've deviated from strategy rules 4 times this week: 2 oversized positions, 1 trade outside session, 1 added to a loser"
- "P&L on rule-following trades: +$340. P&L on rule-breaking: -$520"
- "Your discipline score this month: 78% (down from 91% last month)"

**Implementation**: `DisciplineService` defines rules per strategy (max position size, allowed sessions, max trades/day). Compares actual execution against rules. Weekly digest via copilot.

```typescript
interface DisciplineRule {
  type: 'max_position_size' | 'max_trades_per_day' | 'allowed_sessions' | 'max_concurrent' | 'max_daily_loss';
  value: number | string[];
  description: string;
}

interface DisciplineReport {
  totalTrades: number;
  rulesFollowed: number;
  rulesViolated: number;
  violations: { rule: DisciplineRule; tradeId: string; details: string }[];
  pnlOnCompliant: number;
  pnlOnViolations: number;
  disciplineScore: number; // 0-100
}
```

#### 2. Equity Curve Quality Analysis
Win rate alone is misleading. A 60% win rate with wild swings is worse than 55% with smooth growth:
- "Your equity curve R-squared is 0.72 (good but not great). Target: >0.85"
- "Equity smoothness improved 15% after adding the regime filter"
- "Your strategy has a linearity ratio of 0.68 — comparable to top-quartile strategies on the platform"

**Implementation**: `EquityCurveService` computes R-squared, linearity ratio, Ulcer Index, and pain ratio on equity curves. Used in analysis and comparison tools.

#### 3. Scenario Stress Testing
Test portfolio against historical black swan events:
- "If EUR/USD drops 5% in a day (like Brexit), your portfolio would lose approximately $2,400"
- "Your sports portfolio is 70% exposed to Premier League. If PL postpones a gameweek (like COVID), 70% of your active bets are void"
- "Flash crash scenario: your stop losses would slip approximately 3x more than backtested"

**Implementation**: Library of historical shock events. `StressTestService` applies shocks to current portfolio positions. Results surfaced in copilot analysis.

#### 4. Compounding & Growth Projections
Realistic projections based on actual (not backtested) results:
- "At your current performance, compounding at 2% risk per trade: $10k → $14.2k in 6 months (median)"
- "Range: $8.1k (5th percentile) to $19.8k (95th percentile)"
- "To reach your goal of $25k, you need either 18 months at current performance or a 40% improvement in edge"

**Implementation**: Uses Monte Carlo output + current bankroll/equity. `ProjectionService` models growth scenarios. Frontend chart component.

#### 5. Tilt & Overtrading Detection
Real-time behavioral anomaly detection:
- "You've placed 5 bets in the last 20 minutes — 3x your normal rate"
- "Your win rate when rapid-firing: 31% vs 56% normally. Consider taking a break"
- "Position size increased 2x after last 2 losses — classic loss-chasing pattern detected"
- "You're trading outside your normal hours (3 AM). Historical win rate at these hours: 22%"

**Implementation**: `TiltDetectorService` monitors trade/bet frequency, position sizing trends, and timing patterns in real-time. Triggers via notification bus. Non-intrusive notifications — warns but never blocks.

#### 6. Performance Attribution
Understand *why* you're profitable or not:
- "63% of your profits came from 3 trades during high-volatility breakouts"
- "Remove your worst 5% of trades and your Sharpe doubles from 0.8 to 1.6"
- "Your edge comes from entry timing, not exit timing. Consider tightening stops"
- "In sports: 80% of your ROI comes from underdogs >3.00 odds. Your favorite bets (<1.50) are -7% ROI"

**Implementation**: Extends Phase 9.2 analysis. `AttributionService` segments P&L by trade characteristics, identifies key profit/loss drivers.

---

## Implementation Priority (Updated)

```
Phase 9.1 (Chat Interface)           ← Foundation
    │
    ├── Phase 9.2 (Analysis)          ← Core analysis + journal + attribution
    │       │                            + discipline tracking + equity curve
    │       │
    │       ├── Phase 9.3 (Prediction) ← Regime + Monte Carlo + CLV
    │       │                            + stress testing + projections
    │       │
    │       └── Phase 9.2b (Sports)    ← CLV tracking + variance analysis
    │                                    + league specialization + EV calc
    │
    ├── Phase 9.4 (Brainstorm)        ← Strategy ideas + bankroll mgmt
    │                                    + session filtering + what-if
    │
    └── Phase 9.5 (Learning)          ← User profiles + outcome tracking
            │                            + tilt detection
            │
            └── Phase 9.6 (Real-time)  ← Signal commentary + news awareness
                                         + line movement + exposure alerts
```

---

## Key Technical Decisions

### 1. Streaming: SSE vs WebSocket
**Decision**: SSE for AI responses, WebSocket for live notifications.
**Reason**: SSE is simpler for request-response streaming. WebSocket already exists for notifications. No need to multiplex.

### 2. Context Window Management
**Decision**: Sliding window with summarization.
**Reason**: Long conversations will exceed token limits. After N messages, older messages get summarized by a fast model (Haiku) and compressed into a system-level summary.

### 3. LLM Provider Selection
**Decision**: Use existing load balancer. Default to best available (Claude for analysis, GPT-4 for brainstorming, Gemini for fast insights).
**Reason**: Leverage existing multi-provider infrastructure. Different providers have different strengths.

### 4. Tool Use Pattern
**Decision**: Tools are internal (backend calls), not LLM function calling.
**Reason**: More control, deterministic data fetching. LLM gets data as context, not as tool calls. Reduces hallucination risk.

### 5. Cost Control
**Decision**: Rate limit copilot usage per user tier. Cache common insights. Use fast models for simple queries.
**Reason**: LLM calls are expensive. Tiered access prevents abuse. Caching reduces redundant calls.
