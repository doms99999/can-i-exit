// Can I Exit? — API proxy + static server (Node stdlib only).
//
// Why a proxy: the optional CoinGecko Analyst key must never reach the
// browser, and Jupiter/CoinGecko quotes are cached here so a full analysis
// (exit tiers + sizing ladder) stays inside free-tier rate limits.
//
// Data sources, in order:
//  - CoinGecko market data (reference price, market cap, volume):
//    pro-api.coingecko.com with COINGECKO_API_KEY when set, otherwise the
//    keyless public api.coingecko.com.
//  - CoinGecko onchain pool data (reserve, pool volume): the Pro onchain
//    endpoint needs a key (verified 401 keyless, 2026-12-10), so without a
//    key we fall back to GeckoTerminal's public API — CoinGecko's own
//    onchain product serving the same pool dataset — and label it as such.
//  - Jupiter Aggregator swap/v1 quote (keyless, verified live 2026-12-09/10)
//    for the actual exit proceeds. Quotes only: this app never builds,
//    signs or sends a transaction.

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  effectiveStopLossPct,
  exitCostPct,
  exitVerdict,
  sizeForImpact,
  stopVerdict,
  timeToExitHours,
  trancheCount,
} from '../shared/model.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEV = process.argv.includes('--dev');
const PORT = Number(process.env.PORT || 8791);

// --- tiny .env loader (server-side only; never sent to the client) ---
try {
  for (const line of readFileSync(join(ROOT, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* no .env is fine: keyless mode */ }

const CG_KEY = process.env.COINGECKO_API_KEY || '';
const CG_BASE = CG_KEY ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
const GT_BASE = 'https://api.geckoterminal.com/api/v2';
const JUP_BASE = 'https://api.jup.ag/swap/v1';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const SOLANA_RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';

export const PRESETS = [
  { key: 'sol', label: 'SOL', note: 'deep market', cgId: 'solana', mint: 'So11111111111111111111111111111111111111112' },
  { key: 'bonk', label: 'BONK', note: 'liquid meme', cgId: 'bonk', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { key: 'tslax', label: 'TSLAx', note: 'tokenized stock', cgId: 'tesla-xstock', mint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB' },
  { key: 'nvdax', label: 'NVDAX', note: 'tokenized stock', cgId: 'nvidia-xstock', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh' },
  // Verified live 2026-12-10: ~$93k total reserve, ~$7.6k pool volume/24h,
  // a $5,000 exit quoted 23.4% price impact. The honest bad example.
  { key: 'godl', label: 'GODL', note: 'thin — bad example', cgId: 'godl-2', mint: 'GodL6KZ9uuUoQwELggtVzQkKmU1LfqmDokPibPeDKkhF' },
];

// --- cache (quotes are the scarce resource) ---
const cache = new Map();
function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.promise;
  const promise = fn().catch((e) => { cache.delete(key); throw e; });
  cache.set(key, { at: Date.now(), promise });
  return promise;
}

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers: { accept: 'application/json', ...headers } });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* keep null */ }
  if (!res.ok) {
    const msg = body?.status?.error_message || body?.error || text.slice(0, 160);
    const err = new Error(`${res.status} ${msg}`);
    err.status = res.status;
    throw err;
  }
  return body;
}
const cgHeaders = () => (CG_KEY ? { 'x-cg-pro-api-key': CG_KEY } : {});
const cg = (path) => getJson(`${CG_BASE}${path}`, cgHeaders());

const isMint = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s || '');

async function mintDecimals(mint) {
  // Parsed mint account via public Solana RPC — decimals are never hardcoded.
  const res = await fetch(SOLANA_RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'getAccountInfo',
      params: [mint, { encoding: 'jsonParsed' }],
    }),
  });
  const body = await res.json();
  const info = body?.result?.value?.data?.parsed?.info;
  if (!info || typeof info.decimals !== 'number')
    throw new Error('Mint account not found on Solana mainnet.');
  return { decimals: info.decimals, mintAuthority: info.mintAuthority, freezeAuthority: info.freezeAuthority };
}

