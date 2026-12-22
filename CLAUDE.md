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
  keywords, icons, map links (`links: [{to, path}]`), prebuilt Rangers, copies per card.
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
- `src/engine/triggers.ts` — Ranger-card abilities that happen at a moment: `readTiming("After you succeed at a
  Traverse test")` → `On`; the engine `fire()`s events (success, fatigue, clear, exhaustRole, travel, arrive,
  rest, play, enters, conduit) and offers matching gear / attachment / role / Response-moment abilities;
  "When you would suffer …" prevention via `offerPrevention`. Test-time extras (spirits, Deployed gear,
  "When a Ranger performs a test" moments) are in `testExtras()` and show as checkboxes on the commit panel.
- Moments: `momentSources()` lists every moment a Ranger can play in response and from where (hand, discard via Perfect
  Recall, a Reverb Locket: `Via`), `payFor()` pays, `playMoment()` carries it out, `momentProblem()` says why it can't be
  played. A moment's own test is a `cardTest` step → test prompt with `card` (target chosen first, no extra turn).
  Before a challenge effect: `offerCancel()` (Calming Presence); after it: `harmonize()`; predator injury / harm:
  `offerWhistle()`. Test extras can have a `group` (one of), `among` (dodge only these cards), `cost`, `hand`, `won`.
- Revealed challenge card (Probability Compass, Throng of Life): `commit()` tries the test on a copy (`revealPrompt()`), and if
  something can change the card it queues a `reveal` prompt holding the commit; nothing has happened yet. The answer runs
  `resolveTest()` for real with `reveal` picks. A new card of this kind goes in `revealPrompt()` + `resolveTest()`.
- "When a Ranger performs a test, commit …" on a card in play: `paid()` in `testExtras()` (once per test; a Replica can pay).
  Scouting always goes through `scout()` (Phonoscopic Headset; path, Ranger, challenge and side decks). Resting is two jobs,
  `restEnd` (Fatiguing) and `restDone`, after every "when you rest" effect. `sufferFatigue(…, path)` says it comes from a path
  card; a turned-down prevention (`hurt.skip`) lets the next one be offered. `Job.mine` / `byRanger()`: a Ranger's own doing.
- Aiming a gear's test: `aimAt()` lists the cards it can be used on (`gearAim()`: `TestDef.target` from `TEST_EXTRA` in
  scripts.ts, or the first "choose a being / flora…" of its success). The UI asks for it before the test starts; it is an
  interaction (fatigue, obstacles). Dodged obstacles don't block: `blocked()` lets a test start if there are enough ways to
  dodge, `resolveTest()` refuses it if one is left; `dodgeOrder()` puts obstacles first. `Prompt.free` = dodged by the test itself.
- "Move" with no destination asks where when there are 2+ Rangers (`dest` in the 'move' step). `askNumber()` asks a labelled
  choice inside a step. `pickHand` prompts can take several cards in order (`max`, first = top) and show a deck (`from: 'deck'`,
  or 'path' = path deck + discard). A Ranger's choose ref can be optional (`opt`). `job.forced`: a challenge effect resolved even
  if exhausted. `g.testing`: "maximum of 1[progress] per test" only counts during a test. `g.treated`: Lingering Injuries healed.
