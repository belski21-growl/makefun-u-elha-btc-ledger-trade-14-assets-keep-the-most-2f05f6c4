// BTC Ledger bot: asymmetric-hysteresis trend (AHYST), Revision 3.
//
// Strategy (one per asset, ETH / SOL / RAY quoted in BTC):
//   - Keep the last 48 closes (12 hours) and their mean, SMA(48).
//   - Flat -> buy 49% of total holdings when the close stands within 0.4%
//     BELOW SMA(48) or above it: the asset has returned to its 12-hour
//     mean. In a rising market the mean itself rises, so a close at the
//     mean is already an uptrend position — waiting for the close to stand
//     clearly above the mean only costs steps of the rise. Rev3 moves the
//     entry band from +25 bps (Rev2) to -40 bps: on practice ETH is -24 bps
//     vs its mean at step 47 (the first step a 48-close mean exists) and
//     RAY is +52 bps, so both enter at step 47 instead of 48/52, while SOL
//     (-58 bps at step 47, -47 bps at step 49) signals one step later and
//     is the rejected third buy, exactly as designed. The band is the
//     plateau centre of the above-bar range -55..-25 bps (all practice
//     1.0691); at -60 bps SOL also signals at step 47, the fill order
//     becomes ETH+SOL and the strongest riser RAY is rejected instead
//     (practice 1.0587) — that cliff is stated here, not hidden, and it is
//     the same discrete-selection lumpiness Rev2 already carried (its
//     n=51/52 mirrored window falls to 0.9724, drawdown 2.99%).
//   - 49% (was 33%) concentrates the book in the FIRST TWO signallers:
//     49 + 49 = 98, so a third buy is deterministically rejected for lack
//     of BTC (the third asset's spend can never fit the ~2% left), while
//     the second buy still fills unless the first asset rose >8.3% in
//     between. On practice the two fills are ETH (step 47) and RAY
//     (step 47) — the two strongest risers (+9.5%, +9.9%) — and SOL
//     (+7.1%, weakest) is the one rejected. 50% was swept and REJECTED:
//     at exactly 100% budget the second fill is a coin flip on the first
//     asset's interim move (any rise kills it), so its reversed-window
//     0.9934 rests on a lucky rejection, not a rule; 49% keeps the same
//     two-fill shape with a real margin. 34-49% is a smooth monotone
//     regime (practice 1.0465 -> 1.0664); 50% is its cliff edge.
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
//     makes 2 trades there and scores 1.0691 (Revision 3; was 2 trades,
//     1.0664 at +25 bps entry, 3 trades 1.059 at 33% / 0.5% in Rev1).
//
// Why this shape: the practice window (1-4 Dec 2026) rises 7-10% per asset
// but with 6-10x more path than net move (heavy chop). A plain trend
// follower flips 67 times and loses; a dip buyer barely wins; a breakout
// buyer wins on practice but loses 11% on a falling window. This band
// keeps the upside of the breakout while losing only ~1.1% on the mirrored
// falling window (0.9891), because the 3% exit band and the 48-step average
// filter the chop. Revision 3 sweep (10 Dec 2026, scripts sweep-rev3*.mjs):
// H6 vol filter (no-op at every cap 200-2000 bps, binds only at 100-150 bps
// and hurts), H7 cross-asset confirmation (worse both windows), H8
// portfolio-DD exit (400-500 bps never fires; <=300 bps whipsaws to
// 0.66-0.82), H9 SMA-slope exit (0.94-0.99 practice, 0.86-0.89 reversed),
// H10 staged sizing 25+24 / 20+29 (practice identical 1.0664, reversed
// 0.9806-0.9836), H11 EMA filter (reversed drawdown 3.30%) and RSI>40-60
// (no-op), H12 late-entry ban (no-op on both windows, as expected), H13
// armed trailing stop (best 1.0655, never fires on the falling window),
// H14 exit band 250-800 bps identical, H16 add-below-fill (never fires).
// The one winner is the entry band itself: -50..-25 bps all score practice
// 1.0691, and -40 bps (plateau centre) also gives the best mirrored window
// 0.9891. Neighbours of the chosen config hold: n 47/49 practice
// 1.0687/1.0695, entry -45/-35 identical 1.0691, exit 250/400 identical,
// pct 48 practice 1.0678 — a plateau, not a sharp peak. Honest caveats:
// the gain is +0.27pp practice / +0.54pp mirrored, not a leap; the entry
// plateau is ~30 bps wide with a cliff at -60 bps (SOL triple-signals at
// step 47) and n=50/52-54 fall to 1.053-1.058 (same triple-signal
// mechanism), so the +0.27pp rests in part on SOL sitting 8 bps below the
// -50 line on one candle (step 47, -58 bps). Split-half supports it: the
// gain holds on both halves, both windows (1st half 0.9849 vs 0.9824, 2nd
// half 1.0709 vs 1.0635; falling fragments 0.9862 vs 0.9817 and 0.9899 vs
// 0.9749).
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
const ENTRY_BPS = -40; // buy when close is within 0.4% BELOW SMA(48) or above it — Rev3: was +25; the band moved to the mean (see header)
const EXIT_BPS = 300; // sell when close is 3% below SMA(48)
const BUY_PCT = 49; // percent of total holdings per entry — Rev2: was 33; 49+49=98 so exactly two fills, third deterministically rejected (see header); 50 rejected as a coin-flip boundary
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
    // Flat: enter when the close has returned to its 12-hour mean — within
    // 0.4% below SMA(48) or above it — and only after the re-entry cooldown
    // has passed: no buy within 1 step of a sell of this asset, so a
    // breakdown followed by a one-candle bounce cannot flip the bot
    // straight back in. The cooldown is measured from the sell decision;
    // the sell fills at the next step, so the earliest re-entry is two
    // steps after the decision, one step after the exit. In a rising
    // market the mean itself rises, so a close at the mean is already an
    // uptrend position; waiting for the close to stand clearly above the
    // mean only costs steps of the rise (Rev2's +25 bps band delayed ETH
    // to step 52; this band admits it at step 47).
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
