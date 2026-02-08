import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SportsDataService } from '../sports-data/sports-data.service';
import { AlertsService } from '../alerts/alerts.service';
import { BettingModel } from '../sports-data/sports-data.types';
import {
  PaperBettingConfig,
  PaperBettingState,
  PaperBettingTickResult,
  GeneratedEvent,
  GeneratedSelection,
  DEFAULT_PAPER_BETTING_CONFIG,
} from './paper-betting.types';

// ─── Event generation pools ────────────────────────────────────────

const HOME_TEAMS = [
  'Arsenal', 'Barcelona', 'Bayern Munich', 'Chelsea', 'Inter Milan',
  'Juventus', 'Liverpool', 'Man City', 'Man United', 'PSG',
  'Real Madrid', 'AC Milan', 'Dortmund', 'Atletico Madrid', 'Napoli',
  'Tottenham', 'Roma', 'Ajax', 'Benfica', 'Porto',
];

const AWAY_TEAMS = [
  'Wolves', 'Villarreal', 'Leverkusen', 'Aston Villa', 'Lazio',
  'Fiorentina', 'Everton', 'Brighton', 'Crystal Palace', 'Lens',
  'Sevilla', 'Valencia', 'Atalanta', 'Monaco', 'Marseille',
  'West Ham', 'Bologna', 'Feyenoord', 'Sporting CP', 'Braga',
];

@Injectable()
export class PaperBettingEngineService {
  private readonly logger = new Logger(PaperBettingEngineService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(SportsDataService)
    private readonly sportsData?: SportsDataService,
    @Optional() @Inject(AlertsService)
    private readonly alertsService?: AlertsService,
  ) {}

  async initializeAccount(
    deploymentId: string,
    config: PaperBettingConfig,
  ): Promise<void> {
    const bankroll = config.initialBankroll ?? 1000;
    await this.prisma.bettingAccount.create({
      data: {
        deploymentId,
        initialBankroll: bankroll,
        bankroll,
        peakBankroll: bankroll,
      },
    });
    this.logger.log(
      `Initialized betting account for deployment ${deploymentId} with $${bankroll}`,
    );
  }

