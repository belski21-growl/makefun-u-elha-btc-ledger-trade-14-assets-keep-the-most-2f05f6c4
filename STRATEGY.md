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

- **Flat -> buy 49%** when `close > SMA(48) x 0.996`. The close must have
  returned to within 0.4% below its 12-hour mean (or stand above it):
  in a rising market the mean itself rises, so a close at the mean is
  already an uptrend position, and waiting for it to stand clearly above
  the mean only costs steps of the rise. (Revision 3: was `x 1.0025`.
  On practice ETH is -24 bps vs its mean at step 47 — the first step a
  48-close mean exists — and RAY is +52 bps, so both enter at step 47
  instead of 48/52; SOL is -58 bps at step 47 and signals at step 49, so
  it is the rejected third buy.) 49% per asset means the FIRST TWO
  signallers use 98% of the starting BTC, and a third buy is
  deterministically rejected (its spend can never fit the ~2% left). On
  practice the two fills are ETH (step 47) and RAY (step 47) — the two
  strongest risers — while SOL, the weakest, is the rejected third. 50%
  was swept and rejected: at exactly 100% budget the second fill is a
  coin flip on the first asset's interim move (any rise kills it), so its
  reversed-window score rests on a lucky rejection; 49% keeps the same
  two-fill shape with a real margin.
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

The asymmetry is the point: the entry band sits at the mean (Revision 3:
-0.4%, was +0.25%) so the bot gets in as soon as price returns to trend,
and the exit band is wide (3%) so it stays in through the chop that fills
this market. The 48-step average is long enough that a 15-minute noise
spike cannot move it.

## Why it generalises

The choice was made on two windows, not one: the practice window (rising)
and the same window mirrored (falling: ETH -8.68%, SOL -6.61%, RAY -8.97%).
A strategy that only wins rising is an overfit; it has to survive falling
too. This one:

| window | score | final BTC | worst drawdown | trades |
| --- | --- | --- | --- | --- |
| practice (rising) | 1.0691 | 1.0955 | 2.41% | 2 |
| mirrored (falling) | 0.9891 | 1.0022 | 1.31% | 2 |

For comparison on the same two windows: buy-and-hold ETH 1.069 / 0.817,
breakout 1.067 / 0.892, momentum baseline 0.621 / (not run). Revision 1
(33% / 0.5% band) scored 1.0592 / 0.9763; Revision 2 (49% / +25 bps)
scored 1.0664 / 0.9837; Revision 3 gains a further +0.27pp on practice
and +0.54pp on the mirrored window, because the -0.4% band admits ETH
at step 47 instead of 52 (RAY still step 47, was 48) while the rejected
third buy stays SOL, the weakest riser.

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

## Revision 3 sweep (10 Dec 2026, chase-top-3 round 2)

Scripts `~/workspace/makefun/tmp-workspace/btc-ledger/sweep-rev3.mjs`,
`sweep-rev3b.mjs`, `sweep-rev3c.mjs`, `sweep-rev3d.mjs`, `sweep-rev3e.mjs`,
`sweep-rev3f.mjs` — ~120 configs, same engine, same two windows. Bar:
practice > 1.0664 AND mirrored >= 0.97 AND >= 1 trade both AND plateau.

1. **H6 volatility filter: REJECTED.** Skip entry when the 12/24-close
   range exceeds 300-2000 bps: identical scores everywhere (never binds
   at the entry steps); only absurdly tight caps 100-150 bps bind, and
   they hurt (practice 1.0649-1.0661, mirrored 0.9674 at 100 bps).
2. **H7 cross-asset confirmation: REJECTED.** Buy only if >= 2 of 3
   assets are above their SMA: practice 1.0653, mirrored 0.9782; >= 3
   is far worse (1.0313 / 0.9673, drawdown 3.65%). The single-asset
   signal was not noise — delaying it costs the rise.
3. **H8 portfolio-drawdown exit: REJECTED.** Sell all at 400-500 bps
   portfolio drawdown: never fires (no-op). At <= 300 bps it fires,
   re-enters, and fires again (peak never resets): 94-166 trades,
   practice 0.66-0.82. A drawdown exit without a peak reset is a
   whipsaw machine; with the reset it would be untestable on these
   windows, so it is not shipped.
4. **H9 SMA-slope exit: REJECTED.** Sell when SMA(48) falls K = 2-8
   consecutive steps: practice 0.94-0.99, mirrored 0.86-0.89, 18-36
   trades. The 48-step mean declines constantly in chop even in a
   rising window — slope is not a breakdown signal here.
