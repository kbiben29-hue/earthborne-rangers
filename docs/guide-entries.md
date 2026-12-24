# Campaign guide entries

Moved from CLAUDE.md (index there).

- `src/engine/entries.ts` — which campaign guide entry to read: `entryFor()` (a mission's "use [guide] n instead of the normal entries",
  table `REPLACE`; used on entering play, arrival and clears whose entry is the card's own) and `arrivalEntry()` (a mission's "Arrive at X:
  [guide] n", on travel). A card's own entry is its `[guide] n` line, added by `build-game-data.mjs` from `guide_entry`.
- `src/engine/guide.ts` — what guide entries do: `ENTRIES[pack][entry]` = a list of `Do` (gain, event, reward, above, find, leaveOut, discard, soothe, scout,
  weather, if, choose, complete, bubble, answer, go = read another entry next, afterDraw = once the new round's path cards are drawn (`g.afterDraw`),
  shuffleIn, enter, putBack, endDay with `camp` = the day ends somewhere else, `g.ended.at`). "Done reading" → `readGuide()` / `guideStep()` in engine.ts, before whatever waits behind it in the queue (`queueBack`); on the
  campaign page → `readAtCamp()` in campaign.ts (entry 1 only; if skipped, `dayOpens()` starts day 1 with it). `guideSays()` words the prompt. An entry not in the
  table is still followed by hand. Entries left unread as the day ends are carried out if they ask nothing (`asksNothing`); choices there aren't built yet.
  At the day's end `carryOut()` in `endDay()` does them, the "End of the Day" entries (1.22, 1.28, 1.31) and those they `go` to included.
  `endDay` with `camp: 'here'` = a night's rest before a mission just given (it isn't failed that evening); `afterArrival` = after arrival setup, before
  the path cards; `bring` = into play by a Ranger the players choose, its entry unread; `travel` = straight there (as the day ends: tomorrow starts there);
  `{ tomorrow }` = an entry above the next day (`g.tomorrow`). Aell and Kasende, once written down as lost, stay out of their sets (`setAll()`).
  The Valley's Secrets: `SECRETS` / `secretsWritten()` in missions.ts read the thirteen notes, written by the game or by hand; the thirteenth opens 1.33.
  `turn` = a mission's other side, once (it cancels the `flip` still waiting in the job that sent you there); `afterwards` = a job after what that brings;
  `forGood` = out of its set: `goneForGood()` reads finished Lures (and Aell, Kasende) off the tracker, so nothing extra is saved; `helped` = Helping Hand back;
  `noSetup` = no arrival setup, and `g.noDraw`; `night` = the push-your-luck night of 24.1, one step per turn, its state in the next step; `askCard()` asks with cards.
  A location's "If X is in play, go to …" = `visit()`: that entry first, then the rest of the location's own.
  People and features (39–69): `signpost()` = which part to read as they enter play, clear by progress / Ranger tokens, or by harm (`{ cleared }` reads `Inst.clearing`);
  `partOf()`, run at the end of `apply()`, opens that part at once. `offer()` / `keepOn()` / `thanks()` = Helping Hand taken, kept, done (`keep` takes the progress off, so the
  person stays; otherwise `clearDone()` discards them, so don't add a `discard` for the one being cleared). `worry()` = an elder's mission; `ride` = travel at once
  (`rides()`: lake, river, Swift); `PARTNERS` = Dancer's Round rewards (`danced`); `trade`, `mount`, `beside`, `strip`.
  Entries a mission has you read instead (91–93): `crowd()`, by whose card sent you there (`of` on the guide prompt). `home` = back to its set once cleared (`aside`, so
  `missionsOnClear` still runs; `putBack` takes it away before that). `dry` = an event crossed off (`g.tracker.erase`, done by `finishDay`). `settle` = completed even if never
  gained. `newPath` = today's path deck again. `steps` = plain dsl steps. `DRAWS` = challenge cards drawn as the entry comes up (`drawn`: 34.1, 80.4). `setAll()` moves Tala to Tumbledown.
  In: all 383 core entries (a test in `guide.test.ts` lists them). An entry with nothing to do is `[]`. `NAMED_BUBBLES` (engine.ts) = missions whose bubbles belong to locations; Deeper Motives' tokens are `Inst.marks`.
  Core entries that the Legacy guide rewrites go in `LOA_OWN` (`LOA_PEOPLE` = with all their parts); those are still by hand in the Legacy campaign. An "above" entry already waiting on a coming day isn't written twice (our reading).
