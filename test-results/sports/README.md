# Sports Strategy Test Runs

This folder stores batch backtest outputs and summaries for the sports lane.

## Files
- `sports-batch-<batchId>.json`: Raw run results (status + metrics per case)
- `sports-test-summary-<batchId>.md`: Summary tables

## Scripts
- `apps/api/scripts/sports/seed-bookmaker-profiles.ts`
- `apps/api/scripts/sports/run-backtest-batch.ts`
- `apps/api/scripts/sports/generate-strategy-test-summary.ts`

## Common usage
- Seed bookmaker profiles
- Run batch backtests
- Generate summary report
