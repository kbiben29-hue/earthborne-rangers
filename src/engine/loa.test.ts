// Legacy of the Ancestors: the way down and back up, the arcology's path decks and weather, locked paths, illumination, power.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT, SETS, STRATA, stratumOf } from '../data/data'
import { entriesForDay, finishDay, newCampaign, underForDay } from '../campaign/campaign'
import { apply, attachments, availableTests, buildPathDeck, canTravel, commonTargetOk, has, illuminated, keywords, nameOf, newDay, presence, putPathInPlay, testOptions, threshold, traitsOf, travelWays, tryApply, typeOf, veiled, zoneCards, type DaySetup } from './engine'
import type { Game, Inst } from './types'

const ranger = (k: string, name: string) => ({ name, role: PREBUILT[k].role, aspect: PREBUILT[k].aspect, deck: PREBUILT[k].deck })
const byName = (n: string, pack = 'LoA') => Object.values(CARDS).find((c) => c.name === n && c.pack === pack)!.id
const setup = (location: string, terrain = 'ancient_ruins', seed = 3): DaySetup => ({ seed, day: 1, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')], location, terrain, weather: '01373', missions: [], packs: ['LoA', 'MoP'], under: { id: '03249' }, story: 'LoA' })
/** Answers every prompt; `pick` is the option taken when there are more than two. */
function settle(g: Game, pick?: number): Game {
	for (let k = 0; k < 60 && g.queue.length && !g.ended; k++) {
		const h = g.queue[0]
		if (h.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
		else if (h.kind === 'guide') g = apply(g, { t: 'guideRead' })
		else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(0, h.min) })
		else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: true, pick: h.options && pick != null ? pick : undefined })
		else if (h.kind === 'manual') g = apply(g, { t: 'manualDone' })
		else if (h.kind === 'aspect') g = apply(g, { t: 'aspect', a: h.options[0] })
		else if (h.kind === 'scout') g = apply(g, { t: 'scouted', top: h.cards, bottom: [] })
		else if (h.kind === 'pickHand') g = apply(g, { t: 'pickHand', index: h.optional ? null : h.options[0] })
		else break
	}
	return g
}
/** The table with nothing on it but the location. */
function bare(loc: string, terrain?: string): Game {
	const g = structuredClone(settle(newDay(setup(loc, terrain))))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	g.queue = []
	g.jobs = []
	g.open = []
	return g
}
const put = (g: Game, name: string, area?: 'reach' | 'along') => {
	const u = putPathInPlay(g, byName(name), 0, 'draws', area)
	g.queue = []
	g.jobs = []
	return u
}
/** Any harmless move makes the engine look for cards that clear. */
const nudge = (g: Game) => apply(g, { t: 'manual', op: { op: 'note', text: 'x' } })
const clear = (g: Game, u: number, what: 'progress' | 'harm', n: number) => apply(g, { t: 'manual', op: { op: 'tokens', uid: u, what, delta: n } })
const travelPhase = (g: Game) => {
	const x = structuredClone(g)
	x.phase = 'travel'
	x.queue = [{ kind: 'travel' }]
	x.inst[x.location].progress = 99
	return x
}
const sets = (g: Game) => new Set(g.pathDeck.map((id) => card(id).set))

test('the arcology has 20 locations on 3 strata, and no path on the map leads out of it', () => {
	const locs = Object.values(CARDS).filter((c) => c.type === 'Location' && c.pack === 'LoA').map((c) => c.id)
	assert.deepEqual(STRATA.flat().sort(), locs.sort())
	for (const id of locs) for (const l of card(id).links!) {
		assert.ok(stratumOf(l.to) > 0, `${card(id).name} → ${card(l.to).name}`)
		assert.ok(card(l.to).links!.some((m) => m.to === id && m.path === l.path), `${card(l.to).name} leads back to ${card(id).name}`)
		assert.ok(Math.abs(stratumOf(l.to) - stratumOf(id)) <= 1)
	}
})

test('card text comes with its icons, sides and power', () => {
	assert.match(card(byName('Bustling Lightbringer')).text!, /Add 1\[progress\] to that feature/)
	assert.deepEqual(card(byName('Bustling Lightbringer')).tokens, { n: 3, name: 'power', per: false })
	assert.equal(card('03250').B!.name, 'Shimmering Runoff')
	assert.match(card('03251').text!, /\[guide\] 100/)
	assert.match(card('03253').text!, /\[guide\] 102/)
})

