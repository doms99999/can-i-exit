import { useEffect, useMemo, useState } from 'react';
import { analyze, PRESETS, type Analysis } from './lib/api';
import { num, pct, price, shortMint, time, usd, usdSmart } from './lib/format';
import { formatHours } from '../shared/model.mjs';

const VERDICTS: Record<string, { title: string; cls: string; blurb: string }> = {
  exitable: { title: 'EXITABLE', cls: 'good', blurb: 'You can get out near the reference price, quickly.' },
  'exitable-with-friction': { title: 'EXITABLE, WITH FRICTION', cls: 'ok', blurb: 'Exit works, but budget the haircut below — it is not free.' },
  'exit-with-care': { title: 'EXIT WITH CARE', cls: 'warn', blurb: 'Size down or slice the exit. A market sell pays real money to the pool.' },
  'trap-risk': { title: 'TRAP RISK', cls: 'bad', blurb: 'Getting in is easy. Getting out at anything like the quoted price is not.' },
  unknown: { title: 'NO LIVE EXIT QUOTE', cls: 'warn', blurb: 'Jupiter returned no route for a full exit at this size.' },
};

const STOP_LABEL: Record<string, string> = {
  realistic: 'realistic', workable: 'workable', fragile: 'fragile', fiction: 'fiction', unknown: 'unknown',
};

function ExitCurve({ a }: { a: Analysis }) {
  const pts = a.tiers.filter((t) => t.receivedUsd != null);
  if (pts.length < 2) return null;
  const W = 640, H = 220, padL = 64, padR = 44, padT = 18, padB = 34;
  const maxY = a.positionUsd * 1.05;
  const x = (pctv: number) => padL + (pctv / 100) * (W - padL - padR);
  const y = (v: number) => padT + (1 - v / maxY) * (H - padT - padB);
  const line = (fn: (t: (typeof pts)[number]) => number) =>
    pts.map((t) => `${x(t.pct)},${y(fn(t))}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="curve" role="img" aria-label="Exit curve: USD received versus share of position sold">
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}>
          <line x1={padL} x2={W - padR} y1={y(a.positionUsd * f)} y2={y(a.positionUsd * f)} className="grid" />
          <text x={padL - 8} y={y(a.positionUsd * f) + 4} className="axis" textAnchor="end">
            {usdSmart(a.positionUsd * f)}
          </text>
        </g>
      ))}
      <polyline points={line((t) => t.sizeUsd)} className="ref-line" />
      <polyline points={line((t) => t.receivedUsd!)} className="exit-line" />
      {pts.map((t) => (
        <g key={t.pct}>
          <circle cx={x(t.pct)} cy={y(t.receivedUsd!)} r={4} className="dot" />
          <text x={x(t.pct)} y={H - 12} className="axis" textAnchor="middle">sell {t.pct}%</text>
          <text x={x(t.pct)} y={y(t.receivedUsd!) - 10} className="axis strong" textAnchor="middle">
            {usdSmart(t.receivedUsd)}
          </text>
        </g>
      ))}
      <text x={W - padR} y={y(a.positionUsd) - 8} className="axis" textAnchor="end">value at CoinGecko reference price</text>
    </svg>
  );
}

function decisionLog(a: Analysis): string {
  const t = a.token;
  const full = a.tiers[a.tiers.length - 1];
  const lines = [
    `# Can I Exit? — decision log`,
    ``,
    `- Token: ${t.name} (${t.symbol}) · mint \`${t.mint}\``,
    `- Position: ${usd(a.positionUsd)} at CoinGecko reference ${price(t.refPriceUsd)} (${t.refPriceSource}, ${time(t.fetchedAt)})`,
    `- Verdict: **${VERDICTS[a.verdict]?.title || a.verdict}**`,
    `- Full exit now (Jupiter live quote): receive ${usdSmart(full.receivedUsd)} · price impact ${pct(full.impactPct)} · exit cost vs reference ${pct(full.exitCostPct)}`,
    `- Pool reserve (CoinGecko onchain): ${usd(t.totalReserveUsd)} · pool volume 24h ${usd(t.poolVolume.h24)} · position = ${pct(a.positionVsReservePct)} of reserve`,
    `- Max size for impact ≤1% / ≤2% / ≤5%: ${a.sizing.map((s) => `${s.bounded === 'below' ? '<' : s.bounded === 'above' ? '>' : '≈'}${usdSmart(s.sizeUsd)}`).join(' / ')}`,
    `- Time to exit (estimate): optimistic ${formatHours(a.timeToExit.optimistic.hours)} at 20% of hourly pool volume, realistic ${formatHours(a.timeToExit.realistic.hours)} at 5%`,
    `- Stop-loss check: ${a.stops.map((s) => `-${s.stopPct}% stop = ${STOP_LABEL[s.verdict]} (effective loss ≈ ${pct(s.effectiveLossPct, 1)})`).join('; ')}`,
    ``,
    `Assumptions: exit quotes are Jupiter swap/v1 ExactIn into USDC at this moment; exit cost is measured against the CoinGecko reference price, so it includes pool/reference spread, price impact and AMM fees. Time-to-exit assumes you are at most 5% (realistic) or 20% (optimistic) of hourly pool volume (${a.timeToExit.hourlyBasis}); volume can vanish, so treat it as a floor, not a promise. This is a pre-trade simulator, not financial advice, and it never executes trades.`,
    ``,
    `Analyzed ${new Date(a.analyzedAt).toISOString()} · Sources: ${Object.values(a.sources).join(' · ')}`,
  ];
  return lines.join('\n');
}

