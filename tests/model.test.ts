import { describe, expect, it } from 'vitest';
import {
  effectiveStopLossPct,
  exitCostPct,
  exitVerdict,
  formatHours,
  sizeForImpact,
  stopVerdict,
  timeToExitHours,
  trancheCount,
} from '../shared/model.mjs';

describe('exitCostPct', () => {
  it('is 0 when you receive full reference value', () => {
    expect(exitCostPct(1000, 1000)).toBe(0);
  });
  it('measures the haircut vs reference value', () => {
    expect(exitCostPct(5000, 3831)).toBeCloseTo(23.38, 2);
  });
  it('rejects non-positive slices', () => {
    expect(exitCostPct(0, 0)).toBeNull();
  });
});

describe('stop-loss feasibility', () => {
  it('compounds stop distance with exit cost', () => {
    // -10% stop, then 23.38% exit haircut: 1 - 0.9*0.7662 = 31.04%
    expect(effectiveStopLossPct(10, 23.38)).toBeCloseTo(31.04, 2);
  });
  it('calls a stop fiction when exiting costs more than the stop', () => {
    expect(stopVerdict(5, 23.38)).toBe('fiction');
    expect(stopVerdict(20, 23.38)).toBe('fiction');
  });
  it('grades healthy liquidity as realistic', () => {
    expect(stopVerdict(10, 0.4)).toBe('realistic');
    expect(stopVerdict(10, 3)).toBe('workable');
    expect(stopVerdict(10, 6)).toBe('fragile');
  });
});

describe('timeToExitHours', () => {
  it('divides position by participation-capped hourly volume', () => {
    // $5,000 position, $315/h pool volume, 5% participation -> ~317 h
    expect(timeToExitHours(5000, 315, 0.05)).toBeCloseTo(317.46, 1);
    expect(timeToExitHours(5000, 315, 0.2)).toBeCloseTo(79.37, 1);
  });
  it('returns null with no measurable volume', () => {
    expect(timeToExitHours(5000, 0, 0.05)).toBeNull();
  });
  it('formats durations for humans', () => {
    expect(formatHours(0.5)).toBe('30 min');
    expect(formatHours(5)).toBe('5.0 h');
    expect(formatHours(317)).toBe('13 days');
    expect(formatHours(null)).toBe('cannot estimate');
  });
});

describe('sizeForImpact', () => {
  const points = [
    { sizeUsd: 100, impactPct: 0.1 },
    { sizeUsd: 1000, impactPct: 0.9 },
    { sizeUsd: 5000, impactPct: 4.2 },
    { sizeUsd: 25000, impactPct: 18 },
  ];
  it('interpolates the 1% and 5% sizes inside the measured range', () => {
    const one = sizeForImpact(points, 1)!;
    expect(one.bounded).toBe('inside');
    expect(one.sizeUsd).toBeGreaterThan(1000);
    expect(one.sizeUsd).toBeLessThan(5000);
    const five = sizeForImpact(points, 5)!;
    expect(five.bounded).toBe('inside');
    expect(five.sizeUsd).toBeGreaterThan(5000);
    expect(five.sizeUsd).toBeLessThan(25000);
  });
  it('reports below when even the smallest size busts the threshold', () => {
    expect(sizeForImpact(points, 0.05)!.bounded).toBe('below');
  });
  it('reports above when the largest size is still under', () => {
    expect(sizeForImpact(points, 50)!.bounded).toBe('above');
  });
});

describe('verdict + tranches', () => {
  it('flags trap risk on huge exit cost', () => {
    expect(exitVerdict(23.38, 317)).toBe('trap-risk');
    expect(exitVerdict(0.2, 0.5)).toBe('exitable');
    expect(exitVerdict(4, 2)).toBe('exit-with-care');
  });
  it('counts tranches', () => {
    expect(trancheCount(5000, 1200)).toBe(5);
    expect(trancheCount(500, 1200)).toBe(1);
  });
});
