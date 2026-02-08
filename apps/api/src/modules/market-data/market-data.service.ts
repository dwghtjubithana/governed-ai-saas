import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Candle } from './market-data.types';

const ALPHA_VANTAGE_BASE = 'https://www.alphavantage.co/query';
const TWELVE_DATA_BASE = 'https://api.twelvedata.com';

/** Map our timeframes to Twelve Data interval values */
const TWELVE_DATA_INTERVALS: Record<string, string> = {
  M1: '1min', M5: '5min', M15: '15min', M30: '30min',
  H1: '1h', H4: '4h', D1: '1day', W1: '1week',
};

/** Map our timeframes to Alpha Vantage interval values */
const INTRADAY_INTERVALS: Record<string, string> = {
  M1: '1min',
  M5: '5min',
  M15: '15min',
  M30: '30min',
  H1: '60min',
};

@Injectable()
export class MarketDataService {
  private readonly logger = new Logger(MarketDataService.name);
  private lastApiCall = 0;
  private lastTwelveDataCall = 0;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Get candles for a pair/timeframe, using the DB cache first.
   * Falls back to Twelve Data, then Alpha Vantage, then demo data on cache miss.
   */
  async getCandles(
    pair: string,
    timeframe: string,
    startDate?: Date,
    endDate?: Date,
  ): Promise<Candle[]> {
    const start = startDate ?? new Date(Date.now() - 180 * 24 * 60 * 60 * 1000); // 6 months
    const end = endDate ?? new Date();

    // Check cache
    const cached = await this.prisma.marketDataCache.findMany({
      where: {
        pair,
        timeframe,
        date: { gte: start, lte: end },
      },
      orderBy: { date: 'asc' },
    });

    if (cached.length > 0) {
      this.logger.log(
        `Cache hit: ${cached.length} candles for ${pair} ${timeframe}`,
      );
      return cached.map((c) => ({
        date: c.date,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      }));
    }

    // Cache miss — try Twelve Data, then Alpha Vantage
    this.logger.log(
      `Cache miss for ${pair} ${timeframe}, fetching from API`,
    );
    let candles = await this.fetchFromTwelveData(pair, timeframe);
    if (candles.length === 0) {
      candles = await this.fetchFromAlphaVantage(pair, timeframe);
    }

    // Filter to requested range
    const filtered = candles.filter(
      (c) => c.date >= start && c.date <= end,
    );

    // Store in cache (upsert to handle partial overlaps)
    if (filtered.length > 0) {
      await this.cacheCandles(pair, timeframe, filtered);
    }

    return filtered;
  }

  /**
   * Fetch candle data from Twelve Data API.
   */
  async fetchFromTwelveData(pair: string, timeframe: string): Promise<Candle[]> {
    const apiKey = process.env.TWELVE_DATA_API_KEY;
    if (!apiKey) {
      return [];
    }

    const interval = TWELVE_DATA_INTERVALS[timeframe];
    if (!interval) {
      this.logger.warn(`Unsupported timeframe for Twelve Data: ${timeframe}`);
      return [];
    }

    // Rate limit: 8 seconds between calls
    const elapsed = Date.now() - this.lastTwelveDataCall;
    if (elapsed < 8000) {
      await new Promise((resolve) => setTimeout(resolve, 8000 - elapsed));
    }
    this.lastTwelveDataCall = Date.now();

    // Convert pair format: EURUSD → EUR/USD
    const symbol = pair.length === 6
      ? `${pair.substring(0, 3)}/${pair.substring(3, 6)}`
      : pair;

    const url =
      `${TWELVE_DATA_BASE}/time_series?symbol=${symbol}` +
      `&interval=${interval}&outputsize=500&apikey=${apiKey}`;

    try {
      const response = await fetch(url);
      const data = await response.json();

      if (!data.values || !Array.isArray(data.values)) {
        this.logger.warn(
          `Twelve Data returned no values for ${pair} ${timeframe}: ${data.message ?? 'unknown error'}`,
        );
        return [];
      }

      const candles: Candle[] = data.values
        .map((v: { datetime: string; open: string; high: string; low: string; close: string }) => ({
          date: new Date(v.datetime),
          open: parseFloat(v.open),
          high: parseFloat(v.high),
          low: parseFloat(v.low),
          close: parseFloat(v.close),
          volume: 0,
        }))
        .sort((a: Candle, b: Candle) => a.date.getTime() - b.date.getTime());

      this.logger.log(
        `Fetched ${candles.length} candles from Twelve Data for ${pair} ${timeframe}`,
      );
      return candles;
    } catch (error) {
      this.logger.error(`Failed to fetch from Twelve Data: ${error}`);
      return [];
    }
  }