test('path decks: the Arcology set under the Valley, 2 Artery cards at the Severed Artery, 3 Woods cards at the Oasis', () => {
	const desert = newDay(setup(byName('Desert of Endless Night'), 'cave_system'))
	assert.deepEqual([...sets(desert)].sort(), ['Arcology', 'Cave System'])
	assert.equal(desert.pathDeck.filter((id) => card(id).set === 'Arcology').length, 3)
	const severed = newDay(setup(byName('Severed Artery'), 'ancient_ruins'))
	assert.equal(severed.pathDeck.filter((id) => card(id).set === 'Artery').length, 2)
	const oasis = newDay(setup(byName('Oasis of Sunlight'), 'cave_system'))
	assert.equal(oasis.pathDeck.filter((id) => card(id).set === 'Woods').length, 3)
	const chimney = newDay(setup('03251'))
	assert.ok(sets(chimney).has('The Chimney'))
	assert.ok(!sets(chimney).has('Arcology'))
	for (const t of ['Ancient Ruins', 'Cave System', 'Deep Roots', 'Flooded Ruins', 'Fungal Forest']) assert.ok(SETS[`LoA:${t}`].length, t)
})

test('down through the Arcology Threshold: Spire → the Chimney, the weather changes, The Spiral Stairway is there', () => {
	let g = settle(newDay(setup('01385', 'woods')))
	assert.equal(g.inst[g.weather[0]].id, '01373')
	g = structuredClone(g)
	const u = putPathInPlay(g, byName('Arcology Threshold', 'Core'), 0)
	for (const R of g.rangers) R.token = u
	g.queue = []
	g.jobs = []
	g = nudge(g)
	const h = g.queue[0]
	assert.ok(h.kind === 'guide' && h.entry === '58' && h.pack === 'LoA')
	g = apply(g, { t: 'guideRead' })
	const ask = g.queue[0]
	assert.ok(ask.kind === 'ask' && ask.options!.length === 3, 'travel, travel and camp, stay')
	assert.deepEqual(ask.cards, ['03251', '03251', '01385'], 'each choice is a location card')
	g = apply(g, { t: 'answer', yes: true, pick: 0 })
	assert.equal(g.inst[g.location].id, '03251')
	assert.equal(g.terrain, 'ancient_ruins')
	assert.equal(g.inst[g.weather[0]].id, '03249')
	assert.ok(g.rangers.every((R) => R.token == null))
	g = settle(g)
	assert.ok(g.log.some((l) => /finds The Spiral Stairway/.test(l)), 'arriving from Spire')
	assert.ok(!g.log.some((l) => /finds The Plinth/.test(l)))
	assert.ok(g.round >= 1 && !g.ended)
})

test('staying keeps the rest of the round; an Arcology Sinkhole leads to two places', () => {
	let g = bare(byName('Greenbriar Knoll', 'Core'), 'woods')
	const u = putPathInPlay(g, byName('Arcology Sinkhole', 'Core'), 0)
	g.queue = []
	g.jobs = []
	g.rangers[1].token = u
	g = apply(clear(g, u, 'progress', 6), { t: 'guideRead' })
	const ask = g.queue[0]
	assert.ok(ask.kind === 'ask' && /Drenching Chamber/.test(ask.options![0]) && /Scuttler Network/.test(ask.options![2]))
	const stay = apply(g, { t: 'answer', yes: false, pick: 4 })
	assert.equal(card(stay.inst[stay.location].id).name, 'Greenbriar Knoll')
	assert.ok(!stay.inst[u], 'the sinkhole is discarded')
	const go = apply(g, { t: 'answer', yes: false, pick: 2 })
	assert.equal(card(go.inst[go.location].id).name, 'Scuttler Network')
	assert.equal(go.terrain, 'cave_system')
	// without the expansion the card works as it always did
	const core = newDay({ ...setup('01385', 'woods'), packs: [], under: undefined })
	assert.ok(!core.skies)
})

