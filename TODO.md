# Earthborne Rangers: to do

**Goal:** the whole *Lure of the Valley* campaign, then every expansion, playing itself on iPhone and iPad. Kris lays his own cards and makes the
choices; the game does the rest.

**Kris:** start a new chat and say **"Do the next step in TODO.md for Earthborne Rangers"**. One step per chat.

**Claude:** do only the first unticked step (or the one Kris names), then stop.

1. Read the step and CLAUDE.md, then only the `docs/` file its index names for this part. Don't read `game.json`, `cards.json` or all of `engine.ts`: search them.
2. Never play Kris's cards for him: he drags them from his hand. Show choices as cards, not text buttons.
3. No campaign guide text in the repo. Store only what an entry does (mission gained, reward, event written, card found).
4. Look at it before and after at 932×430 and 430×932, with iPhone safe areas on (Chrome's `Emulation.setSafeAreaInsetsOverride`: 59 at the notch, 34 or 21 at the bottom).
5. Campaigns already saved must still load (`migrate()` in `engine.ts`). Rules changes get a test. Run `npm run typecheck`, `npm test`, `npm run build`.
6. In the same commit: change `[ ]` to `[x]` here with the date, and put new details in the right `docs/` file (CLAUDE.md stays short) and update README.md if it changed.
   If part of the step is left over, don't tick it: write what is left under it.
7. Push to main (it publishes), then give Kris the play link and the name of the next step. Don't build the Mac or Windows apps.

**Where it stands (2026-12-29):** 465 tests pass, and so do the type check and build. Already done: dragging cards from hand, reference cards
beside the table, the guide window, core Ranger cards, path cards, weather and missions, Legacy missions (all but one) and rewards.
"By hand" below means the game stops and says "Do this by hand". Those counts came from a script run over `parsedOf()` looking for `manual`
steps; the guide counts came from a word search, so take them as close, not exact.

## Part 1: iPhone and iPad

- [x] (2026-12-23) **1. Nothing under the notch when the phone is sideways.** `src/ui/styles.css` never uses `safe-area-inset-right`, and only the reference
  cards use the left one. The ☰ and ☷ buttons, prompts, start of the campaign page and its Start button all sit in the notch or home bar area.
  Fix the table, prompts, guide window, menus and every other screen. Done when no button, prompt or table card is in a safe area either way
  up, on iPhone or iPad (1180×820). The fanned hand may run to the bottom edge, but its cards must still be easy to grab.
- [x] (2026-12-23) **2. See the whole table sideways.** At 932×430 only 222 of the table's 404 pixels show: your Ranger's role, gear, piles and the cards
  within reach are hidden below, and prompts cover the right side and need scrolling to reach "Keep hand". Refit `.felt`, `.tray` and the hand
  (`Board.tsx`, where `--cw` is worked out, and `styles.css`). Done when a round-5 table shows both areas, the mat and the hand without
  scrolling, and each prompt's main choice shows at once.
  Left as is: with 4 Rangers on a smaller phone (844×390), or 2 or more on an iPhone SE, the table still scrolls a little.
- [x] (2026-12-23) **3. Choices as cards.** In `Board.tsx`, `Ask`, `Travel` and `PickHand` still use text buttons, and `Choose` is a list with thumbnails. Make the
  card the button: location cards to travel (with camp or not), the cards on the table lit up to choose, card faces for either/or. Yes/No may stay as text
  if no card fits. Done when each of the four prompts has been seen both ways up.

- [x] (2026-12-25) **Every pop-up can be minimized** (Kris's request). Prompts, "tap a card" bar, card windows, menu, log, map, search, piles, guide, lesson,
  invite and questions all have a Minimize button and leave a pill that brings them back (`src/ui/popup.tsx`, in `docs/ui.md`). The browser's own
  yes/no and number boxes became game windows. Looked at on iPhone and iPad sizes, both ways up.

## Part 2: the campaign guide does its own work (core box)

Today the game opens the right entry, but Kris must add its missions, notable events and cards by hand. Of the 383 core entries, about 91 give a
mission or reward, write something down, or find a card. The Heart chapter already works the new way: copy `gainMission()`, `onTracker()` and `heartStep()`.

- [x] (2026-12-23) **4. Groundwork, and the start of the campaign.** Add a table of what each entry does (new `src/engine/guide.ts`), carried out after
  "Done reading": missions, rewards, events, entries above days, cards searched for, and the entry's own choices and conditions. Change the `Guide` prompt so it
  says what the game will do. Fill in entries 1 and 4, including on the campaign page (`Screens.tsx`). Done when a new campaign reaches day 1 with its
  first mission without using a menu, with tests.
  Also done: 4.1, and entry 1 of Legacy of the Ancestors. The later steps only add lines to `ENTRIES`. Entry 94.7 (written by entry 4) is step 9.
- [x] (2026-12-24) **5. Mission entries 1.04–1.17.** Done when each one is in the table with a test, and none asks Kris to add anything.
  Also done: 1.50 (Journey), which sends you to them; its other destinations (1.18, 1.20, 1.25, 1.32) are step 6. Entries 94.2–94.4 and 94.10, which
  these write above a day, are step 9. Our reading of 1.05: a location already checked off for Rising Waters doesn't flood again.
- [x] (2026-12-24) **6. Mission entries 1.18–1.33,** including The Valley's Secrets (1.33), whose tracker notes are all by hand now. Done as in step 5.
  The game now counts the thirteen notes and opens 1.33 by itself. The entries that write them belong to steps 7–9 (use the wording of `SECRETS` in
  `missions.ts`); until then Kris still writes them down. Also for step 9: 74 (Aell, with 74.4 moving a Flood), 76, 93 (the groups saved) and 94.4–94.6.
  Our readings: resting before 1.21, 1.26 or 1.29a doesn't fail the mission just given; 1.22 read as the day ends = tomorrow starts at Tumbledown.
- [x] (2026-12-24) **7. Mission entries 1.42–1.47, and entries 3–28.** Done as in step 5.
  Entries 53.6 (Silaro), 84.7–84.9, 84.10, 84.11 (Tala) and 76.1, which these send you to, are still by hand until steps 8 and 9. The Legacy guide's own
  versions of 5, 14–16, 19, 23–25 are by hand too. Also for step 9: 1.40, 1.41, 1.48, 1.49 and 95 (cross off FLOODED).
  Our readings: 8.2 skips arrival setup, not the path deck; in 24.1 each pair counts once per Ranger; a finished Lure's predator is gone for good either way.
- [x] (2026-12-24) **8. Entries 39–69.** Done as in step 5.
  An entry that only sends you to one of its parts (44, 53…) now opens that part straight away. Still for step 9: 94.8 (written by 66.4), 74, 76 and 82, and
  1.40, 1.41 and 1.49, which the missions given here lead to. The Legacy guide's own versions of 42–45, 47, 52 and 56–61 are by hand too.
  Our readings: Lost Brother is given once (59.1); "completed Lure" = its Confront done; the Swift may fly any route of up to 3 paths, locked or river ones too.
- [x] (2026-12-24) **9. Entries 74–94,** then search all 383 again for any that were missed (about 79 offer a choice). Done when a test lists every entry the
  game still leaves to Kris, and the list is empty or explained.
  The list is empty: all 383 core entries are in the table (also 1.01–1.03, 1.40–1.49, 29–38, 70–73 and 95). Still by hand, and in no step yet: the Legacy
  guide's own versions of 30 core entries (listed in the same test), Legacy's other entries, and Spire and Storm (steps 17 and 21).
  Our readings: 74.4 takes a Flood from the box, or moves one if both are in play; 74.5 gives the front of any weather card but the arcology's; 76.1 gives Worm
  Food once; 78.3 takes gear only from the deck; 80.2 returns Oura's Helping Hand; 94.3–94.5 change that same day's path deck; 73 is remembered in our own words.
- [x] (2026-12-24) **10. Play the campaign to its end.** *Check first:* whether finishing the main story, and running out of days, has a proper ending
  screen. Write a test that plays every day of a campaign with no hand-done step, and fix what it finds. Also *check first* two core texts the count
  flagged: Wrist-mounted Darter ("dodge all cards between…") and Search's second Clear line. Done when the test passes.
  `campaign.test.ts`: a bot plays 12 campaigns of 42 days (1–2 Rangers) and each of the story's three ways out. Found and fixed: no way to leave The Fractured
  Wall, The Concordant Ziggurats and The Undergrove (all Ranger tokens there); places from boxes not in use were offered for travel. Endings: `CampaignEnd`.
  In most of its campaigns the bot is given some progress, soothing and healing each round. Our readings: after day 30 you may stop or play on; a Journey
  to the place you're already at needs you to leave and come back. Search was fine already. Not done: gear that adds harm or progress to a being picked after
  the test never costs fatigue for the cards in between, so the Darter's dodge has nothing to do.

## Part 3: Stewards of the Valley

None of the listed cards is by hand any more.

- [x] (2026-12-24) **11. Spirits and beings.** First add a test that counts by-hand steps in every box, so the number can only go down. Then: Atrox, Irix and
  Lutrinal Spirits, Spirit of the Verdessa, and also Sitka Spirit and Spirit of the Silverfin (missing from the list). Done when they run with tests.
  All seven done (`spirits.test.ts`, `docs/stewards.md`). Our readings: the Atrox, Irix and Lutrinal Responses happen without asking (rulebook: a Response
  in play must resolve if it can), even when you wanted the Lutrinal to move; Sitka Spirit's Response still asks. Also fixed: "If this being is along the
  way, move it" moved or exhausted the tested card instead (Circling Irix, Umbra, Wading Ursus, Shale Scree).
- [x] (2026-12-24) **12a. Gear and features: tokens and features.** Superior Trail, Brightfruit Tree, Needle Moss, Power Cell Recycler. Tests in `sov.test.ts`.
  Our readings: Superior Trail doesn't count itself (it is about to be discarded) and moves, then adds progress, then soothes; Power Cell Recycler never
  gives the token back to the tech that paid; a tech gets tokens only if it prints a kind of its own.
- [x] (2026-12-24) **12b. The zoologist.** Zoological Recorder and Zoological Compendium (beings from the path discard attached facedown). Tests in `sov.test.ts`.
  Our readings: humans count for the Recorder but not the Compendium; if no attached card shares a trait with a being in play, Apply shuffles nothing;
  you may look at the cards under your gear.
- [x] (2026-12-24) **12c. Gear used during a test.** Alloy Recycler, Carbonforged Drum, Transverse Ocarina. Tests in `sov.test.ts`.
  Our readings: the Drum asks right after the challenge card, offers only icons that weren't revealed (those resolve anyway), and its effect comes after
  them; a gear under the Recycler can be committed only if it has the test's icon; the Ocarina can exhaust a card with presence 0 for no melodies.
- [x] (2026-12-24) **13a. Played on your turn, and a bond.** A Deeper Connection, Show No Fear, The Better Part of Valor, The Brilliant Gardener's easier
  test. Tests in `sov.test.ts`. Our readings: A Deeper Connection is discarded without asking, whoever adds the harm, and stops all of it; the Gardener's
  test is on the feature that gets the progress (cards in between fatigue you), and with no feature you can still test for the seed; the Better Part of
  Valor's being is counted at its presence before it leaves, and an exhausted one gives no fatigue. Harm moved from another card isn't prevented.
- [x] (2026-12-24) **13b. During a test.** Influential, Conductor, Go Forth, Fearless Ranger. Tests in `sov.test.ts`.
  Our readings: Influential lets you pick any of the being's printed challenge effects (not only the revealed icon's), one after another, or none;
  each Conductor doubles all the energy in the test (two make ×4), not icons; Go Forth's feats are recorded only on a success, from the difficulty
  just before doubling, the test uses nobody's turn (a rested Ranger can be chosen), and it is lost if anyone does something else first.
- [x] (2026-12-25) **13c. Moving and arriving.** All is Clay, Essays on Shepherding, Gratitude of the Valley. Tests in `sov.test.ts`.
  Our readings: All is Clay's cards trade places (Rangers' own beings move freely, a Romping Lutrinal its spirit would hold can't take part, and Essays aren't
  offered during it); Essays ask about every being that would move, except when one of your own cards moves it, and the rest of that effect still happens;
  Gratitude is offered on arriving after you travel, not when a day begins, and gives tokens only to gear that prints a kind of its own.
