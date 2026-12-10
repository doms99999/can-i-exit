# Superteam Earn submission — copy-paste pack

Track: Long Tail: Trading & Financial Markets with CoinGecko Data
Deadline: 15 Dec 2026 23:59 UTC (16 Dec 06:59 WIB)

## Project name

Can I Exit? — Long-Tail Exit Liquidity & Position Sizing Simulator

## One-liner / pitch

Before you enter a long-tail Solana position, Can I Exit? shows what selling it actually returns, how long getting out takes, how big you may size for your impact budget, and whether your stop-loss is real — from live Jupiter exit quotes measured against CoinGecko reference prices and CoinGecko onchain pool liquidity.

## Description (paste into the submission form)

Entering a long-tail Solana position is easy. Exiting is where traders get hurt: the chart says your position is worth $5,000, but the pool only pays $3,800, over days, and your −10% stop-loss was fiction all along. Can I Exit? answers the pre-trade question nobody asks: if I had to sell, what would I actually get, and how long would it take?

Pick a preset (SOL, BONK, tokenized stocks TSLAx/NVDAX, and GODL — a deliberately thin bad example) or enter any Solana token by CoinGecko id, search term or mint, set a position size, and get:

1. An exit curve from tiered live Jupiter quotes (sell 10/25/50/100% into USDC) plotted against value at the CoinGecko reference price — so exit cost includes pool/reference spread, price impact and AMM fees, not just the impact number a swap UI shows.
2. Maximum position size for ≤1% / ≤2% / ≤5% price impact, interpolated from a live $100→$1M quote ladder. That is your real position limit in the token.
3. A time-to-exit estimate from CoinGecko onchain pool volume (participation-capped at 5% realistic / 20% optimistic of hourly volume), with the formula and assumptions on screen.
4. Stop-loss feasibility: effective loss if a −5/−10/−20% stop triggers and you then pay the measured exit cost, graded realistic / workable / fragile / fiction.
5. Liquidity context: pool reserve and volume, per-pool table, position as % of reserve, and mint/freeze-authority warnings read from the Solana mint account (tokenized stocks included).
6. A one-click Markdown decision log for your trade journal.

Verified live on 10 Dec 2026: BONK $5,000 exits for ~$4,967 (0.66% exit cost); TSLAx $5,000 for ~$4,992 (0.17%); GODL $5,000 for ~$3,831 with 23.4% price impact, ~13 days realistic exit, and every stop-loss graded fiction. The tool shows the bad tokens on purpose — that is the point.

It is a pre-trade simulator only: it never builds, signs or sends a transaction, holds no custody, and makes no profit claims.

## How CoinGecko API is used

CoinGecko is the reference layer every number is measured against. Market data (/coins/{id}, /search) provides the reference price, market cap, volume and the Solana mint — exit cost is defined against this reference, which is what makes "what you actually receive" meaningful. Onchain pool data (reserve, pool volume 1h/6h/24h, per-pool DEX/reserve/volume/txns) drives time-to-exit and position-vs-reserve; with an Analyst/Pro key it calls the CoinGecko onchain pools endpoint on pro-api, and keyless it falls back to GeckoTerminal's public API (CoinGecko's onchain product, same pool dataset) with the source labelled in the UI. Attribution is in the footer and beside every CoinGecko figure. The optional key stays server-side and is never in the browser bundle; the app runs fully keyless for judges.

## How Solana is used

Every token is a real Solana mint, including tokenized stocks TSLAx/NVDAX. Decimals and mint/freeze authorities are read from the parsed mint account via Solana mainnet RPC, never hardcoded. Exit proceeds come from live Jupiter Aggregator quotes (api.jup.ag/swap/v1, ExactIn into USDC) routed across real Solana DEX pools, with the route shown per tier. Execution is deliberately out of scope: this is the pre-trade half of trading, and signing belongs in the user's wallet after they have seen the exit math.

## Links

- GitHub: https://github.com/doms99999/can-i-exit
- Demo video: [USER: upload demo/can-i-exit-demo.mp4 to YouTube, paste link here]
- Run it: npm install && npm run build && npm start → http://localhost:8791 (no API key needed)

## Feedback for CoinGecko (if the form asks)

The onchain pools endpoint returning 401 keyless while GeckoTerminal serves the same dataset publicly is confusing for hackathon builders; a documented keyless tier or clearer error pointing to GeckoTerminal would help. Otherwise the Analyst plan made this build possible: reference prices plus onchain pool volume in one API is exactly the pair a pre-trade risk tool needs.

## Anything else (if the form asks)

Built during the hackathon window (from 1 Dec 2026) as a distinct project for the Trading & Financial Markets track: a pre-trade exit/sizing simulator with no execution, separate from any swap-execution or due-diligence tooling. Model formulas are unit-tested (14 tests) and every figure in the UI carries its source, timestamp and assumption. Honest limitations are in the README: quotes are a snapshot, time-to-exit is a transparent estimate, and no token shown is endorsed.