test('back up: The Spiral Stairway to Spire, the Elevated Passage one stratum up or onto the Valley map', () => {
	let g = bare('03251')
	const u = put(g, 'The Spiral Stairway')
	for (const R of g.rangers) R.token = u
	g = settle(nudge(g), 0)
	assert.equal(g.inst[g.location].id, '01385')
	assert.equal(g.inst[g.weather[0]].id, '01373')
	const deep = bare(byName('The Rootway'), 'deep_roots')
	const e = put(deep, 'Elevated Passage')
	assert.ok(!travelWays(deep).some((w) => w.via))
	for (const R of deep.rangers) R.token = e
	const up = travelWays(deep).filter((w) => w.via)
	assert.deepEqual(up.map((w) => w.to).sort(), [...STRATA[1]].sort())
	assert.ok(up.every((w) => w.path === 'cave_system'))
	const top = bare('03251')
	const f = put(top, 'Elevated Passage')
	for (const R of top.rangers) R.token = f
	const names = travelWays(top).filter((w) => w.via).map((w) => card(w.to).name)
	assert.ok(names.includes('Lone Tree Station') && !names.includes('Headwaters Station'))
	const out = tryApply(travelPhase(top), { t: 'travel', to: '01385', camp: false })
	assert.equal(out.err, null)
	assert.equal(out.g.terrain, 'cave_system')
})

test('locked paths: closed on the way out only, until the passage there is cleared by a Ranger with the gear', () => {
	const drench = byName('Drenching Chamber')
	const severed = byName('Severed Artery')
	let g = bare(drench, 'fungal_forest')
	assert.match(travelWays(g).find((w) => w.to === severed)!.why!, /Flooded Passage/)
	assert.match(tryApply(travelPhase(g), { t: 'travel', to: severed, camp: false }).err!, /Locked/)
	assert.ok(!travelWays(bare(severed)).find((w) => w.to === drench)!.why)
	assert.equal(['03259>03252', '03264>03254', '03263>03253', '03254>03267', '03262>03265', '03269>03258', '03270>03258'].filter((k) => { const [a, b] = k.split('>'); return travelWays(bare(a)).find((w) => w.to === b)?.why }).length, 7)
	const p = put(g, 'Flooded Passage')
	g = settle(clear(g, p, 'progress', 4))
	assert.deepEqual(g.open, ['flooded'])
	assert.ok(!travelWays(g).find((w) => w.to === severed)!.why)
	const t = tryApply(travelPhase(g), { t: 'travel', to: severed, camp: false })
	assert.equal(t.err, null)
	assert.deepEqual(t.g.open, [])
})

test('illumination lights a whole area, and nothing else', () => {
	const g = bare('03251')
	const bringer = put(g, 'Bustling Lightbringer', 'reach')
	const axo = put(g, 'Veiled Axolotak', 'reach')
	const wreck = put(g, 'Overgrown Vestiges', 'along')
	assert.ok(illuminated(g, axo))
	assert.ok(!has(g, axo, 'Ambush'), 'loses Ambush in the light')
	assert.ok(!illuminated(g, wreck) && has(g, wreck, 'Obstacle'))
	assert.ok(!availableTests(g, 0).some((t) => t.src === wreck))
	g.inst[bringer].zone = 'along'
	assert.ok(illuminated(g, wreck) && !has(g, wreck, 'Obstacle'))
	assert.ok(availableTests(g, 0).some((t) => t.src === wreck))
	assert.ok(!illuminated(g, axo) && has(g, axo, 'Ambush'))
	g.inst[bringer].tokens = 0
	assert.ok(!illuminated(g, wreck), 'no power, no light')
	// Shimmering Runoff: along the way is illuminated
	g.inst[g.weather[0]] = { ...g.inst[g.weather[0]], id: '03250', side: 'B' }
	assert.ok(illuminated(g, wreck) && !illuminated(g, axo))
	assert.ok(!illuminated({ ...g, packs: ['Core'] }, wreck))
})

