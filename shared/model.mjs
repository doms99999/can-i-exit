// Pure exit-liquidity math shared by the API server, the UI and the tests.
// Every formula here is shown to the user with its assumptions; nothing is
// a black box and nothing promises profit.

/** Exit cost %: how much less USD you receive vs valuing the slice at the
 *  CoinGecko reference price. Includes pool/reference spread + impact + fees. */
export function exitCostPct(sliceUsdAtRef, receivedUsd) {
  if (!(sliceUsdAtRef > 0)) return null;
  return (1 - receivedUsd / sliceUsdAtRef) * 100;
}

/** Effective loss % if a stop at -stopPct triggers and the full position is
 *  then sold at the measured full-exit cost. Approximation, labelled as such:
 *  loss = 1 - (1 - stop/100) * (1 - exitCost/100). */
export function effectiveStopLossPct(stopPct, fullExitCostPct) {
  return (1 - (1 - stopPct / 100) * (1 - fullExitCostPct / 100)) * 100;
}

/** Grade a stop-loss distance against the measured full-exit cost. */
export function stopVerdict(stopPct, fullExitCostPct) {
  if (fullExitCostPct == null) return 'unknown';
  if (fullExitCostPct >= stopPct) return 'fiction'; // exit costs more than the stop itself
  if (fullExitCostPct >= stopPct / 2) return 'fragile';
  if (fullExitCostPct >= stopPct / 4) return 'workable';
  return 'realistic';
}

/** Time-to-exit estimate from pool volume.
 *  Model: you may account for at most `participation` of hourly pool volume
 *  without becoming the market. hours = positionUsd / (hourlyVolumeUsd * participation).
 *  Returns null when there is no measurable volume (cannot estimate). */
export function timeToExitHours(positionUsd, hourlyVolumeUsd, participation) {
  if (!(hourlyVolumeUsd > 0) || !(participation > 0)) return null;
  return positionUsd / (hourlyVolumeUsd * participation);
}

export function formatHours(hours) {
  if (hours == null || !isFinite(hours)) return 'cannot estimate';
  if (hours < 1 / 60) return '<1 min';
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  if (hours < 48) return `${hours.toFixed(hours < 10 ? 1 : 0)} h`;
  const days = hours / 24;
  return days < 60 ? `${days.toFixed(days < 10 ? 1 : 0)} days` : `${Math.round(days)} days`;
}

/** Interpolate (log-log) the position size where price impact crosses a
 *  threshold, from measured {sizeUsd, impactPct} points sorted by size.
 *  Returns {sizeUsd, bounded} where bounded is 'below' (even the smallest
 *  measured size exceeds the threshold), 'above' (largest measured size is
 *  still under it) or 'inside'. */
export function sizeForImpact(points, thresholdPct) {
  const pts = [...points]
    .filter((p) => p.sizeUsd > 0 && p.impactPct != null && isFinite(p.impactPct))
    .sort((a, b) => a.sizeUsd - b.sizeUsd);
  if (!pts.length) return null;
  if (pts[0].impactPct > thresholdPct)
    return { sizeUsd: pts[0].sizeUsd, bounded: 'below' };
  const last = pts[pts.length - 1];
  if (last.impactPct <= thresholdPct)
    return { sizeUsd: last.sizeUsd, bounded: 'above' };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (a.impactPct <= thresholdPct && b.impactPct > thresholdPct) {
      // impact ~ size^k locally; interpolate in log-log space.
      const la = Math.log(a.sizeUsd);
      const lb = Math.log(b.sizeUsd);
      const ia = Math.log(Math.max(a.impactPct, 1e-9));
      const ib = Math.log(Math.max(b.impactPct, 1e-9));
      const t = (Math.log(thresholdPct) - ia) / (ib - ia || 1);
      return { sizeUsd: Math.exp(la + t * (lb - la)), bounded: 'inside' };
    }
  }
  return { sizeUsd: last.sizeUsd, bounded: 'above' };
}

/** Headline verdict from the full-exit cost and realistic time-to-exit. */
export function exitVerdict(fullExitCostPct, realisticHours) {
  if (fullExitCostPct == null) return 'unknown';
  if (fullExitCostPct >= 10 || (realisticHours != null && realisticHours > 24 * 7))
    return 'trap-risk';
  if (fullExitCostPct >= 3 || (realisticHours != null && realisticHours > 24))
    return 'exit-with-care';
  if (fullExitCostPct >= 1 || (realisticHours != null && realisticHours > 4))
    return 'exitable-with-friction';
  return 'exitable';
}

/** Number of tranches needed if each slice must stay under a max size. */
export function trancheCount(positionUsd, maxSliceUsd) {
  if (!(maxSliceUsd > 0)) return null;
  return Math.max(1, Math.ceil(positionUsd / maxSliceUsd));
}
