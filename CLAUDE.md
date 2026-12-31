# CLAUDE.md

Earthborne Rangers here is an unofficial browser table for **Earthborne Rangers** (Earthborne Games): the
Lure of the Valley campaign for 1–4 Rangers, on one device or online with friends. Sibling of Argaia (kbiben29-hue/Argaia),
Afterlife and Holodeck; same tooling (Vite + React + TypeScript, Pages + Tauri release workflow).

## Commands

```bash
npm run dev     # Vite app on :5173
npm test        # tsx --test src/**/*.test.ts (node:test)
npm run build   # vite build (base './')
npm run data    # scripts/build-game-data.mjs → src/data/game.json
```

## Layout

Code: `src/engine/` (rules, no DOM), `src/campaign/` (tracker, builder, decks), `src/net/` (online play), `src/ui/` (screens), `src/data/` (built card data),
`scripts/` (fetch and build data), `data/` (sources). Details are in `docs/`: read only the file for the part you are changing.

- `docs/data.md`: changing card data, the data scripts, or community decks (`decks.ts`, `Decks.tsx`).
- `docs/engine.md`: changing `engine.ts`, `text.ts`, `dsl.ts`, `scripts.ts`, `rangercards.ts` or `triggers.ts`; making a by-hand card work.
- `docs/core-cards.md`: core path cards, `CORE_BUILT`, `g.reveal`, anything that can be facedown (use `textOf(g, uid)`, not `card(i.id).text`).
- `docs/stewards.md`: Stewards of the Valley cards, spirits, spiritspeaking, aspirations.
- `docs/legacy.md`: Legacy of the Ancestors: arcology, rewards, missions, the heart chapter (`arcology.ts`, `legacyrewards.ts`, `loamissions.ts`, `heart.ts`).
- `docs/spire.md`: Spire in Bloom cards (`spire.ts`).
- `docs/storm.md`: Shadow of the Storm cards (`storm.ts`).
- `docs/guide-entries.md`: what guide entries do, for any box (`entries.ts`, `guide.ts`).
- `docs/missions.md`: core missions and weather (`missions.ts`).
- `docs/campaign.md`: campaign tracker, day setup, endings, the bot that plays whole campaigns (`campaign.ts`).
- `docs/online.md`: playing with a friend: invites, QR, who may do what, reconnecting (`src/net/`, `Online.tsx`).
- `docs/ui.md`: anything on screen: table, prompts, card choices, phone layout, guide window, lesson, coach.
- `docs/ask.md`: the Ask window: questions to Google's Gemini about the table, what is sent, no spoilers (`AskGemini.tsx`, `gemini.ts`, `snapshot.ts` in `src/ui/`).
- `docs/progress.md`: background per box: what is done, still by hand, and the agreed expansion order.

New details about one campaign, set or feature go in `docs/`, with at most one index line here.

## Hard rules

- **Safe areas**: nothing to tap or read under the iPhone notch, status bar or home bar. In CSS use `--sat --sar --sab --sal` (last block of
  `styles.css`), never `env()` directly; pop-ups placed by script stay inside `safeBox()` (`src/ui/safe.ts`).
- **Mac and Windows apps are paused** (Kris, Dec 2026): pushes only publish the site. Don't run the app build until Kris asks.
- **Engine determinism**: no `Math.random`, `Date.now` or `new Date` in `src/engine/**`; use `g.rng`.
- **The engine is DOM-free**: no imports from `src/ui`.
- **Rules source**: the Earthborne Rangers rulebook. Card text overrides rules.
- No campaign guide text in the repo: the game only says which entry to read.
- Every rules change gets a test in `src/engine/*.test.ts`; run `npm test` before committing.

## Next steps

The to-do list is `TODO.md`: one step per chat, first unticked step first, moved to `docs/todo-done.md` in the same commit. Background notes: `docs/progress.md`.
When Kris says "next Earthborne tutorial", the list is `TUTORIAL-TODO.md` instead, worked the same way.

Notes trimmed: 2026-12-24
