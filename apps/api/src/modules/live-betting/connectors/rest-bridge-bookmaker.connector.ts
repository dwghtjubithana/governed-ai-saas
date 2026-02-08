import type { BookmakerConnector } from './bookmaker-connector.interface';
import type {
  BookmakerAccountInfo,
  BookmakerEvent,
  BookmakerMarket,
  PlaceBetRequest,
  PlaceBetResult,
  SettledBetInfo,
} from '../live-betting.types';

export class RestBridgeBookmakerConnector implements BookmakerConnector {
  private connected = false;

  constructor(
    private readonly baseUrl: string,
    private readonly authToken?: string,
  ) {}

  async connect(): Promise<void> {
    const health = await this.getHealth();
    if (!health.ok) {
      throw new Error(`REST Bridge connection failed: ${health.detail}`);
    }
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    this.connected = false;
  }

  async getHealth(): Promise<{ ok: boolean; detail: string }> {
    try {
      const data = await this.request<{
        ok?: boolean;
        status?: string;
        detail?: string;
      }>('GET', '/health');
      return {
        ok: data.ok ?? data.status === 'ok',
        detail: data.detail ?? 'Connected',
      };
    } catch (error) {
      return {
        ok: false,
        detail: error instanceof Error ? error.message : 'Connection failed',
      };
    }
  }

  async getAccountInfo(): Promise<BookmakerAccountInfo> {
    const data = await this.request<Record<string, unknown>>(
      'GET',
      '/account',
    );
    return {
      balance: Number(data.balance ?? data.availableBalance ?? 0),
      exposure: Number(data.exposure ?? data.totalExposure ?? 0),
      availableFunds: Number(
        data.availableFunds ?? data.available_funds ?? data.balance ?? 0,
      ),
    };
  }

  async getUpcomingEvents(
    sport: string,
    competition?: string,
  ): Promise<BookmakerEvent[]> {
    const params = new URLSearchParams({ sport });
    if (competition) params.set('competition', competition);

    const data = await this.request<
      Array<{
        id: string;
        name: string;
        competition?: string;
        startTime?: string;
        start_time?: string;
        markets?: BookmakerMarket[];
      }>
    >('GET', `/events?${params.toString()}`);

    return data.map((evt) => ({
      id: evt.id,
      name: evt.name,
      competition: evt.competition ?? '',
      startTime: new Date(evt.startTime ?? evt.start_time ?? Date.now()),
      markets: evt.markets ?? [],
    }));
  }

  async getEventOdds(eventId: string): Promise<BookmakerMarket[]> {
    return this.request<BookmakerMarket[]>(
      'GET',
      `/events/${eventId}/odds`,
    );
  }

  async placeBet(request: PlaceBetRequest): Promise<PlaceBetResult> {
    const data = await this.request<Record<string, unknown>>(
      'POST',
      '/bet',
      request,
    );
    return {
      success: Boolean(data.success ?? data.ok),
      betId: data.betId as string | undefined ?? data.bet_id as string | undefined,
      matchedOdds: Number(data.matchedOdds ?? data.matched_odds ?? request.odds),
      matchedStake: Number(
        data.matchedStake ?? data.matched_stake ?? request.stake,
      ),
      error: data.error as string | undefined,
    };
  }

  async getSettledBets(since?: Date): Promise<SettledBetInfo[]> {
    const params = since
      ? `?since=${since.toISOString()}`
      : '';
    const data = await this.request<
      Array<{
        betId?: string;
        bet_id?: string;
        outcome: string;
        settledAmount?: number;
        settled_amount?: number;
        settledAt?: string;
        settled_at?: string;
      }>
    >('GET', `/settled-bets${params}`);

    return data.map((b) => ({
      betId: b.betId ?? b.bet_id ?? '',
      outcome: b.outcome as 'won' | 'lost' | 'void',
      settledAmount: b.settledAmount ?? b.settled_amount ?? 0,
      settledAt: new Date(b.settledAt ?? b.settled_at ?? Date.now()),
    }));
  }

  async cancelBet(betId: string): Promise<boolean> {
    try {
      const data = await this.request<{ success?: boolean; ok?: boolean }>(
        'DELETE',
        `/bet/${betId}`,
      );
      return Boolean(data.success ?? data.ok);
    } catch {
      return false;
    }
  }

  // ─── Private ───────────────────────────────────────────────────────

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };

    if (this.authToken) {
      headers.Authorization = `Bearer ${this.authToken}`;
    }

    const response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(
        `REST Bridge error (${response.status}): ${text}`,
      );
    }

    return response.json() as Promise<T>;
  }
}
