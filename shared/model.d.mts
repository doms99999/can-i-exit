export function exitCostPct(sliceUsdAtRef: number, receivedUsd: number): number | null;
export function effectiveStopLossPct(stopPct: number, fullExitCostPct: number): number;
export function stopVerdict(stopPct: number, fullExitCostPct: number | null): string;
export function timeToExitHours(positionUsd: number, hourlyVolumeUsd: number, participation: number): number | null;
export function formatHours(hours: number | null): string;
export function sizeForImpact(
  points: Array<{ sizeUsd: number; impactPct: number | null }>,
  thresholdPct: number,
): { sizeUsd: number; bounded: 'below' | 'above' | 'inside' } | null;
export function exitVerdict(fullExitCostPct: number | null, realisticHours: number | null): string;
export function trancheCount(positionUsd: number, maxSliceUsd: number): number | null;
