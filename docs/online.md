# Playing with a friend

The host's browser is the table: it keeps and saves the campaign, applies every move with `tryApply`, and sends the whole campaign after each change.
Friends only show it and send what they want to do; nothing is saved on their device.

- `src/net/online.ts`: messages, codes and links, `mayAct()` (a Ranger's moves and prompts belong to whoever plays them; travel, guide entries and the
  card tools are for anyone), `cleanRanger()`. Raise `PROTOCOL` when messages change.
- `src/net/host.ts`: `HostTable`, no DOM, tested in `online.test.ts`. `rev` goes up with each change and a move made on an older `rev` is refused.
  `owners` = device → Rangers, kept while a friend is away; until they return the host plays those Rangers. A guide entry closes when everyone has pressed
  Done reading (pressing twice goes on without the others).
- `src/net/transport.ts`: PeerJS (free public broker, then browser to browser). Both sides keep retrying, because phones drop the line when you switch apps;
  `watch()` closes lines that went quiet (4 missed beats of 5 s).
- `src/ui/Online.tsx`: `Invite` (host's window), `JoinBox` (Home), `Guest` (everything a friend sees). `Board` gets `net` (`seat`: Rangers played here).
- `App.tsx`: `Own` = your campaigns and the table; `Guest` when the address has `?join=`. The open table is kept in `earthborne.table`, so a reload
  reopens it under the same code. Undo is one shared list.
- A friend can bring a Ranger only between days (up to four). They can't start or record a day.
- Testing: `npx peer --port 9000`, then `?net=peer` in both browsers.
- Limits: the host must have the game open. Some networks block direct connections, and then PeerJS's own relay is the only way through.