- [x] (2026-12-25) **13d. Drawing cards.** The Best Teacher, A Circuitous Route, The Tale of Two Rivers. Tests in `sov.test.ts`; `STEWARDS_BY_HAND` is gone.
  Our readings: the Teacher looks through the deck from the top, then the discard, never counts itself, and the deck is shuffled after; the Route isn't
  offered when an entry has you draw several cards and choose one, and a presence of X counts as 0 in the discard; Two Rivers covers the whole effect (scout
  and draw), draws what there is if the stack runs out, and isn't offered for the card drawn at refresh (a rule, not an effect).

## Part 4: Spire in Bloom, then Shadow of the Storm

By hand when this part began: 16 cards in Spire in Bloom, 26 in Shadow of the Storm. New effects go in their own file, as `arcology.ts` does for Legacy.

- [x] (2026-12-25) **14a. Spire in Bloom: the festival's own effects.** Spire Crossing, Brookside's Response, Busy Marketplace, the townsfolk, Etra,
  Festival Grounds, Raemon, Broken Sculpture, Olyv, Backalley Shortcut's test, Corvids' Shoo. In `spire.ts`, tests in `spire.test.ts`, readings in `docs/spire.md`.
- [x] (2026-12-26) **14b. Spire in Bloom: weather, Deadfall and standing rules.** Wild Growth / Pollen Clouds, Deadfall, Crowded Thoroughfare, Scrounging
  Corvids, Backalley Shortcut, and the boats at Silverfin Docks (they were by hand). Tests in `spire.test.ts`, readings in `docs/spire.md`.
