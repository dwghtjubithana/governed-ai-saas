import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { BacktestEngineService } from '../../src/modules/backtest/backtest-engine.service';
import { MarketDataService } from '../../src/modules/market-data/market-data.service';
import { SignalGeneratorService } from '../../src/modules/backtest/signal-generator.service';
import { TradeSimulatorService } from '../../src/modules/backtest/trade-simulator.service';
import { MetricsCalculatorService } from '../../src/modules/backtest/metrics-calculator.service';
import { MultiTimeframeService } from '../../src/modules/backtest/multi-timeframe.service';
import { RegimeDetectorService } from '../../src/modules/backtest/regime-detector.service';
import { PositionSizerService } from '../../src/modules/backtest/position-sizer.service';
import { IndicatorsService } from '../../src/modules/backtest/indicators.service';

const prisma = new PrismaClient();

type StrategyMatrixConfig = {
  batchId?: string;
  symbols: string[];
  timeframes: string[];
  startDate?: string | null;
  endDate?: string | null;
  baseConfig?: Record<string, unknown>;
  strategies: Array<{ strategyType: string; params?: Record<string, unknown> }>;
};

function loadMatrix(configPath: string): StrategyMatrixConfig {
  const raw = fs.readFileSync(configPath, 'utf8');
  return JSON.parse(raw) as StrategyMatrixConfig;
}

function formatDate(value: Date): string {
  const y = value.getFullYear();
  const m = String(value.getMonth() + 1).padStart(2, '0');
  const d = String(value.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function resolveOrganizationId(): Promise<string> {
  const orgId = process.env.ORG_ID;
  if (orgId) return orgId;

  const orgSlug = process.env.ORG_SLUG;
  if (!orgSlug) {
    throw new Error('Set ORG_ID or ORG_SLUG to run batch backtests.');
  }

  const org = await prisma.organization.findFirst({ where: { slug: orgSlug } });
  if (!org) {
    throw new Error(`Organization slug not found: ${orgSlug}`);
  }

  return org.id;
}

async function resolveUserId(): Promise<string | null> {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (adminEmail) {
    const user = await prisma.user.findFirst({ where: { email: adminEmail } });
    return user?.id ?? null;
  }

  const superAdmin = await prisma.user.findFirst({
    where: { role: 'super_admin' },
    orderBy: { createdAt: 'asc' },
  });

  return superAdmin?.id ?? null;
}

async function ensureTestStrategy(organizationId: string, createdById: string | null) {
  const existing = await prisma.strategy.findFirst({
    where: { organizationId, name: 'Trading Batch Test', lane: 'trading' },
    include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
  });

  if (existing && existing.versions.length > 0) {
    return { strategyId: existing.id, versionId: existing.versions[0].id };
  }

  const strategy = await prisma.strategy.create({
    data: {
      organizationId,
      name: 'Trading Batch Test',
      description: 'Auto-generated strategy for batch backtests',
      lane: 'trading',
      createdById: createdById ?? undefined,
      currentVersion: 1,
    },
  });

  const version = await prisma.strategyVersion.create({
    data: {
      strategyId: strategy.id,
      version: 1,
      label: 'v1',
      summary: 'Batch test base version',
      config: {},
      metrics: {},
      createdById: createdById ?? undefined,
      isPromoted: true,
      promotedAt: new Date(),
    },
  });

  return { strategyId: strategy.id, versionId: version.id };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  const configPath = process.env.MATRIX_CONFIG
    ? path.resolve(process.env.MATRIX_CONFIG)
    : path.resolve(__dirname, 'strategy-test-matrix.json');

  const matrix = loadMatrix(configPath);
  const organizationId = await resolveOrganizationId();
  const userId = await resolveUserId();
  const batchId = (matrix.batchId ?? `trading-batch-${formatDate(new Date())}`).replace(
    '${DATE}',
    formatDate(new Date()),
  );

  const baseConfig = matrix.baseConfig ?? {};
  const cases = [] as Array<{ label: string; config: Record<string, unknown> }>;

  for (const symbol of matrix.symbols) {
    for (const timeframe of matrix.timeframes) {
      for (const strat of matrix.strategies) {
        const config: Record<string, unknown> = {
          ...baseConfig,
          ...(strat.params ?? {}),
          pair: symbol,
          timeframe,
          strategyType: strat.strategyType,
          batchId,
        };
        if (matrix.startDate) config.startDate = matrix.startDate;
        if (matrix.endDate) config.endDate = matrix.endDate;

        const label = `${symbol}-${timeframe}-${strat.strategyType}`;
        cases.push({ label, config });
      }
    }
  }

  if (dryRun) {
    console.log(`Dry run: ${cases.length} cases for batch ${batchId}`);
    console.log(cases.map((c) => `- ${c.label}`).join('\n'));
    return;
  }

  const { versionId } = await ensureTestStrategy(organizationId, userId);

  const indicators = new IndicatorsService();
  const marketData = new MarketDataService(prisma as any);
  const signalGenerator = new SignalGeneratorService(indicators);
  const tradeSimulator = new TradeSimulatorService();
  const metricsCalculator = new MetricsCalculatorService();
  const multiTimeframe = new MultiTimeframeService(indicators);
  const regimeDetector = new RegimeDetectorService(indicators);
  const positionSizer = new PositionSizerService(indicators);
  const backtestEngine = new BacktestEngineService(
    prisma as any,
    marketData,
    signalGenerator,
    tradeSimulator,
    metricsCalculator,
    multiTimeframe,
    regimeDetector,
    positionSizer,
  );

  const results: Array<Record<string, unknown>> = [];

  for (const entry of cases) {
    const run = await prisma.backtestRun.create({
      data: {
        strategyVersionId: versionId,
        status: 'queued',
        config: entry.config,
        summary: `Batch ${batchId}: ${entry.label}`,
        progress: 0,
      },
    });

    await backtestEngine.runBacktest(run.id);

    const updated = await prisma.backtestRun.findUnique({
      where: { id: run.id },
    });

    results.push({
      id: run.id,
      label: entry.label,
      status: updated?.status,
      metrics: updated?.metrics,
      error: updated?.error,
    });

  }

  const outputDir = path.resolve(process.cwd(), 'test-results/trading');
  fs.mkdirSync(outputDir, { recursive: true });

  const outputPath = path.join(outputDir, `backtest-batch-${batchId}.json`);
  fs.writeFileSync(
    outputPath,
    JSON.stringify({ batchId, createdAt: new Date().toISOString(), results }, null, 2),
  );

  console.log(`Batch ${batchId} complete. Results saved to ${outputPath}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
