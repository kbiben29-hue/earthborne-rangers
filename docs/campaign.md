# Campaign tracker, day setup, endings

Moved from CLAUDE.md (index there).

- `src/campaign/campaign.ts` — campaign tracker, Ranger builder rules, `daySetup()` (what a day starts with), `finishDay()`, localStorage. Endings: `endingsOf()` (story told =
  The Valley's / Arcology's Secrets gained; secrets; day 30 over), `endingNow()` = the one to show (`Campaign.endings` = already seen), drawn by `CampaignEnd` in Screens.tsx.
  `src/engine/campaign.test.ts` = a bot plays whole campaigns; `TALES=40` runs more of them. A location with `prog: {ranger}` is left once every Ranger's token is on it.