  /**
   * Fetch candle data from Alpha Vantage API.
   */
  async fetchFromAlphaVantage(
    pair: string,
    timeframe: string,
  ): Promise<Candle[]> {
    const apiKey = process.env.ALPHA_VANTAGE_API_KEY;
    if (!apiKey) {
      this.logger.warn(
        'ALPHA_VANTAGE_API_KEY not set — returning demo data',
      );
      return this.generateDemoData(pair, timeframe);
    }

    // Rate limit: at least 12 seconds between calls (free tier: 5/min)
    await this.enforceRateLimit();

    const fromSymbol = pair.substring(0, 3);
    const toSymbol = pair.substring(3, 6);

    const isIntraday = !!INTRADAY_INTERVALS[timeframe];

    let url: string;
    if (isIntraday) {
      const interval = INTRADAY_INTERVALS[timeframe];
      url =
        `${ALPHA_VANTAGE_BASE}?function=FX_INTRADAY` +
        `&from_symbol=${fromSymbol}&to_symbol=${toSymbol}` +
        `&interval=${interval}&outputsize=full&apikey=${apiKey}`;
    } else {
      url =
        `${ALPHA_VANTAGE_BASE}?function=FX_DAILY` +
        `&from_symbol=${fromSymbol}&to_symbol=${toSymbol}` +
        `&outputsize=full&apikey=${apiKey}`;
    }

    try {
      const response = await fetch(url);
      const data = await response.json();

      // Alpha Vantage returns different keys for intraday vs daily
      const timeSeriesKey = isIntraday
        ? Object.keys(data).find((k) => k.startsWith('Time Series'))
        : 'Time Series FX (Daily)';

      const timeSeries = timeSeriesKey ? data[timeSeriesKey] : null;

      if (!timeSeries) {
        this.logger.warn(
          `Alpha Vantage returned no time series data for ${pair} ${timeframe}. ` +
            `Response keys: ${Object.keys(data).join(', ')}`,
        );
        // Check for API limit messages
        if (data['Note'] || data['Information']) {
          this.logger.warn(
            `Alpha Vantage API limit: ${data['Note'] || data['Information']}`,
          );
        }
        return this.generateDemoData(pair, timeframe);
      }

      const candles: Candle[] = Object.entries(timeSeries)
        .map(([dateStr, values]: [string, unknown]) => {
          const v = values as Record<string, string>;
          return {
            date: new Date(dateStr),
            open: parseFloat(v['1. open']),
            high: parseFloat(v['2. high']),
            low: parseFloat(v['3. low']),
            close: parseFloat(v['4. close']),
            volume: 0,
          };
        })
        .sort((a, b) => a.date.getTime() - b.date.getTime());

      this.logger.log(
        `Fetched ${candles.length} candles from Alpha Vantage for ${pair} ${timeframe}`,
      );
      return candles;
    } catch (error) {
      this.logger.error(
        `Failed to fetch from Alpha Vantage: ${error}`,
      );
      return this.generateDemoData(pair, timeframe);
    }
  }

