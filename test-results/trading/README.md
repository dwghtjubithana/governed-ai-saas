# Trading Strategy Test Runs

This folder stores batch backtest outputs and summaries for the trading lane.

## Files
- `backtest-batch-<batchId>.json`: Raw run results (status + metrics per case)
- `strategy-test-summary-<batchId>.md`: Summary tables (top by Sharpe/expectancy)

## Scripts
- `apps/api/scripts/trading/seed-broker-profiles.ts`
- `apps/api/scripts/trading/run-backtest-batch.ts`
- `apps/api/scripts/trading/generate-strategy-test-summary.ts`

## Common usage
- Seed broker profiles
- Run batch backtests
- Generate summary report
