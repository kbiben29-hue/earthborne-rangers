# Card data and community decks

Moved from CLAUDE.md (index there).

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
- Community decks: `scripts/update-decks.mjs` → `data/community-decks.json` (published RangersDB decks: name, author, cards, likes; no write-ups; Mondays, in the
  "Update Earthborne cards" workflow). RangersDB's API refuses other sites' pages (CORS), so the game reads this file from raw.githubusercontent, or the copy
  built in. `src/campaign/decks.ts`: `readList()` (card list or a copied deck page), `checkDeck()`, `suggest()` (1 Ranger: decks their authors played solo,
  `for: 's'`; 2–4: `TEAMS` published as a set, then pairings by `fit()`). `src/ui/Decks.tsx` = the page (from Home and New campaign).
  `STEWARDS_BY_HAND` (rangercards.ts) warns about cards still by hand: take a card off it when it's done.
