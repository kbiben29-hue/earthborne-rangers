# Spire in Bloom

- `src/engine/spire.ts`: `SPIRE_BUILT`, card parts as steps (keys like `REWRITE`). `spireResponds()` in engine.ts, called by `fire()`, does Brookside's and Olyv's
  Responses (`offers()` only looks at Ranger cards). `clearsBy()`: Broken Sculpture clears by Ranger tokens as well as by 4 progress. Step `swapHand` = Busy
  Marketplace; conditions `addedTo` (the card the test last added progress to) and `roleReady`. Tests: `spire.test.ts`.
- Our readings: with an exhausted role you can't choose "exhaust your role", so the other half happens; Broken Sculpture cleared by progress reads no entry; Olyv
  gains XP without asking (Responses on cards in play must resolve); an exhausted human neither chats nor loses progress at Spire Crossing.
