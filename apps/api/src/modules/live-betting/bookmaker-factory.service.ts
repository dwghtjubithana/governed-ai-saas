import { Injectable } from '@nestjs/common';
import type { BookmakerConnector } from './connectors/bookmaker-connector.interface';
import { BetfairConnector } from './connectors/betfair.connector';
import { RestBridgeBookmakerConnector } from './connectors/rest-bridge-bookmaker.connector';
import type { BookmakerCredentials, BookmakerConnectorInfo } from './live-betting.types';

@Injectable()
export class BookmakerFactoryService {
  createConnector(credentials: BookmakerCredentials): BookmakerConnector {
    if (credentials.type === 'betfair_exchange') {
      return new BetfairConnector(
        credentials.betfairAppKey!,
        credentials.betfairUsername!,
        credentials.betfairPassword!,
        credentials.betfairSessionToken,
      );
    }

    return new RestBridgeBookmakerConnector(
      credentials.restBridgeUrl!,
      credentials.restBridgeAuthToken,
    );
  }

  getConnectorsList(): BookmakerConnectorInfo[] {
    return [
      {
        type: 'betfair_exchange',
        name: 'Betfair Exchange',
        description:
          'Connect to the Betfair Exchange for back/lay betting with real-time odds and deep liquidity.',
        features: [
          'Real-time odds streaming',
          'Back and lay betting',
          'In-play betting',
          'Deep liquidity on major events',
          'Automated settlement',
          'Account balance syncing',
          'Historical settled bets API',
        ],
        limitations: [
          'Requires Betfair developer app key',
          'Commission on winnings (2-5%)',
          'Rate limits on API calls',
          'Geographic restrictions apply',
          'Exchange odds may differ from bookmaker odds',
        ],
        setupSteps: [
          'Create a Betfair developer account at developer.betfair.com',
          'Register an application and get your App Key',
          'Enter your Betfair username and password',
          'Optionally provide a session token for pre-authenticated access',
          'Test connection to verify credentials',
        ],
      },
      {
        type: 'rest_bridge',
        name: 'Custom Bookmaker REST Bridge',
        description:
          'Connect to any bookmaker via a custom REST bridge service that you host and control.',
        features: [
          'Works with any bookmaker',
          'Full control over infrastructure',
          'No rate limit restrictions (self-managed)',
          'Custom odds aggregation possible',
          'Low latency (local deployment)',
          'Privacy — credentials stay on your infrastructure',
        ],
        limitations: [
          'Requires self-hosted bridge service',
          'Must implement standard API endpoints',
          'No built-in odds streaming',
          'Manual settlement handling may be needed',
          'Uptime depends on your infrastructure',
        ],
        setupSteps: [
          'Deploy the bookmaker bridge service on your server',
          'Configure it to connect to your bookmaker account',
          'Enter the bridge URL (e.g., http://localhost:8080)',
          'Optionally add an auth token for security',
          'Test connection to verify the bridge is running',
        ],
      },
    ];
  }

  getConnectorInfo(type: string): BookmakerConnectorInfo | null {
    return (
      this.getConnectorsList().find((c) => c.type === type) ?? null
    );
  }
}
