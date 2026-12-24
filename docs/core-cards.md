# Core box path cards and facedown cards

Moved from CLAUDE.md (index there).

- Core path cards (end of `CORE_BUILT`): `g.reveal` = a test stopped at its challenge card (Throng of Life, Probability Compass): `commit()` puts the
  state back as it was, asks, then runs again from the start with the answers (same draw), so nothing is paid before the choice. `presence(g, uid, who)`:
  `who` matters for the Dolewood Canoe. `Inst.waiting` = a facedown card on the location that enters play after travel (Evergreen Hall, Mount Nim, Cryptic Wayfinder, Decrepit
  Station Platform; `draws` = the lead Ranger draws it); `g.waiting` keeps it out of the next path deck. `swapCard` = trading cards for good (elders, markets, Arboretum of Memory);
  The Philosopher's Garden: `veiled()` = a facedown path card on the table there. `P`, `nameOf`, `typeOf`, `traitsOf`, `textOf`, `presence`, `threshold`
  answer for it as a plain feature (`VEILED`: obstacle, presence 1, Identify); `inPlay()` still leaves it out (no printed text works), `onTable()` counts it.
  Read `textOf(g, uid)`, not `card(i.id).text`, for anything that could be facedown. `Inst.unseen` = drawn facedown: `unveil()` reads its entry and adds its
  tokens the first time it's faceup (designer ruling: tokens stay through flips; turning faceup isn't entering play, so no ambush or "enters play").
  Desert of Endless Night: `veiled()` says 'garden' or 'desert' (presence 2, no obstacle, no test); `lightUp()`, run with the clears, turns its illuminated
  cards faceup. Turned faceup mid-test, a card resolves its challenge effect unless its place in `g.chal.order` has gone by (`g.chal.at`).
  `g.bonus` = Dace's extra test; `g.marsh` = Heart of the Swamp set aside; `Inst.biscuits`; `g.gone` entries with `gain` = cards traded in for good
  (elders, Carbon Forge, markets), applied by `finishDay`. `emptied()` reads a card's "when there is no X on this" entry. A second Clear line is `clear1`.
