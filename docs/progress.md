# Background: what is done, by hand, and planned per box

Moved from CLAUDE.md (index there).

1. Core box Ranger cards, rewards, path cards and locations: all done (`rangercards.ts`, tests in `rangercards.test.ts` / `pathcards.test.ts`).
   Core weather and missions: done (`missions.ts`, tests in `missions.test.ts`). Still up to the player: what a guide entry itself tells you to do, unless its prompt says the game does it.
   Stewards of the Valley Ranger cards: done (`docs/stewards.md`).
2. Done: tracker weather per day (`WEATHER_SCHEDULE`, `weatherMode` difficulty), entries above days
   (`entriesForDay`, `dayEntries`), days 31–45. Rules audit vs the rulebook: `src/engine/rules.test.ts`.
3. Done: title-bar entries for every box, replaced by missions where they say so (`src/engine/entries.ts`). Still by hand: Collapse!'s
   UNEXPLORED location and rescue deck and Spirit Council's Estian Ranger cards
   (Journey, Lure and Search arrivals: `missionsOnArrive`).
4. Online play with a friend: done (`docs/online.md`).
5. Expansion order agreed with Kris: SoV (done, see above) → Spire in Bloom + Shadow of the Storm (in: campaign
   `expansions`, `g.packs`, `setAll()` merges sets across packs, `buildPathDeck` reads the location's `pda`
   (path deck assembly from earthborne.build data: extra cards, side decks `g.decks` — Spire, Otherworld,
   detritus — "Use the X terrain", "no Valley cards"), links both ways, Thoroughfare / Nimbus terrains;
   Spire in Bloom done except its reward cards; Shadow of the Storm's one-off effects, effigies, missions and entries still by hand: `TODO.md` part 4) →
   Moments on the Path / Valley (done: `parseMoment()` in text.ts, `MOMENT_TEXT` rewrites in scripts.ts,
   moments shuffled in after Arrival Setup by `addMoments()`, group tests via `commit.others`; still by hand:
   `TODO.md` part 5; Moments in the Valley only come up at places of a box in play, `momentSet()`) → Legacy of the Ancestors
   (in: see `docs/legacy.md`; missions done except the one below. The heart chapter: done, `heart.ts`. Still by hand (`TODO.md` part 6): its guide entries, Kobo's Swap Meet (03360B, swappables deck), together with the
   path cards with a step by hand: Burdened Archelon, Slithering Vines ⚜, Spindlescuttler Warren, Sparking Circuits ⚜, Sap Applicator. The printed
   tracker's own entries and its weather after day 30 aren't known). Card text for all of them now comes from the
   earthborne.build data (below); what's left is the rules each box adds (locations on the map, path
   sets, missions, weather, Otherworld deck, effigies, Arcology…). Into the Maw: only its 5 Ranger cards exist.
