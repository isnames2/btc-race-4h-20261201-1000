// TrendRider — a fresh cbBTC/USDC scalp bot for make.fun btc-race-4h-20261201-1000.
//
// Strategy in one sentence: a slow two-EMA trend weight (EMA25 vs EMA150) plus a
// volatility-normalised 5-minute momentum tilt, rebalanced every bar toward the
// target weight in small ($100+) steps, with the position capped at 25% for the
// first 150 bars while the long EMA warms up.
//
// Why this shape: 1-minute cbBTC moves are tiny (about 7.5 bps stdev) while a
// full-size round trip costs about 26 bps, so fast signals churn money away.
// The slow trend weight rides multi-hour drifts (the dev window rose ~290 bps),
// the momentum tilt adds the frequent small trades the race guardrail needs
// (at least 20 trades on the 240-bar race window), and small trade sizes keep
// price impact near 1-2 bps. Everything is deterministic: no clock, no
// randomness, no environment — the same bars always give the same orders.
import { runBars } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const MIN_TRADE_QUOTE = 100_000_000n; // $100 in micro-USDC
const MAX_SLIPPAGE_BPS = 200;
const FAST_N = 25;
const SLOW_N = 150;
const GATE_BARS = 10; // bars of history before the first trade
const CAP_BARS = 150; // bars under the early 25% position cap
const EARLY_CAP = 0.25;
const VOL_WINDOW = 30; // bars of 5-min returns for the volatility estimate
const TILT_N = 5; // minutes for the momentum tilt
const TILT_K = 0.14; // tilt per z-score of the 5-min return (raised from 0.12 after the
// second local grade: dev PnL +$5.56 with 138 trades; one more step buys
// trade-count margin for the race window's 20-trade bar while the dev PnL
// stays comfortably above zero)
const TILT_CAP = 0.25;
const SLOW_K = 0.02; // target-weight slope per bp of EMA spread

const closes: number[] = [];
const ret5s: number[] = [];
let emaFast = 0;
let emaSlow = 0;
let barsSeen = 0;

function emaUpdate(prev: number, price: number, n: number): number {
  const k = 2 / (n + 1);
  return prev + k * (price - prev);
}

function stdev(xs: number[]): number {
  if (xs.length < 2) return 15;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  const v = xs.reduce((a, b) => a + (b - m) * (b - m), 0) / xs.length;
  return Math.sqrt(v);
}

await runBars({
  onBatch(state) {
    const closeRaw = state.close(SYMBOL);
    if (closeRaw === null) return [];
    const sym = state.symbols.get(SYMBOL)!;
    const price = Number(closeRaw) / 10 ** sym.price_scale;
    closes.push(price);
    barsSeen++;
    if (barsSeen === 1) {
      emaFast = price;
      emaSlow = price;
    } else {
      emaFast = emaUpdate(emaFast, price, FAST_N);
      emaSlow = emaUpdate(emaSlow, price, SLOW_N);
    }
    if (closes.length > TILT_N) {
      const r5 = ((price - closes[closes.length - 1 - TILT_N]) / closes[closes.length - 1 - TILT_N]) * 1e4;
      ret5s.push(r5);
      if (ret5s.length > VOL_WINDOW) ret5s.shift();
    }
    if (state.warmingUp) return [];
    if (barsSeen < GATE_BARS) return [];

    // Slow trend weight from the EMA spread.
    const spreadBps = ((emaFast - emaSlow) / emaSlow) * 1e4;
    let w = 0.5 + SLOW_K * spreadBps;
    // Fast momentum tilt: the 5-minute return as a z-score of recent volatility.
    const sd = Math.max(5, stdev(ret5s));
    const z = ret5s.length > 0 ? ret5s[ret5s.length - 1] / sd : 0;
    const tilt = Math.max(-TILT_CAP, Math.min(TILT_CAP, TILT_K * z));
    w += tilt;
    w = Math.max(0, Math.min(1, w));
    if (barsSeen < CAP_BARS) w = Math.min(w, EARLY_CAP);

    const equity = state.equity;
    const target = BigInt(Math.floor(w * Number(equity)));
    const held = state.positions.get(SYMBOL);
    const heldQty = held ? BigInt(held.qty) : 0n;
    const curVal = state.value(SYMBOL, heldQty);
    const diff = target - curVal;
    if (diff >= MIN_TRADE_QUOTE) {
      const spend = diff <= state.cash ? diff : state.cash;
      if (spend < MIN_TRADE_QUOTE) return [];
      return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS }];
    }
    if (diff <= -MIN_TRADE_QUOTE) {
      const sellVal = -diff;
      // qty = value * 10^(qty_scale + price_scale) / (price * 10^quote_scale)
      const qty = (sellVal * 10n ** BigInt(sym.qty_scale + sym.price_scale)) / (closeRaw * 10n ** BigInt(state.hello.capital.quote_scale));
      const sellQty = qty <= heldQty ? qty : heldQty;
      if (sellQty <= 0n) return [];
      return [{ side: 'sell', symbol: SYMBOL, qty: sellQty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
    }
    return [];
  },
});