test('progress is doubled in the light, blocked under rubble; passages need the gear', () => {
	const run = (light: boolean) => {
		const g = bare('03251')
		const plinth = put(g, 'The Plinth')
		if (light) put(g, 'Prismatic Mushrooms', 'along')
		g.rangers[0].energy.FIT = 3
		g.challenge = [0, ...g.challenge]
		g.phase = 'turns'
		let x = apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: plinth })
		x = apply(x, { t: 'commit', energy: 3, discards: [], extra: 0 })
		return { effort: x.lastTest!.effort, ok: x.lastTest!.success, prog: x.inst[plinth]?.progress ?? null }
	}
	const dark = run(false)
	const lit = run(true)
	assert.ok(dark.ok && lit.ok)
	assert.equal(dark.prog, dark.effort)
	assert.ok(lit.prog === null || lit.prog === 2 * lit.effort)
	const g = bare(byName('Drenching Chamber'))
	const p = put(g, 'Flooded Passage')
	g.phase = 'turns'
	g.rangers[0].energy.FIT = 3
	let x = apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: p })
	x = apply(x, { t: 'commit', energy: 3, discards: [], extra: 0 })
	assert.equal(x.inst[p].progress, 0)
})

test('power, mycelial, untraversable, the Foreman', () => {
	const g = bare('03251')
	const f = put(g, 'The Slumbering Foreman', 'reach')
	assert.equal(typeOf(g, f), 'Feature')
	g.inst[f].tokens = 3
	assert.equal(typeOf(g, f), 'Being')
	assert.ok(has(g, f, 'Friendly') && illuminated(g, f))
	const s = put(g, 'Sparking Circuits', 'reach')
	g.inst[s].tokens = 2
	assert.equal(presence(g, s), 2)
	const ferry = put(g, 'The Ferrymen', 'reach')
	assert.ok(!commonTargetOk(g, 'traverse', ferry) && commonTargetOk(g, 'connect', ferry))
	const mush = put(g, 'Prismatic Mushrooms', 'reach')
	assert.ok(keywords(g, ferry).includes('Illumination'), 'mycelial cards share keywords')
	assert.ok(keywords(g, mush).includes('Untraversable'))
	assert.ok(traitsOf(g, mush).includes('fungus'))
	const guard = put(g, 'Crimson Guardian', 'reach')
	g.inst[guard].tokens = 0
	assert.ok(!nudge(g).inst[guard], 'no power left: discarded')
	const giant = put(g, 'Petrified Giant')
	assert.ok(g.inst[giant].exhausted)
})

test("Talpid's Squeeze: no travel while there is debris", () => {
	const g = bare(byName("Talpid's Squeeze"), 'ancient_ruins')
	assert.equal(card(g.inst[g.location].id).tokens!.name, 'debris')
	g.inst[g.location].progress = 99
	g.inst[g.location].tokens = 1
	assert.match(canTravel(g)!, /debris/)
	g.inst[g.location].tokens = 0
	assert.equal(canTravel(g), null)
})

test('the Legacy campaign: its own tracker, the expansion always in', () => {
	const c = newCampaign('x', [], ['MoP'], 'LoA')
	assert.ok(c.expansions!.includes('LoA') && c.story === 'LoA')
	assert.deepEqual(entriesForDay(c, 3), [])
	assert.deepEqual(entriesForDay(newCampaign('y', []), 3), ['94.1'])
	assert.deepEqual(underForDay(1), { id: '03249', side: 'A' })
	assert.deepEqual(underForDay(7), { id: '03250', side: 'B' })
	assert.deepEqual(underForDay(30), { id: '03250', side: 'A' })
})