- [x] (2026-12-26) **15. Spire in Bloom: Parental Bond and the young.** Parental Bond (04020) and the eight young, 04021–04028. Tests in `spire.test.ts`,
  readings in `docs/spire.md`. Entry 211, read when the Bond enters play, is still the players' to carry out (attach it by hand): step 17.
- [x] (2026-12-27) **16a. Spire in Bloom: Flower Collection and Supply Run, both sides** (04033, 04034). Tests in `spire.test.ts`, readings in `docs/spire.md`.
  Their entries (1.203–1.207) are still the players' to carry out: step 17.
- [x] (2026-12-27) **16b. Spire in Bloom: Lost Letter, both sides** (04032). Tests in `spire.test.ts`, readings in `docs/spire.md`.
  Its entries (the seven a search can lead to, 1.214, 1.216) are still the players' to carry out: step 17.
- [x] (2026-12-27) **16c. Spire in Bloom: Tracking Destruction, both sides** (04035). Tests in `spire.test.ts`, readings in `docs/spire.md`.
  Its entries (1.218–1.220) are still the players' to carry out, so the mission is flipped and Deadfall put into play by hand: step 17.
- [x] (2026-12-27) **17a. Spire in Bloom: the entries of its missions.** 1.201–1.208, 1.212, 1.214–1.221, 1.223 and 210 (flowers, pollen, supplies, Bo's
  letter, Deadfall), in `ENTRIES.SiB`. Tests in `spire.test.ts`, readings in `docs/spire.md`. Etra's own entry, which sends you to 1.201, is 17c.
