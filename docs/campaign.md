# Campaign tracker, day setup, endings

Moved from CLAUDE.md (index there).

- `src/campaign/campaign.ts` — campaign tracker, Ranger builder rules, `daySetup()` (what a day starts with), `finishDay()`, localStorage. Endings: `endingsOf()` (story told =
  The Valley's / Arcology's Secrets gained; secrets; day 30 over), `endingNow()` = the one to show (`Campaign.endings` = already seen), drawn by `CampaignEnd` in Screens.tsx.
  `src/engine/campaign.test.ts` = a bot plays whole campaigns; `TALES=40` runs more of them. A location with `prog: {ranger}` is left once every Ranger's token is on it.
- `src/campaign/backup.ts` — campaigns in a file: `toFile()`, `fromFile()` (fills in what older versions lacked, runs `migrate()`, refuses damaged files and unknown
  cards), `asCopy()` (keep both). A new required field of `Campaign` needs a default in `newCampaign()`, which `fromFile()` starts from. `addCampaigns()` in `campaign.ts`
  is all or nothing: unlike `saveCampaign()` it never trims other campaigns to make room. Buttons and questions: `src/ui/Backup.tsx` (share sheet on touch
  screens that can share a file, else a download). Tests: `backup.test.ts`.
