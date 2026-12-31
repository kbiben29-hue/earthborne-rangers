# Shadow of the Storm

- `src/engine/storm.ts`: `STORM_BUILT`, card parts as steps (keys like `SPIRE_BUILT`). In engine.ts: Sentinel Peak's Response in `addTokens()`, Arbor Mists' fogs in
  `putPathInPlay()`, The Undergrove's difficulty in `easier()`, the Storm Regulator in `presence()`, `testExtras()` and `flip()`. Tests: `storm.test.ts`.
- New for any card: step `onceToday` = "once per day" (`g.onceToday`, by card id, gone with the day); conditions `allOn` (every Ranger's token on such a card),
  `happened` (on the tracker), and `tokenOnSelf` with `you` (your own token on this very card, not anyone's).
- Our readings: Snow-Capped Summit is offered each time progress is added while Sentinel Peak has its threshold, unless it is in play; Deep Fogs count for The Undergrove
  even when exhausted; Icy Path's and Deep Fog's crests are only for the Ranger whose token is there; the Storm Regulator exhausts only a ready feature, and with
  nothing to exhaust (or no power left) the other half happens; a used-up "once per day" test can still be tried, and does nothing.
- **Not enforced:** Icy Path's keyword "Dangerous" (also on Legacy's Spore Mushroom). Its meaning isn't in the repo or in the core rulebook.
