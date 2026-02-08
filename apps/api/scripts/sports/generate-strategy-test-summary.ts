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
  const files = fs.readdirSync(dir).filter((f) => f.startsWith('sports-batch-') && f.endsWith('.json'));
  if (files.length === 0) return null;
  const sorted = files.sort();
  return path.join(dir, sorted[sorted.length - 1]);
}

function summarize(batch: BatchFile): string {
  const rows = batch.results.map((r) => {
    const metrics = r.metrics ?? {};
    return {
      label: r.label,
      totalEvents: metrics['totalEvents'],
      betsPlaced: metrics['betsPlaced'],
      roi: metrics['roi'],
      yield: metrics['yield'],
      accuracy: metrics['accuracy'],
      maxDrawdown: metrics['maxDrawdown'],
      avgClv: metrics['avgClv'],
      clvPositiveRate: metrics['clvPositiveRate'],
      avgOddsAgeMinutes: metrics['avgOddsAgeMinutes'],
      skippedNoFreshOdds: metrics['skippedNoFreshOdds'],
      skippedLowConfidence: metrics['skippedLowConfidence'],
    };
  });

  const totalRuns = batch.results.length;
  const completedRuns = batch.results.filter((r) => r.status === 'completed').length;
  const failedRuns = batch.results.filter((r) => r.status === 'failed').length;

  const lines: string[] = [];
  lines.push(`# Sports Strategy Test Summary`);
  lines.push('');
  lines.push(`Batch: ${batch.batchId}`);
  lines.push(`Created: ${batch.createdAt}`);
  lines.push(`Runs: ${totalRuns} total, ${completedRuns} completed, ${failedRuns} failed`);
  lines.push('');

  lines.push('## Runs');
  lines.push('');
  lines.push('| Label | Events | Bets | ROI | Yield | Accuracy | Max DD | Avg CLV | CLV+ Rate | Avg Odds Age (min) | Skipped (Stale) | Skipped (Low Conf) |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  rows.forEach((row) => {
    lines.push(
      `| ${row.label} | ${row.totalEvents ?? ''} | ${row.betsPlaced ?? ''} | ${row.roi ?? ''} | ${row.yield ?? ''} | ${row.accuracy ?? ''} | ${row.maxDrawdown ?? ''} | ${row.avgClv ?? ''} | ${row.clvPositiveRate ?? ''} | ${row.avgOddsAgeMinutes ?? ''} | ${row.skippedNoFreshOdds ?? ''} | ${row.skippedLowConfidence ?? ''} |`,
    );
  });

  return lines.join('\n');
}

function main() {
  const { batchId, inputPath } = parseArgs();
  const resultsDir = path.resolve(process.cwd(), 'test-results/sports');

  let filePath = inputPath ? path.resolve(inputPath) : null;

  if (!filePath && batchId) {
    filePath = path.join(resultsDir, `sports-batch-${batchId}.json`);
  }

  if (!filePath) {
    filePath = pickLatestBatchFile(resultsDir);
  }

  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('No batch results found. Provide --input or --batch-id.');
  }

  const batch = loadBatch(filePath);
  const summary = summarize(batch);

  const outputPath = path.join(resultsDir, `sports-test-summary-${batch.batchId}.md`);
  fs.writeFileSync(outputPath, summary);

  console.log(`Summary written to ${outputPath}`);
}

main();