- Stewards of the Valley: Spirit keyword (common tests can't target spirits; only Spiritual attachments),
  spiritspeaking (`Ranger.spiritspeak`, `SPIRIT_TESTS` replace `COMMON_TESTS` until the role readies,
  `baseTests()`), aspirations (`record` step → `g.records`; `finishDay` adds marks + tokens on objective gear,
  unlocks the Personal Reward into `CampaignRanger.personal`).
- Legacy of the Ancestors (its own campaign: `Campaign.story = 'loa'`, `g.story`, pack `LoA` in `expansions` / `g.packs`):
  `src/data/arcology.ts` has the map facts the card data lacks — `STRATA` (20 arcology locations, strata 1–3),
  `ROUTE_LOCKS` (Flooded / Overgrown / Locked Passage routes), `LOA_VALLEY` (the 9 Valley locations of its map), `LOA_MAPS`.
  Engine: `travelOptions()` (map routes for the packs and story in use, locked routes, `g.exits`, Elevated Passage),
  `unlock` step (a passage cleared opens its routes from that location for the day, `g.unlocked`), `exitNow` step
  (`EXIT_NOW` in scripts.ts: Arcology Threshold → Chimney, Arcology Sinkhole → Drenching Chamber / Scuttler Network,
  Spiral Stairway → Spire; asks, then skips the rest of the test and goes straight to travel), `g.cameFrom`,
  `g.dayWeather` (Valley / arcology weather swapped when changing maps; campaign `LOA_WEATHER`, `dayWeather()`).
  Illumination: `glows()` (keyword, "Powered [N]: … gains Illumination", `g.litCards`), `areaLit()` (Oasis of Sunlight,
  Shimmering Runoff, Glitterain's `allLit`, Quisi's Lantern), `illuminated()`; conditions `lit` / `powered` / `cameFrom`;
  keywords lost when lit and granted by other cards (`loaKeywords()`); tests a card only "gains" (`TestDef.gate`,
  `gateOpen()`: lit / token on it / a campaign event like CHIMNEY IS SETTLED). Mycelial cards share traits, keywords and
  challenge effects (`challengeEffects()`); Dangerous; Untraversable; Connect with Mycelial / flora features;
  `progressBlocked()` (passages need their gear, Shifting Rubble, Trail of Ooze); the Plinth / Pitch Black Passage double
  progress when lit. Path decks: Arcology set instead of the Valley set below the Valley, Artery set 2 / all / 1 (+ set
  aside, `sideShuffleIn`), "Randomly shuffle N cards from the X set", mission PDA "At each Valley location" / "If the
  location is in the arcology". Guide: a LoA campaign reads the `loa` guide for every entry (`guidePackFor()`), the
  Prologue is a named page. `build-game-data.mjs` replaces DragnCards text that lost its icons (`isMangled`) with the
  earthborne.build text and puts challenge lines before Arrival Setup.
- `src/engine/engine.ts` — the rules (one day): `newDay()`, pure `apply(state, intent)` / `tryApply()`.
  Prompts live in `g.queue` (mulligan, test, choose, ask, aspect, manual, guide, scout, equip, travel,
  dayOver); effects run as jobs in `g.jobs` (`runJobs`), stopping only for a prompt. `testOptions()` lists
  what can be added to a test (role/response dodges, greaves, gear boosts, Memlev poles, responses,
  Versatile); `iconsFor()` handles Vigilant-style attributes.
- `src/campaign/campaign.ts` — campaign tracker, Ranger builder rules, `finishDay()`, localStorage.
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

- **Engine determinism**: no `Math.random`, `Date.now` or `new Date` in `src/engine/**`; use `g.rng`.
- **The engine is DOM-free**: no imports from `src/ui`.
- **Rules source**: the Earthborne Rangers rulebook. Card text overrides rules.
- No campaign guide text in the repo: the game only says which entry to read.
- Every rules change gets a test in `src/engine/*.test.ts`; run `npm test` before committing.

## Next steps

1. Core Ranger cards (first batch done, tests in `ranger-cards.test.ts`: Reverb Locket, Perfect Recall, Functional
   Replica, Paratrepsis Whistle, Calming Presence, Root Snare, Harmonize, Sky Whip, Local Fare, Nature's Abundance,
   Afforded by Nature, Moment of Desperation). Functional Replica can't copy a gear's own test, "use X" effects or a
   Reverb Locket. Second batch done too (`ranger-cards-2.test.ts`): food, cloaks, conduits ("use X" and how each gains
   tokens), cards that add effort, Hidden Trail, Safeguard, Probability Compass, Throng of Life, and the core rewards.
   Third batch done (`ranger-cards-3.test.ts`): every core Ranger card, plus Hy Pimpot's Harvest, now runs by itself; the last
   test in that file fails if one ever leaves a manual step again.
   Rules gap noticed: challenge cards drawn outside a test don't reshuffle the deck when they show the reshuffle icon.
   **Next batch** — core path cards and locations still by hand (found by playing random days, most frequent first): Stoneweaver
   Bridge's refresh, The Philosopher's Garden (arrival and refresh: facedown cards), Mount Nim (arrival, Overlook), Overgrown
   Ruins' clear, Evergreen Hall's Share, Ranger Cache's clear, Headwaters Station's Dive, Dace's Ride, The Waterspinner's
   Recharge, The Whispering Fields' sun, the Elders' Listen (swap a moment with the collection).
   Other path cards: Hearty Brew, Spire deck, Biscuit Basket.
   Stewards of the Valley by hand: The Best Teacher, Alloy Recycler, Essays' "it does not move", Zoological
   Recorder / Compendium, A Deeper Connection's harm prevention, A Circuitous Route, Show No Fear, All is
   Clay, Spirit of the Verdessa, Atrox / Irix / Lutrinal Spirits, Carbonforged Drum, The Better Part of
   Valor, Go Forth Fearless Ranger, The Tale of Two Rivers, Needle Moss, Transverse Ocarina (ready),
   Conductor, Influential, Gratitude of the Valley, Superior Trail, Brightfruit Tree's response.
2. Done: tracker weather per day (`WEATHER_SCHEDULE`, `weatherMode` difficulty), entries above days
   (`entriesForDay`, `dayEntries`), days 31–45. Rules audit vs the rulebook: `src/engine/rules.test.ts`.
3. Online play with a friend (PeerJS, like Afterlife).
4. Expansion order agreed with Kris: SoV (done, see above) → Spire in Bloom + Shadow of the Storm (in: campaign
   `expansions`, `g.packs`, `setAll()` merges sets across packs, `buildPathDeck` reads the location's `pda`
   (path deck assembly from earthborne.build data: extra cards, side decks `g.decks` — Spire, Otherworld,
   detritus — "Use the X terrain", "no Valley cards"), links both ways, Thoroughfare / Nimbus terrains;
   still by hand: effigies, Silverfin Docks river travel, Parental Bond, many SiB/SoS one-off effects) →
   Moments on the Path / Valley (done: `parseMoment()` in text.ts, `MOMENT_TEXT` rewrites in scripts.ts,
   moments shuffled in after Arrival Setup by `addMoments()`, group tests via `commit.others`; still by hand:
   Market Sale, Whispers from Afar, A Perfect Camping Spot, scouting a moment) → Legacy of the Ancestors (done, see
   Layout; tests in `loa.test.ts`). Into the Maw: only its 5 Ranger cards exist. The Otherworld deck and effigies
   are Spire in Bloom / Shadow of the Storm things (Otherworld deck is in; effigies still by hand).
5. Legacy of the Ancestors still by hand:
   - Map/campaign: Kinetic Transfer Pods' two-paths travel, STRATUM 3 LOST (nothing stops travel there),
     Desert of Endless Night's facedown cards (arrival and Refresh), Arboretum of Memory's deck swap, Decrepit
     Station Platform, the Plinth's "[ranger] cannot be moved here except by its test", Limited Time Offer swap meet.
   - Path cards: Coruscating Phantom (area with most power), Spindlescuttler Matron / Juvenile ("if that feature is
     a flora"), Flooded Chamber, Heaped Detritus, Vengeful Stalactites' clear, Spindlescuttler Warren's clear, Snarling
     Roots, Selenoch's Switchback (losing Mycelial: `g.mycelialOff` exists, nothing sets it yet), Progenitor Mushroom
     (its Response and Grab's draw), Gardener / Archivist / Wanderer Spirits' optional parts, New Growth (gain FOC equal
     to effort), The Grovetender, Sap Applicator, Quisi Vos (sun), Lunn (sun), Kal Iver (sun), Vagus Capacitor (crest),
     Unstable Ziggurat (crest), Nutrient Injector / Beat Regulator, The Heart / Prototype (Contracted) and the four
     emotions, Spore Cloud.
   - Missions (mostly guide-driven): Search Below, Survey the Depths, Collapse! (rescue deck), Breathe Easier,
     Spore Specimens, Artificial Adaptation, To the Heart of It, Contact Nal, Overgrown / Jury Rigged, Cardiac Therapy,
     Clear!, One Thousand Legs, Mycelial Networking.
   - Reward cards' own abilities (Rebreather, Repellent Spores, Lunn's Door Opener only work passively for passages;
     Lambance Rig, Portable Generator and Quisi's Lantern light things), the rest of the LoA rewards by hand.
