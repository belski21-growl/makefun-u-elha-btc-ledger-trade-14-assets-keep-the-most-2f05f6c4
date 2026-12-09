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

- **Flat -> buy 49%** when `close > SMA(48) x 1.0025`. The close must stand
  at least 0.25% above the 12-hour mean: a confirmed uptrend, not a noise
  tick. 49% per asset means the FIRST TWO signallers use 98% of the
  starting BTC, and a third buy is deterministically rejected (its spend
  can never fit the ~2% left). On practice the two fills are RAY (step 48)
  and ETH (step 52) — the two strongest risers — while SOL, the weakest,
  is the rejected third. 50% was swept and rejected: at exactly 100%
  budget the second fill is a coin flip on the first asset's interim move
  (any rise kills it), so its reversed-window score rests on a lucky
  rejection; 49% keeps the same two-fill shape with a real margin.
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
| practice (rising) | 1.0664 | 1.0927 | 2.41% | 2 |
| mirrored (falling) | 0.9837 | 0.9968 | 1.31% | 2 |

For comparison on the same two windows: buy-and-hold ETH 1.069 / 0.817,
breakout 1.067 / 0.892, momentum baseline 0.621 / (not run). Revision 1
(33% / 0.5% band) scored 1.0592 / 0.9763; Revision 2 gains +0.72pp on
practice and +0.74pp on the mirrored window, with one fewer trade and a
shallower falling-window drawdown, because the 0.25% band lets ETH in at
step 52 instead of 129 and the 49% sizing concentrates the book in the
two earliest (and, on practice, strongest) signallers instead of
spreading it across all three including the weakest.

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

## Revision 2 sweep (9 Dec 2026, chase-top-3 round)

207 configs in stages A-C plus fine grids and split-half windows, same
engine, same two windows. Hypotheses from top10-analysis.md, all tested
against practice (must rise) AND the mirrored window (must not crater):

1. **Shorter SMA / tighter bands (H1): REJECTED.** Lookbacks 8-32 give
   practice 1.058-1.062 — no extra trades (still 3, entries are set by
   the trend structure, not the lookback) — while the mirrored window
   craters to 0.924-0.952. Fast entry with slow exit (entry SMA 8-32,
   exit SMA 48) is no better. The 48-step average stays.
2. **Partial profit-taking (H2): REJECTED.** Selling 20% of holdings
   once at +1.5/+2/+3% from the fill price cuts practice to 1.045-1.048
   (it sells winners early in a rising window) while the mirrored
   window is unchanged. No take-profit.
3. **Rotation to the strongest asset (H3): REJECTED.** Strongest-dev
   asset 50%, others 20-25%: practice 1.053-1.059, drawdown 3.0-3.3%.
   Worse than flat 49% on both score and drawdown.
4. **Breakout refined / 2-candle confirmation (H4): REJECTED.**
   Requiring 2 consecutive closes above the entry band moves practice
   by +0.0002 at most. No gain, extra complexity.
5. **Sizing + entry band (H5, the winner): ACCEPTED.** Entry 25 bps
   (was 50) + buy 49% (was 33): practice 1.0664, mirrored 0.9837,
   average 1.0250 (was 1.0177). The gain is two causal mechanisms, not
   a fitted schedule: the 0.25% band admits ETH at step 52 instead of
   129, and 49% concentrates the book in the first two signallers
   (49+49=98, third buy deterministically rejected). Fine grid: pct
   34-49 is a smooth monotone regime (practice 1.0465 -> 1.0664,
   mirrored 0.9887 -> 0.9837); pct 50 scores 1.0677 / 0.9934 but was
   REJECTED as a boundary artifact (see STRATEGY header); pct 51-52
   collapse to 1 trade and 1.028. Entry 0-30 bps is a plateau
   (identical practice trades); entry 35+ collapses to 1 trade, 1.028.
   Split-half check: second-half rising window 1.0635 vs baseline
   1.0541 (+0.94pp); first-half choppy window 0.9824 vs 0.9841 (-0.17pp);
   falling fragments roughly neutral (0.9817/0.9749 vs 0.9951/0.9769).
   Caveat, stated plainly: the mirrored-window score varies 0.971-0.984
   across n 40-56 (discrete asset selection in a falling market), so the
   mirrored gain is real on the full window but not guaranteed per
   neighbour; the practice gain is the solid part.

## The plateau

The chosen config is `n=48, entry=25 bps, exit=300 bps, stop=0, buy=49%`.
Its neighbours hold, they do not collapse (average score across both
windows, Revision 2):

| change | average |
| --- | --- |
| chosen (n48, entry 25, exit 300, stop 0, pct 49) | 1.0250 |
| n=40 | 1.0195 |
| n=44 | 1.0195 |
| n=52 | 1.0189 |
| n=56 | 1.0176 |
| entry=0 bps | 1.0254 |
| entry=10 bps | 1.0253 |
| entry=30 bps | 1.0249 |
| entry=35 bps | 1.0101 (1-trade regime, sharp fall) |
| exit=500 bps | 1.0250 (identical trades) |
| pct=46 | 1.0236 |
| pct=48 | 1.0245 |
| pct=50 | 1.0305 (REJECTED: boundary artifact, see header) |
| pct=51 | 1.0108 (1-trade regime, sharp fall) |
| stop=150 bps | 0.9568 (sharp fall, rejected) |
| stop=100 bps | 0.9424 (sharp fall, rejected) |

n 40-56, entry 0-30 bps and exit 300-500 bps all land within 0.7% of
each other: a plateau, not a sharp peak. The cliffs are the trailing
stop, the entry>=35 bps single-trade regime, and the pct>=51
single-trade regime — all rejected, none used. Note the mirrored-window
score inside the plateau still moves 0.971-0.984 with n (see Revision 2
sweep above); the plateau claim is for the practice score and the
average, and the mirrored gain is reported with that range attached.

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