  async processTick(
    deploymentId: string,
  ): Promise<PaperBettingTickResult | null> {
    // 1. Load deployment with relations
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: {
        strategyVersion: { include: { strategy: true } },
        bettingAccount: true,
      },
    });

    if (!deployment) {
      this.logger.warn(`Deployment ${deploymentId} not found`);
      return null;
    }

    if (deployment.status !== 'running') return null;

    if (!deployment.bettingAccount) {
      this.logger.warn(`No betting account for deployment ${deploymentId}`);
      return null;
    }

    const account = deployment.bettingAccount;
    const config = this.extractConfig(deployment);
    const state = this.getState(deployment);

    // 2. Reset daily P&L if midnight UTC passed
    if (this.shouldResetDailyPnl(account.dailyPnlResetAt)) {
      await this.prisma.bettingAccount.update({
        where: { id: account.id },
        data: { dailyPnl: 0, dailyPnlResetAt: new Date() },
      });
      account.dailyPnl = 0;
    }

    const newBetIds: string[] = [];
    const settledBetIds: string[] = [];
    let currentBankroll = account.bankroll;
    let currentDailyPnl = account.dailyPnl;
    let winsThisTick = 0;
    let lossesThisTick = 0;
    let voidsThisTick = 0;

    // 3. Settle pending events whose time has come
    const eventsToSettle = state.pendingEvents.filter(
      (e) => e.settlesAtTick <= state.tickCount,
    );
    const eventsToKeep = state.pendingEvents.filter(
      (e) => e.settlesAtTick > state.tickCount,
    );

    for (const event of eventsToSettle) {
      // Get active bets for this event
      const bets = await this.prisma.bet.findMany({
        where: { deploymentId, eventId: event.id, status: 'active' },
      });

      // Determine outcome based on true probabilities
      const outcome = this.determineOutcome(event.selections);

      for (const bet of bets) {
        const isVoid = Math.random() < 0.02; // 2% void chance
        const isWin = !isVoid && bet.selection === outcome;

        let profitLoss: number;
        let settlementAmount: number;
        let status: 'won' | 'lost' | 'void';

        if (isVoid) {
          profitLoss = 0;
          settlementAmount = bet.stake; // Stake returned
          status = 'void';
          voidsThisTick++;
        } else if (isWin) {
          profitLoss = parseFloat(
            ((bet.odds - 1) * bet.stake).toFixed(2),
          );
          settlementAmount = parseFloat(
            (bet.odds * bet.stake).toFixed(2),
          );
          status = 'won';
          winsThisTick++;
        } else {
          profitLoss = -bet.stake;
          settlementAmount = 0;
          status = 'lost';
          lossesThisTick++;
        }

        await this.prisma.bet.update({
          where: { id: bet.id },
          data: {
            status,
            profitLoss,
            settlementAmount,
            settledAt: new Date(),
            exitReason: 'settlement',
          },
        });

        settledBetIds.push(bet.id);
        currentBankroll += profitLoss;
        currentDailyPnl += profitLoss;
      }
    }

    // 4. Generate or fetch events
    const newEvents: GeneratedEvent[] = [];
    const useRealData = this.sportsData?.isRealDataAvailable() ?? false;

    if (useRealData && this.sportsData) {
      // Use real sports data from The Odds API + model predictions
      try {
        const modelType = (config.modelType?.toLowerCase() ?? 'elo') as BettingModel;
        const realEvents = await this.sportsData.getUpcomingEvents(config.sport, config.league);
        const valueBets = await this.sportsData.findValueBets(
          realEvents,
          modelType,
          config.sport,
          config.league,
          config.minEdgePercent / 100,
        );

        // Convert value bets to GeneratedEvent format for unified processing
        for (const vb of valueBets.slice(0, 3)) {
          newEvents.push({
            id: vb.eventId,
            name: vb.eventName,
            market: vb.market,
            selections: [
              {
                name: vb.selection,
                odds: vb.bestOdds,
                trueProb: vb.modelProb,
              },
            ],
            createdAtTick: state.tickCount,
            settlesAtTick: state.tickCount + config.eventDurationTicks,
          });
        }

        // Also check and settle completed events
        await this.sportsData.getCompletedResults(config.sport);
      } catch (error) {
        this.logger.warn(`Real data fetch failed, falling back to synthetic: ${error}`);
      }
    }

    // Fallback to synthetic events if no real events
    if (newEvents.length === 0) {
      const newEventCount = 1 + Math.floor(Math.random() * 2);
      for (let i = 0; i < newEventCount; i++) {
        newEvents.push(
          this.generateEvent(state.tickCount, config.eventDurationTicks, config.market),
        );
      }
    }

    // 5. Evaluate and place bets on events
    const openBetCount = await this.prisma.bet.count({
      where: { deploymentId, status: 'active' },
    });

    let currentOpenBets = openBetCount;

    for (const event of newEvents) {
      if (currentOpenBets >= config.maxOpenBets) break;
      if (currentBankroll <= 0) break;

      // Find the best-edge selection
      const bestBet = this.findBestBet(event, config);
      if (!bestBet) continue;

      // Calculate stake
      const stake = this.calculateStake(
        config,
        currentBankroll,
        bestBet.edge,
        bestBet.odds,
      );

      // Bankroll guard
      const stakePercent = (stake / currentBankroll) * 100;
      if (stakePercent > config.maxStakePercentBankroll) continue;
      if (stake <= 0 || stake > currentBankroll) continue;

      const potentialPayout = parseFloat((bestBet.odds * stake).toFixed(2));
      const modelName = useRealData ? config.modelType : 'synthetic';

      const bet = await this.prisma.bet.create({
        data: {
          accountId: account.id,
          deploymentId,
          eventId: event.id,
          eventName: event.name,
          market: event.market,
          selection: bestBet.selection,
          odds: bestBet.odds,
          oddsFormat: 'decimal',
          stake: parseFloat(stake.toFixed(2)),
          potentialPayout,
          status: 'active',
          signalReason: `[${modelName}] Edge: ${bestBet.edge.toFixed(2)}% | Model prob: ${(bestBet.modelProb * 100).toFixed(1)}%`,
        },
      });

      newBetIds.push(bet.id);
      currentOpenBets++;
    }

    // 6. Update pending events state
    state.pendingEvents = [...eventsToKeep, ...newEvents];
    state.tickCount++;
    state.lastTickTime = new Date().toISOString();

    // 7. Calculate exposure (sum of active bet stakes)
    const activeBets = await this.prisma.bet.findMany({
      where: { deploymentId, status: 'active' },
      select: { stake: true },
    });
    const exposure = activeBets.reduce((sum, b) => sum + b.stake, 0);

    // 8. Update account
    const peakBankroll = Math.max(account.peakBankroll, currentBankroll);
    const drawdownPct =
      peakBankroll > 0
        ? parseFloat(
            (((peakBankroll - currentBankroll) / peakBankroll) * 100).toFixed(2),
          )
        : 0;
    const realizedPnl = parseFloat(
      (currentBankroll - account.initialBankroll).toFixed(2),
    );

    await this.prisma.bettingAccount.update({
      where: { id: account.id },
      data: {
        bankroll: parseFloat(currentBankroll.toFixed(2)),
        exposure: parseFloat(exposure.toFixed(2)),
        unrealizedPnl: parseFloat(exposure.toFixed(2)), // Potential returns
        realizedPnl,
        dailyPnl: parseFloat(currentDailyPnl.toFixed(2)),
        peakBankroll,
        totalBets: account.totalBets + settledBetIds.length,
        winningBets: account.winningBets + winsThisTick,
        losingBets: account.losingBets + lossesThisTick,
        voidBets: account.voidBets + voidsThisTick,
      },
    });

    // 8b. Check alerts
    if (this.alertsService) {
      try {
        await this.alertsService.checkAlerts(deploymentId, {
          currentDrawdown: drawdownPct,
          dailyPnl: currentDailyPnl,
          consecutiveWins: 0,
          consecutiveLosses: 0,
          riskExposure: exposure,
          equity: currentBankroll,
        });
      } catch {
        // Alert checking should never break the tick loop
      }
    }

    // 9. Record bankroll point
    await this.prisma.bankrollPoint.create({
      data: {
        accountId: account.id,
        bankroll: parseFloat(currentBankroll.toFixed(2)),
        exposure: parseFloat(exposure.toFixed(2)),
        unrealizedPnl: parseFloat(exposure.toFixed(2)),
        dailyPnl: parseFloat(currentDailyPnl.toFixed(2)),
        drawdownPct,
      },
    });

    // 10. Save state and heartbeat
    await this.saveState(deploymentId, state);
    await this.updateHeartbeat(deploymentId);

    this.logger.log(
      `Tick #${state.tickCount} for ${deploymentId}: ` +
        `${newBetIds.length} placed, ${settledBetIds.length} settled, ` +
        `bankroll=$${currentBankroll.toFixed(2)}, exposure=$${exposure.toFixed(2)}`,
    );

    return {
      newBets: newBetIds,
      settledBets: settledBetIds,
      bankroll: parseFloat(currentBankroll.toFixed(2)),
      exposure: parseFloat(exposure.toFixed(2)),
      unrealizedPnl: parseFloat(exposure.toFixed(2)),
      realizedPnl,
      dailyPnl: parseFloat(currentDailyPnl.toFixed(2)),
      openBetCount: currentOpenBets,
    };
  }

  async settleAllBets(deploymentId: string): Promise<void> {
    const activeBets = await this.prisma.bet.findMany({
      where: { deploymentId, status: 'active' },
    });

    if (activeBets.length === 0) return;

    const account = await this.prisma.bettingAccount.findUnique({
      where: { deploymentId },
    });
    if (!account) return;

    let balanceDelta = 0;
    let wins = 0;
    let losses = 0;

    for (const bet of activeBets) {
      // 50/50 settlement for forced close
      const isWin = Math.random() < 1 / bet.odds; // Use implied probability
      const profitLoss = isWin
        ? parseFloat(((bet.odds - 1) * bet.stake).toFixed(2))
        : -bet.stake;
      const settlementAmount = isWin
        ? parseFloat((bet.odds * bet.stake).toFixed(2))
        : 0;

      await this.prisma.bet.update({
        where: { id: bet.id },
        data: {
          status: isWin ? 'won' : 'lost',
          profitLoss,
          settlementAmount,
          settledAt: new Date(),
          exitReason: 'manual',
        },
      });

      balanceDelta += profitLoss;
      if (isWin) wins++;
      else losses++;
    }

    const newBankroll = parseFloat(
      (account.bankroll + balanceDelta).toFixed(2),
    );
    await this.prisma.bettingAccount.update({
      where: { id: account.id },
      data: {
        bankroll: newBankroll,
        exposure: 0,
        unrealizedPnl: 0,
        realizedPnl: parseFloat(
          (newBankroll - account.initialBankroll).toFixed(2),
        ),
        totalBets: account.totalBets + activeBets.length,
        winningBets: account.winningBets + wins,
        losingBets: account.losingBets + losses,
      },
    });

    this.logger.log(
      `Settled all ${activeBets.length} bets for deployment ${deploymentId}`,
    );
  }

  // ─── Private Helpers ───────────────────────────────────────────────

  private extractConfig(deployment: {
    config: unknown;
    strategyVersion?: { config: unknown } | null;
  }): PaperBettingConfig {
    const deployConfig = (deployment.config ?? {}) as Record<string, unknown>;
    const versionConfig = (deployment.strategyVersion?.config ?? {}) as Record<
      string,
      unknown
    >;
    const merged = { ...versionConfig, ...deployConfig };
    const d = DEFAULT_PAPER_BETTING_CONFIG;

    return {
      sport: String(merged.sport ?? d.sport),
      league: String(merged.league ?? d.league),
      market: String(merged.market ?? d.market),
      modelType: String(merged.modelType ?? d.modelType),
      oddsFormat: (merged.oddsFormat as 'decimal' | 'american') ?? d.oddsFormat,
      stakingStrategy:
        (merged.stakingStrategy as 'flat' | 'kelly' | 'percentage') ??
        d.stakingStrategy,
      baseStake: Number(merged.baseStake ?? d.baseStake),
      initialBankroll: Number(merged.initialBankroll ?? d.initialBankroll),
      minOdds: Number(merged.minOdds ?? d.minOdds),
      maxOdds: Number(merged.maxOdds ?? d.maxOdds),
      minEdgePercent: Number(merged.minEdgePercent ?? d.minEdgePercent),
      maxStakePercentBankroll: Number(
        merged.maxStakePercentBankroll ?? d.maxStakePercentBankroll,
      ),
      maxOpenBets: Number(merged.maxOpenBets ?? d.maxOpenBets),
      tickIntervalMs: Number(merged.tickIntervalMs ?? d.tickIntervalMs),
      eventDurationTicks: Number(
        merged.eventDurationTicks ?? d.eventDurationTicks,
      ),
    };
  }

  private getState(deployment: { state: unknown }): PaperBettingState {
    const raw = (deployment.state ?? {}) as Record<string, unknown>;
    return {
      lastTickTime: (raw.lastTickTime as string) ?? null,
      tickCount: (raw.tickCount as number) ?? 0,
      pendingEvents: (raw.pendingEvents as GeneratedEvent[]) ?? [],
    };
  }

  private async saveState(
    deploymentId: string,
    state: PaperBettingState,
  ): Promise<void> {
    await this.prisma.strategyDeployment.update({
      where: { id: deploymentId },
      data: { state: JSON.parse(JSON.stringify(state)) },
    });
  }

  private async updateHeartbeat(deploymentId: string): Promise<void> {
    await this.prisma.strategyDeployment.update({
      where: { id: deploymentId },
      data: { lastHeartbeat: new Date() },
    });
  }

  private shouldResetDailyPnl(resetAt: Date): boolean {
    const now = new Date();
    return now.getUTCDate() !== resetAt.getUTCDate();
  }

  private generateEvent(
    tickCount: number,
    durationTicks: number,
    market: string,
  ): GeneratedEvent {
    const home = HOME_TEAMS[Math.floor(Math.random() * HOME_TEAMS.length)];
    let away = AWAY_TEAMS[Math.floor(Math.random() * AWAY_TEAMS.length)];
    if (away === home)
      away = AWAY_TEAMS[(AWAY_TEAMS.indexOf(away) + 1) % AWAY_TEAMS.length];

    const id = `evt-${tickCount}-${Math.random().toString(36).slice(2, 8)}`;

    // Generate realistic probabilities first
    const homeProbRaw = 0.3 + Math.random() * 0.35; // 30-65%
    const drawProbRaw = 0.15 + Math.random() * 0.15; // 15-30%
    const awayProbRaw = 1 - homeProbRaw - drawProbRaw;

    // Normalize
    const total = homeProbRaw + drawProbRaw + awayProbRaw;
    const homeProb = homeProbRaw / total;
    const drawProb = drawProbRaw / total;
    const awayProb = awayProbRaw / total;

    // Odds = 1/prob with a 5-10% bookmaker margin baked in
    const margin = 1 + 0.05 + Math.random() * 0.05;
    const homeOdds = parseFloat(((margin / homeProb)).toFixed(2));
    const drawOdds = parseFloat(((margin / drawProb)).toFixed(2));
    const awayOdds = parseFloat(((margin / awayProb)).toFixed(2));

    const selections: GeneratedSelection[] = [
      { name: 'home', odds: homeOdds, trueProb: homeProb },
      { name: 'draw', odds: drawOdds, trueProb: drawProb },
      { name: 'away', odds: awayOdds, trueProb: awayProb },
    ];

    return {
      id,
      name: `${home} vs ${away}`,
      market,
      selections,
      createdAtTick: tickCount,
      settlesAtTick: tickCount + durationTicks,
    };
  }

  private findBestBet(
    event: GeneratedEvent,
    config: PaperBettingConfig,
  ): {
    selection: string;
    odds: number;
    edge: number;
    modelProb: number;
  } | null {
    let bestEdge = -Infinity;
    let best: {
      selection: string;
      odds: number;
      edge: number;
      modelProb: number;
    } | null = null;

    for (const sel of event.selections) {
      if (sel.odds < config.minOdds || sel.odds > config.maxOdds) continue;

      // Simulate model: true prob + noise (±5%)
      const noise = (Math.random() - 0.5) * 0.1;
      const modelProb = Math.max(0.01, Math.min(0.99, sel.trueProb + noise));
      const impliedProb = 1 / sel.odds;
      const edge = (modelProb - impliedProb) * 100;

      if (edge > config.minEdgePercent && edge > bestEdge) {
        bestEdge = edge;
        best = { selection: sel.name, odds: sel.odds, edge, modelProb };
      }
    }

    return best;
  }

  private calculateStake(
    config: PaperBettingConfig,
    bankroll: number,
    edge: number,
    odds: number,
  ): number {
    switch (config.stakingStrategy) {
      case 'kelly': {
        // Kelly fraction: f = (bp - q) / b where b = odds-1, p = modelProb, q = 1-p
        const b = odds - 1;
        const p = (edge / 100) + (1 / odds); // Recover modelProb from edge
        const q = 1 - p;
        const kellyFraction = Math.max(0, (b * p - q) / b);
        // Use quarter-Kelly for safety
        return parseFloat((bankroll * kellyFraction * 0.25).toFixed(2));
      }
      case 'percentage':
        return parseFloat(
          (bankroll * (config.maxStakePercentBankroll / 100)).toFixed(2),
        );
      case 'flat':
      default:
        return config.baseStake;
    }
  }

  private determineOutcome(selections: GeneratedSelection[]): string {
    const rand = Math.random();
    let cumulative = 0;
    for (const sel of selections) {
      cumulative += sel.trueProb;
      if (rand < cumulative) return sel.name;
    }
    return selections[selections.length - 1].name;
  }
}
