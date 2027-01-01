# Finished steps of TODO.md

Moved here word for word (2026-12-30) so that TODO.md stays short. Only open this to look up "our readings" of an old step, or what was left as is.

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
- [x] (2026-12-29) **17d. Spire in Bloom: one Spire, not two.** With the box, 04004 takes the place of 01385 on the map; missions, entries and old saves follow.
  Tests in `spire.test.ts`, readings in `docs/spire.md`.
- [x] (2026-12-30) **17e. Spire in Bloom: its reward cards.** Adaptive Glass Shard (cracks, taking an injury's place, exploding), True Friendship with Helping
  Hand, Floral Cloak's dodge and Growth Serum. Tests in `spire.test.ts`, readings in `docs/spire.md`.

## Part 7: extras

- [x] (2026-12-24) **33. Online play with a friend.** Kris asked for it: invite by link, code or QR code. Works for up to three friends. Details: `docs/online.md`.
  Not checked: two real phones on different networks, and the public PeerJS service itself (tested between two browsers through a broker on this machine).
- [x] (2026-12-26) **Ask about the game.** Kris asked for it: an Ask button left of the table that sends a question and what's on the table to Google's
  Gemini, with his own free key. Details: `docs/ask.md`. Not checked: a real answer from Google (tested with a stand-in), a real iPhone keyboard.
- [x] (2026-12-30) **31. Move and back up campaigns.** Home saves one campaign or all of them to a file and loads them from one, with the Rangers' decks and the
  day in progress; a campaign already here is only replaced after asking. Details: `docs/campaign.md`. Tested between two Chrome browsers; not checked: the
  share sheet and the file picker on a real iPhone and iPad.
- [x] (2026-12-30) **17f. The bot plays every box.** `BOXES` in `campaign.test.ts`: seven mixes of boxes, the Legacy story begun above and below ground, with reward
  cards in each deck; the bot also uses "Exhaust:" abilities. Core and Spire in Bloom stop 0 times, also in 60 campaigns each. The count of `manual` steps
  in `spirits.test.ts` is gone. Moments in the Valley are played with both Valley boxes, as they only come up at those boxes' places. Details: `docs/campaign.md`.
- [x] (2026-12-30) **17g. The test screen's checkboxes as cards.** Your role's dodge, gear, moments from hand and all of `testExtras()` are cards to tap, in one row under
  the hand (`faced()` finds the card). The bot fails if an extra has no card. `onThat` for Bursting with Life and one entry of `spire.ts`. Left as is: gear that uses
  any number of buffers keeps its − / + buttons, as it asks for a number.

## Part 4: Shadow of the Storm

- [x] (2026-12-30) **18a1. Places and features of the snow and mist.** Sentinel Peak, Arbor Mists, The Undergrove, Nimbus Facility, Haze Lilacs, Icy Path, Cloud Generator,
  Storm Regulator and Snow-Capped Summit play themselves; also Deep Fog's crest and the Observation Deck's "once per day". The bot stops 279 times instead of
  321 (185 instead of 187 with all Valley boxes). Not done: Icy Path's keyword "Dangerous". Details: `docs/storm.md`.
- [x] (2026-12-30) **18a2. The Otherwoods and the treehouse.** The Otherwoods, Transdimensional Rift, Shimmering Eaves and Remi's Treehouse (04076, 04092, 04094, 04101)
  play themselves. Entries 236.4 and 245.1 are still read by hand (steps 21a and on). The bot's counts didn't move (279 and 185): it never stopped at these cards.
  Not done: "Dangerous" on Icy Path (noted in TODO.md). Our readings: `docs/storm.md`.
- [x] (2026-12-31) **18b. Effigies.** Terra Lodge, Glade of Effigies and Oz Terra's test (04075, 04091, 04090), entries 235 and 235.1. An effigy is a notable event on the
  campaign tracker ("Effigy: Umbra") and is back at the Lodge on every visit. Details: `docs/storm.md`.
- [x] (2026-12-31) **19a. Beings.** Prismatic Elk, Snowtrodding Hare, Viv Terra, Nimbus Spirit (04097 and the reward 04113) and Remi Byrd play themselves. The bot stops
  116 times instead of 279 (79 instead of 185 with all Valley boxes). Entries 233, 241, 242 and 243 are still read by hand (step 21). Details: `docs/storm.md`.
- [x] (2026-12-31) **19b. Its Ranger gear.** Climbing Harness and Extraspatial Veil (04111, 04115) play themselves. Of the other two rewards, Memlev Snowshoes (04112)
  already did; Aspect of the Elk (04114) lost its 2 progress, now fixed. The bot stops 80 times instead of 116 (53 instead of 79 with all Valley boxes), only for
  entries. Details: `docs/storm.md`.
- [x] (2026-12-31) **20a1. Mission: Storm Brewing** (04104; step 20a was split in three). Its places have Pristine Snow while you are there, more of them as the days pass,
  and the day's own weather comes back when you leave; entry 246.2 is offered after ten days (still read by hand, step 21b). Our reading of "localized weather": `docs/storm.md`.
- [x] (2026-12-31) **20a2. Mission: To the Summit / On the Line** (04105). Snow-Capped Summit in play offers entry 1.227; at Sentinel Peak the Spiderline Stanchion has Climb, Spot,
  Visualize and Fire, each once the one above it is passed, and Fire offers entry 1.228A. Both entries are still read by hand, so the mission is flipped by hand too (step 21b).
  The bot's counts didn't move (80 and 53). Our readings: `docs/storm.md`.
- [x] (2026-12-31) **20a3. Mission: Beyond the Mist** (04106). At The Undergrove, Arbor Mists or Nimbus Facility a cleared Deep Fog draws a challenge card and does what its icon says;
  2 Deep Fogs in the path discard there offer entry 1.229, still read by hand (step 21b). Our readings: `docs/storm.md`.
- [x] (2026-12-31) **20b1. Mission: Ghost of a Chance / Silence the Storm** (04107). Nimbus Spirit can't be cleared and gains Expand at his threshold, with the weather's tokens as effort;
  storm features leaving play charge the Storm Regulator; both sides' icons play themselves. Entries 1.230, 1.231A and 1.231B are offered, still read by hand (step 21b).
- [x] (2026-12-31) **20b2. Mission: The Other Side / Crossing Over** (04108). The Tenebrae gains Deploy while it's the only path card in its area, moves to the fullest area or the Rift's, and
  stays with you on side B; each refresh there shows 3 of the Rift's challenge cards. Entries 1.236 and 1.237 are offered, still read by hand (step 21b).
- [x] (2027-01-01) **20b3a. Mission: True Colors** (04109, side A). The sun lays the top card of your deck facedown within reach as a shimmer; Follow sets it aside, the crest has you draw each
  one or suffer 1 fatigue. Entry 1.232 is offered, still read by hand (step 21b). The bot's counts didn't move (80 and 53). Battle of Wills is step 20b3b. Details: `docs/storm.md`.