test('days at every arcology location play out, one path after another', () => {
	let seed = 1
	for (const id of STRATA.flat())
		for (let rep = 0; rep < 3; rep++, seed++) {
			let g = settle(newDay({ ...setup(id, card(id).links![rep % card(id).links!.length].path, seed), under: { id: '03250', side: rep === 1 ? 'B' : 'A' } }))
			for (let k = 0; k < 250 && !g.ended; k++) {
				const h = g.queue[0]
				if (h) {
					if (h.kind === 'test') g = apply(g, { t: 'commit', energy: 1, discards: [0], extra: 0, extras: testOptions(g, h).extras.slice(0, 1).map((x) => x.key) })
					else if (h.kind === 'travel') {
						const ways = travelWays(g).filter((w) => !w.why)
						g = canTravel(g) == null && ways.length ? apply(g, { t: 'travel', to: ways[k % ways.length].to, camp: false }) : apply(g, { t: 'stay' })
					} else if (h.kind === 'equip') g = apply(g, { t: 'manual', op: { op: 'discard', uid: zoneCards(g, 'player', h.ranger).filter((i) => i.kind === 'ranger')[0].uid } })
					else if (h.kind === 'dayOver') break
					else {
						const n = settle(g)
						assert.notDeepEqual([n.queue.length, n.log.length], [g.queue.length, -1])
						g = n
					}
					continue
				}
				const r = g.rangers.findIndex((x, i) => !x.rested && (g.lastTurn !== i || g.rangers.filter((y) => !y.rested).length === 1))
				if (r < 0) break
				const R = g.rangers[r]
				const tests = availableTests(g, r).filter((t) => R.energy[t.aspect] > 0)
				const t = tests[(seed * k) % Math.max(1, tests.length)]
				if (t && k % 3 !== 2) {
					const target = t.needsTarget ? (t.test === 'traverse' ? g.location : (Object.values(g.inst).find((i) => commonTargetOk(g, String(t.test), i.uid))?.uid ?? null)) : null
					const res = tryApply(g, { t: 'test', ranger: r, src: t.src, test: t.test, target })
					g = res.err ? apply(g, { t: 'rest', ranger: r }) : res.g
				} else g = apply(g, { t: 'rest', ranger: r })
			}
			assert.ok(g.round >= 1 && (g.ended || g.round > 1), `${card(id).name} seed ${seed}: round ${g.round}, ${g.queue[0]?.kind}`)
		}
})

// ---- Desert of Endless Night

