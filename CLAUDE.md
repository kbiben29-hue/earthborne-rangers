# CLAUDE.md

Earthborne Rangers here is an unofficial browser table for **Earthborne Rangers** (Earthborne Games): the
Lure of the Valley campaign for 1–4 Rangers on one device. Sibling of Argaia (kbiben29-hue/Argaia),
Afterlife and Holodeck; same tooling (Vite + React + TypeScript, Pages + Tauri release workflow).

## Commands

```bash
npm run dev     # Vite app on :5173
npm test        # tsx --test src/**/*.test.ts (node:test)
npm run build   # vite build (base './')
npm run data    # scripts/build-game-data.mjs → src/data/game.json
```

## Layout

- `data/dragncards/card-db.json` — DragnCards Earthborne plugin (id 5) card database, fetched by
  `scripts/fetch-path-cards.mjs` from `https://dragncards.com/be/api/plugins/5` (gzipped base64 JSON).
  Pictures in `images/` come from `game_def.imageUrlPrefix` (S3 `earthborne-rangers/eng/`).
- `data/cards.json`, `data/by-pack/` — the earthborne.build card data (github.com/harababurel/rangers-card-data,
  CC0; a fork of RangersDB that adds every path, location, weather, mission and challenge card), refreshed by
  `scripts/update-cards.mjs` (weekly workflow). `build-game-data.mjs` fills in text, thresholds, presence and
  Ranger-card stats by pack + name wherever DragnCards has a picture but no text (ids differ between the two).
- `data/challenge-deck.json` — read off the challenge card pictures (each aspect column sums to −3).
- `scripts/build-game-data.mjs` — compacts the card db: thresholds (`{n, per}`, `{ranger}`, `{x}`),
  `TYPE_FIX` (feature / being mixed up on DragnCards, read off the pictures), keywords, icons, map links (`links: [{to, path}]`), prebuilt Rangers, copies per card.
- `src/data/data.ts` — typed access, `setCards(pack, set)`, `TERRAINS`, image base URL.
- `src/engine/text.ts` — splits a card's text into parts: keywords, tests (success / "If you fail" /
  "whether you succeed or fail", `(use N token)`), challenge lines, Clear, Refresh, Start of Day, Arrival
  Setup (Lead / Next / Each Ranger), "When this enters play", Exhaust/Response abilities, "Choose one:".
- `src/engine/dsl.ts` — reads one effect into `Effect = { cond, pre, steps }`: conditions (`exists` with
  filters like "an active predator", fatigue, zones, tokens…; unknown ones become a yes/no `ask`), refs
  (this / that / the location / a X (choose) / each X / highest presence / named card / host…) and steps
  (add/remove tokens, exhaust, move, fatigue, injury, soothe, search, attach, energy, either…). Anything
  not understood becomes a `manual` step.
- `src/engine/scripts.ts` — `REWRITE`: plain-sentence rewrites of card parts the reader can't handle
  (same meaning), keyed `id+side:part`; `BY_CHALLENGE` arrivals. Coverage check: count `manual` steps.
- `src/engine/rangercards.ts` — `CORE_BUILT`: core box Ranger cards as steps (same keys as `REWRITE`). Cards that act during something else
  live in engine.ts: `testExtras()` (commit panel; extras have `group`, `among`, `cost`), `guardChallenge()` / `guardHarm()` (cancelling),
  `offerRelief()` (cloaks, Thoroughly Prepared), `momentSources()` / `payFor()` (Response moments from hand, with Perfect Recall or from a
  Reverb Locket), `g.calm` (presence 0 for some turns). `askOnce()` / `askNumber()` ask in the middle of a step.
