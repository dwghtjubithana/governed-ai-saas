import type { BookmakerConnector } from './bookmaker-connector.interface';
import type {
  BookmakerAccountInfo,
  BookmakerEvent,
  BookmakerMarket,
  BookmakerSelection,
  PlaceBetRequest,
  PlaceBetResult,
  SettledBetInfo,
} from '../live-betting.types';

const BETFAIR_API_BASE = 'https://api.betfair.com/exchange/betting/rest/v1.0';
const BETFAIR_ACCOUNT_BASE = 'https://api.betfair.com/exchange/account/rest/1.0';

export class BetfairConnector implements BookmakerConnector {
  private sessionToken: string | null = null;

  constructor(
    private readonly appKey: string,
    private readonly username: string,
    private readonly password: string,
    private initialSessionToken?: string,
  ) {}

  async connect(): Promise<void> {
    if (this.initialSessionToken) {
      this.sessionToken = this.initialSessionToken;
      return;
    }

    // Betfair SSO login
    const response = await fetch(
      'https://identitysso.betfair.com/api/login',
      {
        method: 'POST',
        headers: {
          'X-Application': this.appKey,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: `username=${encodeURIComponent(this.username)}&password=${encodeURIComponent(this.password)}`,
      },
    );

    const data = (await response.json()) as {
      status: string;
      token?: string;
      error?: string;
    };

    if (data.status !== 'SUCCESS' || !data.token) {
      throw new Error(`Betfair login failed: ${data.error ?? 'Unknown error'}`);
    }

    this.sessionToken = data.token;
  }

  async disconnect(): Promise<void> {
    this.sessionToken = null;
  }

  async getHealth(): Promise<{ ok: boolean; detail: string }> {
    try {
      const info = await this.getAccountInfo();
      return {
        ok: true,
        detail: `Connected — balance: ${info.balance.toFixed(2)}`,
      };
    } catch (error) {
      return {
        ok: false,
        detail: error instanceof Error ? error.message : 'Connection failed',
      };
    }
  }

  async getAccountInfo(): Promise<BookmakerAccountInfo> {
    const data = await this.apiCall<{
      availableToBetBalance: number;
      exposure: number;
    }>(`${BETFAIR_ACCOUNT_BASE}/getAccountFunds`, {});

    return {
      balance: data.availableToBetBalance + Math.abs(data.exposure),
      exposure: Math.abs(data.exposure),
      availableFunds: data.availableToBetBalance,
    };
  }

  async getUpcomingEvents(
    sport: string,
    competition?: string,
  ): Promise<BookmakerEvent[]> {
    // Map sport name to Betfair event type ID
    const sportIds: Record<string, string> = {
      football: '1',
      soccer: '1',
      tennis: '2',
      golf: '3',
      cricket: '4',
      rugby_union: '5',
      boxing: '6',
      horse_racing: '7',
      basketball: '7522',
    };
    const eventTypeId = sportIds[sport.toLowerCase()] ?? '1';

    const filter: Record<string, unknown> = {
      eventTypeIds: [eventTypeId],
      marketStartTime: {
        from: new Date().toISOString(),
        to: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      },
    };

    if (competition) {
      filter.competitionIds = [competition];
    }

    const events = await this.apiCall<
      Array<{
        event: { id: string; name: string; countryCode: string };
        marketCount: number;
      }>
    >(`${BETFAIR_API_BASE}/listEvents`, { filter });

    const result: BookmakerEvent[] = [];

    for (const evt of events.slice(0, 20)) {
      // Fetch markets for each event
      const markets = await this.getEventOdds(evt.event.id);
      result.push({
        id: evt.event.id,
        name: evt.event.name,
        competition: competition ?? '',
        startTime: new Date(),
        markets,
      });
    }

    return result;
  }

  async getEventOdds(eventId: string): Promise<BookmakerMarket[]> {
    const markets = await this.apiCall<
      Array<{
        marketId: string;
        marketName: string;
        runners: Array<{
          selectionId: number;
          runnerName: string;
          ex?: { availableToBack?: Array<{ price: number }> };
        }>;
      }>
    >(`${BETFAIR_API_BASE}/listMarketCatalogue`, {
      filter: { eventIds: [eventId] },
      maxResults: '10',
      marketProjection: ['RUNNER_DESCRIPTION'],
    });

    // Fetch prices for all market IDs
    const marketIds = markets.map((m) => m.marketId);
    const priceData =
      marketIds.length > 0
        ? await this.apiCall<
            Array<{
              marketId: string;
              runners: Array<{
                selectionId: number;
                ex: { availableToBack: Array<{ price: number }> };
              }>;
            }>
          >(`${BETFAIR_API_BASE}/listMarketBook`, {
            marketIds,
            priceProjection: {
              priceData: ['EX_BEST_OFFERS'],
            },
          })
        : [];

    const priceMap = new Map<
      string,
      Map<number, number>
    >();
    for (const pm of priceData) {
      const runnerPrices = new Map<number, number>();
      for (const runner of pm.runners) {
        const bestBack = runner.ex?.availableToBack?.[0]?.price ?? 0;
        runnerPrices.set(runner.selectionId, bestBack);
      }
      priceMap.set(pm.marketId, runnerPrices);
    }

    return markets.map((m) => {
      const prices = priceMap.get(m.marketId);
      const selections: BookmakerSelection[] = m.runners.map((r) => ({
        id: String(r.selectionId),
        name: r.runnerName,
        odds: prices?.get(r.selectionId) ?? 0,
        available: (prices?.get(r.selectionId) ?? 0) > 1,
      }));

      return {
        id: m.marketId,
        name: m.marketName,
        selections,
      };
    });
  }

  async placeBet(request: PlaceBetRequest): Promise<PlaceBetResult> {
    const instructions = [
      {
        selectionId: Number(request.selectionId),
        side: request.side === 'back' ? 'BACK' : 'LAY',
        orderType: 'LIMIT',
        limitOrder: {
          size: request.stake,
          price: request.odds,
          persistenceType: 'LAPSE',
        },
      },
    ];

    const data = await this.apiCall<{
      status: string;
      instructionReports?: Array<{
        status: string;
        betId?: string;
        averagePriceMatched?: number;
        sizeMatched?: number;
        errorCode?: string;
      }>;
    }>(`${BETFAIR_API_BASE}/placeOrders`, {
      marketId: request.marketId,
      instructions,
    });

    const report = data.instructionReports?.[0];
    if (!report || report.status !== 'SUCCESS') {
      return {
        success: false,
        error: report?.errorCode ?? 'Order placement failed',
      };
    }

    return {
      success: true,
      betId: report.betId,
      matchedOdds: report.averagePriceMatched,
      matchedStake: report.sizeMatched,
    };
  }

  async getSettledBets(since?: Date): Promise<SettledBetInfo[]> {
    const settledDate = since ?? new Date(Date.now() - 24 * 60 * 60 * 1000);

    const data = await this.apiCall<{
      clearedOrders?: Array<{
        betId: string;
        betOutcome: string;
        profit: number;
        settledDate: string;
      }>;
    }>(`${BETFAIR_API_BASE}/listClearedOrders`, {
      betStatus: 'SETTLED',
      settledDateRange: {
        from: settledDate.toISOString(),
      },
    });

    return (data.clearedOrders ?? []).map((order) => ({
      betId: order.betId,
      outcome:
        order.betOutcome === 'WON'
          ? 'won' as const
          : order.betOutcome === 'LOST'
            ? 'lost' as const
            : 'void' as const,
      settledAmount: order.profit,
      settledAt: new Date(order.settledDate),
    }));
  }

  async cancelBet(betId: string): Promise<boolean> {
    try {
      // Betfair cancel uses market ID, but we simplify with a generic cancel
      const data = await this.apiCall<{ status: string }>(
        `${BETFAIR_API_BASE}/cancelOrders`,
        {
          instructions: [{ betId }],
        },
      );
      return data.status === 'SUCCESS';
    } catch {
      return false;
    }
  }

  // ─── Private ───────────────────────────────────────────────────────

  private async apiCall<T>(url: string, body: unknown): Promise<T> {
    if (!this.sessionToken) {
      throw new Error('Not authenticated — call connect() first');
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'X-Application': this.appKey,
        'X-Authentication': this.sessionToken,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Betfair API error (${response.status}): ${text}`);
    }

    return response.json() as Promise<T>;
  }
}
