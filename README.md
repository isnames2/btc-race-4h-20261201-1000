# TrendRider — a cbBTC/USDC scalp bot

[![entry](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/isnames2/btc-race-4h-20261201-1000/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/isnames2/btc-race-4h-20261201-1000/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000)

An entry for the make.fun bounty [BTC scalp race on 1-minute bars](https://make.fun/bounty/btc-race-4h-20261201-1000): a bot that trades Coinbase Wrapped BTC (cbBTC) against USDC, minute by minute, starting with 1,000 USDC of paper money.

## Strategy

A slow two-EMA trend weight (EMA25 vs EMA150) plus a volatility-normalised 5-minute momentum tilt, rebalanced every bar toward the target weight in small ($100+) steps, with the position capped at 25% for the first 150 bars while the long EMA warms up.

Why this shape: 1-minute cbBTC moves are tiny (about 7.5 bps stdev) while a full-size round trip costs about 26 bps, so fast signals churn money away. The slow trend weight rides multi-hour drifts (the dev window rose ~290 bps), the momentum tilt adds the frequent small trades the race guardrail needs (at least 20 trades on the 240-bar race window), and small trade sizes keep price impact near 1–2 bps.

## Local dev-window grade

Graded locally with the kit's own `grade-local --driver process` (the kit's harness, the published 24-hour dev window of 1,440 one-minute bars):

- **Net PnL: +$2.56 USDC** (dev gate: above $0 — the bot races)
- **161 trades**, 0 rejected, max drawdown 2.17%, Sharpe 0.0039
- Guardrails met; two executions reproduced byte for byte (deterministic)

## Files

- `main.ts` — the bot (Node 22, erasable TypeScript, standard library only)
- `vendor/makefun-bars.ts` — the kit's bars-replay shim, byte-for-byte unmodified

## License

MIT — see `LICENSE`.