async function resolveToken(inputRaw) {
  const input = String(inputRaw || '').trim();
  const preset = PRESETS.find((p) => p.key === input.toLowerCase());
  let cgId = preset?.cgId || null;
  let mint = preset?.mint || null;

  if (!preset && isMint(input)) {
    mint = input;
    // GeckoTerminal knows the CoinGecko id for most Solana mints.
    try {
      const t = await cached(`gt-token:${mint}`, 60_000, () =>
        getJson(`${GT_BASE}/networks/solana/tokens/${mint}`));
      cgId = t?.data?.attributes?.coingecko_coin_id || null;
    } catch { /* unlisted mint: continue with onchain data only */ }
  } else if (!preset) {
    // Treat as CoinGecko id first, then as a search query.
    try {
      await cg(`/coins/${encodeURIComponent(input.toLowerCase())}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`);
      cgId = input.toLowerCase();
    } catch {
      const s = await cg(`/search?query=${encodeURIComponent(input)}`);
      const first = s?.coins?.[0];
      if (!first) throw new Error(`No CoinGecko coin found for "${input}".`);
      cgId = first.id;
    }
  }

  let coin = null;
  if (cgId) {
    coin = await cached(`cg-coin:${cgId}`, 60_000, () =>
      cg(`/coins/${cgId}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false`));
    mint = mint || coin?.platforms?.solana || null;
  }
  if (!mint) throw new Error('This coin has no Solana mint on CoinGecko, so there is no Solana exit to simulate.');

  const [mintInfo, pools] = await Promise.all([
    cached(`mint:${mint}`, 300_000, () => mintDecimals(mint)),
    cached(`pools:${mint}`, 60_000, () => fetchPools(mint)),
  ]);

  const md = coin?.market_data || {};
  const refPriceUsd = md.current_price?.usd ?? pools.tokenPriceUsd ?? null;
  if (!(refPriceUsd > 0)) throw new Error('No reference price available for this token.');

  return {
    cgId, mint,
    name: coin?.name || pools.tokenName || 'Unknown token',
    symbol: (coin?.symbol || pools.tokenSymbol || '').toUpperCase(),
    image: coin?.image?.small || null,
    decimals: mintInfo.decimals,
    mintAuthorityActive: !!mintInfo.mintAuthority,
    freezeAuthorityActive: !!mintInfo.freezeAuthority,
    refPriceUsd,
    refPriceSource: coin ? 'CoinGecko market data' : 'CoinGecko onchain (GeckoTerminal)',
    marketCapUsd: (md.market_cap?.usd > 0 ? md.market_cap.usd : null) ?? pools.marketCapUsd ?? null,
    cgVolume24hUsd: md.total_volume?.usd ?? null,
    priceChange24hPct: md.price_change_percentage_24h ?? null,
    pools: pools.list,
    totalReserveUsd: pools.totalReserveUsd,
    poolVolume: pools.volume, // {h1,h6,h24} across listed pools
    onchainSource: pools.source,
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchPools(mint) {
  // Prefer CoinGecko Pro onchain when a key is configured; fall back to
  // GeckoTerminal public (same CoinGecko onchain dataset) keyless.
  if (CG_KEY) {
    try {
      const d = await cg(`/onchain/networks/solana/tokens/${mint}/pools`);
      return normalizePools(d, 'CoinGecko onchain API (Pro)');
    } catch { /* fall through to public onchain */ }
  }
  const [poolsRes, tokenRes] = await Promise.all([
    getJson(`${GT_BASE}/networks/solana/tokens/${mint}/pools`),
    getJson(`${GT_BASE}/networks/solana/tokens/${mint}`).catch(() => null),
  ]);
  const out = normalizePools(poolsRes, 'CoinGecko onchain via GeckoTerminal public API');
  const ta = tokenRes?.data?.attributes;
  if (ta) {
    out.tokenName = ta.name; out.tokenSymbol = ta.symbol;
    out.tokenPriceUsd = Number(ta.price_usd) || null;
    out.marketCapUsd = Number(ta.market_cap_usd) || null;
    if (Number(ta.total_reserve_in_usd) > 0) out.totalReserveUsd = Number(ta.total_reserve_in_usd);
    if (Number(ta.volume_usd?.h24) > 0) out.volume.h24 = Number(ta.volume_usd.h24);
  }
  return out;
}

function normalizePools(d, source) {
  const rows = Array.isArray(d?.data) ? d.data : [];
  const list = rows.slice(0, 8).map((p) => {
    const a = p.attributes || {};
    return {
      address: a.address,
      name: a.name,
      dex: p.relationships?.dex?.data?.id || 'unknown',
      reserveUsd: Number(a.reserve_in_usd) || 0,
      volumeH1Usd: Number(a.volume_usd?.h1) || 0,
      volumeH6Usd: Number(a.volume_usd?.h6) || 0,
      volumeH24Usd: Number(a.volume_usd?.h24) || 0,
      txnsH24: (a.transactions?.h24?.buys || 0) + (a.transactions?.h24?.sells || 0),
    };
  }).sort((x, y) => y.reserveUsd - x.reserveUsd);
  const sum = (k) => list.reduce((s, p) => s + p[k], 0);
  return {
    source, list,
    totalReserveUsd: sum('reserveUsd'),
    volume: { h1: sum('volumeH1Usd'), h6: sum('volumeH6Usd'), h24: sum('volumeH24Usd') },
    tokenName: null, tokenSymbol: null, tokenPriceUsd: null, marketCapUsd: null,
  };
}

/** One live Jupiter exit quote: sell `usdAtRef` worth of token into USDC. */
async function exitQuote(token, usdAtRef) {
  const tokenAmount = usdAtRef / token.refPriceUsd;
  const raw = BigInt(Math.max(1, Math.floor(tokenAmount * 10 ** token.decimals)));
  const key = `jup:${token.mint}:${raw}`;
  return cached(key, 20_000, async () => {
    const url = `${JUP_BASE}/quote?inputMint=${token.mint}&outputMint=${USDC_MINT}&amount=${raw}&slippageBps=500`;
    let q;
    try {
      q = await getJson(url);
    } catch (e) {
      if (e.status === 400 || e.status === 404)
        return { sizeUsd: usdAtRef, tokenAmount, receivedUsd: null, impactPct: null, route: [], error: 'No Jupiter route for this size.' };
      throw e;
    }
    const receivedUsd = Number(q.outAmount) / 1e6;
    return {
      sizeUsd: usdAtRef,
      tokenAmount,
      receivedUsd,
      impactPct: Number(q.priceImpactPct) * 100,
      exitCostPct: exitCostPct(usdAtRef, receivedUsd),
      route: (q.routePlan || []).map((r) => r.swapInfo?.label).filter(Boolean),
      quotedAt: new Date().toISOString(),
    };
  });
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx]); }
  }));
  return out;
}