- [x] (2026-12-27) **17b. Spire in Bloom: the festival gets going, and the places.** 216.1–216.3, 1.222, 1.224, 201–203 and 205 with their parts; Wild
  Growth is written under its days on the tracker; the box ticked after day 8 starts on the next perfect day. Tests in `spire.test.ts`, readings in `docs/spire.md`.
- [x] (2026-12-28) **17b2. Spire in Bloom: the festival itself.** The Festivities Begin / Fun and Games (04031: Attend, mirth, time), 1.209–1.211 and all
  of 213 (moved here from 17c: it hands out the mirth). Tests in `spire.test.ts`, readings in `docs/spire.md`.
- [x] (2026-12-28) **17b3. Spire in Bloom: Buzzkill** (04030B) and how the festival ends: 1.211A–C, 1.213 and 215. Tests in `spire.test.ts`,
  readings in `docs/spire.md`.
- [x] (2026-12-28) **17c. Spire in Bloom: Raemon, the Broken Sculpture, Bo, Olyv and the villagers.** 206–209 with their parts, and 214. Tests in `spire.test.ts`,
  readings in `docs/spire.md`.
- [x] (2026-12-28) **17c2. Spire in Bloom: Etra, and Rousing Speech.** 204 with its parts (one errand for the other, the consensus, energy of one aspect for
  another) and the reward card. Tests in `spire.test.ts`, readings in `docs/spire.md`.
- [x] (2026-12-29) **17c3. Spire in Bloom: the rest.** 211 (Parental Bond finds its parent and young), 212 with its parts (travel straight away), the new Spire's
  entry 5; 1 and 216 are only headings. A test lists every entry of the box. Tests in `spire.test.ts`, readings in `docs/spire.md`.