const DESERT = byName('Desert of Endless Night')
const LIGHT = 'Prismatic Mushrooms'
const TALPID = 'Timid Talpid'
/** A card turned facedown on a clean table. */
const down = (g: Game, name: string, area: 'reach' | 'along' = 'along', extra: Partial<Inst> = {}) => {
	const u = put(g, name, area)
	Object.assign(g.inst[u], { faceDown: true, ...extra })
	return u
}
test("Desert of Endless Night: each Ranger's first card arrives facedown along the way, and light turns it faceup", () => {
	let dark = 0
	for (let seed = 1; seed <= 12; seed++) {
		const g = settle(newDay(setup(DESERT, 'cave_system', seed)))
		assert.ok(g.log.some((l) => /a path card facedown \(along the way\)/.test(l)))
		for (const i of Object.values(g.inst)) if (i.faceDown && i.zone === 'along') {
			dark++
			assert.ok(i.unseen && nameOf(g, i.uid) === 'Facedown card' && !illuminated(g, i.uid))
		}
	}
	assert.ok(dark > 8, `${dark} facedown`)
})
test('Desert of Endless Night: a facedown card is a feature with presence 2, no obstacle, no test', () => {
	const g = bare(DESERT, 'cave_system')
	const u = down(g, 'Vengeful Stalactites', 'along', { progress: 9, harm: 9 })
	assert.deepEqual([typeOf(g, u), presence(g, u), keywords(g, u), traitsOf(g, u), threshold(g, u, 'prog'), threshold(g, u, 'harm')], ['Feature', 2, [], [], null, null])
	assert.ok(!availableTests(g, 0).some((t) => t.src === u))
	assert.ok(commonTargetOk(g, 'traverse', u) && !commonTargetOk(g, 'connect', u))
	g.inst[g.location].progress = 99
	assert.equal(canTravel(g), null)
	assert.ok(nudge(g).inst[u].faceDown, 'it never clears')
	const l = down(g, LIGHT)
	assert.ok(!illuminated(g, l) && nudge(g).inst[l].faceDown, 'a facedown light gives none')
})
test('Desert of Endless Night: a facedown card turns faceup once its area is illuminated, with its tokens and entry the first time', () => {
	const g = bare(DESERT, 'cave_system')
	const far = down(g, TALPID, 'reach')
	const u = down(g, 'Flowsteel Controls', 'along', { unseen: true, tokens: 0, progress: 1 })
	put(g, LIGHT, 'along')
	const n = nudge(g)
	assert.deepEqual([n.inst[u].faceDown, n.inst[u].unseen, n.inst[u].tokens, n.inst[u].progress, n.inst[u].zone], [false, undefined, 1, 1, 'along'])
	assert.equal(n.inst[far].faceDown, true)
	assert.deepEqual(n.queue.map((h) => h.kind === 'guide' && h.entry), ['146'])
	// enough progress: it clears as soon as it's seen
	const c = bare(DESERT, 'cave_system')
	const t = down(c, TALPID, 'along', { progress: 30 })
	put(c, LIGHT, 'along')
	assert.ok(!settle(nudge(c)).inst[t])
})
test('Desert of Endless Night: light given to the facedown card itself turns it faceup; A Sudden Darkness keeps it dark', () => {
	const g = bare(DESERT, 'cave_system')
	const u = down(g, TALPID)
	g.lit = [u]
	assert.equal(nudge(g).inst[u].faceDown, false)
	const m = g.next++
	g.inst[m] = { ...structuredClone(g.inst[u]), uid: m, id: byName('A Sudden Darkness', 'MoP'), faceDown: false, zone: 'surroundings', kept: true }
	assert.ok(!illuminated(g, u) && nudge(g).inst[u].faceDown)
})
/** Ranger 0 takes a Remember test whose challenge card has that symbol. */
const remember = (g: Game, sym: 'sun' | 'mountain' | 'crest') => {
	g.rangers[0].energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
	const k = g.challenge.findIndex((c) => CHALLENGE[c].symbol === sym)
	g.challenge.unshift(...g.challenge.splice(k, 1))
	return settle(apply(apply(g, { t: 'test', ranger: 0, src: null, test: 'remember' }), { t: 'commit', energy: 1, discards: [], extra: 0 }))
}
test("Desert of Endless Night: Glitterain's light during a test turns cards faceup, and they resolve their own effect after it", () => {
	const g = bare(DESERT, 'cave_system')
	Object.assign(g.inst[g.weather[0]], { id: byName('Glitterain'), side: 'A' })
	const maw = down(g, 'Snapping Maw', 'along', { progress: 2 })
	const n = remember(g, 'mountain')
	assert.deepEqual([n.inst[maw].faceDown, n.inst[maw].progress], [false, 1])
	assert.ok(!illuminated(n, maw), 'it stays faceup in the dark')
})
test("Desert of Endless Night: a card lit after its turn in the challenge order doesn't resolve its effect", () => {
	const g = bare(DESERT, 'cave_system')
	const a = down(g, 'Humming Circuits', 'along', { tokens: 2 })
	const b = put(g, 'Humming Circuits', 'along')
	g.inst[b].tokens = 0
	const c = put(g, 'Sparking Circuits', 'reach')
	const n = remember(g, 'sun') // c powers b, whose light reaches a
	assert.equal(n.inst[a].faceDown, false)
	assert.deepEqual([a, b, c].map((u) => n.inst[u].tokens), [2, 1, 2])
})
test('Desert of Endless Night: Refresh turns a card that is not illuminated facedown, keeping attachments and tokens', () => {
	let g = bare(DESERT, 'cave_system')
	const lit = put(g, TALPID, 'along')
	put(g, LIGHT, 'along')
	const one = put(g, TALPID, 'reach')
	const two = put(g, 'Sparking Circuits', 'reach')
	Object.assign(g.inst[two], { owner: 1, tokens: 0 })
	g.inst[one].progress = 1
	for (let k = 0; k < 40 && !(g.queue[0]?.kind === 'choose' && /turns facedown/.test(g.queue[0].text)); k++) {
		const h = g.queue[0]
		if (h?.kind === 'travel') g = apply(g, { t: 'stay' })
		else if (h) g = settle(g)
		else g = apply(g, { t: 'rest', ranger: g.rangers.findIndex((R) => !R.rested) })
	}
	const h = g.queue[0]
	assert.ok(h?.kind === 'choose')
	assert.deepEqual([...h.options].sort(), [one, two].sort())
	assert.ok(!h.options.includes(lit))
	g = apply(g, { t: 'choose', uids: [one] })
	assert.ok(g.inst[one].faceDown && !g.inst[one].unseen && g.inst[one].progress === 1 && g.inst[one].zone === 'reach')
})
test('Desert of Endless Night: whole days there leave nothing of it by hand, and no lit card stays facedown', () => {
	let up = 0
	for (let seed = 1; seed <= 16; seed++) {
		let g = newDay(setup(DESERT, seed % 2 ? 'cave_system' : 'flooded_ruins', seed))
		for (let k = 0; k < 200 && !g.ended; k++) {
			const h = g.queue[0]
			if (h?.kind === 'manual') assert.ok(!/Desert of Endless|facedown/i.test(h.title + h.text), h.text)
			if (h?.kind === 'travel') g = apply(g, { t: 'stay' })
			else if (h?.kind === 'test') g = apply(g, { t: 'commit', energy: 1, discards: [], extra: 0 })
			else if (h?.kind === 'equip') g = apply(g, { t: 'manual', op: { op: 'discard', uid: zoneCards(g, 'player', h.ranger).find((i) => i.kind === 'ranger')!.uid } })
			else if (h) {
				const n = settle(g)
				if (n === g) break
				g = n
			} else {
				const r = g.rangers.findIndex((R) => !R.rested)
				if (r < 0) break
				g = apply(g, { t: 'rest', ranger: r })
			}
			if (!g.queue.length) for (const i of Object.values(g.inst)) assert.ok(!(veiled(g, i.uid) && illuminated(g, i.uid)), `seed ${seed}`)
		}
		up += g.log.filter((l) => /turned faceup/.test(l)).length
		assert.ok(g.ended || g.round > 2, `seed ${seed}: round ${g.round}, ${g.queue[0]?.kind}`)
	}
	assert.ok(up > 5, `${up} turned faceup`)
})

