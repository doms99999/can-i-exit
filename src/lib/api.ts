export interface TierQuote {
  pct: number;
  sizeUsd: number;
  tokenAmount: number;
  receivedUsd: number | null;
  impactPct: number | null;
  exitCostPct: number | null;
  route: string[];
  error?: string;
  quotedAt?: string;
}

export interface Analysis {
  token: {
    cgId: string | null;
    mint: string;
    name: string;
    symbol: string;
    image: string | null;
    decimals: number;
    mintAuthorityActive: boolean;
    freezeAuthorityActive: boolean;
    refPriceUsd: number;
    refPriceSource: string;
    marketCapUsd: number | null;
    cgVolume24hUsd: number | null;
    priceChange24hPct: number | null;
    pools: Array<{
      address: string; name: string; dex: string; reserveUsd: number;
      volumeH1Usd: number; volumeH6Usd: number; volumeH24Usd: number; txnsH24: number;
    }>;
    totalReserveUsd: number;
    poolVolume: { h1: number; h6: number; h24: number };
    onchainSource: string;
    fetchedAt: string;
  };
  positionUsd: number;
  tiers: TierQuote[];
  sizing: Array<{ thresholdPct: number; sizeUsd: number; bounded: string }>;
  ladder: Array<{ sizeUsd: number; impactPct: number }>;
  timeToExit: {
    hourlyVolumeUsd: number;
    hourlyBasis: string;
    optimistic: { participation: number; hours: number | null };
    realistic: { participation: number; hours: number | null };
    tranchesAt2Pct: number | null;
  };
  stops: Array<{ stopPct: number; verdict: string; effectiveLossPct: number | null }>;
  verdict: string;
  positionVsReservePct: number | null;
  analyzedAt: string;
  sources: Record<string, string>;
}

export async function analyze(input: string, positionUsd: number): Promise<Analysis> {
  const res = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ input, positionUsd }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Analysis failed (${res.status})`);
  return body as Analysis;
}

export const PRESETS = [
  { key: 'sol', label: 'SOL', note: 'deep market' },
  { key: 'bonk', label: 'BONK', note: 'liquid meme' },
  { key: 'tslax', label: 'TSLAx', note: 'tokenized stock' },
  { key: 'nvdax', label: 'NVDAX', note: 'tokenized stock' },
  { key: 'godl', label: 'GODL', note: 'thin — bad example' },
];
