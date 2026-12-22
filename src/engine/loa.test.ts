// Legacy of the Ancestors: the way down and back up, the arcology's path decks and weather, locked paths, illumination, power.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, PREBUILT, SETS, STRATA, stratumOf } from '../data/data'
import { entriesForDay, newCampaign, underForDay } from '../campaign/campaign'
import { apply, availableTests, canTravel, commonTargetOk, has, illuminated, keywords, newDay, presence, putPathInPlay, testOptions, traitsOf, travelWays, tryApply, typeOf, zoneCards, type DaySetup } from './engine'
import type { Game } from './types'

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
					if (h.kind === 'test') {
						// a card can't be both played for its effect and committed
						const x = testOptions(g, h).extras.filter((y) => y.cost?.aspect !== h.aspect || g.rangers[h.ranger].energy[h.aspect] > y.cost.n).slice(0, 1)
						const c = tryApply(g, { t: 'commit', energy: 1, discards: x[0]?.hand ? [] : [0], extra: 0, dodgeRole: true, extras: x.map((y) => y.key) })
						g = c.err ? apply(g, { t: 'cancelTest' }) : c.g
					}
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
test('Dangerous: a card that fatigues you also deals 1 injury', () => {
	const g = bare(byName('Oasis of Sunlight'))
	const u = put(g, 'Spore Mushroom', 'reach')
	assert.ok(has(g, u, 'Dangerous'))
	const before = g.rangers[0].injuries
	let n = apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	n = settle(apply(n, { t: 'commit', energy: 1, discards: [], extra: 0 }))
	assert.ok(n.rangers[0].injuries > before, JSON.stringify(n.log.slice(-9)))
	// the injury is this card's doing, not the failed Traverse
	assert.ok(n.log.some((l) => /Spore Mushroom is dangerous/.test(typeof l === 'string' ? l : JSON.stringify(l))))
})
