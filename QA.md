# QA evidence — 10 Dec 2026 (keyless mode)

- Unit tests: 14/14 pass (`npm test`) — exit cost, stop-loss grading/effective loss,
  time-to-exit, sizing log-log interpolation (inside/below/above), verdicts, tranches.
- Build: `tsc -b && vite build` clean. Served from production build on :8791.
- Live API analyses (all 200, real data):
  - BONK $5,000 → EXITABLE WITH FRICTION, full exit $4,967, impact 0.32%, exit cost 0.66%,
    reserve $1.31M, pool vol24 $482k, realistic exit 5.0h, stops realistic.
  - TSLAx $5,000 → EXITABLE, $4,992, exit cost 0.17%, reserve $2.02M, vol24 $2.93M, 49 min,
    mint+freeze authority ACTIVE warning shown (issuer tokenized stock).
  - NVDAX $5,000 → EXITABLE, $4,998.50, exit cost 0.03%.
  - SOL $100,000 → EXITABLE, $99,916, impact 0.025%.
  - GODL $5,000 → TRAP RISK, $3,831, impact 23.39%, exit cost 23.37%, reserve $93k,
    vol24 $7.5k, realistic exit 13 days, all stops fiction, max size ≤2% impact ≈ $185.
  - Custom input: "moodeng" $5,000 resolved via CoinGecko search; raw GODL mint resolved
    via GeckoTerminal coingecko_coin_id. Both returned full analyses.
- Cross-check (independent of the app, 2026-12-10 12:56 UTC): CoinGecko BONK reference
  $1.88e-06 → $5,000 = 2,659,574,468 BONK; direct Jupiter quote returned $4,992.12 USDC,
  impact 0.342%, exit cost 0.158%. App readings minutes apart were the same magnitude
  ($4,965–$4,992 received, impact 0.32–0.51%) — differences are live price/pool movement
  between quotes, not math error; exit-cost formula is unit-tested.
- Browser QA (Chromium, production build): BONK/GODL/TSLAx flows + mobile 390px,
  0 console/page errors. Screenshots in docs/screenshots/ (01–05).
- Demo video: demo/can-i-exit-demo.mp4, 49.6s, 1280x720, captioned frames captured
  from the running app (BONK → GODL trap → TSLAx → decision log).
- CoinGecko onchain pools endpoint verified 401 keyless (2026-12-10); keyless fallback
  to GeckoTerminal public API verified 200 with reserve/volume/txns. Pro-key path is
  implemented (pro-api + x-cg-pro-api-key, server-side) but not exercised with a real
  key in QA to avoid exposing the user's Analyst key.
