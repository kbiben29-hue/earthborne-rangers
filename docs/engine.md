# Engine: reading card text, effects, triggers, the day

Moved from CLAUDE.md (index there).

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
- dsl.ts `overreach()`: a card phrase that swallowed the rest of the sentence is refused, so the text is split differently or shown to do by hand;
  never let a garbage filter through (it silently does nothing).
- `src/engine/triggers.ts` — Ranger-card abilities that happen at a moment: `readTiming("After you succeed at a
  Traverse test")` → `On`; the engine `fire()`s events (success, fatigue, clear, exhaustRole, travel, arrive,
  rest, play, enters, conduit) and offers matching gear / attachment / role / Response-moment abilities;
  "When you would suffer …" prevention via `offerPrevention`. Test-time extras (spirits, Deployed gear,
  "When a Ranger performs a test" moments) are in `testExtras()` and show as cards to tap on the commit panel (`faced()` finds the card from the extra's key: start a new key as the others do, or set `face`).
- `src/engine/engine.ts` — the rules (one day): `newDay()`, pure `apply(state, intent)` / `tryApply()`.
  Prompts live in `g.queue` (mulligan, test, choose, ask, aspect, manual, guide, scout, equip, travel,
  dayOver); effects run as jobs in `g.jobs` (`runJobs`), stopping only for a prompt. `testOptions()` lists
  what can be added to a test (role/response dodges, greaves, gear boosts, Memlev poles, responses,
  Versatile); `iconsFor()` handles Vigilant-style attributes.
- "A trail" (Filter words `trail`) also finds the location when it has the trait, as most do (`matches()`); no other word but `location` finds a location.
