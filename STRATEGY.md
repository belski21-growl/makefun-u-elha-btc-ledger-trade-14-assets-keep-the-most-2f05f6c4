# STRATEGY.md: BTC Ledger bot: asymmetric-hysteresis trend (AHYST)

## The game

Start with 1 BTC. Every 15 minutes the replay sends one candle per asset
(ETH, SOL, RAY, in that order), priced in pBTC (10^-12 BTC) per whole unit,
and the bot answers one decision per line before the next line arrives:
hold, buy N% of total holdings, or sell N% (N a whole number 20-100).
An order fills at the next candle's open and pays 0.3% fee. Score is
`final BTC x (1 - worst drawdown)`, so both the ending balance and the
deepest dip matter. At least one filled trade is required, or the entry
ranks below every trader and wins nothing. The final window (11-14 Dec
2026) is recorded after entries close, so nothing here is tuned to it:
the only data for testing is the practice window (1-4 Dec 2026, 288 steps).

## The regime in the practice window

Rising, but choppy. ETH +9.51%, SOL +7.08%, RAY +9.86% over the window,
yet each asset travels 6-10x further than its net move (path/net 6.19-9.98x):
long stretches of up-and-down noise on top of a slow climb. Up/down steps
are near even (140-153 up vs 134-146 down). Average step 20-35 bps.
Buy-and-hold drawdowns 1.81-4.72%. The three assets move together
(direction correlation 64.5-76.7%), so diversification across them is weak;
the edge has to come from when to be in, not which asset.

## What does not work here

- **Momentum (the kit baseline).** Buys when a candle closes above its
  open, sells when it closes below. 440 trades, final 0.788 BTC,
  drawdown 21.2%, score 0.621. In a choppy rising market it flips on
  every noise candle and the 0.3% fee eats it alive.
- **Plain trend following (SMA cross, no band).** 0 of 168 configs beat
  hold. Best 0.909, 67 trades. Same whipsaw, slightly slower.
- **Breakout (buy a fresh high, hold).** Best 1.067 on practice, nearly
  buy-and-hold. But on a mirrored falling window it scores 0.892: it
  buys the first bounce of a downtrend and rides it down.
- **Trailing stops.** Swept at 100/150/300 bps: the 100 bps stop makes
  55 trades and scores 0.942. A stop fires on every dip and the bot
  re-enters on every bounce. Rejected.

## What this bot does

One rule per asset, independent, with a 48-close (12-hour) simple moving
average of closes and an asymmetric band around it:

- **Flat -> buy 33%** when `close > SMA(48) x 1.005`. The close must stand
  at least 0.5% above the 12-hour mean: a confirmed uptrend, not a noise
  tick. 33% per asset means the three assets together use ~99% of the
  starting BTC when all three are in, and each entry is big enough that
  the 0.3% fee is a small share of the move it is chasing.
- **Re-entry cooldown.** After a sell of an asset, the bot does not buy
  that asset again for at least 1 step (15 minutes). A breakdown followed
  by a one-candle bounce cannot flip it straight back in. The cooldown is
  measured from the sell decision; the sell fills at the next step, so the
  earliest re-entry is two steps after the decision, one step after the
  exit. It never fires on the practice window (no sell there) and never
  fired on the mirrored window either, so it costs nothing on the data
  available; it only binds on a window where the bot actually exits, which
  is the unseen final window it is built for. A synthetic whipsaw test
  (buy, crash below the exit band, immediate bounce above the entry band)
  confirms it: without the cooldown the bot re-buys on the very next line,
  with it the bot holds that line and re-buys one step later.
- **Long -> sell 100%** when `close < SMA(48) x 0.97`. The close must fall
  at least 3% below the 12-hour mean: a real breakdown, not a dip. Any
  move inside the band is held through.
- **No trailing stop, no take-profit, no single-candle trigger.** The bot
  never trades on one candle's direction, never exits on a dip, and never
  re-enters on a bounce inside the band.

The asymmetry is the point: the entry band is narrow (0.5%) so the bot
gets in early when a trend starts, and the exit band is wide (3%) so it
stays in through the chop that fills this market. The 48-step average is
long enough that a 15-minute noise spike cannot move it.

## Why it generalises

The choice was made on two windows, not one: the practice window (rising)
and the same window mirrored (falling: ETH -8.68%, SOL -6.61%, RAY -8.97%).
A strategy that only wins rising is an overfit; it has to survive falling
too. This one:

| window | score | final BTC | worst drawdown | trades |
| --- | --- | --- | --- | --- |
| practice (rising) | 1.0592 | 1.0859 | 2.46% | 3 |
| mirrored (falling) | 0.9763 | 0.9985 | 2.22% | 3 |

For comparison on the same two windows: buy-and-hold ETH 1.069 / 0.817,
breakout 1.067 / 0.892, momentum baseline 0.621 / (not run). This bot
keeps 99% of the breakout's upside while giving back far less when the
market falls, because it buys each asset only after its own trend turns
up and only sells on a genuine 3% breakdown.

## The sweep

1,238 configs across six families, all run through the kit's own ledger
engine (`sim/btc-ledger/ledger.ts`: 0.3% fee, fill at next open, integer
math, BTC balance + positions tracked exactly as the rules state), scored
on both windows and ranked by average and by worst case:

1. Trend-follow (SMA cross): 168 configs, 0 beat hold.
2. Dip-bounce (buy dips): 192 configs, 6 beat hold, best 1.007.
3. Breakout (buy fresh highs): 36 configs, 16 beat hold, best 1.067.
4. BTF / DTF / MT (filtered dip, momentum): 258 configs, 0 beat hold
   on both windows (DTF's best averages 1.002 but trades 0 times
   falling, which would fail the one-trade bar).
5. DUAL / HYST (dual signal, hysteresis): 276 configs, best 1.016.
6. AHYST (asymmetric hysteresis, this bot): 288 configs, all trade on
   both windows, best 1.018 average.

## The plateau

The chosen config is `n=48, entry=50 bps, exit=300 bps, stop=0, buy=33%`.
Its neighbours hold, they do not collapse (average score across both
windows):

| change | average |
| --- | --- |
| chosen (n48, entry 50, exit 300, stop 0, pct 33) | 1.0177 |
| n=40 | 1.0174 |
| n=56 | 1.0164 |
| n=64 | 1.0157 |
| entry=25 bps | 1.0182 |
| entry=100 bps | 1.0173 |
| exit=350 bps | 1.0177 (identical trades) |
| exit=400 bps | 1.0177 (identical trades) |
| pct=25 | 1.0136 |
| pct=40 | 1.0071 |
| stop=150 bps | 0.9568 (sharp fall, rejected) |
| stop=100 bps | 0.9424 (sharp fall, rejected) |

n 40-64, entry 25-100 bps and exit 300-400 bps all land within 0.3% of
each other: a plateau, not a sharp peak. The only cliff is the trailing
stop, which is why this bot has none.

## Bookkeeping and determinism

The replay never tells the bot a fill. The bot tracks it itself: an order
decided on an asset's line fills at that asset's next candle (the next
step, t + 15 minutes), so when the next line closes at exactly that time
a buy leaves it holding and a sell of 100% leaves it holding none; when
the next line is later, the order was rejected (no candle) and nothing
changed. It also records the time of its last sell per asset, for the
re-entry cooldown. All prices are compared as integers (BigInt); no float ever
touches a price. There is no randomness, no clock, no network, no import:
the same lines give the same answers, byte for byte. A line it cannot
read is answered hold, so the bot stays in lockstep whatever arrives.
It needs 48 closes (12 hours) before its first decision per asset, then
answers every line and exits when stdin ends.