  /**
   * Store candles in the DB cache using upsert.
   */
  private async cacheCandles(
    pair: string,
    timeframe: string,
    candles: Candle[],
  ): Promise<void> {
    // Batch upsert in chunks of 100
    const chunkSize = 100;
    for (let i = 0; i < candles.length; i += chunkSize) {
      const chunk = candles.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map((c) =>
          this.prisma.marketDataCache.upsert({
            where: {
              pair_timeframe_date: { pair, timeframe, date: c.date },
            },
            update: {
              open: c.open,
              high: c.high,
              low: c.low,
              close: c.close,
              volume: c.volume,
            },
            create: {
              pair,
              timeframe,
              date: c.date,
              open: c.open,
              high: c.high,
              low: c.low,
              close: c.close,
              volume: c.volume,
            },
          }),
        ),
      );
    }
    this.logger.log(
      `Cached ${candles.length} candles for ${pair} ${timeframe}`,
    );
  }

  /**
   * Enforce rate limit for Alpha Vantage free tier (5 calls/min).
   */
  private async enforceRateLimit(): Promise<void> {
    const minInterval = 12_000; // 12 seconds
    const elapsed = Date.now() - this.lastApiCall;
    if (elapsed < minInterval) {
      const waitMs = minInterval - elapsed;
      this.logger.log(
        `Rate limiting: waiting ${waitMs}ms before next API call`,
      );
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    this.lastApiCall = Date.now();
  }

  /**
   * Generate realistic demo candle data when Alpha Vantage is unavailable.
   * Uses a random walk from a base price appropriate for the pair.
   */
  private generateDemoData(pair: string, timeframe: string): Candle[] {
    const basePrices: Record<string, number> = {
      EURUSD: 1.085,
      GBPUSD: 1.265,
      USDJPY: 149.5,
      AUDUSD: 0.655,
      USDCAD: 1.36,
      NZDUSD: 0.615,
      EURGBP: 0.858,
      EURJPY: 162.1,
      XAUUSD: 2350,
    };

    const basePrice = basePrices[pair] ?? 1.0;
    const volatility = pair.includes('JPY')
      ? 0.5
      : pair === 'XAUUSD'
        ? 15
        : 0.005;

    const intervalMs = this.getIntervalMs(timeframe);
    const numCandles = 500; // ~6 months of daily data
    const candles: Candle[] = [];
    let price = basePrice;
    const now = new Date();
    const startTime = now.getTime() - numCandles * intervalMs;

    for (let i = 0; i < numCandles; i++) {
      const change = (Math.random() - 0.5) * 2 * volatility;
      const open = price;
      const close = price + change;
      const high = Math.max(open, close) + Math.random() * volatility * 0.5;
      const low = Math.min(open, close) - Math.random() * volatility * 0.5;

      candles.push({
        date: new Date(startTime + i * intervalMs),
        open: parseFloat(open.toFixed(pair.includes('JPY') ? 3 : pair === 'XAUUSD' ? 2 : 5)),
        high: parseFloat(high.toFixed(pair.includes('JPY') ? 3 : pair === 'XAUUSD' ? 2 : 5)),
        low: parseFloat(low.toFixed(pair.includes('JPY') ? 3 : pair === 'XAUUSD' ? 2 : 5)),
        close: parseFloat(close.toFixed(pair.includes('JPY') ? 3 : pair === 'XAUUSD' ? 2 : 5)),
        volume: 0,
      });

      price = close;
    }

    this.logger.log(
      `Generated ${candles.length} demo candles for ${pair} ${timeframe}`,
    );
    return candles;
  }

  private getIntervalMs(timeframe: string): number {
    const intervals: Record<string, number> = {
      M1: 60_000,
      M5: 5 * 60_000,
      M15: 15 * 60_000,
      M30: 30 * 60_000,
      H1: 60 * 60_000,
      H4: 4 * 60 * 60_000,
      D1: 24 * 60 * 60_000,
      W1: 7 * 24 * 60 * 60_000,
    };
    return intervals[timeframe] ?? 60 * 60_000;
  }
}
