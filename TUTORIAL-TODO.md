# Earthborne Rangers: tutorial to do

**Goal:** someone who has never played can learn the whole game inside the app, by doing it, on an iPhone.

**Kris:** say **"next Earthborne tutorial"**. One step per chat.

**Claude:** do only the first unticked step here (not `TODO.md`), then stop.

1. Read the step, CLAUDE.md and the lesson, spotlight and coach lines of `docs/ui.md`. Code: `src/ui/chapters.ts` (the list), `lesson.ts` (chapter 1: steps and stacked decks),
   `coach.ts`, `spotlight.tsx`, `Lesson` in `Board.tsx`, `Home` in `Screens.tsx`. Search the big files, don't read them whole.
2. Follow rules 2 to 5 at the top of `TODO.md` (Kris plays his own cards, no guide text in the repo, look at it both ways up, saves still load, checks).
3. Teach by doing: point at one thing, two or three short sentences in our own words, then let the player make the move. Check each rule against the
   engine and its tests before writing it down.
4. Kris plays left-handed on an iPhone: keep Next and the thing to tap easy to reach with the left thumb, and never cover what is being explained.
5. In the same commit: tick the step with the date, update `docs/ui.md`, push to main. Then give Kris the play link and the name of the next step.

**Where it stands (2026-12-30):** chapters chosen from Home (eight so far): chapter 1 is a 37-step lesson on a fixed first day (table, energy, hand, Traverse, fatigue, gear, Connect, clearing, resting, a new
round, obstacles), then a coach that suggests moves, and setup guides for a new campaign. `lesson.test.ts` plays it start to end. Chapter 2 (`lesson2.ts`, 29 steps) teaches Avoid and Remember. Chapter 3 (`lesson3.ts`, 25 steps) teaches
the role card and each kind of card in hand. Chapter 4 (`lesson4.ts`, 29 steps) teaches soothing, failing a Traverse, injury and healing. Chapter 5 (`lesson5.ts`, 30 steps) teaches the three symbols, near and far, animals
that affect each other, and clearing by harm. Chapter 6 (`lesson6.ts`, 36 steps) teaches obstacles, travelling, the new path deck, camping and how a day ends. Chapter 7
(`lesson7.ts`, 25 steps) starts on the campaign page (missions, notable events, rewards, a deck change, reading an entry) and ends on the table, where the new card is played.
Making a Ranger is guided too: ready-made ones to tap, or the builder, one choice per page (`Builder.tsx`, `makeranger.ts`).
Chapter 8 (`lesson8.ts`, 21 steps) teaches the app itself: holding, dragging, undo, minimizing, swiping back, the map, the log, piles, reference cards and Ask. Playing with a friend is only told.

## Part 1: make it solid

- [x] (2026-12-29) **1. Check the lesson from start to end.** A test that plays the stacked day through the engine and checks that every step's moment comes, its card is
  there and its numbers are true. Save the place by step key instead of number, so adding steps never moves a player who is part way (old saved numbers
  must still work). Look at every step on the phone both ways up and fix what is wrong, covered or hard to reach.
- [x] (2026-12-29) **2. Chapters.** Split the lesson into short chapters, each with its own stacked table, chosen from Home: ticked when done, replayable in any order.
  "Start the tutorial" plays them in turn. The present lesson becomes chapter 1, "Your first round". Later steps each add a chapter.

## Part 2: the rest of a day

- [x] (2026-12-29) **3. Chapter: Avoid and Remember.** Avoid a predator before it hurts you, and see exhausted cards stop being in the way. Remember, and choosing what
  to do with the cards you look at. The four tests side by side.
- [x] (2026-12-29) **4. Chapter: your Ranger's cards.** The role card's ability, the kinds of card in hand (gear, moments, attributes, beings) and when each is played,
  how much gear you can carry, using gear in a test.
- [x] (2026-12-29) **5. Chapter: getting hurt and recovering.** Fatigue, soothing, injury, what a third injury does, running out of deck, failing a test.
- [x] (2026-12-30) **6. Chapter: the wild acts on its own.** Sun, mountain and crest effects, cards affecting each other, within reach against along the way, a card
  cleared by harm instead of progress.
- [x] (2026-12-30) **7. Chapter: travel and camp.** Clear the way, travel, see the path deck rebuilt at the new place, then camp and end the day.

## Part 3: the campaign

- [x] (2026-12-30) **8. Chapter: between days.** Missions, notable events, rewards and deck changes, what carries over to tomorrow, reading guide entries.
- [x] (2026-12-30) **9. Making a Ranger.** Go through the New campaign guide as a beginner: aspects, background, specialty, role, outside interest. Explain each choice in
  plain words, with the cards themselves to tap, and offer a ready-made Ranger first.
- [x] (2026-12-30) **10. Chapter: getting around the app.** Hold a card to read it, drag to play, minimize a window, swipe back to close it, the map, the log, piles,
  reference cards, the Ask window, playing with a friend.

## Part 4: help after the lessons

- [ ] **11. A better coach.** Eight cards are never suggested because they were once done by hand (`BY_HAND` in `coach.ts`): recheck them. Teach it Remember,
  soothing, saving energy and when to camp. Test that its suggested move is always allowed.
- [ ] **12. "What is this?" on any card.** From a card's window, explain its keywords, symbols and numbers in plain words, with a link to the chapter.
- [ ] **13. Chapters for the expansions.** One short one each for what is new in Legacy of the Ancestors, Stewards of the Valley and Spire in Bloom. Do one
  per chat. Shadow of the Storm waits until its cards are done in `TODO.md`.
- [ ] **14. Last read-through.** Play it all as a beginner on iPhone and iPad: same words everywhere, nothing repeated, nothing too long.
