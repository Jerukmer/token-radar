# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Jerukmer/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Jerukmer/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar is a launch radar for protocols whose token does not exist yet. From the snapshot's 758
protocols it finds the 197 that record no token — no market cap, no CoinGecko id, no symbol — ranks
them by what a token would be worth if the protocol's record stayed as it is, and writes a nine-step
farm plan with a cost and a time for every step. The watchlist is the floor, never the ceiling: 157
of the rows are early finds below it.

## The value model

One equation scores every row; no protocol name is special-cased.

```
log(mcap/tvl) = a + b·(log10(TVL) − 9) + category effect
multiple      = exp(that), clamped 0.02 … 3
implied       = TVL · multiple · growth · maturity
growth        = 1 + clamp(7d, −60 … +150)% · 0.4
maturity      = 0.55 + min(age, 1400)/1400 · 0.45
```

`a` and `b` are fitted once on the 117 live-token protocols with a usable market cap, then frozen.
The category effect is a shrunk median residual, four live observations of prior: 32 categories,
each pulled toward the market. Growth and maturity are stated multipliers on that fitted multiple,
not fitted terms: steps 4–5 of the derivation.

Every fitted term is tested on rows it never saw — three-quarter leave-out and walk-forward — and
joins the multiple only if it lowers both misses. The page prints the full ladder: flat market
multiple ×3.73, size curve ×2.95, category effect ×2.89; 7-day growth and years listed are shown
losing as fitted terms, while the value still applies growth and age as stated multipliers, and
chain count is not used.

## The odds model

Token odds come from the peers' own record, not a guess: a Weibull survival curve fitted on the 483
protocols that either record a token or have gone without one for a known time. It reads only the
protocol's age with no token — λ 1,075 days, k 0.74 — and its Brier score, 0.2135, beats the base
rate's 0.2497 out of sample.

## Farm economics

Each row carries a verdict, not just a rank.

```
drop  = drop share × launch value × ticket / TVL
net   = drop − gas
bench = T-bill (4.6% × ticket × days / 365)
net/h = net / hands-on hours
verdict: farm when net > bench, thin when net > 0, skip otherwise
```

The board's ticket chips ($1K/$5K/$25K) and drop-share chips (3.5%/7%/14%) move every net, every
verdict and every export. The T-bill is the bar, not a deduction: a plan can cover gas and still
lose to a year of T-bills. The detail page adds the break-even ticket, a 3×3 sensitivity grid, a
one-input-at-a-time sensitivity line for the value itself (TVL +30%, growth +20 pts, one more year)
and the nine-step plan priced step by step. At the default $5,000 and 3.5%, 151 of 197 clear the
T-bill; at $25,000 and 14%, all 197 do. A plan that cannot cover gas at any ticket is marked skip.

## The page checks itself

The dashboard re-implements the model a second time in the browser, with no network and no
framework, and recomputes every figure it prints:

- 197 / 197 rows recomputed, ranks 1–197 hold, values never rise, total equals `board.json`
- the checksum equals `main.ts`'s
- the value fit is refitted here, max Δ 5.0e-5 on 117 live rows
- the odds curve is refitted here, λ 1,075 k 0.74 on 483 peers
- 197 / 197 plans recomputed from the printed formula
- every rank band holds its row; the watchlist is 40 of 40

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
```

It writes `out/board.json` (197 ranked rows), `out/data.js` (the dashboard's data) and
`out/dossier.json` (the summary the judge reads), and copies `dashboard/` and `screenshots/` to
`out/`. Open `out/dashboard/index.html` for the page; `node scripts/validate.mjs` re-checks the
gate's seven rows locally.

---

<sub>Entered on [make.fun](https://make.fun/?ref=0t9h52m4&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