- Core path cards (end of `CORE_BUILT`): `g.reveal` = a test stopped at its challenge card (Throng of Life, Probability Compass): `commit()` puts the
  state back as it was, asks, then runs again from the start with the answers (same draw), so nothing is paid before the choice. `presence(g, uid, who)`:
  `who` matters for the Dolewood Canoe. `Inst.waiting` = a facedown card on the location that enters play after travel (Evergreen Hall, Mount Nim, Cryptic Wayfinder, Decrepit
  Station Platform; `draws` = the lead Ranger draws it); `g.waiting` keeps it out of the next path deck. `swapCard` = trading cards for good (elders, markets, Arboretum of Memory);
  The Philosopher's Garden: `veiled()` = a facedown path card on the table there. `P`, `nameOf`, `typeOf`, `traitsOf`, `textOf`, `presence`, `threshold`
  answer for it as a plain feature (`VEILED`: obstacle, presence 1, Identify); `inPlay()` still leaves it out (no printed text works), `onTable()` counts it.
  Read `textOf(g, uid)`, not `card(i.id).text`, for anything that could be facedown. `Inst.unseen` = drawn facedown: `unveil()` reads its entry and adds its
  tokens the first time it's faceup (designer ruling: tokens stay through flips; turning faceup isn't entering play, so no ambush or "enters play").
  Desert of Endless Night: `veiled()` says 'garden' or 'desert' (presence 2, no obstacle, no test); `lightUp()`, run with the clears, turns its illuminated
  cards faceup. Turned faceup mid-test, a card resolves its challenge effect unless its place in `g.chal.order` has gone by (`g.chal.at`).
  `g.bonus` = Dace's extra test; `g.marsh` = Heart of the Swamp set aside; `Inst.biscuits`; `g.gone` entries with `gain` = cards traded in for good
  (elders, Carbon Forge, markets), applied by `finishDay`. `emptied()` reads a card's "when there is no X on this" entry. A second Clear line is `clear1`.
- dsl.ts `overreach()`: a card phrase that swallowed the rest of the sentence is refused, so the text is split differently or shown to do by hand;
  never let a garbage filter through (it silently does nothing).
- `src/engine/triggers.ts` — Ranger-card abilities that happen at a moment: `readTiming("After you succeed at a
  Traverse test")` → `On`; the engine `fire()`s events (success, fatigue, clear, exhaustRole, travel, arrive,
  rest, play, enters, conduit) and offers matching gear / attachment / role / Response-moment abilities;
  "When you would suffer …" prevention via `offerPrevention`. Test-time extras (spirits, Deployed gear,
  "When a Ranger performs a test" moments) are in `testExtras()` and show as checkboxes on the commit panel.
