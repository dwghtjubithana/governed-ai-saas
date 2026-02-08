import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { SportsBacktestService, SportsBacktestConfig } from '../../src/modules/sports-data/sports-backtest.service';
import { EloModelService } from '../../src/modules/sports-data/models/elo-model.service';
import { PoissonModelService } from '../../src/modules/sports-data/models/poisson-model.service';
import { ValueFinderService } from '../../src/modules/sports-data/models/value-finder.service';
import { TeamStatsService } from '../../src/modules/sports-data/team-stats.service';

const prisma = new PrismaClient();

type SportsMatrixConfig = {
  batchId?: string;
  sports: string[];
  leagues?: string[];
  markets: Array<'h2h' | 'spreads' | 'totals'>;
  startDate?: string | null;
  endDate?: string | null;
  baseConfig?: Record<string, unknown>;
  models: Array<'elo' | 'poisson' | 'composite'>;
};

function loadMatrix(configPath: string): SportsMatrixConfig {
  const raw = fs.readFileSync(configPath, 'utf8');
  return JSON.parse(raw) as SportsMatrixConfig;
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
    throw new Error('Set ORG_ID or ORG_SLUG to run sports batch backtests.');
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
    where: { organizationId, name: 'Sports Batch Test', lane: 'sports' },
    include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
  });

  if (existing && existing.versions.length > 0) {
    return { strategyId: existing.id, versionId: existing.versions[0].id };
  }

  const strategy = await prisma.strategy.create({
    data: {
      organizationId,
      name: 'Sports Batch Test',
      description: 'Auto-generated strategy for sports batch backtests',
      lane: 'sports',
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
  const batchId = (matrix.batchId ?? `sports-batch-${formatDate(new Date())}`).replace(
    '${DATE}',
    formatDate(new Date()),
  );

  const baseConfig = matrix.baseConfig ?? {};
  const cases = [] as Array<{ label: string; config: Record<string, unknown> }>;

  for (const sport of matrix.sports) {
    const leagues = matrix.leagues?.length ? matrix.leagues : ['default'];
    for (const league of leagues) {
      for (const model of matrix.models) {
        const config: Record<string, unknown> = {
          ...baseConfig,
          sport,
          league: league === 'default' ? undefined : league,
          model,
          allowedMarkets: matrix.markets,
          batchId,
        };
        if (matrix.startDate) config.startDate = matrix.startDate;
        if (matrix.endDate) config.endDate = matrix.endDate;

        const label = `${sport}-${league}-${model}`;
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

  const eloModel = new EloModelService();
  const poissonModel = new PoissonModelService();
  const valueFinder = new ValueFinderService();
  const teamStats = new TeamStatsService(prisma as any, eloModel);
  const sportsBacktest = new SportsBacktestService(
    prisma as any,
    eloModel,
    poissonModel,
    valueFinder,
    teamStats,
  );

  const results: Array<Record<string, unknown>> = [];

  for (const entry of cases) {
    const config = entry.config as SportsBacktestConfig;
    const run = await sportsBacktest.runSportsBacktestRun(versionId, {
      sport: String(config.sport),
      league: config.league,
      model: config.model,
      stakingMethod: config.stakingMethod ?? 'flat',
      baseStake: Number(config.baseStake ?? 10),
      initialBankroll: Number(config.initialBankroll ?? 1000),
      minEdge: Number(config.minEdge ?? 0.03),
      minConfidence:
        typeof config.minConfidence === 'number' ? config.minConfidence : undefined,
      allowedMarkets: config.allowedMarkets as Array<'h2h' | 'spreads' | 'totals'>,
      allowedBookmakers: config.allowedBookmakers,
      maxOddsAgeMinutes:
        typeof config.maxOddsAgeMinutes === 'number' ? config.maxOddsAgeMinutes : undefined,
      startDate: config.startDate,
      endDate: config.endDate,
    });

    results.push({
      id: run.id,
      label: entry.label,
      status: run.status,
      metrics: run.metrics,
    });
  }

  const outputDir = path.resolve(process.cwd(), 'test-results/sports');
  fs.mkdirSync(outputDir, { recursive: true });

  const outputPath = path.join(outputDir, `sports-batch-${batchId}.json`);
  fs.writeFileSync(
    outputPath,
    JSON.stringify({ batchId, createdAt: new Date().toISOString(), results }, null, 2),
  );

  console.log(`Sports batch ${batchId} complete. Results saved to ${outputPath}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
