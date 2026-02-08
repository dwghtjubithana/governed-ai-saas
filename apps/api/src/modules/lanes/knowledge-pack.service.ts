import { Injectable } from '@nestjs/common';
import { WorkflowLane } from './lane.types';

export interface LaneKnowledgePack {
  id: string;
  lane: WorkflowLane;
  title: string;
  summary: string;
  content: string;
}

@Injectable()
export class KnowledgePackService {
  private readonly packs: LaneKnowledgePack[] = [
    {
      id: 'trading.mt5-execution-basics',
      lane: 'trading',
      title: 'MT5 Execution Basics',
      summary: 'Order placement, spread awareness, and slippage safeguards.',
      content:
        'Use market execution assumptions conservatively. Validate spread and slippage before entries. Avoid trading when spread exceeds policy limits.',
    },
    {
      id: 'trading.risk-and-drawdown',
      lane: 'trading',
      title: 'Risk & Drawdown Guardrails',
      summary: 'Position sizing and max drawdown control baseline.',
      content:
        'Risk per trade should be bounded and consistent. Enforce max drawdown stop conditions and daily exposure caps before strategy promotion.',
    },
    {
      id: 'sports.odds-and-ev',
      lane: 'sports',
      title: 'Odds & EV Fundamentals',
      summary: 'Implied probability, edge, and expected value checks.',
      content:
        'Normalize odds format first, compute implied probability, then require positive edge and minimum EV threshold before considering stake.',
    },
    {
      id: 'sports.bankroll-discipline',
      lane: 'sports',
      title: 'Bankroll Discipline',
      summary: 'Stake sizing and exposure limits per bankroll.',
      content:
        'Stake must remain within bankroll policy. Enforce per-bet and aggregate exposure caps to avoid overconcentration and ruin risk.',
    },
  ];

  listByLane(lane: WorkflowLane): LaneKnowledgePack[] {
    return this.packs.filter((pack) => pack.lane === lane);
  }

  buildContext(lane: WorkflowLane, ids?: string[]): string {
    if (!ids || ids.length === 0) {
      return '';
    }

    const selected = this.packs.filter(
      (pack) => pack.lane === lane && ids.includes(pack.id),
    );
    if (selected.length === 0) {
      return '';
    }

    const lines = selected.map(
      (pack) => `- ${pack.title}: ${pack.content}`,
    );
    return `\n\n[Knowledge Packs]\n${lines.join('\n')}`;
  }
}