- Stewards of the Valley: Spirit keyword (common tests can't target spirits; only Spiritual attachments),
  spiritspeaking (`Ranger.spiritspeak`, `SPIRIT_TESTS` replace `COMMON_TESTS` until the role readies,
  `baseTests()`), aspirations (`record` step → `g.records`; `finishDay` adds marks + tokens on objective gear,
  unlocks the Personal Reward into `CampaignRanger.personal`).
- `src/engine/engine.ts` — the rules (one day): `newDay()`, pure `apply(state, intent)` / `tryApply()`.
  Prompts live in `g.queue` (mulligan, test, choose, ask, aspect, manual, guide, scout, equip, travel,
  dayOver); effects run as jobs in `g.jobs` (`runJobs`), stopping only for a prompt. `testOptions()` lists
  what can be added to a test (role/response dodges, greaves, gear boosts, Memlev poles, responses,
  Versatile); `iconsFor()` handles Vigilant-style attributes.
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
- `src/engine/entries.ts` — which campaign guide entry to read: `entryFor()` (a mission's "use [guide] n instead of the normal entries",
  table `REPLACE`; used on entering play, arrival and clears whose entry is the card's own) and `arrivalEntry()` (a mission's "Arrive at X:
  [guide] n", on travel). A card's own entry is its `[guide] n` line, added by `build-game-data.mjs` from `guide_entry`.
- `src/engine/missions.ts` — core missions and weather: `MISSION_BUILT` (effects as steps, same keys as `REWRITE`; `{k:'mission', act}` steps are
  carried out by `missionStep()` in engine.ts), `GOALS` (green boxes: "Have n on this mission"), `END_OF_DAY`, `ATTACH_AT`, `SUBJECTS`, `invasion()`,
  `missionChoices()` (the "Add a mission" list: both sides, one line per subject). Engine hooks: `missionsOnEnter / OnClear / OnLeave / OnArrive`,
  `subjectClears`, `missionGoals` (checked with the clears), `missionFlipped` / `missionGained`. A mission is never discarded: `removeInst` puts it back
  in the surroundings. Mission `Inst` fields: `subject`, `since` (day received), `boxes` (bubbles; saved by `finishDay`), `told`, `prey`, `saved`; path
  cards have `vines` / `trails`, the location `mucus`. `heldAside()` = path cards out of their set. Entries due as the day ends: `g.ended.entries`.
  The card pictures win over game.json's text (Lure, Rescue, Thunderhead and Gathering Storm were worded differently in the data).
- `src/engine/loamissions.ts` — Legacy missions, same idea (`LOA_MISSION_BUILT`, card ids in `LOA_CARDS`; goals, attach places, day-only flips `DAY_FLIP`, `NAMED_BOXES` and
  `RESCUE` stay in `missions.ts`). `Inst.marks` = tokens a mission puts on cards (spores, adapters, power on the location, guidance, voice; `addMarks()`). `testsOf()` = a card's
  tests plus the ones missions give it (`GRANTS`): use it, not `P().tests`. `challengeOf()` = challenge effects, unless a Spore Cloud replaces them. `missionsSetUp()` = what a
  mission sets up at a location before Arrival Setup, travelled or not. `g.decks.rescue` = Buried Survey Team's rescue deck; `g.swap` = Kobo's Swap Meet; `g.dream` = the real
  location and path decks while in Spirit Council's vision (`wakeUp()`). `Inst.saved` = which places / people the bubbles are for, kept in `CampaignMission.saved`. Collapse!'s
  subject is the UNEXPLORED location. `completeMission()` when the game itself finishes one, `gainMission()` when it gives one (`g.gained`, added to the campaign by `finishDay`).
- The Heart and the Prototype (`LOA.heart` / `LOA.prototype`, tests in `heart.test.ts`): `Inst.beats` = challenge cards attached to them (out of the challenge deck until `dropBeat()`).
  Sun = `pulse` (attach, then `contract` once every sun effect is done) → `flip()` → `organFlipped()`: exhausts it, then one `beat` job per card, each running `resolveIcon()` on the active
  cards. `g.regulated` = Beat Regulator (only 1 card, picked from their pictures: prompt `ask.challenges`). `confront` = entry 107's choices; `heartFate()` = how it ends: completes the story
  missions, `record()`s the event (`g.wrote`; `g.noted` = events already on the tracker, `recorded()` checks both), writes `g.tomorrow` entries (1.129 → Escape! next day). Vines: `Inst.vines`.
- `src/campaign/campaign.ts` — campaign tracker, Ranger builder rules, `finishDay()`, localStorage.
- Community decks: `scripts/update-decks.mjs` → `data/community-decks.json` (published RangersDB decks: name, author, cards, likes; no write-ups; Mondays, in the
  "Update Earthborne cards" workflow). RangersDB's API refuses other sites' pages (CORS), so the game reads this file from raw.githubusercontent, or the copy
  built in. `src/campaign/decks.ts`: `readList()` (card list or a copied deck page), `checkDeck()`, `suggest()` (1 Ranger: decks their authors played solo,
  `for: 's'`; 2–4: `TEAMS` published as a set, then pairings by `fit()`). `src/ui/Decks.tsx` = the page (from Home and New campaign).
  `STEWARDS_BY_HAND` (rangercards.ts) warns about cards still by hand: take a card off it when it's done.
- `src/ui/` — `Board.tsx` (Holodeck-style table: felt, Ranger mats with piles, fanned hand with green glow on playable cards, click or drag to play, tap a card for its action bubble, right-click / "Look closer" to inspect; prompts float in `.tray`), `motion.ts` (cards fly between piles and zones, keyed by `data-uid` / `data-anchor`), `Screens.tsx` (home, new
  campaign, builder, campaign tracker, deck editor), `Card.tsx`, `styles.css`.
- `src/ui/look.ts` — `useLongPress()`: hold any card to read it (elements with `data-uid`, `data-look` = card id,
  `data-look-img`; the hand fan opts out with `data-look-skip`) and shows just the card (`.peek` overlay, tap to close; right-click /
  "Look closer" still open the full viewer with actions). Board uses it on the table; `LookLayer` in App.tsx on
  every other screen. The table's `--cw` is fitted on `.felt` each render so every card stays on screen; the
  common tests / round structure cards sit in the `.siderail` on the left.
- `src/ui/guide.tsx` — campaign guide window: fetches earthborne.build's index + campaign-guides.html from
  raw.githubusercontent at runtime (never stored here) and shows the one entry (`.rules-page`).
- `src/ui/lesson.ts` — the guided lesson for complete beginners: `tutorialSetup()` stacks hand, path deck and
  challenge deck (UI side, at day start) so the day always goes the same way; `LESSON` steps each point at one
  thing (CSS selector → gold spotlight, card placed beside it), explain it and wait (`done`) or show Next;
  `skip` drops steps whose moment passed. The 🎓 top-bar button turns the tutorial (lesson + coach) on/off.
- `src/ui/spotlight.tsx` — generic spotlight + explanation card (used by the lesson and the setup guides on the
  New campaign screen and the day-1 campaign page; `Campaign.guided` also turns the coach on for day 1).
- `src/ui/coach.ts` — tutorial coach (after the lesson): `INTRO` pages, `coachFor()` (step text + a suggested move from a
  simple heuristic, shown as gold glow on act buttons / cards / hand), `eventNote()` one-off notes. The
  tutorial is a throwaway campaign (`tutorial: true`, fixed seed) started from Home.

## Hard rules

- **Mac and Windows apps are paused** (Kris, Dec 2026): pushes only publish the site. Don't run the app build until Kris asks.
- **Engine determinism**: no `Math.random`, `Date.now` or `new Date` in `src/engine/**`; use `g.rng`.
- **The engine is DOM-free**: no imports from `src/ui`.
- **Rules source**: the Earthborne Rangers rulebook. Card text overrides rules.
- No campaign guide text in the repo: the game only says which entry to read.
- Every rules change gets a test in `src/engine/*.test.ts`; run `npm test` before committing.

## Next steps

1. Core box Ranger cards, rewards, path cards and locations: all done (`rangercards.ts`, tests in `rangercards.test.ts` / `pathcards.test.ts`).
   Core weather and missions: done (`missions.ts`, tests in `missions.test.ts`); The Valley's Secrets (1.33: all its tracker entries
   written) is still up to the player, and so is what a guide entry itself tells you to do, unless its prompt says the game does it.
   Stewards of the Valley by hand: The Best Teacher, Alloy Recycler, Essays' "it does not move", Zoological
   Recorder / Compendium, A Deeper Connection's harm prevention, A Circuitous Route, Show No Fear, All is
   Clay, Spirit of the Verdessa, Atrox / Irix / Lutrinal Spirits, Carbonforged Drum, The Better Part of
   Valor, Go Forth Fearless Ranger, The Tale of Two Rivers, Needle Moss, Transverse Ocarina (ready),
   Conductor, Influential, Gratitude of the Valley, Superior Trail, Brightfruit Tree's response.
2. Done: tracker weather per day (`WEATHER_SCHEDULE`, `weatherMode` difficulty), entries above days
   (`entriesForDay`, `dayEntries`), days 31–45. Rules audit vs the rulebook: `src/engine/rules.test.ts`.
3. Done: title-bar entries for every box, replaced by missions where they say so (`src/engine/entries.ts`). (Journey, Lure and Search arrivals: `missionsOnArrive`.)
4. Online play with a friend (PeerJS, like Afterlife).
5. Expansion order agreed with Kris: SoV (done, see above) → Spire in Bloom + Shadow of the Storm (in: campaign
   `expansions`, `g.packs`, `setAll()` merges sets across packs, `buildPathDeck` reads the location's `pda`
   (path deck assembly from earthborne.build data: extra cards, side decks `g.decks` — Spire, Otherworld,
   detritus — "Use the X terrain", "no Valley cards"), links both ways, Thoroughfare / Nimbus terrains;
   still by hand: effigies, Silverfin Docks river travel, Parental Bond, many SiB/SoS one-off effects) →
   Moments on the Path / Valley (done: `parseMoment()` in text.ts, `MOMENT_TEXT` rewrites in scripts.ts,
   moments shuffled in after Arrival Setup by `addMoments()`, group tests via `commit.others`; still by hand:
   Market Sale, Whispers from Afar, A Perfect Camping Spot, scouting a moment) → Legacy of the Ancestors
   (in: see Layout; missions, the Heart and the Prototype done. Still by hand: Burdened Archelon, Sparking Circuits, Spindlescuttler Warren, Slithering Vines, Sap Applicator; the printed
   tracker's own entries and its weather after day 30 aren't known). Card text for all of them now comes from the
   earthborne.build data (below); what's left is the rules each box adds (locations on the map, path
   sets, missions, weather, Otherworld deck, effigies, Arcology…). Into the Maw: only its 5 Ranger cards exist.
