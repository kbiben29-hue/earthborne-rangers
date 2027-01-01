# Shadow of the Storm

- `src/engine/storm.ts`: `STORM_BUILT`, card parts as steps (keys like `SPIRE_BUILT`). In engine.ts: Sentinel Peak's Response in `addTokens()`, Arbor Mists' fogs in
  `putPathInPlay()`, The Undergrove's difficulty in `easier()`, the Storm Regulator in `presence()`, `testExtras()` and `flip()`. Tests: `storm.test.ts`.
- New for any card: step `onceToday` = "once per day" (`g.onceToday`, by card id, gone with the day); conditions `allOn` (every Ranger's token on such a card),
  `happened` (on the tracker), and `tokenOnSelf` with `you` (your own token on this very card, not anyone's).
- Our readings: Snow-Capped Summit is offered each time progress is added while Sentinel Peak has its threshold, unless it is in play; Deep Fogs count for The Undergrove
  even when exhausted; Icy Path's and Deep Fog's crests are only for the Ranger whose token is there; the Storm Regulator exhausts only a ready feature, and with
  nothing to exhaust (or no power left) the other half happens; a used-up "once per day" test can still be tried, and does nothing.
- **Not enforced:** Icy Path's keyword "Dangerous" (also on Legacy's Spore Mushroom). Its meaning isn't in the repo or in the core rulebook.
- **The Otherwoods and the treehouse** (18a2): condition `youOn` (your token on such a card, with cards left in that side deck). Transdimensional Rift keeps its challenge
  cards in `Inst.beats`, like The Heart, but facedown (the table shows only how many): `feedRift()` at `finishTest`, step `studyRift`, `riftShut()` for its Venture. Shimmering
  Eaves' draws were already in `drawPathCard()`. Remi's Treehouse: `inTree()` in `sufferFatigue()`, `startTest()`, `commonTargetOk()` and `startTravelPhase()` (step `travelOn`).
- Our readings there: the Rift's Response isn't optional, and a card already reshuffled away isn't attached; the treehouse lessens each time you suffer fatigue by 1, not once
  per test; the night is offered whether or not you could travel, and counts as camping (check with entry 245.1); its Traverse ban is about the common test.
- **Effigies** (18b): an effigy is the event "Effigy: <name>" (`effigies()` reads it, written by entry 235.1 or by hand), so nothing extra is saved and old campaigns load as they
  are. `EFFIGIES` in `storm.ts` = who can be one and which mission has to be completed; `goneForGood()` keeps them out of their old set; `raiseEffigies()` attaches them (`Inst.kind`
  'effigy': outside `inPlay()` and `onTable()`, only a presence left). Step `effigy` = Oz's test and the Glade's sun. The Lodge's Response is at the top of `goTo()`, then step `goOn`.
- Our readings there: the Response isn't optional, happens as you leave the Lodge and not when you make camp; either side of a mission counts; Oz gets nothing without a ready
  effigy. **Missing:** entry 235.1 also names Strix, Rampha and Sylvas, whose cards aren't in our data.
- **Beings** (19a): step `pickOne` = several choices, each a card to tap (`on`: the weather's or your role's). Step `cooperate` = Remi Byrd: `g.bonus.boost`, then `boost` on the test
  prompt, shown as "Cooperate: +n effort"; unlike Dace's second test nothing is dodged and failing doesn't injure. `swapCard` has `trait` (Viv Terra: starting spirits, which only
  Stewards of the Valley has; without that box nothing is asked). The Elk's Response is `elkResponse()`, added at the end of `commit()`.
- Our readings there: the Elk answers any test on it, failed or not, after the challenge effects; Nimbus Spirit is only offered with 3 progress on him; the Elk's crest looks
  at your own token.
- **Ranger gear** (19b): step `climb` = Climbing Harness: one question per effort, then everything at once with the progress last, so the ascent can't clear in between. `matches()`
  lets "ascent" find the location, as "trail" does. Extraspatial Veil: its shift in `flip()`, cancelling in `guardChallenge()`, also for `weatherChallenges` (Ominous Skies).
- Our readings there: an option may be chosen again even if it does nothing more; Climb can be tried with no ascent in play, and the piton is spent; the Veil's own Ranger is
  asked before every challenge effect on the weather that would happen, good ones too, but only with a shift on it.
- **Storm Brewing** (20a1): `stormReaches()` = where the snow is, by days; `localWeather()` in engine.ts swaps the weather as the day begins, as you arrive (before the path deck is
  built, so the Snowdrift joins it) and as you receive the mission. The day's own weather waits in `g.daySky` with its tokens. Entry 246.2: `afterMulligans()`.
- Our readings there (the box's rules sheet isn't in the repo): localized weather replaces the day's weather and isn't added to it; it stays the same card from one snowy place to the
  next; if something else changed the weather meanwhile, that stays; 246.2 comes from the tenth day on, each morning while the mission is still there.
- **To the Summit / On the Line** (20a2): goal `summit` in `GOALS`. The Stanchion's tests come through `givesTest()`; `lineShut()` says why one can't be performed yet; the mark `line` on the
  mission = tests passed, set in `commit()`. `perRanger()` = a test difficulty printed as "n[per_ranger]", for any card.
- Our readings there: tests passed stay passed for the rest of the day, even if you travel, and start over the next day (the card has no bubbles to check off); a passed test can be
  performed again; "within reach" is of the Ranger performing the test.
- **Beyond the Mist** (20a3): goal `fogs` in `GOALS`. Its Response is `CLEARED_FOG`, added in `checkClears()` and run from the clearing Deep Fog before it is discarded; step `fogBack` marks
  it (`Inst.fogBack`) and `clearDone()` shuffles it into the path deck. `scriptFor()` drops the mission's icon lines, which read like challenge effects.
- Our readings there: the Response isn't optional; the Ranger who cleared the fog scouts or moves their token (from anywhere); with no other Deep Fog in play the mountain does nothing;
  a fog shuffled back was still cleared, but doesn't count for the goal.
- **Ghost of a Chance / Silence the Storm** (20b1): goal `spirit` in `GOALS`; Expand comes through `givesTest()`, its extra effort through `testExtras()`; `clearsBy()` keeps Nimbus Spirit
  in play. Side B: its Response is in `removeInst()` (`STORM_TRAITS`), its two objectives in `missionGoals()`.
- Our readings there: only the Nimbus Spirit on the path counts, not the reward; the Response isn't optional and does nothing when the table is cleared to travel or a card goes back to
  the collection; the objectives need a faceup Storm Regulator in play; after the first is met the other isn't offered.
- **The Other Side / Crossing Over** (20b2): Deploy comes through `givesTest()` (`pathIn()` counts an area's path cards), persistent through `keywords()`; steps `tenebraeTo` and `riftLook`.
- Our readings there: facedown and attached path cards count, and so does The Tenebrae itself for "the most path cards"; on a tie the Ranger who drew the card chooses, staying
  included; with The Tenebrae out of play the icons do nothing; with fewer than 3 cards on the Rift nothing is read; once 1.237 is offered the refresh stops looking.
- **True Colors** (20b3a): a shimmer = a Ranger card (`deckOf`) with `Inst.shimmer`, facedown in an area; `veiled()` makes it a feature with presence 0, `givesTest()` gives it Follow. Step
  `shimmer` (place / aside / catch); goal `prey`: the cards set aside are in the mission's `prey`.
- Our readings there: an empty deck gives no shimmer; the crest asks only about shimmers within the reach of the Ranger who drew it; shimmers set aside stay out of the deck for the rest
  of the day and the count starts over the next day; a shimmer left behind when you travel goes to its Ranger's discard pile.