5. **H10 staged sizing / buy-the-dip: REJECTED (neutral).** First buy
   25% + add 24% on a dip to near the SMA (bounce or not), or below the
   fill price: best practice 1.0664 (identical), mirrored 0.9806-0.9836
   (slightly worse). The add fires (4 trades) but adds no score.
6. **H11 EMA / RSI filter: REJECTED.** RSI(14) > 40-60: no-op (entries
   already pass). Requiring close > EMA(48) as well: practice 1.0653,
   mirrored drawdown 3.30% (0.9554).
7. **H12 late-entry ban: NO-OP (not shipped).** No buys after step
   200/240/260: identical scores on both windows (entries are at steps
   47-107). Pure final-window insurance with no measurable benefit and
   no measurable cost — left out rather than shipped untested.
8. **H13 armed trailing stop: REJECTED.** Stop active only after
   +200-800 bps profit, trail 100-300 bps: best practice 1.0655
   (arm 800 / trail 150, 6 trades), mirrored unchanged 0.9837 (never
   arms there). Still sells winners into chop and re-enters worse.
9. **H14 exit band: PLATEAU, no gain.** Exit 250-800 bps identical to
   300 bps; 150/200 bps worse (1.0355/1.0461).
10. **H16 add below fill: NO-OP.** Dip 100-300 bps below fill then
    bounce: never fires (2 trades, identical scores).
11. **Entry band negative (the winner): ACCEPTED.** Entry -100..+25 bps
    fine grid: -100/-75/-60 give 1.0587 (all three assets signal at step
    47, fill order ETH+SOL, RAY rejected); -50/-40/-25 give 1.0691
    (ETH+RAY at step 47, SOL signals step 49-51 and is rejected);
    -10/0/+25 give 1.0664 (Rev2 level). Chosen -40 bps is the centre of
    the above-bar plateau -55..-25; mirrored 0.9891 (best in the grid).
    Neighbours hold: n 47/49 (1.0687/1.0695), entry -45/-35 (identical
    1.0691), exit 250/400 (identical), pct 48 (1.0678). Split-half:
    1st half 0.9849 vs Rev2 0.9824, 2nd half 1.0709 vs 1.0635; falling
    fragments 0.9862 vs 0.9817 and 0.9899 vs 0.9749 — the gain is on
    both halves, both windows.
12. **Longer SMA: REJECTED.** n 60/72/96: practice 1.040-1.045,
    mirrored 0.959-0.970, drawdown 3.6%.

Caveat, stated plainly: the +0.27pp practice gain rests in part on one
candle — SOL is -58 bps vs its mean at step 47, 8 bps below the -50
line, so it does not triple-signal at step 47 (at entry -60 it does and
practice falls to 1.0587). The plateau is ~30 bps wide, the same width
as Rev2's accepted 0-30 bps plateau, and n=50/52-54 fall to 1.053-1.058
by the same triple-signal mechanism. The gain is small and the final
window is unseen; what Rev3 honestly buys is earlier entry into the two
strongest risers plus a better falling-window record, not a leap toward
1.4295.

## The plateau

The chosen config is `n=48, entry=-40 bps, exit=300 bps, stop=0, buy=49%`.
Its neighbours hold, they do not collapse (average score across both
windows, Revision 3):

| change | average |
| --- | --- |
| chosen (n48, entry -40, exit 300, stop 0, pct 49) | 1.0291 |
| n=47 | 1.0285 |
| n=49 | 1.0293 |
| n=44 | 1.0286 |
| n=52 | 1.0209 (triple-signal at first step, see caveat) |
| entry=-55 bps | 1.0287 |
| entry=-45 bps | 1.0287 |
| entry=-35 bps | 1.0291 |
| entry=-25 bps | 1.0268 |
| entry=-60 bps | 1.0233 (cliff: SOL triple-signals at step 47) |
| entry=-10 bps | 1.0254 (Rev2 level, no gain) |
| exit=250/400 bps | 1.0291 (identical trades) |
| pct=46 | 1.0274 |
| pct=48 | 1.0286 |
| pct=50 | 1.0293 (REJECTED: boundary artifact, see header) |
| stop=150 bps | 0.9568 (sharp fall, rejected) |
| stop=100 bps | 0.9424 (sharp fall, rejected) |

n 44-49, entry -55..-25 bps and exit 250-500 bps all land within 0.3% of
each other: a plateau, not a sharp peak. The cliffs are the trailing
stop, the entry<=-60 bps triple-signal regime, and n>=50/52 where the
first eligible step triple-signals — all rejected, none used. Note the
mirrored-window score inside the plateau still moves 0.984-0.989 with
entry and 0.984-0.989 with n 44-49 (see Revision 3 sweep above); the
plateau claim is for the practice score and the average, and the
mirrored gain is reported with that range attached.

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
