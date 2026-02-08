import fs from 'fs';
import path from 'path';

type BatchResult = {
  id: string;
  label: string;
  status?: string | null;
  metrics?: Record<string, unknown> | null;
  error?: string | null;
};

type BatchFile = {
  batchId: string;
  createdAt: string;
  results: BatchResult[];
};

function parseArgs() {
  const args = process.argv.slice(2);
  const batchIdIdx = args.findIndex((arg) => arg === '--batch-id');
  const batchId = batchIdIdx >= 0 ? args[batchIdIdx + 1] : null;
  const inputPathIdx = args.findIndex((arg) => arg === '--input');
  const inputPath = inputPathIdx >= 0 ? args[inputPathIdx + 1] : null;
  return { batchId, inputPath };
}

function loadBatch(inputPath: string): BatchFile {
  const raw = fs.readFileSync(inputPath, 'utf8');
  return JSON.parse(raw) as BatchFile;
}

function pickLatestBatchFile(dir: string): string | null {
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((f) => f.startsWith('backtest-batch-') && f.endsWith('.json'));
  if (files.length === 0) return null;
  const sorted = files.sort();
  return path.join(dir, sorted[sorted.length - 1]);
}

function toNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function summarize(batch: BatchFile): string {
  const rows = batch.results
    .filter((r) => r.status === 'completed' && r.metrics)
    .map((r) => {
      const metrics = r.metrics ?? {};
      return {
        label: r.label,
        sharpe: toNumber(metrics['sharpeRatio']),
        sortino: toNumber(metrics['sortinoRatio']),
        expectancy: toNumber(metrics['expectancy']),
        maxDrawdown: toNumber(metrics['maxDrawdown']),
        roi: toNumber(metrics['roi']),
        totalTrades: toNumber(metrics['totalTrades']),
      };
    });

  const totalRuns = batch.results.length;
  const completedRuns = rows.length;
  const failedRuns = batch.results.filter((r) => r.status === 'failed').length;

  const topBySharpe = [...rows]
    .filter((r) => r.sharpe !== null)
    .sort((a, b) => (b.sharpe ?? 0) - (a.sharpe ?? 0))
    .slice(0, 10);

  const topByExpectancy = [...rows]
    .filter((r) => r.expectancy !== null)
    .sort((a, b) => (b.expectancy ?? 0) - (a.expectancy ?? 0))
    .slice(0, 10);

  const lines: string[] = [];
  lines.push(`# Strategy Test Summary`);
  lines.push('');
  lines.push(`Batch: ${batch.batchId}`);
  lines.push(`Created: ${batch.createdAt}`);
  lines.push(`Runs: ${totalRuns} total, ${completedRuns} completed, ${failedRuns} failed`);
  lines.push('');

  lines.push('## Top 10 by Sharpe');
  lines.push('');
  lines.push('| Rank | Label | Sharpe | Sortino | Expectancy | Max DD | ROI | Trades |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  topBySharpe.forEach((row, idx) => {
    lines.push(
      `| ${idx + 1} | ${row.label} | ${row.sharpe ?? ''} | ${row.sortino ?? ''} | ${row.expectancy ?? ''} | ${row.maxDrawdown ?? ''} | ${row.roi ?? ''} | ${row.totalTrades ?? ''} |`,
    );
  });

  lines.push('');
  lines.push('## Top 10 by Expectancy');
  lines.push('');
  lines.push('| Rank | Label | Sharpe | Sortino | Expectancy | Max DD | ROI | Trades |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  topByExpectancy.forEach((row, idx) => {
    lines.push(
      `| ${idx + 1} | ${row.label} | ${row.sharpe ?? ''} | ${row.sortino ?? ''} | ${row.expectancy ?? ''} | ${row.maxDrawdown ?? ''} | ${row.roi ?? ''} | ${row.totalTrades ?? ''} |`,
    );
  });

  return lines.join('\n');
}

function main() {
  const { batchId, inputPath } = parseArgs();
  const resultsDir = path.resolve(process.cwd(), 'test-results/trading');

  let filePath = inputPath ? path.resolve(inputPath) : null;

  if (!filePath && batchId) {
    filePath = path.join(resultsDir, `backtest-batch-${batchId}.json`);
  }

  if (!filePath) {
    filePath = pickLatestBatchFile(resultsDir);
  }

  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('No batch results found. Provide --input or --batch-id.');
  }

  const batch = loadBatch(filePath);
  const summary = summarize(batch);

  const outputPath = path.join(resultsDir, `strategy-test-summary-${batch.batchId}.md`);
  fs.writeFileSync(outputPath, summary);

  console.log(`Summary written to ${outputPath}`);
}

main();
