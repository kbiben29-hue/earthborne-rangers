# Earthborne Rangers: to do

**Goal:** the whole *Lure of the Valley* campaign, then every expansion, playing itself on iPhone and iPad. Kris lays his own cards and makes the
choices; the game does the rest.

**Kris:** start a new chat and say **"Do the next step in TODO.md for Earthborne Rangers"**. One step per chat.

**Claude:** do only the first unticked step (or the one Kris names), then stop.

1. Read the step and CLAUDE.md, then only the `docs/` file its index names for this part. Don't read `game.json`, `cards.json` or all of `engine.ts`: search them.
2. Never play Kris's cards for him: he drags them from his hand. Show choices as cards, not text buttons.
3. No campaign guide text in the repo. Store only what an entry does (mission gained, reward, event written, card found).
4. If the step changes the screen, look at it before and after at 932×430 and 430×932, with iPhone safe areas on (Chrome's
   `Emulation.setSafeAreaInsetsOverride`: 59 at the notch, 34 or 21 at the bottom). New pop-ups are made with `popup.tsx` (Minimize, swipe back).
5. Campaigns already saved must still load (`migrate()` in `engine.ts`). Rules changes get a test. Run `npm install` first in a fresh copy, then
   `npm run typecheck`, `npm test`, `npm run build`.
6. In the same commit: move the finished step to `docs/todo-done.md` as `[x]` with the date, and put new details in the right `docs/` file (CLAUDE.md
   stays short) and update README.md if it changed. If part of the step is left over, keep it here and write what is left under it.
7. Push to main (it publishes), then give Kris the play link and the name of the next step. Don't build the Mac or Windows apps.

**Where it stands (checked 2026-12-30):** all 514 tests pass, and so do the type check and build. Finished steps are in `docs/todo-done.md`: iPhone fit (1–3), the core
guide (4–10), Stewards of the Valley (11–13), Spire in Bloom (14–17d), online play and Ask. To see what is left, the bot of `campaign.test.ts` played 8
campaigns of 35 days with each box, counting each time the game stopped for something done by hand or an entry it doesn't know:

