// BTC Ledger bot: asymmetric-hysteresis trend (AHYST).
//
// Strategy (one per asset, ETH / SOL / RAY quoted in BTC):
//   - Keep the last 48 closes (12 hours) and their mean, SMA(48).
//   - Flat -> buy 33% of total holdings when the close stands at least 0.5%
//     ABOVE SMA(48): the asset is in a confirmed uptrend, not just noise.
//   - Long -> sell 100% when the close falls at least 3% BELOW SMA(48):
//     the trend has really broken, not just dipped. A dip inside the band
//     is held through, so the bot does not whipsaw on 15-minute noise.
//   - No trailing stop: swept and rejected (a stop fires on every dip and
//     re-enters on every bounce, 55 trades and a 0.94 score on practice).
//   - Re-entry cooldown: after a sell of an asset, no buy of that asset for
//     at least 1 step (15 minutes). A breakdown followed by a one-candle
//     bounce cannot flip the bot straight back in, so the whipsaw the wide
//     exit band does not already filter is cut by one more step. On the
//     practice window this never fires (no sell there), so it costs nothing
//     there; it only binds on a window where the bot actually exits.
//   - No momentum, no single-candle direction: the bot never trades on one
//     candle's open-vs-close. That is the momentum baseline's rule, and it
//     scores 0.62 on the practice window (440 whipsaw trades). This bot
//     makes 3 trades there and scores 1.059.
//
// Why this shape: the practice window (1-4 Dec 2026) rises 7-10% per asset
// but with 6-10x more path than net move (heavy chop). A plain trend
// follower flips 67 times and loses; a dip buyer barely wins; a breakout
// buyer wins on practice but loses 11% on a falling window. This band
// keeps the upside of the breakout (1.059 on practice) while losing only
// 2.4% on the mirrored falling window (0.976), because the 3% exit band
// and the 48-step average filter the chop. Sweep: 1,238 configs across
// six families; neighbours +-1 step hold 1.015-1.018 average, a plateau.
//
// The protocol (agent-fun/btc-ledger/v1), one JSON object per line each way:
//   - In: {"asset":"ETH","t":<close ms>,"open":"...","high":"...","low":"...","close":"...","volume":"0"}
//     Prices are decimal integer strings in pBTC per whole unit; volume is
//     always "0". One line per asset per 15-minute step, in ETH, SOL, RAY.
//   - Out: {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}
//     (N a whole number 20 to 100). Any other answer counts as a hold.
//   - Read lines until end of input, then exit.
//
// Bookkeeping (what the bot itself tracks, because the replay never tells
// it a fill): an order decided on an asset's line fills at the open of
// that asset's next candle, the next step (t + 15 minutes). So when the
// asset's next line closes at exactly t + 15 minutes the order filled: a
// buy leaves it holding, a sell of 100% leaves it holding none. When the
// next line is later (the asset had no candle at the next step) the order
// was rejected and nothing changed. Prices are compared as integers
// (BigInt): the strings are exact, no float touches them. Deterministic:
// no randomness, no time, no network; the same lines give the same answers.

const STEP_MS = 15 * 60_000;
const LOOKBACK = 48; // 48 closes = 12 hours of 15-minute candles
const ENTRY_BPS = 50; // buy when close is 0.5% above SMA(48)
const EXIT_BPS = 300; // sell when close is 3% below SMA(48)
const BUY_PCT = 33; // percent of total holdings per entry
const REENTRY_COOLDOWN_MS = STEP_MS; // after a sell, no buy of the same asset for 1 step (15 min)
const HOLD = { action: 'hold' } as const;

/** One asset's view: its close history, whether it holds some, the order decided on its last line, and the last sell. */
interface AssetView {
  closes: bigint[];
  held: boolean;
  pending: { side: 'buy' | 'sell'; t: number } | null;
  lastSellT: number | null;
}

const views = new Map<string, AssetView>();

/**
 * Every line of stdin, split on "\n" alone and decoded as UTF-8: a "\r" stays inside its line (the replay never sends
 * one), an empty line is a line, and a last line with no newline is yielded too. Each is answered before the next is
 * read on.
 */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

/** Mean of the last LOOKBACK closes (floored). Callers guarantee closes.length >= LOOKBACK. */
function sma48(closes: bigint[]): bigint {
  let sum = 0n;
  for (let i = closes.length - LOOKBACK; i < closes.length; i++) sum += closes[i];
  return sum / BigInt(LOOKBACK);
}

/**
 * The decision for one candle line. A line it cannot read (not JSON, a price that is not a U64 decimal of at most
 * 20 digits) is answered hold, so it stays in lockstep whatever comes.
 */
function decide(line: string): object {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return HOLD;
  }
  if (c === null || typeof c !== 'object') return HOLD;
  const { asset, t, open, close } = c;
  if (typeof asset !== 'string' || !Number.isSafeInteger(t) || typeof open !== 'string' || typeof close !== 'string' || !/^[0-9]{1,20}$/.test(open) || !/^[0-9]{1,20}$/.test(close)) return HOLD;
  let v = views.get(asset);
  if (v === undefined) views.set(asset, (v = { closes: [], held: false, pending: null, lastSellT: null }));
  // The order decided on this asset's previous line filled at this candle's open only when this is the very next step.
  if (v.pending !== null && (t as number) === v.pending.t + STEP_MS) v.held = v.pending.side === 'buy';
  v.pending = null;
  const k = BigInt(close);
  v.closes.push(k);
  if (v.closes.length < LOOKBACK) return HOLD;
  const m = sma48(v.closes);
  if (!v.held) {
    // Flat: enter only on a confirmed uptrend, close 0.5% above the 12-hour mean,
    // and only after the re-entry cooldown has passed: no buy within 1 step of a
    // sell of this asset, so a breakdown followed by a one-candle bounce cannot
    // flip the bot straight back in. The cooldown is measured from the sell
    // decision; the sell fills at the next step, so the earliest re-entry is
    // two steps after the decision, one step after the exit.
    const cooled = v.lastSellT === null || (t as number) > v.lastSellT + REENTRY_COOLDOWN_MS;
    if (cooled && k * 10000n > m * BigInt(10000 + ENTRY_BPS)) {
      v.pending = { side: 'buy', t: t as number };
      return { action: 'buy', pct: BUY_PCT };
    }
    return HOLD;
  }
  // Long: exit only on a real breakdown, close 3% below the 12-hour mean. Dips inside the band are held.
  if (k * 10000n < m * BigInt(10000 - EXIT_BPS)) {
    v.pending = { side: 'sell', t: t as number };
    v.lastSellT = t as number;
    return { action: 'sell', pct: 100 };
  }
  return HOLD;
}

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: one line out per line in, in lockstep.
  if (!process.stdout.write(`${JSON.stringify(decide(line))}\n`)) await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
}