async function analyze(input, positionUsd) {
  const token = await resolveToken(input);
  const tiersPct = [10, 25, 50, 100];
  const ladder = [100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 1000000];
  const sizes = [...new Set([...tiersPct.map((p) => (positionUsd * p) / 100), ...ladder])]
    .sort((a, b) => a - b);
  const quotes = await mapLimit(sizes, 3, (s) => exitQuote(token, s));
  const bySize = new Map(quotes.map((q) => [q.sizeUsd, q]));

  const tiers = tiersPct.map((pct) => ({ pct, ...bySize.get((positionUsd * pct) / 100) }));
  const full = tiers[tiers.length - 1];

  const points = quotes.filter((q) => q.impactPct != null)
    .map((q) => ({ sizeUsd: q.sizeUsd, impactPct: q.impactPct }));
  const sizing = [1, 2, 5].map((thresholdPct) => ({
    thresholdPct,
    ...sizeForImpact(points, thresholdPct),
  }));

  const hourlyFrom24 = token.poolVolume.h24 / 24;
  const hourlyFrom6 = token.poolVolume.h6 / 6;
  const hourlyVolumeUsd = hourlyFrom24 > 0 ? hourlyFrom24 : hourlyFrom6;
  const timeToExit = {
    hourlyVolumeUsd,
    hourlyBasis: hourlyFrom24 > 0 ? 'pool volume 24h / 24' : 'pool volume 6h / 6',
    optimistic: { participation: 0.2, hours: timeToExitHours(positionUsd, hourlyVolumeUsd, 0.2) },
    realistic: { participation: 0.05, hours: timeToExitHours(positionUsd, hourlyVolumeUsd, 0.05) },
    tranchesAt2Pct: trancheCount(positionUsd, sizing[1]?.sizeUsd),
  };

  const stops = [5, 10, 20].map((stopPct) => ({
    stopPct,
    verdict: stopVerdict(stopPct, full.exitCostPct),
    effectiveLossPct: full.exitCostPct == null ? null : effectiveStopLossPct(stopPct, full.exitCostPct),
  }));

  return {
    token, positionUsd, tiers, sizing, ladder: points, timeToExit, stops,
    verdict: exitVerdict(full.exitCostPct, timeToExit.realistic.hours),
    positionVsReservePct: token.totalReserveUsd > 0 ? (positionUsd / token.totalReserveUsd) * 100 : null,
    analyzedAt: new Date().toISOString(),
    sources: {
      referencePrice: token.refPriceSource,
      pools: token.onchainSource,
      exitQuotes: 'Jupiter Aggregator swap/v1 quote (live, keyless)',
      keyMode: CG_KEY ? 'CoinGecko Analyst/Pro key configured server-side' : 'keyless (CoinGecko public + GeckoTerminal public)',
    },
  };
}

// --- HTTP plumbing ---
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon' };
let vite = null;
if (DEV) {
  const { createServer: createVite } = await import('vite');
  vite = await createVite({ root: ROOT, server: { middlewareMode: true }, appType: 'spa' });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const json = (code, obj) => {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  try {
    if (url.pathname === '/api/health')
      return json(200, { ok: true, keyMode: CG_KEY ? 'pro' : 'keyless', presets: PRESETS });
    if (url.pathname === '/api/analyze' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const { input, positionUsd } = JSON.parse(body || '{}');
      const pos = Number(positionUsd);
      if (!input || !(pos >= 10 && pos <= 10_000_000))
        return json(400, { error: 'Give a token (preset, CoinGecko id, search term or Solana mint) and a position between $10 and $10,000,000.' });
      return json(200, await analyze(input, pos));
    }
    if (url.pathname.startsWith('/api/')) return json(404, { error: 'unknown endpoint' });
    if (vite) return vite.middlewares(req, res, () => json(404, { error: 'not found' }));
    // production static
    const dist = join(ROOT, 'dist');
    let file = normalize(join(dist, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory())
      file = join(dist, 'index.html');
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  } catch (e) {
    json(e.status && e.status < 500 ? e.status : 502, { error: String(e.message || e) });
  }
});
server.listen(PORT, () => console.log(`Can I Exit? http://localhost:${PORT} (${CG_KEY ? 'CoinGecko Pro key' : 'keyless'} mode${DEV ? ', dev' : ''})`));
