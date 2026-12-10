# Build log: BTC Ledger bot (AHYST)

Competition: `u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4`
("BTC Ledger: Trade 3 Assets, Keep the Most BTC"), sponsor u-elha, $50 total
(1st $30, 2nd $14, 3rd $6), free entry, deadline 11 Dec 2026 19:00 WIB.
Skill: btc-race-bot v1. Built 9 Dec 2026 ~11:45-12:20 WIB, one session.

## Regime (practice window, 1-4 Dec 2026, 288 steps)

Rising + choppy. ETH +9.51%, SOL +7.08%, RAY +9.86%; up/down steps
~140-153 / 134-146; average step 20.5-34.3 bps; buy-and-hold maxDD
1.81-4.72%; path/net 6.19-9.98x; direction correlation 64.5-76.7%.
A slow climb buried in 15-minute noise.

## Strategy chosen

Asymmetric-hysteresis trend (AHYST), per asset, 48-close SMA (12 h):
buy 33% when close > SMA(48) x 1.005; sell 100% when close < SMA(48) x 0.97;
no trailing stop. Narrow entry band (gets in early), wide exit band
(holds through chop). No single-candle trigger, no momentum rule.
Distinct from the kit momentum baseline (which trades on one candle's
open-vs-close, 440 trades, score 0.621): this bot makes 3 trades.

## Sweep (faithful backtester: kit's own sim/btc-ledger/ledger.ts)

1,238 configs across six families, scored on practice (rising) AND the
mirrored window (falling: ETH -8.68%, SOL -6.61%, RAY -8.97%), ranked by
average and worst case. Hold = 1,000,000,000,000 pBTC.

| family | configs | above hold | best average |
| --- | --- | --- | --- |
| Trend-follow (SMA cross) | 168 | 0 | 0.909 |
| Dip-bounce | 192 | 6 | 1.007 |
| Breakout | 36 | 16 | 1.067 up / 0.892 down |
| BTF / DTF / MT | 258 | 0 both windows | 1.002 (0 trades falling) |
| DUAL / HYST | 276 | n/a | 1.016 |
| AHYST (this bot) | 288 | 288 (all trade both windows) | 1.018 |

## Plateau (chosen: n=48, entry=50 bps, exit=300 bps, stop=0, buy=33%)

Average score across both windows; neighbours hold, no collapse:

- chosen: 1.0177 | n=40: 1.0174 | n=56: 1.0164 | n=64: 1.0157
- entry=25 bps: 1.0182 | entry=100 bps: 1.0173
- exit=350/400 bps: 1.0177 (identical trades)
- pct=25: 1.0136 | pct=40: 1.0071
- stop=150 bps: 0.9568 | stop=100 bps: 0.9424 (cliff, rejected)

## Practice numbers (official kit grade-local, --driver process)

- status finished, valid true, l1 reproduced true, flags [], compliant true
- score 1,059,189,316,794 pBTC (1.0592), beats hold 1.0000
- final 1,085,941,450,939 pBTC (1.0859 BTC)
- worst drawdown 24,634 ppm (2.4634%)
- trades 3 (RAY buy step 47->48, SOL buy 75->76, ETH buy 128->129),
  1 per asset, rejected 0, lines 864, fees 6,220,933,527 pBTC
- mirrored falling window (in-process, same engine): score 0.9763,
  final 0.9985, dd 2.22%, 3 trades
- result_sha256 6f3d6b692aeef3c3d28b98c2fb310df641ec2ab91f92322821d3f872f912b209
  (process driver; server runs the pinned node22 image, so the hash
  will differ there, not the score)
- prize_eligible false locally only because no transcript bundle was
  passed (parent bundles + submits)

## Determinism

Subprocess run twice on the practice candles: outputs byte-identical,
864 decisions each (one per input line), exit 0, ~0.2 s per run.
4 garbage lines (not JSON, wrong types, empty) all answered hold, exit 0.
No randomness, no clock, no network, no imports; BigInt prices only.

