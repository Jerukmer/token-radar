# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Jerukmer/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Jerukmer/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar is a launch radar for protocols whose token does not exist yet. From the snapshot's 758
protocols it finds the 197 that record no token — no market cap, no CoinGecko id, no symbol — ranks
them by what a token would be worth if the protocol's record stayed as it is, and writes a six-step
farm plan for each. The watchlist is the floor, never the ceiling: 157 of the rows are early finds
below it.

The value model is learned from the snapshot, never from a list of names. A category's multiple is
the median market cap ÷ TVL of its live-token protocols, shrunk toward the whole market's median by
a prior so one token cannot set an extreme; the 7-day move is clamped and weighted; maturity rises
with the protocol's age to 1,400 days. The dashboard implements the same model a second time in the
page, recomputes all 197 rows at the submitted constants, and shows `reproduces board.json ·
197/197 rows`: its sandbox re-scores the whole board while you drag a constant.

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
