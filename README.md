# Can I Exit? — Long-Tail Exit Liquidity & Position Sizing Simulator

**Before you enter a long-tail Solana position, see exactly what selling it returns, how long getting out takes, how big you may size for your impact budget, and whether your stop-loss is real — from live quotes, not vibes.**

Built for the Superteam Earn **Long Tail: Trading & Financial Markets with CoinGecko Data** track (built during the hackathon window, from 1 Dec 2026). It is a pre-trade risk tool: it never builds, signs or sends a transaction, holds no custody, and makes no profit claims. Its whole job is to show you the exit before you enter — including the tokens where the honest answer is "you can't, not at that size."

![BONK $5,000 exit analysis](docs/screenshots/01-bonk.png)

## The one question

A trader is about to put $X into a Solana token — a meme, a long-tail alt, or a tokenized stock like TSLAx. The chart says the position is worth $X. But:

- Selling 10 / 25 / 50 / 100% right now returns how much, actually?
- What is the largest position that keeps price impact under 1% / 2% / 5%?
- At real pool volume, how long does a full exit take without becoming the market?
- Is a −5% / −10% / −20% stop-loss executable, or fiction in this liquidity?

Can I Exit? answers all four from live data, with every number labelled by source, timestamp and assumption.

## What it does

- **Exit curve (tiered live quotes).** Sells 10/25/50/100% of your position into USDC via Jupiter Aggregator quotes and plots USD received vs value at the CoinGecko reference price. The gap is your true exit cost — pool/reference spread + price impact + AMM fees, not just the impact number a swap UI shows.
- **Position-size limits.** A live quote ladder ($100 → $1,000,000) is log-log interpolated to find the max size for ≤1% / ≤2% / ≤5% price impact. That is your real position limit in the token.
- **Time-to-exit estimate.** From CoinGecko onchain pool volume: hours = position ÷ (hourly pool volume × participation cap), shown at 20% (optimistic) and 5% (realistic) participation, plus how many ≤2%-impact slices the exit needs. Labelled an estimate, with the formula on screen.
- **Stop-loss feasibility.** Effective loss if a −5/−10/−20% stop triggers and you then pay the measured full-exit cost, graded realistic / workable / fragile / fiction.
- **Liquidity context.** Pool reserve, pool volume (1h/6h/24h), per-pool table (DEX, reserve, volume, txns), your position as % of total reserve, and onchain mint/freeze-authority warnings read from the mint account.
- **Honest bad examples built in.** Presets: SOL (deep), BONK (liquid meme), TSLAx and NVDAX (tokenized stocks), and GODL — verified live on 10 Dec 2026 with ~$93k reserve and ~$7.6k pool volume/24h, where a $5,000 exit quoted **23.4% price impact** and returned ~$3,834. Any Solana token also works: CoinGecko id, search term, or raw mint.
- **Decision log export.** One click copies/downloads a Markdown log (verdict, numbers, assumptions, sources, timestamp) for your trade journal.

![GODL trap-risk example](docs/screenshots/02-godl.png)
![TSLAx tokenized stock](docs/screenshots/03-tslax.png)

## Run it (judges: 2 minutes)

```bash
npm install
npm run build
npm start          # http://localhost:8791
```

That is all — **no API key required**. Keyless mode uses CoinGecko public market data, GeckoTerminal public onchain pool data (CoinGecko's onchain product), Jupiter keyless quotes and the public Solana RPC.

Optional, for higher limits and the CoinGecko Pro onchain endpoint:

```bash
cp .env.example .env   # set COINGECKO_API_KEY=... (Analyst/Pro)
npm start
```

The key is read server-side only and never reaches the browser bundle. `npm run dev` serves the same app with Vite HMR. `npm test` runs the model unit tests (14 tests: exit cost, stop-loss grading, time-to-exit, sizing interpolation, verdicts).

## How CoinGecko API is used

CoinGecko is the reference layer every number is measured against:

- **Market data** (`/coins/{id}`, `/search`): reference price, market cap, 24h volume/change, and the Solana mint for a coin. The exit cost is defined against this reference price, so CoinGecko is what makes "what you actually receive" meaningful.
- **Onchain pool data**: pool reserve, pool volume (1h/6h/24h), per-pool DEX/reserve/volume/txns — the inputs to time-to-exit and position-vs-reserve. With an Analyst/Pro key this calls the CoinGecko onchain endpoint (`/onchain/networks/solana/tokens/{mint}/pools` on pro-api). That endpoint returns 401 without a key (verified 10 Dec 2026), so keyless mode falls back to GeckoTerminal's public API — CoinGecko's own onchain product serving the same pool dataset — and the UI labels which source served the numbers.
- **Attribution** is in the footer and next to every CoinGecko-sourced figure.

## How Solana is used

- Every token is a real Solana mint (including tokenized stocks TSLAx/NVDAX, which are ordinary Solana mints). Decimals and mint/freeze authorities are read from the parsed mint account via Solana mainnet RPC — never hardcoded (GODL uses 11 decimals; TSLAx 8; BONK 5).
- Exit proceeds come from live **Jupiter Aggregator** quotes (`api.jup.ag/swap/v1/quote`, ExactIn into USDC) routed across real Solana DEX pools (Meteora, Raydium, Orca, …), with the route shown per tier.
- Deliberately **no execution**: this is the pre-trade half of trading. Signing belongs in the user's wallet after they have seen the exit math.

## Methodology & assumptions (also shown in-app)

- **Exit cost %** = 1 − (USDC received ÷ slice value at CoinGecko reference price). Includes spread, impact and fees.
- **Price impact %** is Jupiter's own `priceImpactPct` for the quote.
- **Max size** interpolates measured quote points in log-log space; if even $100 busts the budget it says `<$100`, if $1M is still inside it says `>$1,000,000` — it never extrapolates silently.
- **Time-to-exit** assumes you are at most 5% (realistic) or 20% (optimistic) of hourly pool volume (24h pool volume ÷ 24). Volume can vanish; treat it as a floor.
- **Stop-loss effective loss** ≈ 1 − (1 − stop) × (1 − full-exit cost). A stop is "fiction" when exiting costs more than the stop distance itself.
- Quotes are cached 20s server-side and pool/market data 60s, so a full analysis stays inside free-tier rate limits.

## Honest limitations

- Quotes are a snapshot: liquidity and volume move, especially in the thin tokens this tool exists to warn about. Re-run before acting.
- Time-to-exit is a model, not a guarantee; a volume spike can make it pessimistic and a rug can make it meaningless.
- Reference price vs pool price can diverge on tokenized stocks outside US market hours; the exit cost number surfaces that spread instead of hiding it.
- Keyless CoinGecko/GeckoTerminal rate limits apply; an Analyst key raises them.
- Not financial advice. No token here is endorsed — the presets include a deliberately bad example.

## Stack

Vite + React + TypeScript front end; a zero-dependency Node API proxy (key custody + quote caching); shared pure-math module (`shared/model.mjs`) used by server, UI and tests so the formulas cannot drift apart.

## License

MIT
