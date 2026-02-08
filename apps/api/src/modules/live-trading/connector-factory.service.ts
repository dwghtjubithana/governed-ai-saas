import { Injectable } from '@nestjs/common';
import type { TradingConnector } from './connectors/trading-connector.interface';
import { MetaApiConnector } from './connectors/metaapi.connector';
import { RestBridgeConnector } from './connectors/rest-bridge.connector';
import type { ConnectorCredentials, ConnectorInfo } from './live-trading.types';

/**
 * Factory service for creating trading connectors.
 * Instantiates the appropriate connector based on credentials type.
 */
@Injectable()
export class ConnectorFactoryService {
  /**
   * Create a connector instance based on the credentials type.
   * @param credentials Connector configuration
   * @returns A TradingConnector instance (not yet connected)
   */
  createConnector(credentials: ConnectorCredentials): TradingConnector {
    if (credentials.type === 'metaapi') {
      if (!credentials.metaApiToken || !credentials.metaApiAccountId) {
        throw new Error(
          'MetaApi connector requires metaApiToken and metaApiAccountId',
        );
      }
      return new MetaApiConnector(
        credentials.metaApiToken,
        credentials.metaApiAccountId,
      );
    }

    if (credentials.type === 'rest_bridge') {
      if (!credentials.restBridgeUrl) {
        throw new Error('REST Bridge connector requires restBridgeUrl');
      }
      return new RestBridgeConnector(
        credentials.restBridgeUrl,
        credentials.restBridgeAuthToken,
      );
    }

    throw new Error(`Unknown connector type: ${credentials.type}`);
  }

  /**
   * Get information about all available connectors.
   */
  getConnectorsList(): ConnectorInfo[] {
    return [
      this.getMetaApiInfo(),
      this.getRestBridgeInfo(),
    ];
  }

  /**
   * Get detailed information about a specific connector type.
   */
  getConnectorInfo(type: string): ConnectorInfo | null {
    switch (type) {
      case 'metaapi':
        return this.getMetaApiInfo();
      case 'rest_bridge':
        return this.getRestBridgeInfo();
      default:
        return null;
    }
  }

  private getMetaApiInfo(): ConnectorInfo {
    return {
      type: 'metaapi',
      name: 'MetaApi.cloud',
      description:
        'Cloud-hosted MT4/MT5 connectivity via MetaApi.cloud service. Easy setup, no local EA required.',
      features: [
        'Cloud-hosted (no local installation)',
        'Automatic account deployment',
        'Real-time streaming prices',
        'Market and pending orders',
        'Position modification (TP/SL)',
        'Account synchronization',
        'Multi-account support',
        'Historical data access',
      ],
      limitations: [
        'Monthly subscription cost ($20-200/month)',
        'Network latency (~200-500ms)',
        'API rate limits (varies by plan)',
        'Dependent on MetaApi service uptime',
        'Account provisioning may take 1-2 minutes',
      ],
      setupSteps: [
        'Create account at metaapi.cloud',
        'Generate API token from dashboard',
        'Add your MT5 account to MetaApi',
        'Copy the account ID from MetaApi dashboard',
        'Enter token and account ID in setup wizard',
        'Test connection',
      ],
    };
  }

  private getRestBridgeInfo(): ConnectorInfo {
    return {
      type: 'rest_bridge',
      name: 'REST Bridge (Self-Hosted)',
      description:
        'Connect to a self-hosted MT5 REST bridge. Full control over your infrastructure.',
      features: [
        'Full control over infrastructure',
        'No third-party dependency',
        'Lower latency (local network)',
        'Custom extensions possible',
        'No monthly fees',
        'Works with any broker',
        'Private and secure',
      ],
      limitations: [
        'Requires self-hosted bridge server',
        'MT5 Expert Advisor required',
        'Self-managed uptime and monitoring',
        'No streaming (polling only)',
        'Technical setup required',
        'VPS recommended for 24/7 operation',
      ],
      setupSteps: [
        'Set up MT5 terminal on VPS or local machine',
        'Install and configure mt5-rest or similar bridge',
        'Ensure bridge is accessible (firewall, port forwarding)',
        'Configure authentication if needed',
        'Enter bridge URL in setup wizard',
        'Test connection',
      ],
    };
  }
}
