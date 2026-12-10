export const usd = (v: number | null | undefined, digits = 0) =>
  v == null || !isFinite(v)
    ? '—'
    : v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: digits, minimumFractionDigits: digits });

export const usdSmart = (v: number | null | undefined) => {
  if (v == null || !isFinite(v)) return '—';
  if (Math.abs(v) >= 1000) return usd(v, 0);
  if (Math.abs(v) >= 1) return usd(v, 2);
  return `$${v.toPrecision(3)}`;
};

export const price = (v: number) =>
  v >= 1 ? usd(v, 2) : v >= 0.01 ? `$${v.toFixed(4)}` : `$${v.toPrecision(3)}`;

export const pct = (v: number | null | undefined, digits = 2) =>
  v == null || !isFinite(v) ? '—' : `${v.toFixed(digits)}%`;

export const num = (v: number | null | undefined) =>
  v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('en-US');

export const shortMint = (m: string) => `${m.slice(0, 4)}…${m.slice(-4)}`;
export const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB');
