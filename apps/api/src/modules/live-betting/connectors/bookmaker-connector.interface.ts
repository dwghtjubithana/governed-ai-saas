import type {
  BookmakerAccountInfo,
  BookmakerEvent,
  BookmakerMarket,
  PlaceBetRequest,
  PlaceBetResult,
  SettledBetInfo,
} from '../live-betting.types';

export interface BookmakerConnector {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  getHealth(): Promise<{ ok: boolean; detail: string }>;
  getAccountInfo(): Promise<BookmakerAccountInfo>;
  getUpcomingEvents(
    sport: string,
    competition?: string,
  ): Promise<BookmakerEvent[]>;
  getEventOdds(eventId: string): Promise<BookmakerMarket[]>;
  placeBet(request: PlaceBetRequest): Promise<PlaceBetResult>;
  getSettledBets(since?: Date): Promise<SettledBetInfo[]>;
  cancelBet(betId: string): Promise<boolean>;
}
