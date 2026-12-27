# The Ask window

Questions about the table, answered by Google's Gemini with the player's own free key. It only reads the game; an answer never changes it.

- `src/ui/snapshot.ts`: `snapshot(g, { me, seat })`, the table in words, made fresh for each question. Pure. A new prompt kind needs a case in `pending()`.
  **No spoilers**: no facedown names or text, no deck contents or order, no RNG, no friend's hand or choices online (`seat`). `cleaner()` takes those names
  out of log lines and prompts; a line about a deck, a hand or a facedown card (`HIDING`) loses them even if a copy is faceup elsewhere, so now and then
  it says "a hidden card" for one you know. Cards being scouted are sent (you are looking at them), sorted so their order isn't.
- `src/ui/gemini.ts`: the key, model lookup (newest flash first, then others), streaming, giving up when it goes quiet, error messages, and `RULES` (the instructions).
  Ported from arkham-deck-helper's `js/gemini.js`. Only the last `KEEP` questions go along, and only the newest one has the table.
- The key: `localStorage` `earthborne.geminiKey`, sent only in the `x-goog-api-key` header. The deck helper's key (`deckcheckup.geminiKey`, same github.io site)
  is offered as a button, never used by itself.
- `src/ui/AskGemini.tsx`: the window, a `Drawer` on the left. The conversation outlives closing it, not leaving the table. `AskSheet` fits it above the iPhone
  keyboard with `visualViewport`. Answers are shown as plain text.
- The button is under the reference cards (`.siderail`); on an upright phone an open prompt covers that spot, so the prompt has its own (`.tray-ask`).
- Tests: `src/ui/ask.test.ts`, with a stand-in for `fetch`. Never put a real key in the repo.
