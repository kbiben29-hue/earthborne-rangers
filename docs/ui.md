# Screens, prompts, phone layout, tutorial

Moved from CLAUDE.md (index there).

- `src/ui/` — `Board.tsx` (Holodeck-style table: felt, Ranger mats with piles, fanned hand with green glow on playable cards, click or drag to play, tap a card for its action bubble, right-click / "Look closer" to inspect; prompts float in `.tray`), `motion.ts` (cards fly between piles and zones, keyed by `data-uid` / `data-anchor`), `Screens.tsx` (home, new
  campaign, campaign tracker, deck editor), `Card.tsx`, `styles.css`.
- `src/ui/Choices.tsx` — prompts whose buttons are the cards: `Ask` (an option shows its own `cards` / `faces`, else the card its label names, else the card
  asking; `PLAIN` answers like Yes / No / a number / Take it stay words; an `either` step with `onThat` shows the card just chosen; in a test, everything you can add is a card: role, gear, moments, `extras`), `PickHand`, `Travel` (tap the place, then travel or camp). Choosing cards in play is done on
  the table: `choosing` / `chosen` in Board.tsx, confirmed in the `.aimbar`; an option with no place on the table shows there as a card (`unseen`).
- `src/ui/look.ts` — `useLongPress()`: hold any card to read it (elements with `data-uid`, `data-look` = card id,
  `data-look-img`; the hand fan opts out with `data-look-skip`) and shows just the card (`.peek` overlay, tap to close; right-click /
  "Look closer" still open the full viewer with actions). Board uses it on the table; `LookLayer` in App.tsx on
  every other screen. The table's `--cw` is fitted on `.felt` each render so every card stays on screen; the
  common tests / round structure cards sit in the `.siderail` on the left.
  **Phone on its side** (`isSideways()` in safe.ts = the last block of `styles.css`; change both together): surroundings left, mats right,
  test buttons beside the hand, prompts down the right side with their main button stuck in view.
- `src/ui/popup.tsx` — **every pop-up can be minimized**, and new ones must be made with it (`popup.test.ts` checks): `Drawer` for anything over the whole screen,
  `useMinimize()` + `MinButton` + `Pill` for the rest (prompt tray `tucked`, `.aimbar`, lesson card), `useQuestion()` instead of `confirm()` / `prompt()`.
  Minimized = hidden but still mounted, with a pill in `.pop-dock` above the hand; nothing is answered, and the game still waits for the prompt.
  It opens again when `show` / `on` changes, so state that opens a window holds a new object (or count) each time. A card's window closes if that card
  leaves while it is minimized. Not minimized: the small bubble on a tapped card, the last test result and toasts (a tap elsewhere or a few seconds clears them).
- `src/ui/swipe.ts` — **swipe back closes the top `Drawer`** (one without `close` is minimized): a drag to the right anywhere on it, or the phone's own edge swipe /
  Android back, caught with one extra history entry. Not from a text box, a row scrolled sideways, or while zoomed in.
- `src/ui/guide.tsx` — campaign guide window: fetches earthborne.build's index + campaign-guides.html from
  raw.githubusercontent at runtime (never stored here) and shows the one entry (`.rules-page`).
