# Stewards of the Valley

Moved from CLAUDE.md (index there).

- Stewards of the Valley: Spirit keyword (common tests can't target spirits; only Spiritual attachments),
  spiritspeaking (`Ranger.spiritspeak`, `SPIRIT_TESTS` replace `COMMON_TESTS` until the role readies,
  `baseTests()`), aspirations (`record` step → `g.records`; `finishDay` adds marks + tokens on objective gear,
  unlocks the Personal Reward into `CampaignRanger.personal`).
- Spirits' own effects: `CORE_BUILT` in `rangercards.ts` (`spiritMay()`: exhaust it or discard progress, then do something). Atrox, Irix and Lutrinal
  Spirits' Responses are `spiritPays()` in engine.ts (ambush, travel, `staysPut()` for moves; moves by hand from the menu are never stopped).
  `g.dim`: presence lowered until the end of the turn (Verdessa). `g.hush`: challenge effects off for this test (Silverfin; not checked
  when Sitka Spirit is asked about a Sitka Buck).
- `BY_HAND` in `spirits.test.ts` counts `manual` steps in every box: lower it in the same commit when a card starts to work.
- Gear and features (`CORE_BUILT`, tests in `sov.test.ts`): Superior Trail is the `eachFeature` step (tap the features to move, then those for progress; the
  rest soothe). Needle Moss leaves play with its flora, so `offerJob()` notes the harm and the area first (`Filter.area`). Brightfruit Tree's
  Response is in `addTokens()`, for harm a Ranger adds (`harmedBy()`). Power Cell Recycler: `ability()` refuses it when it can't pay.
- Zoological Recorder and Compendium: steps `collect` (`collectable()` lists the path discard; `ability()` refuses when it is empty) and `consult`
  (`kin()` = beings in play sharing a trait). The cards are facedown path cards attached to the gear, so they stay through travel and Lure's dream;
  Apply is hidden while there are none (`noCards()`), and `known()` in `Card.tsx` lets a player look at them.
- Gear used during a test: Alloy Recycler: `removeInst()` queues the `salvage` step for any equipped gear discarded; `testExtras()` offers each card under it
  (`TestExtra.card`: shown as a card on the test screen, not a checkbox). Carbonforged Drum: `commit()` queues the `drum` step before the test's result;
  `challengeOf()` lists a card's effects, and the one chosen goes in just before `finishTest`. Transverse Ocarina: `offers()` / `offerJob()` set X to the
  presence of the card attached to; `Filter.tale` = an attachment, or a card with a tale on it.
- A Deeper Connection: `addTokens()` discards it instead of adding harm; `inReachOf()` = "Attach to a being within reach". Show No Fear and The Better
  Part of Valor (`valor` step): `play()` refuses them when no being fits. The Brilliant Gardener: `cardTest` picks a feature (or none), `easier()` lowers
  the difficulty for flora, for the moment and for the aspiration card alike.
- During a test: Conductor is a `TestExtra` with `hand` (tapped in the hand on the test screen) and `double`. Influential: `commit()` queues the `sway` step at
  the being's place in the challenge order, instead of its effects; it asks again after each pick. Go Forth, Fearless Ranger: `goForth` sets `g.bonus` with
  `bold` (who played it); `startTest()` doubles the difficulty (`bold.n` on the prompt = before doubling), `commit()` soothes and records the feats.
- Moving: All is Clay is the `clay` step (`clay()` = what can move; the prompt's `even` makes the `choose` intent refuse an uneven pick, `uneven()`).
  Essays on Shepherding: `moveCard()` calls `shepherd()`, which puts the question in front and makes the move later (`moveNow`); pass `own` for a move the
  Ranger chose. Gratitude of the Valley: `gratitude` step per Ranger, `thanks()` = the gear it can help (not offered when there is none).
- Drawing: The Best Teacher is the `teach` step (`lessons()` = the moments a Ranger can find, in order). A Circuitous Route: `drawPathCard()` puts a `detour`
  step in front instead of drawing (`sure`: already offered); a step that needs the drawn card right away calls `detour()` itself (`drawIf`). The Tale of
  Two Rivers: `twoRivers()` in the `drawRanger` and `scoutRanger` steps asks once per effect and notes it in `Job.rivers`; `riversEnd` gives the card back.
  The top of a fatigue stack is the end of the list. Remember only becomes a job when somebody can play Two Rivers.