| Boxes | Stops in 280 days | What stops it most |
|---|---|---|
| Core, or core + Spire in Bloom | 0 | (the bot never owned Spire's rewards: step 17e) |
| Core + Shadow of the Storm | 195 | entries 243 and 242, Prismatic Elk, Sentinel Peak |
| Core + Moments on the Path | 147 | Campfire Remains, Distant Howls, Lightning Strike! |
| Legacy campaign, above ground | 576 | the core entries its guide rewrites |
| Legacy campaign, begun below ground (+ Moments) | 2220 | its own entries (120, 100, 1.101…) |

The bot can't tell Kris everything: a card it never drew isn't counted. No Legacy campaign reached the end of its story.

## Do first

- [ ] **31. Move and back up campaigns.** (Moved to the front: campaigns now last weeks, and losing one would hurt.) Campaigns live only in one browser
  (`localStorage`, `campaign.ts`), so iPhone and iPad can't share one and clearing Safari loses it. Add save to a file and load from a file on Home, and take
  the Rangers' decks along. A file from an older version must load too; loading never overwrites a campaign without asking. Done when a campaign in the
  middle of a day moves between two browsers.
- [ ] **17e. Spire in Bloom: its reward cards.** Missed when the box was finished: Adaptive Glass Shard (04201: cracks, taking an injury's place, exploding
  and leaving the campaign's rewards) and Floral Cloak's dodge (04203) are by hand. Growth Serum (04204) is misread: "either exhaust it" ended up in the
  filter for which flora to choose. *Check first:* True Friendship (04202) with Helping Hand. Tests in `spire.test.ts`.
- [ ] **17f. The bot plays every box.** Let the bot of `campaign.test.ts` play with the expansions and the Legacy story (some campaigns begun below ground), and
  give its Rangers a few of each box's reward cards. Its test keeps the number of stops per box, which may only go down, and prints the list when asked
  (`TALES=8`). Core + Spire in Bloom must stay at 0. Later steps use it for "done". The count of `manual` steps in `spirits.test.ts` can go then: it counts
  many that the engine already does elsewhere.

## Part 4: Shadow of the Storm

New effects go in their own file (`storm.ts`), as `spire.ts` does for Spire in Bloom, with `storm.test.ts` and `docs/storm.md`. Spire in Bloom's 111 entries took
seven chats, so this box's 94 are split up.

- [ ] **18a. Places and features.** The Otherwoods, Sentinel Peak, The Undergrove, Nimbus Facility, Haze Lilacs, Icy Path, Cloud Generator, Transdimensional
  Rift, Shimmering Eaves, Storm Regulator, Snow-Capped Summit, Remi's Treehouse (04076–04101). Done when none is by hand.
- [ ] **18b. Effigies.** Terra Lodge (its path deck and its "once per day"), Glade of Effigies, and Oz Terra's test. The effigies you have must be kept on the
  campaign tracker: today Kris has to remember and attach them himself. Done when they come back by themselves on the next visit.
- [ ] **19. Beings, and its Ranger cards.** Prismatic Elk (the one that stops the game most), Snowtrodding Hare, Viv Terra, Nimbus Spirit (04097 and the reward
  04113), Remi Byrd, Climbing Harness, Extraspatial Veil (04115: cancelling a weather effect). *Check first:* the other two rewards, 04112 and 04114. Done as in step 18a.
- [ ] **20a. Missions: Storm Brewing, To the Summit / On the Line, Beyond the Mist** (04104–04106). Done as in step 18a.
- [ ] **20b. Missions: Ghost of a Chance / Silence the Storm, The Other Side / Crossing Over, True Colors / Battle of Wills** (04107–04109). Done as in step 18a.
- [ ] **21a. Guide entries: people and places.** 226–235 and 242–245 with their parts (243, Remi Byrd, and 242, the Elk, come up most). Done when each is in the
  table with a test and none asks Kris to add anything.
- [ ] **21b. Guide entries: the missions, the storm and the Otherworld.** 1.226–1.238, 236–241 and 246 with their parts (246.1 is printed above day 24). Done when a test
  lists every entry of the box and the bot's number for it is 0. Then tell Kris that tutorial step 13 can have its Shadow of the Storm chapter.

## Part 5: Moments on the Path, then Moments in the Valley

Reword them in `MOMENT_TEXT` (`scripts.ts`) where that's enough; tests in `moments.test.ts`.

- [ ] **22. Moments on the Path, above ground.** Campfire Remains (03413, moved here from step 23: it stops the game most), Lightning Strike!, Distant Howls,
  A Redolent Breeze, A Perfect Camping Spot (swapping rewards in the middle of a day). Also scouting a moment. Done when the bot's number for this box is 0.
- [ ] **23a. Moments on the Path, in the arcology, first half.** Aid of the Ancestors, Visions of the Past, Echoes of the Invasion, Electrical Disruption,
  A Sudden Darkness, The Passage Narrows, The Arcology Stirs (03397–03403), and Awakened Apparatus (03414), which two of them bring. Done when none is by hand.
- [ ] **23b. Moments on the Path, in the arcology, second half.** A Sudden Crash, Cave-In!, Legacy of the Ancestors, Glowing Gnat Cloud, Fresh Footprints,
  Thick Air (03406–03412). Done as in step 23a.
- [ ] **24. Moments in the Valley: the ones that can come up.** Market Sale, Whispers from Afar, Avalanche!, On Thin Ice, and The Stranger (04074), which two of
  the others bring. Only the moments of Spire in Bloom and Shadow of the Storm places are ever shuffled in (`momentSet()`), so the rest wait (step 25). Done as in step 23a.

## Part 6: Legacy of the Ancestors

Its guide has 395 entries, more than the core box (383, six chats), and only the Heart's and entry 1 are done. The old steps 28–30 were far too big for one chat each.

- [ ] **26. Kobo's Swap Meet.** The last Legacy mission by hand (03360, its other side is Limited Time Offer): the swappables deck, cards on offer
  shown as cards, and swapping from your hand. `loamissions.ts`. Done when it plays through in a test.
- [ ] **27. The last path cards.** Burdened Archelon, Slithering Vines, Spindlescuttler Warren, Sparking Circuits, Sap Applicator. Also stop asking
  Kris "is this true right now?" for Coruscating Phantom, Veiled Axolotak, Ravenous Selenoch, Slithering Vines and Elevated Passage. *Check first:* Search
  Below's two Clear lines (03361B); the harm one is in `legacySubjectClears()`. Done when none is by hand.
- [ ] **28a. Its own versions of core entries: places.** 2, 5, 14–16, 19, 23–25 and people 42–52 (listed in `LOA_OWN` and `LOA_PEOPLE`, `guide.ts`). 2, 5, 14–16, 19
  and 23 were in no step before. Often close to the core version: reuse it where it is. Done as in step 21a.
- [ ] **28b. Its own versions of core entries: people.** 56–61, 71, 78, 79, 81, 83, 85, 86, 88 and 89 with their parts. Done as in step 21a.
- [ ] **28c. Mission entries, first half.** 1.101–1.116. Done as in step 21a.
- [ ] **28d. Mission entries, second half.** 1.118–1.140 (the Heart's, 1.117 and 1.120–1.129, are done). Done as in step 21a.
- [ ] **29a. Entries 100–113** with their parts (106.1 and 107 are done). Done as in step 21a.
- [ ] **29b. Entries 114–127** with their parts. Done as in step 21a.
- [ ] **29c. Entries 128–143** with their parts. Done as in step 21a.
- [ ] **30a. Entries 144–163** with their parts. Done as in step 21a.
- [ ] **30b. Entries 196–199, and the Legacy campaign to its ending.** A bot plays it to the end of the story. *Check first:* the printed tracker's weather after
  day 30 and its own entries, which aren't known. Done when that test passes and a test lists every entry of the box.

## Waiting: nothing to do yet

- [ ] **32. Into the Maw.** Only its 5 Ranger cards are in our sources (`data/by-pack/itm.json`), without pictures. Checked 2026-12-30: RangersDB, the DragnCards
  plugin and earthborne.build's guide have nothing more. When its cards and guide are there, plan it like Shadow of the Storm. If Kris wants the 5 Ranger cards
  sooner, they can go in the deck editor as text without pictures.
- [ ] **25. Moments in the Valley for boxes we don't have.** Into the Maw's 04058–04065 and Sky and Smoke's 04066–04073; 13 of the 16 have steps by hand. They can't come up
  until those boxes are in the game, so skip this step until then.

## For Kris to try

Claude can't check these from here. Say what went wrong, if anything, and it becomes a step.

- Play with a friend on two real phones, each on its own network (one on mobile data).
- Ask a question in the Ask window with your own key, and see that the iPhone keyboard doesn't cover it.