- `src/ui/chapters.ts` — the tutorial's chapters: `CHAPTERS` in playing order (`key` never changes, `title`, `about`, `seed`, `setup`, `steps`), and what they
  share: `lessonAt()`, `placeKey` / `placeFrom`, what is done (`markDone`, `learned()`, saved in `earthborne.chapters` with the Ranger's name). A new chapter
  is its own file with a setup and steps, plus an entry here; Home, the ticks, "Next: …" and the general tests pick it up. The practice day is a campaign with
  `tutorial: true` and `chapter`; only one exists at a time. A chapter is done when its last step shows; that step must be a `next` one, and offers the
  next chapter, Keep playing (the coach takes over) and Home (`ends` in `spotlight.tsx`). Home continues a chapter part way, else offers the first not done.
- `src/ui/lesson.ts` — chapter 1, "Your first round", for complete beginners: `tutorialSetup()` stacks hand, path deck and
  challenge deck (UI side, at day start) so the day always goes the same way; `LESSON` steps each point at one
  thing (CSS selector → gold spotlight, card placed beside it), explain it and wait (`done`) or show Next;
  `skip` drops steps whose moment passed, `back` goes back to the start of a test the player called off, `keepResult` keeps the
  test result on screen. `lessonAt()` works out the step; the place is saved by step `key` (never change `NUMBERED`,
  the old numbered places). `lesson.test.ts` plays the stacked day through the engine: a new step needs its move in `follow()`, and its
  numbers in "what each step says is true". While a step points at the table, the open prompt is folded away. The 🎓 top-bar button turns the tutorial (lesson + coach) on/off.
- `src/ui/lesson2.ts` — chapter 2, "Avoid and Remember": `avoidRememberSetup()` also plays the hand and the arrival, so it starts on the first turn with a Prowling
  Wolhund and a Sitka Doe within reach (`setup` returns the new game: use what it returns). Avoid the wolhund, Traverse past it, Remember and scout, the four tests, a new round.
  `over()` skips a test's explanations if the player made the test early. `lesson2.test.ts` plays it; reuse the small helpers exported by `lesson.ts` for later chapters.
- `src/ui/lesson3.ts` — chapter 3, "Your Ranger's cards": the role's dodge, Boundary Sensor (gear, equip squares), Trail Markers (attachment), then one Traverse with the role,
  an attribute, the gear and Walk With Me (a Response moment), Eagle Eye (a moment on your turn), companions in words, and everything ready again. The test panel's
  `data-tut` names are `in-way`, `dodge`, `energy`, `commit-hand`, `boosts`, `responses`. `keepResult: false` hides the test result where it would cover what is explained.
- `src/ui/lesson4.ts` — chapter 4, "Getting hurt and recovering": starts with 3 fatigue; Pluck at a Sunberry Bramble (soothe), a Traverse meant to fail (injury, fatigue pile lost), the third
  injury and an empty deck in words, the injury's fatigue in round 2, then Eat at Hanging Gardens (heal). A player who spends more and succeeds gets `lucky` instead. Every step of one test
  shares one skip rule (`noPluck` …), or `back` can loop. `withButtons()` also rings the bubble of a tapped card: use it when a step asks for a card's own test.
- `src/ui/lesson5.ts` — chapter 5, "The wild acts on its own": a doe and a wolhund within reach, a buck along the way. Connect (sun: the doe calls the buck), Remember (mountain: the
  wolhund hunts the doe, cleared by harm), Traverse (crest: nothing, as she is gone). Steps about a symbol use `showed(g, test, symbol)`, so a player who tests in another order skips them;
  `charged` shows instead if that got them injured. A test's energy starts at the least that can work, not all of it: say "Tap +" when a step wants more.
- `src/ui/lesson6.ts` — chapter 6, "Travel and camp": Hunt the thicket away, Traverse the station, travel to Ancestor's Grove, clear it, Travel & camp. The player may go anywhere, stay, or camp at once:
  `FIRST` steps skip once they have travelled (`g.from`), all but `LAST` once the day is over. `work` / `again` wait until the way is clear, over any number of tests and rounds; `anyTest()` walks through
  each test so the lesson card never covers the draw button. A day that is over offers no "Keep playing", and its chapter counts as done once only explanations are left. Never use the step key `over` (it means "finished").
- `src/ui/lesson7.ts` — chapter 7, "Between days": the only one with `Chapter.camp`, a practice campaign on the morning of day 2 and steps on the campaign page (`CampStep`: they look at the
  `Campaign` and at `CampUI`, what is open on the page), drawn by `CampLesson` in `Screens.tsx`; `steps` take over on the table. Both parts share one saved place, so their keys must differ.
  The page's folding parts are `fold(key)` = `data-guide` + open state. In a practice campaign the page hides friends, expansions and difficulty and locks place, terrain and weather. Use
  `practiceCampaign()` / `canGoOn()` / `stepCount()`, not `tutorialCampaign()` alone. `lesson7.test.ts` plays both parts.
- `src/ui/lesson8.ts` — chapter 8, "Getting around the app": hold, drag, undo, piles, Minimize, reference cards, log, menu, map, Ask. Its steps look at `LessonUI.windows` / `minimized`, the names of
  the open `Drawer`s (`useWindows()` in `popup.tsx`; the name is the `title`, or `name` where the title varies). `over: true` = a small note on top of the open window: no buttons, touches go
  through it (so a swipe still closes the window), at the bottom if it points at nothing; it must end by what the player does. Other steps stay hidden under a window, as before.
- `src/ui/spotlight.tsx` — generic spotlight + explanation card, drawn on `<body>` above minimized pop-ups; rings everything its selector matches (used by the lesson and the setup guides on the
  New campaign screen and the day-1 campaign page; `Campaign.guided` also turns the coach on for day 1).
- `src/ui/Builder.tsx` — making a Ranger: `ReadyMade` (the four starters as cards, also in Online.tsx) and `Builder`, one choice per page with the explanation on the page (never a
  card over the choices), numbered steps to jump by, swipe back = the page before. Guide on/off is saved in `earthborne.builder-guide`. Words, what each background and specialty is like, and
  "Pick for me" (always legal, a Shaper gets a conduit) are in `makeranger.ts`; `makeranger.test.ts` checks them against the cards. The New campaign guide's Ranger step is written in the panel (`inline`).
- `src/ui/coach.ts` — tutorial coach (after the lesson): `INTRO` pages, `coachFor()` (step text + a suggested move from a
  simple heuristic, shown as gold glow on act buttons / cards / hand), `eventNote()` one-off notes. The
  tutorial is a throwaway campaign (`tutorial: true`, fixed seed) started from Home.
