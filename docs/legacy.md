# Legacy of the Ancestors: places, rewards, missions, the heart chapter

Moved from CLAUDE.md (index there).

- Legacy of the Ancestors (`packs` has 'LoA'; `Campaign.story` / `g.story` 'LoA' = its own campaign, whose guide's version of a core entry comes
  first: `guidePack()`). `data.ts`: `STRATA` / `stratumOf()` (0 = the Valley), `lockOn(from, to)` (lock icons read off the maps 03379A / 03380A) and
  `PASSAGES`. Card text: DragnCards' is missing its icons, so `build-game-data.mjs` uses the earthborne.build text for both sides, matched by DragnCards'
  `_idMap` (`loaSides`); path cards get a `[guide] n` line, read when they enter play. `src/engine/arcology.ts` holds its rewrites (`LOA_REWRITE`,
  `LOA_BUILT`; a location's A key also serves its back). Engine: `areaLit` / `illuminated` / `shines` (illumination lights an area), "Powered [n]:" → cond
  `powered` (power is `Inst.tokens`), `mycelium()` (shared traits, keywords, challenge effects), Untraversable in `commonTargetOk`, `wayOut()` + step
  `leave` (Arcology Threshold, Sinkhole and Spiral Stairway travel at once, dropping the rest of the test), `travelWays()` (every way out with `why` it's
  closed; Elevated Passage, Kinetic Transfer Pods), `goTo()`, `g.open` passages, `g.skies` (Valley / arcology weather, swapped on crossing; by day in
  `UNDER_SCHEDULE`, taken from DragnCards' tracker), the Arcology set and Arcology Moments below ground.
- `src/engine/legacyrewards.ts` — Legacy reward cards (02201–02229), all built: `REWARD_BUILT` / `REWARD_REWRITE`, keys like `REWRITE`; its header lists the
  ones that act in the middle of something and the engine.ts function that does it. The printed cards win over both data sources (`CARD_FIX` in
  `build-game-data.mjs`). `g.testFatigue` / `g.testCleared` = fatigue suffered by each Ranger and types of card cleared this test; `g.unfriendly` = friendly
  lost for some turns; `g.bus` = Call the Scuttlebus (asked in `startTravelPhase()`, then `decideTravel()`); `Inst.heir` = "if this clears it, … move its
  [progress] to this being" (Gardener / Wanderer Spirit; done in `clearDone()`); a Shapeshifter's shape is a facedown path card attached to it.
  `addTokens()` for progress a Ranger adds goes through `hammock()`. `commonTargetOk(…, r)`: pass the Ranger (Mycelial Incense).
- Legacy missions: `src/engine/loamissions.ts` (`LEGACY_BUILT` steps, entry numbers, card ids, `MISSION_TOKENS` = what their tokens are called) + the
  `legacy*` functions in engine.ts, called from the core `missions*` hooks (`legacyOnEnter / OnClear / SubjectClears / Goal / Step / Morning`, `missionSites()`
  on arrival or at the start of the day there, `missionsOnRoad()` while travelling). `Inst.marks` = mission tokens on other cards (spore, adapter, guidance, voice);
  `Inst.checked` = named bubbles, `Inst.place` = the UNEXPLORED location (both saved on the tracker). `givesTest()` = tests other cards get from a mission: listed on
  that card with key `m<mission uid>.<n>`. `g.decks.rescue` = rescue deck. `g.dream` = Spirit Council's vision (location and path deck set aside; `wakeUp()` puts them
  back, also when the day ends). `SAME_LINE` = missions whose other side isn't written on the tracker. Tests: `loamissions.test.ts`.
- The heart chapter (Legacy): `src/engine/heart.ts` (`HEART_BUILT`, card ids) + `heartStep()` and the `heart*` functions in engine.ts; tests in `heart.test.ts`.
  `Inst.beats` = challenge cards attached to The Heart / Prototype; act `beat` attaches one and schedules `expand` after the last ☀ effect; `flip()` →
  `heartFlipped()` → `crumble` (The Cage Crumbles) then `pulse` (resolves them one at a time with `challengeJobs()`; one with the reshuffle icon reshuffles
  when discarded). `g.steady` = Beat Regulator. Released emotions are Cardiac Therapy's `prey`; sabotage is a `Mark` on the Heart. The game carries out
  entries 106.1, 107.1–107.2, 1.117 and 1.120–1.129 (`discover`, `confront`, `verdict`, `kill`…): `gainMission()` (`Inst.gained`), `completeStory()`, and
  `onTracker()` → `g.tracker` (events, entries above the next day), written by `finishDay`. `g.events` = the tracker's notable events, read by `written()`.
  An `ask` prompt's `faces` shows challenge cards as the options.
