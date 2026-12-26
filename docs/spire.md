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