export default function App() {
  const [input, setInput] = useState('bonk');
  const [custom, setCustom] = useState('');
  const [position, setPosition] = useState(5000);
  const [a, setA] = useState<Analysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const run = async (tokenInput: string, pos: number) => {
    setLoading(true); setError(null); setCopied(false);
    try {
      setA(await analyze(tokenInput, pos));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void run('bonk', 5000); }, []);
  const full = a?.tiers[a.tiers.length - 1];
  const verdict = a ? VERDICTS[a.verdict] : null;
  const log = useMemo(() => (a ? decisionLog(a) : ''), [a]);

  return (
    <div className="page">
      <header>
        <div className="brand">CAN I EXIT<span>?</span></div>
        <p className="tagline">
          Entering a long-tail Solana position is easy. This answers the only question that matters
          before you size in: <strong>if you had to sell, what would you actually get — and how long would it take?</strong>
        </p>
        <p className="sub">
          Live Jupiter exit quotes measured against CoinGecko reference prices and CoinGecko onchain
          pool liquidity. Pre-trade simulator only — it never signs or sends a transaction.
        </p>
      </header>

      <section className="panel controls">
        <div className="presets" role="tablist" aria-label="Preset tokens">
          {PRESETS.map((p) => (
            <button key={p.key} className={input === p.key ? 'chip active' : 'chip'}
              onClick={() => { setInput(p.key); setCustom(''); void run(p.key, position); }}>
              {p.label}<small>{p.note}</small>
            </button>
          ))}
        </div>
        <div className="row">
          <label className="grow">
            Any Solana token — CoinGecko id, search term, or mint
            <input value={custom} placeholder="e.g. moodeng, or a mint address"
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && custom.trim()) { setInput(custom.trim()); void run(custom.trim(), position); } }} />
          </label>
          <label>
            Position size (USD)
            <input type="number" min={10} max={10000000} step={100} value={position}
              onChange={(e) => setPosition(Number(e.target.value))} />
          </label>
          <button className="primary" disabled={loading}
            onClick={() => void run(custom.trim() || input, position)}>
            {loading ? 'Quoting exits…' : 'Can I exit?'}
          </button>
        </div>
        <div className="sizes">
          {[500, 1000, 5000, 25000, 100000].map((s) => (
            <button key={s} className={position === s ? 'size active' : 'size'}
              onClick={() => { setPosition(s); void run(custom.trim() || input, s); }}>
              {usd(s)}
            </button>
          ))}
          <span className="hint">Try GODL at $5,000 — the honest bad example.</span>
        </div>
        {error && <div className="error" role="alert">{error}</div>}
      </section>

      {loading && !a && <div className="panel loading">Fetching CoinGecko market + pool data, then quoting tiered exits on Jupiter…</div>}

      {a && verdict && full && (
        <main className={loading ? 'dim' : ''}>
          <section className={`panel verdict ${verdict.cls}`}>
            <div>
              <div className="verdict-title">{verdict.title}</div>
              <p>{verdict.blurb}</p>
            </div>
            <div className="verdict-numbers">
              <div><span>Sell 100% now, receive</span><strong>{usdSmart(full.receivedUsd)}</strong></div>
              <div><span>Exit cost vs reference</span><strong>{pct(full.exitCostPct)}</strong></div>
              <div><span>Jupiter price impact</span><strong>{pct(full.impactPct)}</strong></div>
              <div><span>Realistic time to exit</span><strong>{formatHours(a.timeToExit.realistic.hours)}</strong></div>
            </div>
          </section>

          <section className="panel">
            <h2>{a.token.name} <span className="sym">{a.token.symbol}</span>
              <span className="mint" title={a.token.mint}>mint {shortMint(a.token.mint)} · {a.token.decimals} decimals</span>
            </h2>
            {(a.token.mintAuthorityActive || a.token.freezeAuthorityActive) && (
              <p className="warn-line">
                ⚠ Onchain authority check: {a.token.mintAuthorityActive ? 'mint authority ACTIVE (supply can grow)' : ''}
                {a.token.mintAuthorityActive && a.token.freezeAuthorityActive ? ' · ' : ''}
                {a.token.freezeAuthorityActive ? 'freeze authority ACTIVE (your tokens can be frozen)' : ''}
                {a.token.name.includes('xStock') ? ' — issuer-controlled tokenized stock: a trust assumption, priced into your exit decision.' : ''}
              </p>
            )}
            <div className="stats">
              <div><span>CoinGecko reference price</span><strong>{price(a.token.refPriceUsd)}</strong><small>{a.token.refPriceSource} · {time(a.token.fetchedAt)}</small></div>
              <div><span>Market cap</span><strong>{usdSmart(a.token.marketCapUsd)}</strong><small>CoinGecko</small></div>
              <div><span>Pool reserve (all listed pools)</span><strong>{usd(a.token.totalReserveUsd)}</strong><small>{a.token.onchainSource}</small></div>
              <div><span>Pool volume 24h</span><strong>{usd(a.token.poolVolume.h24)}</strong><small>1h {usd(a.token.poolVolume.h1)} · 6h {usd(a.token.poolVolume.h6)}</small></div>
              <div><span>Your position vs reserve</span><strong>{pct(a.positionVsReservePct)}</strong><small>{usd(a.positionUsd)} position</small></div>
              <div><span>24h change</span><strong className={(a.token.priceChange24hPct ?? 0) >= 0 ? 'up' : 'down'}>{pct(a.token.priceChange24hPct, 1)}</strong><small>CoinGecko</small></div>
            </div>
          </section>

          <section className="panel">
            <h2>The exit curve — sell in slices, live-quoted</h2>
            <p className="explain">
              Each point is a real Jupiter quote right now: sell that share of the position into USDC.
              The gap to the reference line is what exiting actually costs you.
            </p>
            <ExitCurve a={a} />
            <table>
              <thead><tr><th>Sell</th><th>Value at reference</th><th>You receive (USDC)</th><th>Exit cost</th><th>Price impact</th><th>Route</th></tr></thead>
              <tbody>
                {a.tiers.map((t) => (
                  <tr key={t.pct}>
                    <td>{t.pct}%</td><td>{usdSmart(t.sizeUsd)}</td>
                    <td>{t.receivedUsd == null ? (t.error || 'no route') : usdSmart(t.receivedUsd)}</td>
                    <td className={(t.exitCostPct ?? 0) >= 3 ? 'down' : ''}>{pct(t.exitCostPct)}</td>
                    <td>{pct(t.impactPct)}</td>
                    <td className="route">{t.route.join(' → ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <div className="grid2">
            <section className="panel">
              <h2>Maximum size for your impact budget</h2>
              <p className="explain">
                From a live quote ladder ({a.ladder.map((p) => usdSmart(p.sizeUsd)).join(', ')}),
                log-log interpolated. This is your real position limit in this token.
              </p>
              <div className="sizing">
                {a.sizing.map((s) => (
                  <div key={s.thresholdPct}>
                    <span>impact ≤ {s.thresholdPct}%</span>
                    <strong>{s.bounded === 'below' ? '<' : s.bounded === 'above' ? '>' : '≈'}{usdSmart(s.sizeUsd)}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel">
              <h2>How long does exiting take? <span className="est">estimate</span></h2>
              <p className="explain">
                Model: you may be at most 5% (realistic) or 20% (optimistic) of hourly pool volume
                ({usd(a.timeToExit.hourlyVolumeUsd)}/h, from {a.timeToExit.hourlyBasis}) without becoming
                the market. Volume can vanish — treat this as a floor, not a promise.
              </p>
              <div className="sizing">
                <div><span>optimistic (20%/h)</span><strong>{formatHours(a.timeToExit.optimistic.hours)}</strong></div>
                <div><span>realistic (5%/h)</span><strong>{formatHours(a.timeToExit.realistic.hours)}</strong></div>
                <div><span>slices at ≤2% impact</span><strong>{a.timeToExit.tranchesAt2Pct ?? '—'}</strong></div>
              </div>
            </section>
          </div>

          <section className="panel">
            <h2>Is your stop-loss real?</h2>
            <p className="explain">
              A stop only protects you if the exit itself is cheap. Effective loss ≈
              1 − (1 − stop) × (1 − full-exit cost {pct(full.exitCostPct)}).
            </p>
            <table>
              <thead><tr><th>Stop</th><th>Verdict</th><th>Effective loss if it triggers</th></tr></thead>
              <tbody>
                {a.stops.map((s) => (
                  <tr key={s.stopPct}>
                    <td>−{s.stopPct}%</td>
                    <td><span className={`badge ${s.verdict}`}>{STOP_LABEL[s.verdict]}</span></td>
                    <td>{pct(s.effectiveLossPct, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="panel">
            <h2>Where the liquidity actually is</h2>
            <table>
              <thead><tr><th>Pool</th><th>DEX</th><th>Reserve</th><th>Volume 24h</th><th>Txns 24h</th></tr></thead>
              <tbody>
                {a.token.pools.map((p) => (
                  <tr key={p.address}>
                    <td>{p.name}</td><td>{p.dex}</td><td>{usd(p.reserveUsd)}</td>
                    <td>{usd(p.volumeH24Usd)}</td><td>{num(p.txnsH24)}</td>
                  </tr>
                ))}
                {!a.token.pools.length && <tr><td colSpan={5}>No pools listed by CoinGecko onchain for this mint.</td></tr>}
              </tbody>
            </table>
            <p className="source">Source: {a.token.onchainSource} · fetched {time(a.token.fetchedAt)}</p>
          </section>

          <section className="panel">
            <h2>Decision log</h2>
            <p className="explain">Copy this into your trade journal before you enter. Future you will thank present you.</p>
            <pre className="log">{log}</pre>
            <div className="row">
              <button className="primary" onClick={async () => {
                await navigator.clipboard.writeText(log).catch(() => {});
                setCopied(true);
              }}>{copied ? 'Copied ✓' : 'Copy decision log'}</button>
              <button onClick={() => {
                const url = URL.createObjectURL(new Blob([log], { type: 'text/markdown' }));
                const link = document.createElement('a');
                link.href = url; link.download = `can-i-exit-${a.token.symbol.toLowerCase()}.md`; link.click();
                URL.revokeObjectURL(url);
              }}>Download .md</button>
            </div>
          </section>
        </main>
      )}

      <footer>
        <p>
          Market &amp; onchain data by <a href="https://www.coingecko.com" target="_blank" rel="noreferrer">CoinGecko</a>
          {' '}(pool data via CoinGecko onchain / GeckoTerminal). Exit quotes by Jupiter Aggregator.
          Solana mint, decimals and authorities read from mainnet RPC.
        </p>
        <p>
          Methodology in one line: exit cost is measured against the CoinGecko reference price, so it
          includes pool/reference spread, price impact and AMM fees; time-to-exit is a transparent
          volume-participation estimate, not a guarantee. Not financial advice. No execution, no custody,
          no profit claims — including for the tokens that look great here.
        </p>
      </footer>
    </div>
  );
}