- [ ] **17d. Spire in Bloom: one Spire, not two.** The box's Spire (04004) should replace the core one (01385), but both are offered when you travel. Core missions
  and entries look for 01385 (`SPIRE`, Journey, Rising Waters, the invasion), so they must count 04004 too. Saves standing at the old Spire must still load.
- [ ] **18. Shadow of the Storm: places, features and effigies.** Cards 04076–04101 that aren't beings: The Otherwoods, Sentinel Peak, The
  Undergrove, Nimbus Facility, Glade of Effigies, Transdimensional Rift and the rest. Done when none is by hand.
- [ ] **19. Shadow of the Storm: beings, and its Ranger cards.** Snowtrodding Hare, Viv Terra, Oz Terra, Nimbus Spirit (both), Prismatic Elk, Remi
  Byrd, Climbing Harness. Done as in step 18.
- [ ] **20. Shadow of the Storm: missions.** Storm Brewing, To the Summit, Beyond the Mist, Ghost of a Chance, The Other Side, True Colors
  (04104–04109). Done as in step 18.
- [ ] **21. Shadow of the Storm: guide entries.** About 31 of 94 (1.226–1.238, 228–246). Done as in step 5.

## Part 5: Moments on the Path, then Moments in the Valley

By hand now: 18 cards on the Path, 17 in the Valley. Reword them in `MOMENT_TEXT` (`scripts.ts`) where that's enough; tests in `moments.test.ts`.

- [ ] **22. Moments on the Path, above ground.** The seven in 03384–03399, among them Lightning Strike!, A Perfect Camping Spot and Echoes of the
  Invasion. Also scouting a moment. Done when none is by hand.
- [ ] **23. Moments on the Path, in the arcology.** The eleven in 03400–03414, among them Cave-In!, Glowing Gnat Cloud, Campfire Remains and
  Awakened Apparatus. Done as in step 22.
- [ ] **24. Moments in the Valley, first half.** The seven in 04043–04061: Market Sale, Whispers from Afar, Avalanche!, In Digestion, Intestinal
  Gnats, Burp!, A Serendipitous Sound. Done as in step 22.
- [ ] **25. Moments in the Valley, second half.** The ten in 04063–04074, among them Grasping Tendrils, Heat Wave, Tremor and The Stranger.
  Done as in step 22.

## Part 6: Legacy of the Ancestors

- [ ] **26. Kobo's Swap Meet.** The last Legacy mission by hand (03360, its other side is Limited Time Offer): the swappables deck, cards on offer
  shown as cards, and swapping from your hand. `loamissions.ts`. Done when it plays through in a test.
- [ ] **27. The last path cards.** Burdened Archelon, Slithering Vines, Spindlescuttler Warren, Sparking Circuits, Sap Applicator. Also stop asking
  Kris "is this true right now?" for Coruscating Phantom, Veiled Axolotak, Ravenous Selenoch and Elevated Passage. *Check first:* Search Below's two
  Clear lines (03361B). Done when none is by hand.
- [ ] **28. Guide entries for the missions,** 1 and 1.101–1.140 (the Heart's are done: skip those). Done as in step 5.
- [ ] **29. Guide entries 24–136.** Done as in step 5.
- [ ] **30. Guide entries 139–199,** then a test that plays the Legacy campaign to an ending. *Check first:* the printed tracker's weather after
  day 30 and its own entries, which aren't known. Done when the test passes.

## Part 7: extras

- [ ] **31. Move and back up campaigns.** Campaigns live only in one browser (`localStorage`, `campaign.ts`), so iPhone and iPad can't share one and
  clearing Safari loses it. Add save to a file and load from a file on Home. Done when a campaign in the middle of a day moves between two browsers.
- [ ] **32. Into the Maw's Ranger cards.** Its 5 cards are in `data/by-pack/itm.json` but not in the game. *Check first:* whether more of the box has been
  published since, and whether there are pictures. Done when they can be picked in the deck editor.
- [x] (2026-12-24) **33. Online play with a friend.** Kris asked for it: invite by link, code or QR code. Works for up to three friends. Details: `docs/online.md`.
  Not checked: two real phones on different networks, and the public PeerJS service itself (tested between two browsers through a broker on this machine).
- [x] (2026-12-26) **Ask about the game.** Kris asked for it: an Ask button left of the table that sends a question and what's on the table to Google's
  Gemini, with his own free key. Details: `docs/ask.md`. Not checked: a real answer from Google (tested with a stand-in), a real iPhone keyboard.