// ---- Arboretum of Memory's swap; the cards Cryptic Wayfinder and Decrepit Station Platform leave waiting

/** Performs a card's own test with a challenge card that adds 0, up to the first question it asks. */
function perform(g: Game, src: number, energy: number): Game {
	g = structuredClone(g)
	for (const R of g.rangers) R.energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
	g = apply(g, { t: 'test', ranger: 0, src, test: 0 })
	const h = g.queue[0]
	assert.ok(h.kind === 'test')
	g = structuredClone(g)
	const k = g.challenge.findIndex((c) => CHALLENGE[c][h.aspect] === 0 && !CHALLENGE[c].reshuffle)
	assert.ok(k >= 0)
	g.challenge.unshift(...g.challenge.splice(k, 1))
	return apply(g, { t: 'commit', energy, discards: [], extra: 0 })
}
/** The list being offered, after reading any entries. */
function offered(g: Game): string[] {
	const h = g.queue[0]
	assert.ok(h?.kind === 'pickHand' && h.from === 'list', `${h?.kind}`)
	return h.options.map((i) => h.cards![i])
}
const take = (g: Game, id: string | null) => {
	const h = g.queue[0]
	assert.ok(h?.kind === 'pickHand')
	const index = id == null ? null : h.options.find((i) => h.cards![i] === id)
	assert.notEqual(index, undefined, `${id} isn't offered`)
	return apply(g, { t: 'pickHand', index: index! })
}
const count = (d: string[], id: string) => d.filter((x) => x === id).length
const ARBORETUM = '03256'
const swapTable = (hand: (id: string) => boolean) => {
	const g = bare(ARBORETUM, 'cave_system')
	const mine = g.rangers[0].deckList.find(hand)!
	g.rangers[0].hand = [mine]
	return { g, mine }
}

