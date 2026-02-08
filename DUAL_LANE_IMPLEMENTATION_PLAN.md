# DUAL LANE IMPLEMENTATION PLAN

> **Last Updated**: 2026-02-04  
> **Phase**: 8.2  
> **Scope**: Governed execution focused on `trading` and `sports` lanes

---

## 1) Objective

Build a lane-aware governed AI platform where:
- `trading` lane handles MT5/MQL5 strategy workflows with deterministic risk gates.
- `sports` lane handles sports betting workflows with deterministic odds/EV/risk gates.
- shared orchestrator/governance infrastructure remains generic and reusable.

---

## 2) Non-Goals (for Phase 8.2)

- No direct live auto-trading by default.
- No direct bookmaker auto-bet placement by default.
- No expansion to additional domains before lane reliability targets are met.

---

## 3) Architecture Delta

### Shared Core (keep, extend)
- `orchestrator`: add lane-aware contracts and routing.
- `governance/policy`: add deterministic lane gates.
- `usage/audit/notifications`: add lane tags and phase-level reporting.
- `admin`: add lane configuration and profile management.

### New Lane Modules
- `apps/api/src/modules/lanes/trading/*`
- `apps/api/src/modules/lanes/sports/*`

### New Shared Lane Contracts
- `apps/api/src/modules/lanes/lane.types.ts`
- `apps/api/src/modules/lanes/lane-registry.service.ts`
- `apps/api/src/modules/lanes/lane.module.ts`

---

## 4) Implementation Workstreams

### Workstream A: Lane-Aware Orchestrator Contracts

### Deliverables
1. Add `lane` to workflow start payload and persisted workflow metadata.
2. Add lane-specific phase context:
- `domainContext`
- `executionProfile`
- `riskPolicyVersion`
3. Route execution to lane handlers via lane registry.

### Acceptance Criteria
1. Workflow without `lane` is rejected with clear validation error.
2. `lane=trading` and `lane=sports` both run through shared phases using lane adapters.
3. Existing core deterministic tests remain green.

---

### Workstream B: Trading Lane (MT5/MQL5)

### Deliverables
1. Trading domain models:
- `BrokerProfile` (symbols, digits, spread type, min/max lot, step, stop level, session windows)
- `TradingRiskPolicy` (max drawdown, max exposure, slippage/spread thresholds)
- `StrategySpec` (timeframe, entry/exit, risk model, filters)
2. MT5 connector abstraction:
- `TradingExecutionPort` interface
- `Mt5ConnectorMock` for deterministic tests
- `Mt5ConnectorLocal` placeholder contract for later live integration
3. Deterministic gates:
- spread/slippage gate
- lot size/step validation
- drawdown and exposure gate
- paper-only promotion gate

### Acceptance Criteria
1. Invalid broker/strategy combinations fail before LLM-heavy steps.
2. Paper simulation required before promotion.
3. Trading lane has mocked e2e coverage for approve/reject flows.

---

### Workstream C: Sports Lane

### Deliverables
1. Sports domain models:
- `BookmakerProfile` (limits, delay, settlement rules, market availability)
- `BettingRiskPolicy` (bankroll %, max per event/day/market, correlation caps)
- `BetSpec` (market type, odds format, implied probability, EV assumptions)
2. Deterministic calculators:
- odds normalization
- implied probability
- vig/overround
- expected value
3. Deterministic gates:
- min edge threshold
- max stake and bankroll exposure limits
- market suspension/void-risk guard
- simulation-only promotion gate

### Acceptance Criteria
1. Sports lane rejects negative EV or policy-violating bets deterministically.
2. Simulation history required before higher-risk mode.
3. Sports lane has mocked e2e coverage for approve/reject flows.

---

### Workstream D: Observability, Cost, and Debuggability

### Deliverables
1. Lane-tagged telemetry events per phase (`planning`, `generation`, `validation`, `delivery`).
2. Per-lane run summary:
- total tokens
- cost estimate
- latency by phase
- rejection reasons
3. Token waste diagnostics:
- repeated retries
- oversized context injection
- low-value phase calls

### Acceptance Criteria
1. Every workflow has a lane-specific audit summary.
2. Top token sinks are visible for each failed/expensive run.
3. Debug trace can identify root-cause phase in <5 minutes manually.

---

### Workstream E: Test Plan ("every corner")

### Test Layers
1. Unit tests
- all calculators and policy gates
- lane adapter routing behavior
2. Integration tests
- orchestrator + lane adapters + policy engine
- failure-mode contract tests
3. E2E core (deterministic)
- mocked providers, mocked MT5, mocked bookmaker
- no external key dependency
4. E2E llm (provider-dependent)
- same paths with real provider calls
- nightly/non-blocking profile

### Scenario Matrix (minimum)
1. Happy path (trading + sports)
2. Invalid profile config
3. Budget exhaustion mid-phase
4. Policy gate rejection
5. Retry + resume after transient failure
6. Promotion gate blocked (paper/sim not sufficient)
7. High token usage detection and warning
8. Deterministic parity check across repeated runs

### Reliability Targets
1. Core e2e pass rate: >= 95% on CI.
2. Mean time to identify failing phase: <= 5 minutes from report.
3. Lane gate false-positive rate: < 5% on curated scenarios.

---

## 5) Delivery Sequence (Execution Order)

1. Contracts first
- lane types, DTO validation, orchestrator routing
2. Trading skeleton
- models, policy gates, mocked execution
3. Sports skeleton
- models, calculators, policy gates, mocked execution
4. Observability and cost reports
- lane-tagged metrics and audit summaries
5. Test matrix rollout
- unit -> integration -> core e2e -> llm e2e

---

## 6) Risks and Mitigations

1. Risk: Domain complexity hidden in prompts
- Mitigation: move rules into deterministic calculators/gates.

2. Risk: Rising token costs from parallel lane logic
- Mitigation: run policy prechecks before LLM calls; enforce per-phase caps.

3. Risk: False confidence from backtest overfitting
- Mitigation: require out-of-sample checks and regime variance criteria.

4. Risk: Operational drift (broker/bookmaker behavior changes)
- Mitigation: profile versioning + periodic validation tasks.

5. Risk: Debugging friction from multiple async services
- Mitigation: correlation IDs, structured phase logs, failure taxonomy.

---

## 7) Definition of Done for Phase 8.2

1. Lane-aware orchestration deployed in API.
2. Trading and sports lane modules implemented with deterministic gates.
3. Core deterministic e2e profile is stable and passing.
4. Lane-level audit and token-cost reports generated automatically.
5. Project docs updated (`PROJECT_STATE.md`, `ROADMAP.md`, audit docs).

---

## 8) Immediate Next Tasks (Start Now)

1. Create lane contracts + registry + DTO validation.
2. Scaffold `trading` and `sports` modules with empty adapters and tests.
3. Implement first deterministic gate in each lane:
- trading: spread/slippage + lot validation
- sports: implied probability + EV threshold
4. Add lane-tagged fields to existing audit summary output.
5. Add two core mocked e2e specs:
- `workflow-trading.mocked.e2e-spec.ts`
- `workflow-sports.mocked.e2e-spec.ts`
