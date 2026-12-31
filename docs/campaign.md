# Campaign tracker, day setup, endings

Moved from CLAUDE.md (index there).

- `src/campaign/campaign.ts` — campaign tracker, Ranger builder rules, `daySetup()` (what a day starts with), `finishDay()`, localStorage. Endings: `endingsOf()` (story told =
  The Valley's / Arcology's Secrets gained; secrets; day 30 over), `endingNow()` = the one to show (`Campaign.endings` = already seen), drawn by `CampaignEnd` in Screens.tsx.
  `src/engine/campaign.test.ts` = a bot plays whole campaigns; `TALES=40` runs more of them. A location with `prog: {ranger}` is left once every Ranger's token is on it.
- **The bot and the boxes** (`BOXES` in `campaign.test.ts`): `stops` = how often 8 campaigns of 35 days stop for something by hand or an unknown entry. When a card or
  entry starts to work, lower the number (and the table in TODO.md) in the same commit. The list, most common first:
  `TALES=8 npx tsx --test --test-name-pattern='the bot plays.*Storm' src/engine/campaign.test.ts` (with `TALES` set nothing is checked, only printed).
  Any change to the rules sends the bot another way, so a number can also move by chance: if it goes up, compare the lists before and after, and
  raise it only if no new card or entry is on it. Core and Spire in Bloom stay at 0 whatever happens.
- `src/campaign/backup.ts` — campaigns in a file: `toFile()`, `fromFile()` (fills in what older versions lacked, runs `migrate()`, refuses damaged files and unknown
  cards), `asCopy()` (keep both). A new required field of `Campaign` needs a default in `newCampaign()`, which `fromFile()` starts from. `addCampaigns()` in `campaign.ts`
  is all or nothing: unlike `saveCampaign()` it never trims other campaigns to make room. Buttons and questions: `src/ui/Backup.tsx` (share sheet on touch
  screens that can share a file, else a download). Tests: `backup.test.ts`.