test('Arboretum of Memory: any card in hand for a starting moment or attachment, and the campaign deck changes', () => {
	const { g, mine } = swapTable((id) => card(id).type === 'Gear')
	const camp = newCampaign('t', setup(ARBORETUM).rangers.map((R) => ({ ...R, setAside: [] })))
	let x = perform(g, g.location, 2)
	assert.deepEqual(offered(x), [mine])
	x = take(x, mine)
	const list = offered(x)
	const asp = card(g.rangers[0].aspectCard).aspects!
	assert.deepEqual([...new Set(list.map((id) => card(id).type))].sort(), ['Attachment', 'Moment'])
	for (const id of list) {
		const c = card(id)
		assert.ok(c.pack === 'Core' && !['Reward', 'Malady'].includes(c.set) && (!c.level || asp[c.aspect!] >= c.level), c.name)
	}
	const got = list.find((id) => card(id).type === 'Attachment')!
	x = take(x, got)
	assert.deepEqual(x.rangers[0].hand, [got])
	assert.ok(!x.queue.some((h) => h.kind === 'manual'))
	const after = finishDay(camp, x).rangers[0].deck
	assert.equal(count(after, mine), count(camp.rangers[0].deck, mine) - 1)
	assert.equal(count(after, got), count(camp.rangers[0].deck, got) + 1)
	assert.equal(after.length, camp.rangers[0].deck.length)
})
test('Arboretum of Memory: you can change your mind at either question; an empty hand has nothing to trade', () => {
	const { g, mine } = swapTable((id) => card(id).type === 'Moment')
	const first = take(perform(g, g.location, 2), null)
	const second = take(take(perform(g, g.location, 2), mine), null)
	for (const x of [first, second]) {
		assert.deepEqual(x.rangers[0].hand, [mine])
		assert.ok(!x.gone?.length)
	}
	g.rangers[0].hand = []
	const none = perform(g, g.location, 2)
	assert.ok(!none.queue.some((h) => h.kind === 'pickHand' || h.kind === 'manual'))
})
test('Arboretum of Memory: Stewards of the Valley cards are offered only when the box is in the campaign', () => {
	const { g, mine } = swapTable((id) => card(id).type === 'Gear')
	const has2 = (x: Game) => offered(take(perform(x, x.location, 2), mine)).some((id) => card(id).pack === 'SoV')
	assert.ok(!has2(g))
	g.packs = [...g.packs!, 'SoV']
	assert.ok(has2(g))
})

const go = (g: Game) => {
	const x = travelPhase(g)
	const way = travelWays(x).find((w) => !w.why)!
	return apply(x, { t: 'travel', to: way.to, path: way.path, camp: false })
}
test('Cryptic Wayfinder: a card from the Arcology set waits facedown, and the lead Ranger draws it after you travel', () => {
	const g = bare(byName('The Chimney'))
	const w = put(g, 'Cryptic Wayfinder', 'along')
	g.pathDeck = g.pathDeck.filter((id) => card(id).name !== 'Fractal Frog')
	let x = perform(g, w, 3)
	assert.ok(offered(x).every((id) => card(id).set === 'Arcology'))
	const frog = byName('Fractal Frog')
	x = take(x, frog)
	const a = attachments(x, x.location)
	assert.deepEqual(a.map((i) => [i.id, i.faceDown]), [[frog, true]])
	assert.ok(!x.queue.some((h) => h.kind === 'manual'))
	x.lead = 1
	const n = settle(go(x))
	assert.equal(Object.values(n.inst).filter((i) => i.id === frog && !i.faceDown).length, 1)
	assert.equal(count([...n.pathDeck, ...n.pathDiscard], frog), 0)
	assert.ok(n.log.some((l) => /Bryn draws Fractal Frog/.test(l)))
})
test('Decrepit Station Platform is a feature, and offers the Arcology and Artery sets but not itself', () => {
	const g = bare(byName('Terminal Artery'))
	const p = put(g, 'Decrepit Station Platform', 'along')
	assert.equal(typeOf(g, p), 'Feature')
	let x = perform(g, p, 1)
	const list = offered(x)
	assert.deepEqual([...new Set(list.map((id) => card(id).set))].sort(), ['Arcology', 'Artery'])
	assert.ok(!list.includes(byName('Decrepit Station Platform')))
	const bus = byName('Wild Scuttlebus')
	x = take(x, bus)
	assert.equal(attachments(x, x.location)[0].id, bus)
	assert.equal(count([...x.pathDeck, ...x.pathDiscard], bus), 0)
	const n = settle(go(x))
	assert.equal(Object.values(n.inst).filter((i) => i.id === bus && !i.faceDown).length, 1)
	assert.equal(count([...n.pathDeck, ...n.pathDiscard], bus), 0)
})
test('a waiting Artery card is never also shuffled into the next path deck', () => {
	const bus = byName('Wild Scuttlebus')
	for (let seed = 1; seed <= 20; seed++) {
		const g = newDay(setup(byName('Severed Artery'), 'cave_system', seed))
		g.waiting = [bus]
		buildPathDeck(g, g.inst[g.location].id, 'cave_system')
		assert.ok(!g.pathDeck.includes(bus), `seed ${seed}`)
	}
})
test('cards DragnCards has as the wrong type go by their pictures', () => {
	assert.deepEqual(['01271', '01277', '03291', '03313', '04018'].map((id) => card(id).type), ['Feature', 'Feature', 'Being', 'Feature', 'Being'])
})
