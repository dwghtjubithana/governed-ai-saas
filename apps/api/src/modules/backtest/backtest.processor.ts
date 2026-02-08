import { Worker } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import { backtestQueue, shutdownBacktestQueue } from './backtest.queue';
import { BacktestEngineService } from './backtest-engine.service';
import { MarketDataService } from '../market-data/market-data.service';
import { SignalGeneratorService } from './signal-generator.service';
import { TradeSimulatorService } from './trade-simulator.service';
import { MetricsCalculatorService } from './metrics-calculator.service';
import { IndicatorsService } from './indicators.service';
import { MultiTimeframeService } from './multi-timeframe.service';
import { RegimeDetectorService } from './regime-detector.service';
import { PositionSizerService } from './position-sizer.service';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * BullMQ worker for backtest jobs.
 * Creates its own PrismaClient outside NestJS DI (same pattern as turns.processor.ts).
 */
const prisma = new PrismaClient() as unknown as PrismaService;

// Create service instances manually (outside NestJS DI)
const marketDataService = new MarketDataService(prisma);
const indicatorsService = new IndicatorsService();
const signalGeneratorService = new SignalGeneratorService(indicatorsService);
const tradeSimulatorService = new TradeSimulatorService();
const metricsCalculatorService = new MetricsCalculatorService();
const multiTimeframeService = new MultiTimeframeService(indicatorsService);
const regimeDetectorService = new RegimeDetectorService(indicatorsService);
const positionSizerService = new PositionSizerService(indicatorsService);
const backtestEngine = new BacktestEngineService(
  prisma,
  marketDataService,
  signalGeneratorService,
  tradeSimulatorService,
  metricsCalculatorService,
  multiTimeframeService,
  regimeDetectorService,
  positionSizerService,
);

export const backtestWorker = new Worker(
  'backtests',
  async (job) => {
    const { backtestId } = job.data;
    console.log(`[Backtest Worker] Processing backtest ${backtestId}`);
    await backtestEngine.runBacktest(backtestId);
    console.log(`[Backtest Worker] Completed backtest ${backtestId}`);
  },
  {
    connection: backtestQueue.opts.connection,
    concurrency: 2,
  },
);

backtestWorker.on('failed', async (job, error) => {
  const backtestId = job?.data?.backtestId;
  console.error(
    `[Backtest Worker] Job failed for backtest ${backtestId}: ${error.message}`,
  );

  // Update the run status to failed if not already
  if (backtestId) {
    try {
      await prisma.backtestRun.update({
        where: { id: backtestId },
        data: {
          status: 'failed',
          error: error.message,
          completedAt: new Date(),
          progress: 100,
        },
      });
    } catch {
      // Best effort
    }
  }
});

export async function shutdownBacktestWorker(): Promise<void> {
  await backtestWorker.close();
  await shutdownBacktestQueue();
  await (prisma as unknown as PrismaClient).$disconnect();
}
