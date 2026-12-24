# Core missions and weather

Moved from CLAUDE.md (index there).

- `src/engine/missions.ts` — core missions and weather: `MISSION_BUILT` (effects as steps, same keys as `REWRITE`; `{k:'mission', act}` steps are
  carried out by `missionStep()` in engine.ts), `GOALS` (green boxes: "Have n on this mission"), `END_OF_DAY`, `ATTACH_AT`, `SUBJECTS`, `invasion()`,
  `missionChoices()` (the "Add a mission" list: both sides, one line per subject). Engine hooks: `missionsOnEnter / OnClear / OnLeave / OnArrive`,
  `subjectClears`, `missionGoals` (checked with the clears), `missionFlipped` / `missionGained`. A mission is never discarded: `removeInst` puts it back
  in the surroundings. Mission `Inst` fields: `subject`, `since` (day received), `boxes` (bubbles; saved by `finishDay`), `told`, `prey`, `saved`; path
  cards have `vines` / `trails`, the location `mucus`. `heldAside()` = path cards out of their set. Entries due as the day ends: `g.ended.entries`.
  The card pictures win over game.json's text (Lure, Rescue, Thunderhead and Gathering Storm were worded differently in the data).
