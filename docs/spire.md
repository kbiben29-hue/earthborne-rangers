# Spire in Bloom

- `src/engine/spire.ts`: `SPIRE_BUILT`, card parts as steps (keys like `REWRITE`). `spireResponds()` in engine.ts, called by `fire()`, does Brookside's and Olyv's
  Responses (`offers()` only looks at Ranger cards). `clearsBy()`: Broken Sculpture clears by Ranger tokens as well as by 4 progress. Step `swapHand` = Busy
  Marketplace; conditions `addedTo` (the card the test last added progress to) and `roleReady`. Tests: `spire.test.ts`.
- Our readings: with an exhausted role you can't choose "exhaust your role", so the other half happens; Broken Sculpture cleared by progress reads no entry; Olyv
  gains XP without asking (Responses on cards in play must resolve); an exhausted human neither chats nor loses progress at Spire Crossing.
- Weather and standing rules: `Inst.pollen` = pollen on a flora (the weather's own is `tokens`; Pollen Clouds starts with 4), `addPollen()`, `gatherPollen()`
  (checked with the clears). Deadfall: `presence()` and step `stalk`. Crowd and Corvids: `keywords()`. `barred()`: no humans from the Backalley Shortcut.
  Silverfin Docks' boats: `travelWays()`. Filter `trait` matches a trait only (Floral Cloak's name isn't flora).
- Our readings: Deadfall must go to another area, so nothing happens if the only prey is where it already is; its +1 counts only for the Ranger taking the
  turn; "interact" with humans means tests, not cards played on them; flora already in play when Wild Growth arrives get no pollen.
- Parental Bond and the young (04020–04028): `young()` in `spire.ts` builds their shared text; filter `bonded` = has a faceup Parental Bond. The Bond's
  Responses: harm redirected in `addTokens()`, a cleared young in `spireResponds()`. "Hydraworm" as a filter word never matches Hydraworm Spawn.
- Our readings: the Bond's Responses must resolve and cover every young in play, whoever adds the harm; harm moved from another card, or set by hand, isn't
  redirected; the predator's mountain harm goes to a ready parent; a Bond that isn't attached does nothing. Entry 211 attaches it (below).
- Missions 04033 and 04034: effects in `SPIRE_BUILT`, acts `gather` / `gust` / `spill` in `missionStep()`, bubbles and returning supplies in `missionsOnClear()`,
  `arrivedWith()` = "Arrive at … with …" checked by the game. Pollen Collection's test belongs to the cards with pollen (`givesTest()`). Supplies on features = `marks.supply`.
- Our readings: Wild Growth and Pollen Clouds are cards with pollen too, so they have the Collect test; if Raemon is already exhausted no box falls off; with no
  feature, or no supplies left, he is only exhausted; a tie for the fewest supplies is the players' choice. Pollen on the mission isn't kept overnight.
- Mission 04032, Lost Letter / Letter from Bo: `marks.letter` on features (`missionsOnEnter()`), Search belongs to them (`givesTest()`), acts `morning` / `mail` / `whereNext`; the
  entries already read stay in the mission's `checked`. The seal is the gear's token (`startTokens()`), its Response is in `injure()`, Olyv is a goal (`GOALS`).
- Our readings: you choose which of the seven entries to read, and may read one again (it says "read before"); once the tracker says FOUND BO'S LETTER no more letters are
  added; the Response is for injuries of the Ranger who has the letter, and must resolve; without a seal there is no Peek; entry 1.214 is given once a day.
- Mission 04035, Tracking Destruction / Stop the Rampage: Deadfall is stopped at the top of `putPathInPlay()` (returns -1), acts `trail` / `rampage`, features set aside =
  the mission's `prey` (goal 1.218). Side B: her clears in `subjectClears()` and `clearsBy()`, her test in `givesTest()`, the additional effort in `testExtras()`.
- Our readings: with no feature in play she is only discarded; a second sighting moves the mission to the new feature; Deadfall put into play by hand (☰, Search for a card)
  does enter play; features set aside aren't kept overnight; the additional effort counts harm and progress together, rounded down; her effects resolve even if she is exhausted.
- Guide entries of these missions (step 17a): `ENTRIES.SiB` in `guide.ts` (`go` takes a `pack`; `holds` = tokens on a card; `stock` = more supplies; `turn` with `back`).
  Return Trip and Stop the Rampage are in `SAME_LINE`: the next day starts on side A. The letter, supplies and Deadfall are written down as completed by side A's name.
  Once her mission is completed Deadfall is out of the Valley set (`goneForGood()`).
- Our readings: Pollen Collection is offered only if you don't have it and haven't completed it; the Adaptive Glass Shard is one unlocked reward (a deck may take 2 copies, the 4 aren't counted).
- The festival's calendar and the places (step 17b): `do: 'forecast'` writes a weather under days (`g.tracker.weather` → `Campaign.dayWeather`, read by `dailyWeather()`);
  `withBox()` in campaign.ts = the box ticked on the campaign page; `guideOf()` = whose guide an entry above a day is in; `SPIRE_SIGNPOSTS` = entries that only send you on.
- Our readings: Wild Growth replaces a fixed weather (difficulty setting) too; joining after day 8, 216.1 goes above the next perfect day, today included if it hasn't begun;
  216.2 completes the festival missions still open, on whichever side; Festival Grounds put into play by 1.222 keeps its 2 tasks.
- The festival (step 17b2), mission 04031: goals `grounds` (every Ranger token on Festival Grounds) and 3 time; Attend belongs to Festival Grounds (`givesTest()`); `marks.mirth`,
  `merry()` = no progress on them; `festive()` = humans that read 213, villagers without a title-bar entry included; back to side A in `missionsOnRoad()`; in `SAME_LINE`.
  In `guide.ts`: `refresh` (straight to the refresh phase, dropping the rest of the test), `mirth`, `comeOff`, `reshuffle`, `enter` with `next`; conditions `clearing` and `rangers`.
- Our readings: the refresh phase 1.209 sends you to already adds the first time; if everyone gets there on arrival, the refresh phase under way is that one (not done twice);
  a human cleared by harm (or Ranger tokens) during Fun and Games reads nothing and leaves; Bo and Olyv share 213.12a only if both are in play.
- Buzzkill (step 17b3), mission 04030B: lost (1.211A) by `missionsOnRoad()`, `END_OF_DAY` or `missionGoals()` (no `marks.mirth` anywhere); `told` = already lost, or the hive cleared
  (`subjectClears()`). The bees: `traitsOf()`, `threshold()`, `startTokens()`. `festive()` says 213 or 215. In `guide.ts`: `sting`, `mirthOn`, `packUp`, and `evening` on `endDay`.
- Our readings: with no mirth at all when 1.211 is read, the bees arrive and the festival is lost at once; mirth on Buzzkill itself counts, and can be the one discarded at refresh;
  the mission's end and the Floral Cloak are for any amount of mirth (1.213); 215 also takes the place of the villagers' entry; a human cleared by Ranger tokens reads nothing.
- The people on the road (step 17c), 206–209 and 214: `restock` = supplies from features back on Raemon (condition `marked`), `resolve` = each Ranger may resolve a card's challenge effect,
  `wares` = step `gratitude` with `or` (a free gear, or fatigue soothed). Once `OLYV EARNED HER CLOAK` is written, `setAll()` has her in The Valley, not Lone Tree Station.
- Our readings: Raemon with more supplies (206.4) stays without his progress; 206.5 needs only The Hearty Brew in play, as printed; exactly 4 XP earns the cloak (209.4 lists 4 twice);
  the Lost Letter is offered only if you never had it; Letter from Bo counts as being on Lost Letter; Tracking Destruction counts whichever side is up.
- Etra (step 17c2), 204, and Rousing Speech: `treats` = step `tradeEnergy` with `or` for each Ranger; `swap` = one mission for another (`g.tracker.swapped`: `finishDay()` drops the old one
  from the campaign, neither completed nor failed); condition `crowd` = humans in the path discard. Rousing Speech is `04205A:play` in `SPIRE_BUILT`.
- Our readings: Return Trip isn't Supply Run, so Etra's other parts are read then; a mission swapped in starts with no checkmarks, and the path deck isn't assembled again that day;
  204.6 takes Festival Grounds only from the path deck or path discard, and does nothing more if it's in play with tasks; a Ranger without energy just soothes.
- Parental Bond's 211 and the Backalley Shortcut's 212 (step 17c3): `bond` (`FAMILIES` in `spire.ts` = parent and young per terrain; `by` on the guide prompt = who drew it) and
  `ride` on `alley` (`rides()`: thoroughfares always; with the threshold met, the paths of the new Spire, Spire Crossing, Brookside and Silverfin Docks too).
- Our readings: with several parents in play the players choose; if no copy can be found, the Bond is discarded and another card drawn, as on other terrains; the same Ranger gets
  parent, young or new card; from the alley, river paths still need a card that allows them (the Docks' boats need the Rangers to be there).
- One Spire (step 17d), in `data.ts`: `onMap()` = locations of a campaign with these boxes, `placeFor()` = its one Spire for either card, `homeOf()` = 04004 read as 01385.
  Missions' subjects, entries and the tracker keep saying `SPIRE` (01385); compare a location with `homeOf()`. `newDay()`, `goTo()`, `finishDay()` and `withBox()` use `placeFor()`.
- Our readings: a day begun at the old Spire is finished there, and the next starts at the new one; from the places around it, Spire is reached only through the Crossing, the Docks or
  Brookside; prompts saved with both Spires in them keep their list (`job.picks['…:map']`).
- Reward cards (step 17e), 04201–04205 in `SPIRE_BUILT`: the shard's injury is offered in `offerPrevention()`, its Response starts in `addTokens()`, step `shatter` discards the challenge
  cards; exploding = `leaveDeck` + `g.tracker.lost` (`finishDay()` takes it off the rewards). Floral Cloak's dodge is in `testExtras()`. Filter `helped` = has Helping Hand attached.
- Our readings: the reward is one checkmark, so after exploding no more copies can be put in, but a second copy already in a deck stays; the last card set aside takes its place in the
  deck; the shard is a weapon, so not for friendly cards; Growth Serum may choose a flora without harm; the cloak works while exhausted and never dodges friendly cards (they don't fatigue).