## Revision 1: re-entry cooldown (9 Dec 2026, follow-up)

Reason: kit check failed one item, thinking_revised (main.ts was written
once, it needs at least one genuine revision). The revision is Option A
from the parent brief, a re-entry cooldown, and the strategy core is
unchanged (n=48, entry 50 bps, exit 300 bps, stop 0, buy 33%).

What changed in main.ts: one new constant REENTRY_COOLDOWN_MS = 1 step
(15 minutes), one new per-asset field lastSellT (the t of the last sell
decision), and a buy gate: a buy is only allowed when the line's t is
more than 1 step after the asset's last sell. The sell fills at the next
step, so the earliest re-entry is two steps after the sell decision, one
step after the exit. No parameter changed, no band moved.

Why: the 3% exit band already filters most chop, but a breakdown followed
by a one-candle bounce would flip the bot straight back in (whipsaw).
The cooldown cuts that by one more step. It never fires on the practice
window (no sell there) and never fired on the mirrored window either, so
it costs nothing on the data available; it only binds on a window where
the bot actually exits, which is the unseen final window.

Scores, before vs after (same kit grade-local, --driver process, and a
driver using the kit's own ledger engine for the mirrored window):

- practice: before 1,059,189,316,794, after 1,059,189,316,794 (identical).
  Final 1,085,941,450,939, drawdown 24,634 ppm, 3 trades (all buys),
  0 rejected, bar met, L1 regrade reproduced byte for byte.
- mirrored (time-reversed practice, same driver for both): before
  978,116,688,952, after 978,116,688,952 (identical). Final
  999,931,086,051, drawdown 21,815 ppm, 3 trades (all buys), 0 rejected.
  Note: the build log's original mirrored figure 0.9763 came from the
  builder's own mirror construction, which differs slightly from this
  driver's; the point here is the revision changes nothing on either
  mirror, since neither window has a sell for the cooldown to bind on.

Proof the cooldown works (synthetic whipsaw, one asset, constant price
then buy, crash below the exit band, immediate bounce above the entry
band): original bot answers buy, sell, buy on three consecutive lines;
revised bot answers buy, sell, hold, buy. The cooldown blocks the
immediate re-buy and allows it one step later, exactly as designed.

Determinism after the revision: subprocess run twice on the practice
candles, outputs byte-identical, 864 decisions each (driver check), and
grade-local L1 regrade reproduced byte for byte.

## Revision 2: chase-top-3 causal revision (9 Dec 2026, ~15:00 WIB)

Reason: top-10 analysis (top10-analysis.md) — whole top 100 saturated
at 1.4295, the DP/hindsight optimum over the practice data; the +35%
gap cannot be closed by any causal strategy (causal ceiling ~1.07-1.12).
This round chases the best causal score that generalises, not the DP
number. Skill: btc-race-bot v1 (regime first, faithful backtester, sweep
plateau, 2x driver, dev gate, distinctness).

What changed in main.ts (3 edits, real logic, not cosmetic):
ENTRY_BPS 50 -> 25 (buy at close > SMA(48) x 1.0025) and BUY_PCT
33 -> 49. LOOKBACK 48, EXIT_BPS 300, cooldown 1 step unchanged. Header
comment rewritten to document the two-fill mechanism and the pct=50
rejection.

Sweep (kit's own sim/btc-ledger/ledger.ts, practice + time-reversed
practice, scripts ~/workspace/makefun/tmp-workspace/btc-ledger/
sweep-rev2.mjs, sweep-rev2-detail.mjs, sweep-rev2-p49.mjs,
sweep-rev2-split.mjs — 207 stage configs + fine grids + split-halves):
- H1 shorter SMA (8-32, incl. fast-entry/slow-exit): REJECTED. Practice
  1.058-1.062, still 3 trades (entries set by trend structure, not
  lookback); mirrored craters to 0.924-0.952.
- H2 partial profit-taking (sell 20% at +150/200/300 bps from fill):
  REJECTED. Practice 1.045-1.048, mirrored unchanged.
- H3 rotation to strongest (50% strongest / 20-25% others): REJECTED.
  Practice 1.053-1.059, drawdown 3.0-3.3%.
- H4 2-candle confirmation: REJECTED. Practice +0.0002 at most.
- H5 sizing + entry band: ACCEPTED. pct 34-49 smooth monotone
  (practice 1.0465 -> 1.0664); pct 50 (1.0677 / 0.9934) REJECTED as a
  boundary artifact — at exactly 100% budget the 2nd fill is a coin
  flip on the first asset's interim move, and its mirrored 0.9934 comes
  from a lucky rejection (split-half falling window A: 0.9905 with 1
  trade vs 0.9817 for pct 49). pct 51-52 collapse to 1 trade, 1.028.
  Entry 0-30 bps plateau (identical practice trades); entry 35+
  collapses to 1 trade, 1.028. n 40-56 practice plateau 1.064-1.066,
  mirrored 0.971-0.984 (discrete asset selection — reported, not hidden).
  Split-half: 2nd-half rising 1.0635 vs baseline 1.0541; 1st-half choppy
  0.9824 vs 0.9841; falling fragments roughly neutral.

Scores, before vs after (same kit grade-local, --driver process):
- practice: before 1,059,189,316,794, after 1,066,351,110,996 (+0.72pp).
  Final 1,092,701,242,898 (was 1,085,941,450,939), drawdown 24,114 ppm
  (was 24,634), 2 trades (RAY buy step 48->49, ETH buy step 52->53;
  SOL buy rejected insufficient_btc — the designed 3rd rejection),
  1 of 864 decisions rejected, fees 6,163,533,353 pBTC, bar met, L1
  regrade reproduced byte for byte.
  result_sha256 a9765070ae3c39ed9d2dc708fc391c9e35489159a94c2cfabdfba055449e9445
  (process driver, node v24.22.1 here vs server node22 — hash differs
  there, not the score). action_log_sha256
  7135d9148ce53abdf3b189431eeb741b812e4f21db8770b25320b7da4b772ae2.
- mirrored (in-process, same engine): before 0.9763, after 0.9837.
  Final 0.9968, drawdown 1.31%, 2 trades (SOL step 100, ETH step 107).
  Above the 0.9763 floor the task set.
- Determinism after the revision: subprocess run twice on the practice
  candles, outputs byte-identical (sha256
  9265f59492d1d8bccf07ae0191cc1f6e3d37572ad91986442203c2255b2fa0cc),
  864 decisions each, exit 0; grade-local's two executions + L1 regrade
  reproduced byte for byte.

Honest caveat for the parent: the gain is +0.72pp practice, not a leap
toward 1.4295 — that number stays unreachable for a causal bot, by
construction. The final window (11-14 Dec) is unseen; this revision
raises the causal ceiling slightly and keeps the falling-window
behaviour intact, which is the only honest way the entry can profit
when DP-schedule entries fall over in the final window.

## Revision 3: entry band to the mean (10 Dec 2026, ~10:35-11:00 WIB)

Reason: Rev3 sweep of new hypotheses H6-H16 (see STRATEGY.md Revision 3
sweep). Skill: btc-race-bot v1 (regime first, faithful backtester, sweep
plateau, 2x driver, dev gate, distinctness).

What changed in main.ts (genuine revision, 2+ separate edits):
ENTRY_BPS +25 -> -40 (buy when close is within 0.4% BELOW SMA(48) or
above it — the entry band moved to the mean) plus the entry comment and
the header rewritten to document the mechanism, the plateau centre, and
the -60 bps cliff. LOOKBACK 48, EXIT_BPS 300, BUY_PCT 49, cooldown 1
step unchanged.

Sweep (~120 configs, kit's own sim/btc-ledger/ledger.ts, practice +
time-reversed practice, scripts
~/workspace/makefun/tmp-workspace/btc-ledger/sweep-rev3*.mjs):
- H6 vol filter: REJECTED (no-op 200-2000 bps; binds only at 100-150
  bps and hurts). H7 cross-asset >=2: REJECTED (1.0653 / 0.9782).
  H8 portfolio-DD exit: REJECTED (400-500 bps never fires; <=300 bps
  whipsaws 94-166 trades, 0.66-0.82). H9 SMA-slope exit K=2-8:
  REJECTED (0.94-0.99 / 0.86-0.89). H10 staged 25+24 / 20+29:
  REJECTED neutral (1.0664 / 0.9806-0.9836). H11 EMA filter:
  REJECTED (down dd 3.30%); RSI 40-60 no-op. H12 late-entry ban:
  no-op, NOT shipped (untested insurance). H13 armed trailing stop:
  REJECTED (best 1.0655). H14 exit 250-800 bps identical. H16 add
  below fill: never fires. Longer SMA 60/72/96: REJECTED (1.040-1.045).
- Winner, entry band: -50/-40/-25 bps all practice 1.0691; -60 and
  below fall to 1.0587 (SOL triple-signals at step 47, RAY rejected);
  -10/0/+25 give Rev2's 1.0664. Chosen -40 bps = centre of the
  above-bar plateau -55..-25, mirrored 0.9891 (best in grid).
  Neighbours hold: n 47/49 (1.0687/1.0695), entry -45/-35 (identical
  1.0691), exit 250/400 (identical), pct 48 (1.0678). Split-half: 1st
  half 0.9849 vs Rev2 0.9824, 2nd half 1.0709 vs 1.0635; falling
  fragments 0.9862 vs 0.9817 and 0.9899 vs 0.9749.

Scores, before vs after (validation below):
- practice (official kit grade-local, --driver process): before
  1,066,351,110,996, after 1,069,131,960,124 (+0.27pp). Final
  1,095,492,763,453 (was 1,092,701,242,898), drawdown 24,062 ppm (was
  24,114), 2 trades (ETH buy step 47->48, RAY buy step 47->48; SOL buy
  rejected insufficient_btc — the designed 3rd rejection), 1 of 864
  decisions rejected, fees 6,176,186,852 pBTC, bar met, L1 regrade
  reproduced byte for byte.
  result_sha256 71904b35caca6c8f30c6a2d92ec82e4169e6d00b76f840da29ef9016b1cf031b
  (process driver, node v24.22.1 here vs server node22 — hash differs
  there, not the score). action_log_sha256
  96c0fe48465b6c8142f10addf2c7468046181a1ff37b6f5717d0731a7caab276.
- mirrored (real main.ts subprocess, kit ledger engine,
  verify-rev3-reversed.mjs): before 0.9837, after 0.989131232107.
  Final 1.002244177111, drawdown 13,083 ppm, 2 trades (SOL fill step
  97, ETH fill step 100; RAY buy rejected insufficient_btc at step 99),
  byte-identical 2x, 864 decisions, 4 garbage tail lines all hold.
- Determinism after the revision: subprocess run twice on the practice
  candles AND twice on the reversed candles, outputs byte-identical
  both windows, 864 decisions each, exit 0; grade-local's two
  executions + L1 regrade reproduced byte for byte.

Honest caveat for the parent: the gain is +0.27pp practice /
+0.54pp mirrored — small, and it rests in part on one candle (SOL
-58 bps vs its mean at step 47, 8 bps below the -50 line). The final
window (11-14 Dec) is unseen; this revision raises the causal ceiling
slightly and improves the falling-window record, which is the only
honest way the entry can profit when DP-schedule entries fall over in
the final window. 1.4295 stays unreachable for a causal bot.

## Files

- main.ts (Node 22, stdlib only, erasable TypeScript, no imports)
- LICENSE (MIT)
- README.md (3 live make.fun badges for this competition + bounty link)
- STRATEGY.md (decisions, regime, sweep, plateau)
- build-log.md (this file)

NOT done (parent): GitHub repo, bundle, check, submit.
