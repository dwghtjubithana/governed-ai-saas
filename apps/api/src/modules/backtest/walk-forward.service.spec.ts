import { BadRequestException } from '@nestjs/common';
import { WalkForwardService } from './walk-forward.service';

describe('WalkForwardService', () => {
  let service: WalkForwardService;

  beforeEach(() => {
    service = new WalkForwardService({} as any, {} as any, {} as any);
  });

  it('throws when numWindows is invalid', () => {
    expect(() =>
      service.runWalkForward(
        {} as any,
        { numWindows: 0, inSamplePct: 0.6, optimizeMetric: 'sharpeRatio', paramRanges: [] },
        [{ date: new Date(), open: 1, high: 1, low: 1, close: 1, volume: 1 }],
      ),
    ).toThrow(BadRequestException);
  });

  it('throws when inSamplePct is invalid', () => {
    expect(() =>
      service.runWalkForward(
        {} as any,
        { numWindows: 2, inSamplePct: 1, optimizeMetric: 'sharpeRatio', paramRanges: [] },
        [{ date: new Date(), open: 1, high: 1, low: 1, close: 1, volume: 1 }],
      ),
    ).toThrow(BadRequestException);
  });

  it('throws when param range step is invalid', () => {
    expect(() =>
      service.runWalkForward(
        {} as any,
        {
          numWindows: 1,
          inSamplePct: 0.6,
          optimizeMetric: 'sharpeRatio',
          paramRanges: [{ param: 'fastPeriod', min: 5, max: 20, step: 0 }],
        },
        [{ date: new Date(), open: 1, high: 1, low: 1, close: 1, volume: 1 }],
      ),
    ).toThrow(BadRequestException);
  });
});
