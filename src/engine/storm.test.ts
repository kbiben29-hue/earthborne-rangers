// Shadow of the Storm: places and features of the snow and mist (storm.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CARDS, CHALLENGE, PREBUILT } from '../data/data'
import { addJob, apply, attachments, availableTests, commonTargetOk, inPlay, keywords, migrate, nameOf, newDay, parsedOf, presence, putPathInPlay, setAll, testOptions, textOf, traitsOf, tryApply, typeOf } from './engine'
import { finishDay, newCampaign } from '../campaign/campaign'
import { STORM_BUILT, stormReaches } from './storm'
import type { Effect } from './dsl'
import type { Game } from './types'

const ranger = (k: string, name: string) => ({ name, role: PREBUILT[k].role, aspect: PREBUILT[k].aspect, deck: PREBUILT[k].deck })
const [PEAK, MISTS, GROVE, FACILITY] = ['04078', '04079', '04080', '04081']
const [LILACS, ICE, FOG, GENERATOR, REGULATOR, DECK, SUMMIT, DRIFT, STANCHION] = ['04084', '04086', '04087', '04088', '04095', '04096', '04100', '04102', '01274']

/** Two Rangers at a location, with nothing else on the table. */
function table(loc: string): Game {
	const g = structuredClone(newDay({ seed: 5, day: 1, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')], location: loc, terrain: 'mountain_pass', weather: '04103', missions: [], packs: ['SoS'] }))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	g.phase = 'turns'
	g.queue = []
	g.jobs = []
	for (const R of g.rangers) {
		R.deck.push(...R.fatigue.splice(0))
		R.injuries = 0
		R.token = null
	}
	return g
}
const put = (g: Game, id: string) => {
	const u = putPathInPlay(g, id, 0, 'draws')
	g.queue = []
	g.jobs = []
	return u
}
const nudge = (g: Game) => apply(g, { t: 'manual', op: { op: 'note', text: 'x' } })
const run = (g: Game, src: number, eff: Effect | undefined, effort = 0) => {
	g = structuredClone(g)
	addJob(g, { title: 'x', eff: eff!, src, ranger: 0, effort })
	return nudge(g)
}
const chal = (g: Game, u: number, sym: 'sun' | 'mountain' | 'crest') => run(g, u, parsedOf(g.inst[u].id).challenge[sym])
const succeed = (g: Game, u: number, effort = 0) => run(g, u, parsedOf(g.inst[u].id).tests[0].success, effort)
const answer = (g: Game, yes: boolean) => {
	assert.equal(g.queue[0]?.kind, 'ask')
	return apply(g, { t: 'answer', yes })
}

test('none of these cards is by hand any more', () => {
	for (const c of [PEAK, MISTS, GROVE, FACILITY, LILACS, ICE, FOG, GENERATOR, REGULATOR, DECK, SUMMIT])
		for (const s of CARDS[c].B ? (['A', 'B'] as const) : (['A'] as const)) assert.ok(!/"k":"manual"|"c":"ask"/.test(JSON.stringify(parsedOf(c, s))), CARDS[c].name)
	for (const k of Object.keys(STORM_BUILT)) assert.ok(CARDS[k.slice(0, 5)], k)
})

test('Sentinel Peak: the last oxygen gone tires everyone; its threshold offers Snow-Capped Summit', () => {
	const g = table(PEAK)
	const here = g.inst[g.location]
	assert.equal(here.tokens, 5)
	const refresh = parsedOf(PEAK).refresh
	assert.deepEqual(run(g, g.location, refresh).rangers.map((R) => R.fatigue.length), [0, 0])
	here.tokens = 1
	const x = run(g, g.location, refresh)
	assert.deepEqual([x.inst[x.location].tokens, ...x.rangers.map((R) => R.fatigue.length)], [0, 2, 2])

	const add = (n: number) => run(g, g.location, { text: '', pre: [], steps: [{ k: 'addTok', what: 'progress', amt: { n }, to: { r: 'location' } }], auto: true })
	assert.equal(add(5).queue.length, 0)
	const offered = add(6)
	const summit = (g: Game) => Object.values(g.inst).filter((i) => i.id === SUMMIT).length
	assert.equal(summit(answer(offered, false)), 0)
	const there = answer(offered, true)
	assert.equal(summit(there), 1)
	there.queue = []
	const more = run(there, there.location, { text: '', pre: [], steps: [{ k: 'addTok', what: 'progress', amt: { n: 1 }, to: { r: 'location' } }], auto: true })
	assert.deepEqual([summit(more), more.queue.length], [1, 0])
})

test('Arbor Mists: a Deep Fog stands along the way; elsewhere it is within reach', () => {
	const at = (loc: string) => {
		const g = table(loc)
		return g.inst[put(g, FOG)].zone
	}
	assert.deepEqual([at(MISTS), at(GROVE)], ['along', 'reach'])
})

test('The Undergrove: harder for each Deep Fog, progress for effort, and the fog takes you if you fail', () => {
	const g = table(GROVE)
	g.rangers[0].energy.FOC = 3
	g.inst[g.location].progress = 2
	const cross = (g: Game) => {
		const x = apply(g, { t: 'test', ranger: 0, test: 0, src: g.location, target: g.location } as never)
		const p = x.queue[0]
		assert.ok(p?.kind === 'test')
		return { diff: p.diff, steps: testOptions(x, p).extras.filter((e) => e.group === 'steps').length }
	}
	assert.deepEqual(cross(g), { diff: 4, steps: 2 })
	const fog = put(g, FOG)
	g.inst[fog].exhausted = true
	assert.equal(cross(g).diff, 5)
	const crest = (on: boolean, success: boolean) => {
		const h = structuredClone(g)
		h.rangers[0].token = on ? h.location : null
		h.rangers[1].token = h.location
		h.lastTest = { success } as Game['lastTest']
		let x = run(h, h.location, parsedOf(GROVE).challenge.crest)
		if (x.queue[0]?.kind === 'choose') x = apply(x, { t: 'choose', uids: [fog] })
		return x.rangers[0].token
	}
	assert.deepEqual([crest(true, false), crest(true, true), crest(false, false)], [fog, g.location, null])
})

test('Nimbus Facility: the fourth power flips the weather, which charges the Storm Regulator', () => {
	const g = table(FACILITY)
	const reg = put(g, REGULATOR)
	assert.deepEqual([g.inst[reg].tokens, presence(g, reg)], [4, 4])
	const sky = g.weather[0]
	const mountain = parsedOf(FACILITY).challenge.mountain
	g.inst[g.location].tokens = 2
	const three = run(g, g.location, mountain)
	assert.deepEqual([three.inst[g.location].tokens, three.inst[sky].side], [3, 'A'])
	const four = run(three, g.location, mountain)
	assert.deepEqual([four.inst[g.location].tokens, four.inst[sky].side, presence(four, reg)], [0, 'B', 5])
})

test('Storm Regulator: its power helps the test; discard 1 power or exhaust a storm feature', () => {
	const g = table(FACILITY)
	const reg = put(g, REGULATOR)
	g.rangers[0].energy.FOC = 3
	const x = apply(g, { t: 'test', ranger: 0, test: 0, src: reg, target: reg } as never)
	const p = x.queue[0]
	assert.ok(p?.kind === 'test')
	assert.deepEqual(testOptions(x, p).mods.map((m) => m.effort), [4])
	// nothing to exhaust: 1 power goes
	assert.equal(succeed(g, reg).inst[reg].tokens, 3)
	const drift = put(g, DRIFT)
	const ask = succeed(g, reg)
	assert.deepEqual([answer(ask, true).inst[reg].tokens, answer(ask, true).inst[drift].exhausted], [3, false])
	let b = answer(ask, false)
	if (b.queue[0]?.kind === 'choose') b = apply(b, { t: 'choose', uids: [drift] })
	assert.deepEqual([b.inst[reg].tokens, b.inst[drift].exhausted], [4, true])
})

test('Haze Lilacs: Crush soothes and gives energy; broken branches send you into the fog', () => {
	const g = table(GROVE)
	const [lilacs, fog] = [put(g, LILACS), put(g, FOG)]
	g.rangers[0].fatigue.push(g.rangers[0].deck.pop()!)
	const x = succeed(g, lilacs)
	assert.deepEqual([x.inst[lilacs].harm, x.rangers[0].fatigue.length, x.queue[0]?.kind], [1, 0, 'aspect'])
	const sun = (g: Game) => {
		let x = chal(g, lilacs, 'sun')
		if (x.queue[0]?.kind === 'choose') x = apply(x, { t: 'choose', uids: [fog] })
		return x.rangers[0].token
	}
	assert.equal(sun(g), null)
	g.inst[lilacs].harm = 1
	assert.equal(sun(g), fog)
})

test('Icy Path and Deep Fog: their crests are only for the Ranger standing there', () => {
	const g = table(GROVE)
	const [ice, fog] = [put(g, ICE), put(g, FOG)]
	g.rangers[1].token = ice
	g.rangers[0].energy.FIT = 1
	assert.equal(chal(g, ice, 'crest').queue.length, 0)
	g.rangers[0].token = ice
	const ask = chal(g, ice, 'crest')
	assert.deepEqual([answer(ask, true).rangers[0].token, answer(ask, true).rangers[0].energy.FIT], [ice, 0])
	assert.deepEqual([answer(ask, false).rangers[0].token, answer(ask, false).rangers[0].energy.FIT], [null, 1])
	g.rangers[0].energy.FIT = 0
	assert.equal(chal(g, ice, 'crest').rangers[0].token, null)
	assert.equal(chal(g, fog, 'crest').rangers[0].fatigue.length, 0)
	g.rangers[0].token = fog
	assert.equal(chal(g, fog, 'crest').rangers[0].fatigue.length, 2)
})

test('Cloud Generator: Operate exhausts it and every Deep Fog', () => {
	const g = table(GROVE)
	const us = [put(g, GENERATOR), put(g, FOG), put(g, FOG)]
	const other = put(g, LILACS)
	const x = succeed(g, us[0])
	assert.deepEqual([...us, other].map((u) => x.inst[u].exhausted), [true, true, true, false])
})

test('once per day: Snow-Capped Summit changes the weather, the Observation Deck soothes; a new day starts afresh', () => {
	const g = table(PEAK)
	const [summit, deck] = [put(g, SUMMIT), put(g, DECK)]
	const sky = g.weather[0]
	const ask = succeed(g, summit)
	assert.equal(answer(ask, false).inst[sky].tokens, 2)
	const x = answer(ask, true)
	assert.equal(x.inst[sky].tokens, 6)
	assert.equal(succeed(x, summit).queue.length, 0)
	x.rangers[0].fatigue.push(...x.rangers[0].deck.splice(0, 3))
	const once = succeed(x, deck, 2)
	assert.equal(once.rangers[0].fatigue.length, 1)
	assert.equal(succeed(once, deck, 2).rangers[0].fatigue.length, 1)
	assert.equal(table(PEAK).onceToday, undefined)
})

test('Snow-Capped Summit cleared: 244.1 only if a new line was fired and every Ranger is on a Stanchion', () => {
	const g = table(PEAK)
	const [summit, st] = [put(g, SUMMIT), put(g, STANCHION)]
	const reads = (events: string[], tokens: (number | null)[]) => {
		const h = structuredClone(g)
		h.tracker = { ...h.tracker!, events }
		h.rangers.forEach((R, k) => (R.token = tokens[k]))
		const q = run(h, summit, parsedOf(SUMMIT).clear[0].effect).queue[0]
		return q?.kind === 'guide' ? q.entry : null
	}
	assert.equal(reads(['FIRED A NEW LINE'], [st, st]), '244.1')
	assert.equal(reads(['FIRED A NEW LINE'], [st, null]), null)
	assert.equal(reads([], [st, st]), null)
})

const [WOODS, RIFT, EAVES, TREE] = ['04076', '04092', '04094', '04101']
/** Performs a test with 1 energy, the challenge card on top being this one. */
const perform = (g: Game, src: number | null, k: number | string, target: number | null, top: number) => {
	g = apply(g, { t: 'test', ranger: 0, src, test: k, target, useRole: false })
	g.challenge = [top, ...g.challenge.filter((c) => c !== top)]
	return apply(g, { t: 'commit', energy: 1, discards: [], extra: 0 })
}
const plain = CHALLENGE.findIndex((c) => !c.reshuffle)
const shuffles = CHALLENGE.findIndex((c) => c.reshuffle)

test('nothing of the Otherwoods, its features or the treehouse is by hand', () => {
	for (const c of [WOODS, RIFT, EAVES, TREE]) for (const s of CARDS[c].B ? (['A', 'B'] as const) : (['A'] as const)) assert.ok(!/"k":"manual"|"c":"ask"/.test(JSON.stringify(parsedOf(c, s))), CARDS[c].name)
})

test('The Otherwoods: Peer scouts the Otherworld deck, and draws from it only from Shimmering Eaves', () => {
	const g = table(WOODS)
	g.decks = { Otherworld: ['01274', '04084', '04086'] }
	const eaves = put(g, EAVES)
	const peer = (g: Game) => {
		const x = succeed(g, g.location, 2)
		assert.deepEqual(x.queue[0], { kind: 'scout', ranger: 0, deck: 'side:Otherworld', cards: ['01274', '04084'] })
		return apply(x, { t: 'scouted', top: ['04084', '01274'], bottom: [] })
	}
	assert.equal(peer(g).queue.length, 0)
	g.rangers[1].token = eaves
	assert.equal(peer(g).queue.length, 0, 'only your own token counts')
	g.rangers[0].token = eaves
	const x = peer(g)
	assert.equal(answer(x, false).decks!.Otherworld.length, 3)
	const y = answer(x, true)
	assert.deepEqual(y.decks!.Otherworld, ['01274', '04086'])
	assert.ok(Object.values(y.inst).some((i) => i.id === '04084'))
})

test('Shimmering Eaves: from there, path cards come from the Otherworld deck while it lasts', () => {
	const g = table(WOODS)
	g.decks = { Otherworld: ['04084'] }
	g.pathDeck = ['04086', '04086']
	const draw = (g: Game) => run(g, g.location, { text: '', pre: [], steps: [{ k: 'drawPath', amt: { n: 1 } }], auto: true })
	const eaves = put(g, EAVES)
	assert.equal(draw(g).pathDeck.length, 1)
	g.rangers[0].token = eaves
	const x = draw(g)
	assert.deepEqual([x.decks!.Otherworld.length, x.pathDeck.length], [0, 2])
	x.queue = []
	assert.equal(draw(x).pathDeck.length, 1)
})

test('Transdimensional Rift: challenge cards gather there, not from its own tests nor with a shuffle, 5 at most', () => {
	const g = table(FACILITY)
	const rift = put(g, RIFT)
	const beats = (g: Game) => g.inst[rift].beats?.length ?? 0
	const x = perform(g, null, 'traverse', g.location, plain)
	assert.deepEqual([x.inst[rift].beats, x.challengeDiscard.includes(plain), x.challenge.includes(plain)], [[plain], false, false])
	assert.equal(beats(perform(g, null, 'traverse', g.location, shuffles)), 0)
	assert.equal(beats(perform(g, rift, 0, rift, plain)), 0)
	const full = structuredClone(g)
	full.inst[rift].beats = CHALLENGE.map((_, k) => k).filter((k) => k !== plain).slice(0, 5)
	full.challenge = full.challenge.filter((c) => !full.inst[rift].beats!.includes(c))
	assert.equal(beats(perform(full, null, 'traverse', full.location, plain)), 5)
})

test('Transdimensional Rift: Study discards what you choose of what you see; Venture needs 2 cards', () => {
	const g = table(FACILITY)
	const rift = put(g, RIFT)
	const cards = CHALLENGE.map((_, k) => k).filter((k) => !CHALLENGE[k].reshuffle).slice(0, 3)
	assert.equal(succeed(g, rift, 2).queue.length, 0)
	const canVenture = (g: Game) => availableTests(g, 0).some((t) => t.src === rift && t.test === 1)
	g.inst[rift].beats = cards.slice(0, 1)
	assert.equal(canVenture(g), false)
	assert.match(tryApply(g, { t: 'test', ranger: 0, src: rift, test: 1, useRole: false }).err ?? '', /2 or more/)
	g.inst[rift].beats = [...cards]
	assert.equal(canVenture(g), true)
	g.challenge = g.challenge.filter((c) => !cards.includes(c))
	let x = succeed(g, rift, 2)
	const seen = x.queue[0].kind === 'ask' ? x.queue[0].faces! : []
	assert.equal(seen.length, 3)
	x = apply(x, { t: 'answer', yes: false, pick: 1 })
	assert.deepEqual(x.queue[0].kind === 'ask' && x.queue[0].faces, [seen[0], null])
	assert.ok(x.challengeDiscard.includes(seen[1]!))
	x = apply(x, { t: 'answer', yes: false, pick: 1 })
	assert.deepEqual([x.queue.length, x.inst[rift].beats], [0, cards.filter((c) => c !== seen[1])])
	const v = run(g, rift, parsedOf(RIFT).tests[1].success)
	assert.ok(v.queue[0].kind === 'guide' && v.queue[0].entry === '236.4' && v.queue[0].pack === 'SoS')
})

test("Remi's Treehouse: climb in and out, 1 less fatigue, no Traverse", () => {
	const g = table(FACILITY)
	const tree = put(g, TREE)
	const up = succeed(g, tree)
	assert.deepEqual(up.rangers.map((R) => R.token), [tree, null])
	assert.equal(succeed(up, tree).rangers[0].token, null)
	const tired = (g: Game, n: number) => run(g, g.location, { text: '', pre: [], steps: [{ k: 'fatigue', amt: { n }, who: 'each' }], auto: true }).rangers.map((R) => R.fatigue.length)
	assert.deepEqual([tired(up, 1), tired(up, 3)], [[0, 1], [2, 3]])
	const go = (g: Game) => tryApply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location, useRole: false }).err
	assert.match(go(up) ?? '', /Climb down/)
	assert.ok(!go(g))
	assert.deepEqual([commonTargetOk(up, 'traverse', up.location, 0), commonTargetOk(up, 'traverse', up.location, 1)], [false, true])
})

test("Remi's Treehouse: with everyone up there you may spend the night, whether you could travel or not", () => {
	const g = table(FACILITY)
	const tree = put(g, TREE)
	const rest = (g: Game) => {
		g = structuredClone(g)
		g.rangers[0].rested = true
		return apply(g, { t: 'rest', ranger: 1 })
	}
	g.rangers[0].token = tree
	assert.ok(!rest(g).queue.some((q) => q.kind === 'ask'))
	g.rangers[1].token = tree
	const x = rest(g)
	const no = apply(x, { t: 'answer', yes: false, pick: 1 })
	assert.ok(!no.ended && no.round === g.round + 1)
	const night = apply(x, { t: 'answer', yes: true, pick: 0 })
	assert.ok(!night.ended && night.queue[0].kind === 'guide' && night.queue[0].entry === '245.1')
	assert.equal(apply(night, { t: 'guideRead' }).ended?.camp, true)
})

// ---------------------------------------------------------------- 18b: Terra Lodge and its effigies

const [LODGE, OZ, GLADE, QUIET, UMBRA, DEADFALL, ELK] = ['04075', '04090', '04091', '01327', '01326', '04019', '04098']
const visit = (events: string[] | undefined, loc = LODGE) => newDay({ seed: 5, day: 4, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')], location: loc, terrain: 'old_growth', weather: '01374', missions: [], packs: ['SiB', 'SoS'], events })
const effigiesOf = (g: Game) => attachments(g, g.location).filter((i) => i.kind === 'effigy')
/** The table of a visit, cleared for a turn, with its effigies kept. */
function lodge(events: string[]): Game {
	const g = structuredClone(visit(events))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	Object.assign(g, { phase: 'turns', queue: [], jobs: [] })
	return g
}

test('Terra Lodge: recorded effigies come back by themselves, and old saves without any still work', () => {
	const g = visit(['Effigy: Umbra (day 2)', 'effigy: deadfall', 'Something else (day 1)'])
	assert.deepEqual(effigiesOf(g).map((i) => i.id), [UMBRA, DEADFALL])
	assert.ok(!g.queue.some((q) => q.kind === 'manual'))
	assert.ok(![...g.pathDeck, ...g.pathDiscard].some((id) => [UMBRA, DEADFALL].includes(id)))
	for (const none of [visit([]), visit(undefined)]) assert.deepEqual([effigiesOf(none).length, none.queue.some((q) => q.kind === 'manual')], [0, false])
	// out of the Valley set everywhere else
	assert.ok(!setAll(visit(['Effigy: Prismatic Elk'], PEAK), 'The Valley').includes(ELK))
	assert.ok(setAll(visit([], PEAK), 'The Valley').includes(ELK))
	// a game saved in the middle of a visit
	const old = structuredClone(lodge([]))
	delete old.events
	migrate(old)
	assert.ok(nudge(old))
})

test('An effigy is only a presence: no being, no predator, no challenge effect', () => {
	const g = lodge(['Effigy: Umbra'])
	const [e] = effigiesOf(g)
	assert.deepEqual([presence(g, e.uid), typeOf(g, e.uid), traitsOf(g, e.uid), textOf(g, e.uid)], [3, 'Effigy', [], ''])
	assert.ok(!inPlay(g).some((i) => i.uid === e.uid))
	assert.ok(!availableTests(g, 0).some((t) => t.src === e.uid))
})

test('Glade of Effigies: entry 235.1 records a being from a completed mission, for good', () => {
	const read = (events: string[]) => {
		const g = lodge(events)
		const u = put(g, GLADE)
		const x = run(g, u, STORM_BUILT['04091A:test0'](), 2)
		assert.ok(x.queue[0].kind === 'guide' && x.queue[0].entry === '235.1')
		return apply(x, { t: 'guideRead' })
	}
	const two = read(['Completed: Confront (Quiet) (day 1)', 'Completed: Stop the Rampage (day 2)', 'Completed: Confront (Umbra) (day 2)', 'Effigy: Umbra (day 3)'])
	const q = two.queue[0]
	assert.ok(q.kind === 'ask')
	assert.deepEqual(q.cards, [QUIET, DEADFALL])
	const done = apply(two, { t: 'answer', yes: false, pick: 1 })
	assert.deepEqual(effigiesOf(done).map((i) => i.id).sort(), [UMBRA, DEADFALL].sort())
	assert.deepEqual(done.tracker?.events, ['Effigy: Deadfall'])
	// written on the campaign tracker, and back on the next visit
	const c = finishDay({ ...newCampaign('x', [], ['SiB', 'SoS']), events: ['Effigy: Umbra (day 3)'] }, { ...done, ended: { reason: 'x', camp: true } })
	assert.deepEqual(effigiesOf(visit(c.events)).map((i) => i.id), [UMBRA, DEADFALL])
	// nothing finished yet: nothing to record
	assert.deepEqual(effigiesOf(read([])), [])
})

test('Oz Terra and the Glade exhaust an effigy: progress for its presence, or fatigue soothed', () => {
	const g = lodge(['Effigy: Umbra', 'Effigy: Deadfall'])
	const oz = put(g, OZ)
	const x = run(g, oz, STORM_BUILT['04090A:test0'](), 2)
	assert.ok(x.queue[0].kind === 'ask')
	const y = apply(x, { t: 'answer', yes: false, pick: 1 })
	assert.equal(y.inst[oz].progress, 5)
	assert.deepEqual(effigiesOf(y).map((i) => i.exhausted), [false, true])
	// none: no progress at all ("if you do")
	const bare = lodge([])
	const oz2 = put(bare, OZ)
	assert.equal(run(bare, oz2, STORM_BUILT['04090A:test0'](), 2).inst[oz2].progress, 0)
	const glade = put(g, GLADE)
	g.rangers[0].fatigue.push(...g.rangers[0].deck.splice(0, 2))
	const n = g.rangers[0].fatigue.length
	const sun = chal(g, glade, 'sun')
	const [yes, no] = [apply(sun, { t: 'answer', yes: true, pick: 0 }), apply(sun, { t: 'answer', yes: false, pick: 2 })]
	assert.deepEqual([yes, no].map((z) => [z.rangers[0].fatigue.length, effigiesOf(z).filter((i) => i.exhausted).length]), [[n - 1, 1], [n, 0]])
})

test('Terra Lodge: on the way out, each Ranger shuffles a card back for each effigy, once per day', () => {
	const g = lodge(['Effigy: Umbra', 'Effigy: Deadfall'])
	g.inst[g.location].progress = 20
	for (const R of g.rangers) R.discard = R.deck.splice(0, 3)
	Object.assign(g, { phase: 'travel', queue: [{ kind: 'travel' }] })
	let x = apply(g, { t: 'travel', to: PEAK, camp: false })
	const asked: number[] = []
	while (x.queue[0]?.kind === 'pickHand' && x.inst[x.location].id === LODGE) {
		asked.push(x.queue[0].ranger)
		x = apply(x, { t: 'pickHand', index: 0 })
	}
	assert.deepEqual(asked, [0, 0, 1, 1])
	assert.equal(x.inst[x.location].id, PEAK)
	assert.deepEqual(x.rangers.map((R) => R.discard.length), [1, 1])
	assert.equal(Object.values(x.inst).filter((i) => i.kind === 'effigy').length, 0)
	assert.ok(!x.pathDiscard.includes(UMBRA))
	const again = apply({ ...g, onceToday: [LODGE] }, { t: 'travel', to: PEAK, camp: false })
	assert.deepEqual([again.inst[again.location].id, again.rangers[0].discard.length], [PEAK, 3])
})

// ---------------------------------------------------------------- the beings (step 19a)
const [HARE, VIV, NIMBUS, REMI, NIMBUS_REWARD] = ['04083', '04089', '04097', '04099', '04113']
const PREDATOR = Object.values(CARDS).find((c) => c.type === 'Being' && c.back === 'path' && /Predator/.test(c.traits ?? '') && typeof c.presence === 'number' && !(c.kw ?? []).length)!.id
const pickCard = (g: Game, k: number) => {
	assert.equal(g.queue[0]?.kind, 'ask')
	return apply(g, { t: 'answer', yes: k === 0, pick: k })
}
/** Takes the test on that card with 1 energy. */
const takeTest = (g: Game, u: number) => {
	g = structuredClone(g)
	for (const a of ['AWA', 'FIT', 'FOC', 'SPI'] as const) g.rangers[0].energy[a] = 3
	const t = apply(g, { t: 'test', ranger: 0, test: 0, src: u, target: u } as never)
	assert.ok(t.queue[0]?.kind === 'test')
	return { asked: t.queue[0], options: testOptions(t, t.queue[0]), after: apply(t, { t: 'commit', energy: 1, icons: [], discards: [] } as never) }
}

test('none of the beings is by hand any more', () => {
	for (const c of [HARE, VIV, NIMBUS, ELK, REMI, NIMBUS_REWARD]) assert.ok(!/"k":"manual"|"c":"ask"/.test(JSON.stringify(parsedOf(c))), CARDS[c].name)
})

test('Snowtrodding Hare: 1 progress for every 2 effort, then your token goes to a feature, to your role, or stays', () => {
	const g = table(GROVE)
	const hare = put(g, HARE)
	g.rangers[0].token = hare
	const alone = succeed(g, hare, 3)
	assert.equal(alone.inst[hare].progress, 1)
	assert.ok(alone.queue[0]?.kind === 'ask' && alone.queue[0].options?.length === 2)
	assert.deepEqual([pickCard(alone, 0).rangers[0].token, pickCard(alone, 1).rangers[0].token], [null, hare])
	const ice = put(g, ICE)
	assert.equal(pickCard(succeed(g, hare, 2), 0).rangers[0].token, ice)
})

test('Viv Terra: a card from hand for a starting spirit, for good; exhausts one of two predators', () => {
	const g = table(GROVE)
	const viv = put(g, VIV)
	const R = g.rangers[0]
	R.hand = [R.deckList[0]]
	// without Stewards of the Valley there is no starting spirit: nothing is asked
	const none = succeed(g, viv)
	assert.deepEqual([none.queue.length, none.rangers[0].hand], [0, R.hand])
	g.packs = ['SoS', 'SoV']
	R.aspects = { AWA: 3, FIT: 3, FOC: 3, SPI: 3 }
	const which = apply(succeed(g, viv), { t: 'pickHand', index: 0 })
	const q = which.queue[0]
	assert.ok(q?.kind === 'pickHand' && q.cards!.length > 0 && q.cards!.every((id) => /Spirit/.test(CARDS[id].traits!) && CARDS[id].type === 'Being'))
	const done = apply(which, { t: 'pickHand', index: 0 })
	assert.deepEqual(done.rangers[0].hand, [q.cards![0]])
	assert.deepEqual(done.gone?.map((x) => [x.id, !!x.gain]), [[R.hand[0], false], [q.cards![0], true]])

	const p1 = put(g, PREDATOR)
	assert.equal(chal(g, viv, 'crest').inst[p1].exhausted, false)
	const p2 = put(g, PREDATOR)
	const two = chal(g, viv, 'crest')
	assert.equal(two.queue[0]?.kind, 'choose')
	const hit = apply(two, { t: 'choose', uids: [p2] })
	assert.deepEqual([hit.inst[p1].exhausted, hit.inst[p2].exhausted], [false, true])
	assert.ok(!hit.inst[viv] || hit.inst[viv].harm === CARDS[PREDATOR].presence)
})

test('Nimbus Spirit: 3 progress from him add or discard a weather token, from the path or as a reward', () => {
	for (const id of [NIMBUS, NIMBUS_REWARD]) {
		const g = table(GROVE)
		const u = put(g, id)
		const sky = g.inst[g.weather[0]]
		sky.tokens = 2
		g.inst[u].progress = 2
		assert.equal(chal(g, u, 'sun').queue.length, 0)
		g.inst[u].progress = 3
		const x = chal(g, u, 'sun')
		assert.ok(x.queue[0]?.kind === 'ask' && x.queue[0].options?.[0].startsWith(CARDS[sky.id].name))
		const after = [0, 1, 2].map((k) => pickCard(x, k)).map((y) => [y.inst[sky.uid].tokens, y.inst[u].progress, y.inst[u].exhausted])
		assert.deepEqual(after, [[3, 0, true], [1, 0, true], [2, 3, false]])
	}
})

test('Prismatic Elk: hunts back, hurts whoever is on it, and answers every test on it', () => {
	const g = table(GROVE)
	const elk = put(g, ELK)
	const crest = (h: Game) => {
		const x = chal(h, elk, 'crest')
		return [x.rangers[0].injuries, x.inst[elk].exhausted]
	}
	assert.deepEqual(crest(g), [0, false])
	assert.deepEqual(crest({ ...structuredClone(g), rangers: g.rangers.map((R, k) => ({ ...structuredClone(R), token: k ? elk : null })) }), [0, false])
	const on = structuredClone(g)
	on.rangers[0].token = elk
	assert.deepEqual(crest(on), [1, true])
	const hurt = structuredClone(g)
	hurt.inst[elk].harm = 1
	assert.deepEqual(crest(hurt), [1, true])

	const wolf = put(g, PREDATOR)
	const fight = chal(g, elk, 'mountain')
	assert.equal(fight.inst[elk].harm, CARDS[PREDATOR].presence)
	assert.ok(!fight.inst[wolf] || (fight.inst[wolf].exhausted && fight.inst[wolf].harm === 3))

	// the Response, whether the test succeeds or not
	const lone = table(GROVE)
	const e2 = put(lone, ELK)
	let x = takeTest(lone, e2).after
	for (let k = 0; k < 9 && !(x.queue[0]?.kind === 'ask' && x.queue[0].yes === 'Move it'); k++) {
		assert.ok(x.queue[0], 'the Elk never answered')
		x = x.queue[0].kind === 'ask' ? answer(x, false) : apply(x, { t: 'choose', uids: (x.queue[0] as { options: number[] }).options.slice(0, 1) })
	}
	const zone = x.inst[e2].zone
	assert.notEqual(answer(x, true).inst[e2].zone, zone)
	const tired = answer(x, false)
	assert.deepEqual([tired.inst[e2].zone, tired.rangers[0].fatigue.length - x.rangers[0].fatigue.length], [zone, x.inst[e2].exhausted ? 0 : 3])
})

test('Remi Byrd: another test after this one, with its effort added and nothing dodged', () => {
	const g = table(GROVE)
	const remi = put(g, REMI)
	const x = succeed(g, remi, 3)
	assert.deepEqual(x.bonus, { ranger: 0, boost: 3 })
	const next = takeTest(x, remi)
	assert.deepEqual([next.asked.kind === 'test' && next.asked.again, next.asked.kind === 'test' && next.asked.boost], [undefined, 3])
	assert.deepEqual(next.options.mods.map((m) => m.effort), [3])
	assert.equal(next.after.lastTest?.base, 4)
	// the test after that starts afresh, unless Remi helps again
	assert.notEqual(next.after.bonus?.boost, 3)
})

// ---------------------------------------------------------------- Ranger gear (step 19b)
/** Saved and opened again. */
const reopened = (g: Game) => {
	const x: Game = JSON.parse(JSON.stringify(g))
	migrate(x)
	return x
}
const [HARNESS, SNOWSHOES, ASPECT, VEIL, SCREE] = ['04111', '04112', '04114', '04115', '01273']
/** A reward in front of a Ranger (or on a card), with nothing else changed. */
const wear = (g: Game, id: string, tokens: number, owner = 0, on: number | null = null) => {
	const uid = g.next++
	g.inst[uid] = { ...structuredClone(g.inst[g.rangers[owner].roleUid]), uid, id, side: 'A', kind: 'ranger', zone: on == null ? 'player' : 'attached', owner, attachedTo: on, tokens, progress: 0, harm: 0, exhausted: false }
	return uid
}

test('none of the rewards is by hand any more', () => {
	for (const c of [HARNESS, SNOWSHOES, ASPECT, VEIL]) assert.ok(!/"k":"manual"|"c":"ask"/.test(JSON.stringify(parsedOf(c))), CARDS[c].name)
})

test('Climbing Harness: one choice for each effort, on a feature or on the location', () => {
	const g = table(PEAK)
	const gear = wear(g, HARNESS, 3)
	const climb = (h: Game, n: number, ...ks: number[]) => ks.reduce(pickCard, succeed(h, gear, n))
	// Sentinel Peak is an ascent itself; a location can't be exhausted
	const peak = climb(g, 2)
	assert.ok(peak.queue[0]?.kind === 'ask' && peak.queue[0].options?.length === 2 && peak.queue[0].cards?.every(Boolean))
	const up = [0, 1].reduce(pickCard, peak)
	assert.deepEqual([up.inst[up.location].progress, up.rangers[0].token, up.rangers[1].token], [2, up.location, null])

	const scree = put(g, SCREE)
	const which = climb(g, 3)
	assert.ok(which.queue[0]?.kind === 'choose')
	assert.deepEqual([...which.queue[0].options].sort(), [g.location, scree].sort())
	const on = apply(which, { t: 'choose', uids: [scree] })
	assert.ok(on.queue[0]?.kind === 'ask' && on.queue[0].options?.length === 3)
	// a game saved in the middle of it goes on
	const all = [2, 1].reduce(pickCard, reopened(on))
	assert.deepEqual([all.inst[scree].progress, all.inst[scree].exhausted], [0, false])
	const end = pickCard(all, 1)
	assert.deepEqual([end.inst[scree].progress, end.inst[scree].exhausted, end.rangers[0].token, end.queue.length, end.jobs.length], [0, true, scree, 0, 0])
	const pushed = [0, 0, 0].reduce(pickCard, on)
	assert.ok(!pushed.inst[scree] || pushed.inst[scree].progress === 6)

	// nowhere to climb
	const flat = table(GROVE)
	const idle = succeed(flat, wear(flat, HARNESS, 3), 2)
	assert.deepEqual([idle.queue.length, idle.jobs.length], [0, 0])
	// the test itself uses up a piton
	assert.equal(takeTest(g, gear).after.inst[gear].tokens, 2)
})

test('Memlev Snowshoes and Aspect of the Elk: 2 progress, or the attached being is ready again', () => {
	const g = table(GROVE)
	const scree = put(g, SCREE)
	const shoes = wear(g, SNOWSHOES, 3)
	const x = apply(g, { t: 'ability', ranger: 0, uid: shoes, line: 0 })
	assert.deepEqual([x.inst[scree].progress, x.inst[shoes].tokens, x.inst[shoes].exhausted], [2, 2, true])
	const pal = put(g, NIMBUS_REWARD)
	g.inst[pal].exhausted = true
	const elk = wear(g, ASPECT, 0, 0, pal)
	const ask = apply(g, { t: 'ability', ranger: 0, uid: elk, line: 0 })
	assert.equal(answer(ask, true).inst[pal].exhausted, false)
	const more = answer(ask, false)
	assert.deepEqual([more.inst[pal].progress, more.inst[pal].exhausted, more.inst[elk].exhausted], [2, true, true])
})

test('Extraspatial Veil: a shift each time the weather flips, and 1 cancels a challenge effect on the weather', () => {
	const g = table(GROVE)
	const veil = wear(g, VEIL, 0, 1)
	const sky = g.weather[0]
	const flipped = run(g, g.location, { text: '', pre: [], steps: [{ k: 'flip', to: { r: 'weather' } }], auto: true })
	assert.equal(flipped.inst[veil].tokens, 1)

	const effect = (h: Game, src: number) => {
		h = structuredClone(h)
		addJob(h, { title: 'x', eff: { text: 'Suffer 1 injury.', pre: [], steps: [{ k: 'injury', amt: { n: 1 }, who: 'you' }], auto: true }, src, ranger: 0, chal: true, cid: h.next++ })
		return nudge(h)
	}
	// nothing to use: nothing is asked
	assert.deepEqual([effect(g, sky).queue.length, effect(g, sky).rangers[0].injuries], [0, 1])
	g.inst[veil].tokens = 2
	// only the weather's effects
	assert.equal(effect(g, g.location).rangers[0].injuries, 1)
	const ask = effect(g, sky)
	assert.ok(ask.queue[0]?.kind === 'ask' && ask.queue[0].ranger === 1, 'its own Ranger decides')
	const no = answer(ask, false)
	const yes = answer(reopened(ask), true)
	assert.deepEqual([no.rangers[0].injuries, no.inst[veil].tokens], [1, 2])
	assert.deepEqual([yes.rangers[0].injuries, yes.inst[veil].tokens, yes.queue.length], [0, 1, 0])

	// "Resolve each challenge effect on the weather" (Ominous Skies): asked for each of them
	const signs = Object.keys(parsedOf(g.inst[sky].id, g.inst[sky].side).challenge).length
	let all = run(g, g.location, { text: '', pre: [], steps: [{ k: 'weatherChallenges' }], auto: true })
	let asked = 0
	for (; asked < signs && all.queue[0]?.kind === 'ask' && all.queue[0].yes?.startsWith(CARDS[VEIL].name); asked++) all = answer(all, true)
	assert.ok(asked > 0)
	assert.equal(all.inst[veil].tokens, 2 - asked)
})

// ---------------------------------------------------------------- missions (20a1): Storm Brewing

const [BREWING, SNOW, SUNNY] = ['04104', '04103', '01373']
/** The start of day 12 with Storm Brewing received on `since`. */
const stormDay = (loc: string, since: number | null, weather = SUNNY) =>
	structuredClone(newDay({ seed: 5, day: 12, rangers: [ranger('UndauntedSeeker', 'Ash')], location: loc, terrain: 'mountain_pass', weather, missions: since === null ? [] : [{ id: BREWING, day: since }], packs: ['SoS'] }))
const skyOf = (g: Game) => g.inst[g.weather[0]]
const travel = (g: Game, to: string, camp = false) => {
	g = structuredClone(g)
	Object.assign(g, { phase: 'travel', queue: [], jobs: [] })
	g.inst[g.location].progress = 99
	const link = CARDS[g.inst[g.location].id].links!.find((l) => l.to === to)!
	return apply(g, { t: 'travel', to, path: link.path, camp } as never)
}

test('Storm Brewing: the snow spreads with the days, and nothing on the card is by hand', () => {
	for (const s of ['A', 'B'] as const) assert.ok(!/"k":"manual"|"c":"ask"/.test(JSON.stringify(parsedOf(BREWING, s))))
	const at = (days: number) => Object.values(CARDS).filter((c) => c.type === 'Location' && stormReaches(c.id, days)).length
	assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 30].map(at), [4, 4, 7, 7, 9, 9, 13, 13])
	assert.ok(stormReaches(PEAK, 0) && !stormReaches('01378', 5) && stormReaches('01378', 6))
})

test('Storm Brewing: a day begun in the storm has Pristine Snow, with its Snowdrift in the path deck', () => {
	const g = stormDay(PEAK, 12)
	assert.deepEqual([skyOf(g).id, skyOf(g).tokens, g.weather.length], [SNOW, 4, 1])
	assert.ok(g.pathDeck.includes(DRIFT))
	const dry = stormDay(PEAK, null)
	assert.deepEqual([skyOf(dry).id, dry.daySky, dry.pathDeck.includes(DRIFT)], [SUNNY, undefined, false])
	// Lone Tree Station: from the sixth day
	assert.deepEqual([7, 6].map((d) => skyOf(stormDay('01378', d)).id), [SUNNY, SNOW])
	// it snows everywhere that day: nothing to set aside
	assert.equal(stormDay(PEAK, 12, SNOW).daySky, undefined)
})

test("Storm Brewing: the day's weather waits outside the storm with its tokens", () => {
	const near = Object.values(CARDS).find((c) => c.type === 'Location' && !stormReaches(c.id, 0) && c.links?.some((l) => stormReaches(l.to, 0)))!
	const inside = near.links!.find((l) => stormReaches(l.to, 0))!.to
	const g = stormDay(near.id, 12)
	skyOf(g).tokens = 2
	const there = travel(g, inside)
	assert.deepEqual([skyOf(there).id, there.daySky?.id, there.daySky?.tokens, there.pathDeck.concat(inPlay(there).map((i) => i.id)).includes(DRIFT)], [SNOW, SUNNY, 2, true])
	// a saved game in the storm opens again; from one snowy place to the next it's the same snow
	const saved = reopened(there)
	const next = CARDS[inside].links!.find((l) => stormReaches(l.to, 0))
	skyOf(saved).side = 'B'
	if (next) assert.equal(travel(saved, next.to).weather[0], saved.weather[0])
	const back = travel(saved, near.id)
	assert.deepEqual([skyOf(back).id, back.daySky], [SUNNY, undefined])
	// the weather was changed for good meanwhile: that one stays
	const changed = travel(apply(structuredClone(there), { t: 'manual', op: { op: 'weather', id: '01374' } }), near.id)
	assert.deepEqual([skyOf(changed).id, changed.daySky], ['01374', undefined])
	// making camp there: the day is over, nothing changes any more
	assert.equal(skyOf(travel(g, inside, true)).id, SUNNY)
})

test('Storm Brewing: the snow falls at once when you receive it there; entry 246.2 after ten days', () => {
	const g = stormDay(PEAK, null)
	const got = apply(g, { t: 'manual', op: { op: 'mission', id: BREWING } })
	assert.deepEqual([skyOf(got).id, got.daySky?.id], [SNOW, SUNNY])
	const entries = (since: number) => {
		let d = stormDay('01382', since)
		d = apply(d, { t: 'keep', ranger: 0 })
		return JSON.stringify(d.queue).includes('"246.2"')
	}
	assert.deepEqual([3, 2, 1].map(entries), [false, true, true])
})

// ---------------------------------------------------------------- missions (20a2): To the Summit / On the Line

const LINE = '04105'
/** Two Rangers with this side of the mission; `m` is its uid. */
const lineDay = (loc: string, side: 'A' | 'B') => {
	const g = structuredClone(newDay({ seed: 5, day: 3, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')], location: loc, terrain: 'mountain_pass', weather: SUNNY, missions: [{ id: LINE, side, day: 2 }], packs: ['SoS'] }))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	Object.assign(g, { phase: 'turns', queue: [], jobs: [] })
	for (const R of g.rangers) {
		R.deck.push(...R.fatigue.splice(0))
		R.injuries = 0
		R.energy = { AWA: 5, FIT: 5, SPI: 5, FOC: 5 }
		while (R.hand.length < 6) R.hand.push(R.deck.shift()!)
	}
	return { g, m: g.missions.find((u) => g.inst[u].id === LINE)! }
}
const lineTests = (g: Game, st: number, r = 0) => availableTests(g, r).filter((t) => t.src === st && typeof t.test === 'string' && t.test.startsWith('m'))

test('To the Summit: Snow-Capped Summit in play is the goal, once', () => {
	const { g } = lineDay(PEAK, 'A')
	assert.ok(!nudge(g).queue.some((q) => q.kind === 'guide'))
	putPathInPlay(g, SUMMIT, 0, 'draws')
	const read = (x: Game) => x.queue.concat(x.jobs as never[]).filter((q) => q.kind === 'guide' && q.entry === '1.227' && q.pack === 'SoS').length
	const met = nudge(g)
	assert.equal(read(met), 1)
	assert.equal(read(nudge(met)), 1)
})

test("On the Line: the Stanchion's four tests, each after the one above it", () => {
	const { g: g0, m } = lineDay(PEAK, 'B')
	const st = put(g0, STANCHION)
	const names = (g: Game, r = 0) => lineTests(g, st, r).map((t) => t.name)
	assert.ok(!/"k":"manual"/.test(JSON.stringify(parsedOf(LINE, 'B').tests)))
	assert.deepEqual(lineTests(g0, st).map((t) => [t.name, t.diff]), [['Climb', 2]])
	// not on the mission itself, nor anywhere but Sentinel Peak
	assert.ok(!availableTests(g0, 0).some((t) => t.src === m))
	const away = lineDay('01380', 'B')
	assert.deepEqual(lineTests(away.g, put(away.g, STANCHION)), [])
	/** Performs test k with this much added effort, then clears what the challenge card left. */
	const perform = (g: Game, k: number, extra = 9) => {
		g = structuredClone(g)
		Object.assign(g.rangers[0], { energy: { AWA: 5, FIT: 5, SPI: 5, FOC: 5 } })
		const t = apply(g, { t: 'test', ranger: 0, src: st, test: `m${m}.${k}` } as never)
		const q = t.queue[0]
		assert.ok(q.kind === 'test' && q.diff === 2)
		const x = apply(t, { t: 'commit', energy: 1, discards: [], extra } as never)
		const read = x.queue.some((p) => p.kind === 'guide' && p.entry === '1.228A') || JSON.stringify(x.jobs).includes('1.228A')
		return { x: structuredClone(Object.assign(x, { queue: [], jobs: [], phase: 'turns', lastTurn: null })) as Game, read }
	}
	const no = (g: Game, k: number, why: RegExp) => assert.match(String(tryApply(g, { t: 'test', ranger: 0, src: st, test: `m${m}.${k}` } as never).err), why)
	no(g0, 1, /Climb first/)
	const slip = perform(g0, 0, -9).x
	assert.deepEqual([names(slip), slip.rangers[0].injuries], [['Climb'], 1])
	let g = perform(g0, 0).x
	assert.deepEqual([names(g), g.rangers[0].injuries], [['Climb', 'Spot'], 0])
	// a being within reach of this Ranger, unless it's friendly or elsewhere
	const near = structuredClone(g)
	const hare = put(near, HARE)
	Object.assign(near.inst[hare], { zone: 'reach', owner: 0 })
	assert.deepEqual([names(near), names(near, 1)], [['Climb'], ['Climb', 'Spot']])
	no(near, 1, /isn't friendly/)
	g = perform(g, 1).x
	while (g.rangers[0].hand.length < 5) g.rangers[0].hand.push(g.rangers[0].deck.shift()!)
	assert.ok(names(g).includes('Visualize') && !names(g).includes('Fire'))
	const few = structuredClone(g)
	few.rangers[0].deck.push(...few.rangers[0].hand.splice(4))
	no(few, 2, /5 or more/)
	// a saved game remembers how far the Rangers got
	g = reopened(perform(g, 2).x)
	assert.ok(names(g).includes('Fire'))
	const storm = structuredClone(g)
	Object.assign(storm.inst[storm.weather[0]], { id: '01375', side: 'B' })
	assert.ok(traitsOf(storm, storm.weather[0]).includes('inclement'))
	no(storm, 3, /inclement/)
	assert.equal(perform(g, 3, -9).read, false)
	assert.equal(perform(g, 3).read, true)
})

// ---------------------------------------------------------------- mission (20a3): Beyond the Mist

/** Two Rangers with Beyond the Mist and this many Deep Fogs in play; the next challenge card has this icon. */
const mistDay = (loc: string, fogs: number, sym: 'sun' | 'mountain' | 'crest', side: 'A' | 'B' = 'A') => {
	const g = structuredClone(newDay({ seed: 5, day: 3, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')], location: loc, terrain: 'mountain_pass', weather: SUNNY, missions: [{ id: '04106', side, day: 2 }], packs: ['SoS'] }))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	Object.assign(g, { phase: 'turns', queue: [], jobs: [], pathDiscard: [], pathDeck: g.pathDeck.filter((id) => id !== FOG) })
	g.challenge.sort((a, b) => Number(CHALLENGE[b].symbol === sym) - Number(CHALLENGE[a].symbol === sym))
	return { g, fog: Array.from({ length: fogs }, () => put(g, FOG)) }
}
const clearFog = (g: Game, u: number) => {
	g = structuredClone(g)
	g.inst[u].progress = 4
	return nudge(g)
}
const at = (pile: string[]) => pile.filter((id) => id === FOG).length
const reads = (g: Game) => g.queue.concat(g.jobs as never[]).filter((q) => q.kind === 'guide' && q.entry === '1.229' && q.pack === 'SoS').length

test("Beyond the Mist: its icon lines aren't challenge effects of the mission", () => {
	for (const side of ['A', 'B'] as const) assert.deepEqual([parsedOf('04106', side).challenge, parsedOf('04106', side).abilities], [{}, []])
})

test('Beyond the Mist: a cleared Deep Fog draws a challenge card and does what its icon says', () => {
	const sun = mistDay(GROVE, 1, 'sun')
	const s = clearFog(sun.g, sun.fog[0])
	assert.ok(s.queue[0]?.kind === 'scout' && s.queue[0].deck === 'path' && s.queue[0].cards.length === 2)
	const top = s.queue[0].cards
	const seen = apply(reopened(s), { t: 'scouted', top, bottom: [] })
	assert.deepEqual([at(seen.pathDiscard), !!seen.inst[sun.fog[0]], seen.queue.length], [1, false, 0])

	// the token goes to another fog, never the one that is going
	const hill = mistDay(MISTS, 2, 'mountain')
	hill.g.rangers[0].token = hill.fog[0]
	let m = clearFog(hill.g, hill.fog[0])
	if (m.queue.length) m = apply(m, { t: 'choose', uids: [hill.fog[1]] })
	assert.deepEqual([m.rangers[0].token, at(m.pathDiscard)], [hill.fog[1], 1])
	const alone = mistDay(MISTS, 1, 'mountain')
	const a = clearFog(alone.g, alone.fog[0])
	assert.deepEqual([a.queue.length, at(a.pathDiscard)], [0, 1])

	const crest = mistDay(FACILITY, 1, 'crest', 'B')
	const c = clearFog(crest.g, crest.fog[0])
	assert.deepEqual([at(c.pathDeck), at(c.pathDiscard), !!c.inst[crest.fog[0]]], [1, 0, false])

	// elsewhere nothing is drawn
	const away = mistDay(PEAK, 1, 'crest')
	const w = clearFog(away.g, away.fog[0])
	assert.deepEqual([w.challenge.length, at(w.pathDiscard)], [away.g.challenge.length, 1])
})

test('Beyond the Mist: two Deep Fogs in the path discard, at one of its locations, is the goal, once', () => {
	for (const side of ['A', 'B'] as const) {
		const { g, fog } = mistDay(FACILITY, 2, 'mountain', side)
		const one = clearFog(g, fog[0])
		assert.equal(reads(one), 0)
		one.queue = []
		const two = clearFog(one, fog[1])
		assert.equal(reads(two), 1)
		assert.equal(reads(nudge(two)), 1)
	}
	const away = mistDay(PEAK, 0, 'sun').g
	away.pathDiscard = [FOG, FOG]
	assert.equal(reads(nudge(away)), 0)
})

// ---------------------------------------------------------------- mission (20b1): Ghost of a Chance / Silence the Storm

const [SPIRIT, CYCLONE, BALL] = ['04097', '01329', '01337']
/** Two Rangers with this side of the mission and an empty table. */
const ghostDay = (loc: string, side: 'A' | 'B') => {
	const g = structuredClone(newDay({ seed: 5, day: 3, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')], location: loc, terrain: 'nimbus', weather: SUNNY, missions: [{ id: '04107', side, day: 2 }], packs: ['SoS'] }))
	const built = g.pathDeck.concat(Object.values(g.inst).filter((i) => i.kind === 'path').map((i) => i.id))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	Object.assign(g, { phase: 'turns', queue: [], jobs: [], pathDiscard: [] })
	return { g, m: g.missions[0], built }
}
const entries = (g: Game) => g.queue.concat(g.jobs as never[]).flatMap((q) => (q.kind === 'guide' && q.pack === 'SoS' ? [q.entry] : []))
const chalOf = (g: Game, m: number, sym: 'sun' | 'mountain' | 'crest') => run(g, m, parsedOf(g.inst[m].id, g.inst[m].side).challenge[sym])
const discardIt = (g: Game, u: number) => run(g, u, { text: '', pre: [], steps: [{ k: 'discard', to: { r: 'self' } }], auto: true })

test('Ghost of a Chance and Silence the Storm: nothing by hand', () => {
	for (const side of ['A', 'B'] as const) assert.ok(!/"k":"manual"|"c":"ask"/.test(JSON.stringify(parsedOf('04107', side))))
})

test("Ghost of a Chance: Nimbus Spirit isn't cleared and gains Expand at his threshold, helped by the weather", () => {
	const { g, m } = ghostDay(MISTS, 'A')
	const s = put(g, SPIRIT)
	const expand = (x: Game) => availableTests(x, 0).filter((t) => t.name === 'Expand')
	g.inst[s].progress = 7
	assert.equal(expand(g).length, 0)
	assert.match(String(tryApply(g, { t: 'test', ranger: 0, src: s, test: `m${m}.0` } as never).err), /no longer has this test/)
	g.inst[s].progress = 8
	let x = structuredClone(nudge(g))
	assert.equal(x.inst[s]?.progress, 8)
	assert.deepEqual(expand(x).map((t) => [t.src, t.diff]), [[s, 5]])
	x.inst[x.weather[0]].tokens = 3
	x.rangers[0].energy.SPI = 3
	x = reopened(x)
	const t = apply(x, { t: 'test', ranger: 0, src: s, test: `m${m}.0` } as never)
	const q = t.queue[0]
	assert.ok(q.kind === 'test')
	assert.deepEqual(testOptions(t, q).mods.filter((o) => /weather/.test(o.label)).map((o) => o.effort), [3])
	const done = apply(t, { t: 'commit', energy: 1, discards: [], extra: 9 } as never)
	assert.equal(done.rangers[0].token, s)
	// without the mission he clears as usual
	const plain = structuredClone(g)
	plain.missions = []
	delete plain.inst[m]
	const gone = nudge(plain)
	assert.ok(!gone.inst[s] || gone.inst[s].clearing)
})

test('Ghost of a Chance: every Ranger token on him is the goal, once; the mountain moves yours to a fog', () => {
	const { g, m } = ghostDay(MISTS, 'A')
	const s = put(g, SPIRIT)
	const fog = put(g, FOG)
	g.rangers[0].token = s
	assert.deepEqual(entries(nudge(g)), [])
	let c = chalOf(g, m, 'mountain')
	if (c.queue.length) c = apply(c, { t: 'choose', uids: [fog] })
	assert.equal(c.rangers[0].token, fog)
	const off = structuredClone(g)
	off.rangers[0].token = null
	assert.equal(chalOf(off, m, 'mountain').rangers[0].token, null)
	const tired = structuredClone(g)
	tired.inst[fog].exhausted = true
	assert.equal(chalOf(tired, m, 'mountain').rangers[0].token, s)
	g.rangers[1].token = s
	const met = nudge(g)
	assert.deepEqual(entries(met), ['1.230'])
	assert.deepEqual(entries(nudge(met)), ['1.230'])
})

test('Silence the Storm: its two cards join the path deck in the Nimbus terrain only', () => {
	const has = (l: string[], id: string) => l.filter((x) => x === id).length
	const { built } = ghostDay(FACILITY, 'B')
	assert.deepEqual([has(built, BALL), has(built, CYCLONE)], [1, 1])
	const hill = newDay({ seed: 5, day: 3, rangers: [ranger('UndauntedSeeker', 'Ash')], location: FACILITY, terrain: 'mountain_pass', weather: SUNNY, missions: [{ id: '04107', side: 'B', day: 2 }], packs: ['SoS'] })
	assert.equal(has(hill.pathDeck, BALL), 0)
})

test('Silence the Storm: a storm feature leaving play powers the Regulator; 0 or 6+[per_ranger] is the goal', () => {
	const { g } = ghostDay(FACILITY, 'B')
	const reg = put(g, REGULATOR)
	assert.equal(g.inst[reg].tokens, 4)
	for (const [id, n] of [[FOG, 5], [LILACS, 5], [CYCLONE, 5], [DRIFT, 5], [BALL, 5], [GENERATOR, 4]] as const) {
		const h = structuredClone(g)
		const x = discardIt(h, put(h, id))
		assert.deepEqual([x.inst[reg].tokens, entries(x)], [n, []], CARDS[id].name)
	}
	const calm = structuredClone(g)
	calm.inst[reg].tokens = 0
	assert.deepEqual(entries(nudge(calm)), ['1.231A'])
	const hot = structuredClone(g)
	hot.inst[reg].tokens = 7
	assert.deepEqual(entries(nudge(hot)), [])
	const over = discardIt(hot, put(hot, FOG))
	assert.deepEqual([over.inst[reg].tokens, entries(over), entries(nudge(over))], [8, ['1.231B'], ['1.231B']])
	delete calm.inst[reg]
	assert.deepEqual(entries(nudge(calm)), [])
})

test('Silence the Storm: the sun finds the next storm feature, the crest costs 1 AWA or an injury', () => {
	const { g, m } = ghostDay(FACILITY, 'B')
	g.pathDeck = [GENERATOR, CYCLONE, FOG]
	const x = chalOf(g, m, 'sun')
	assert.deepEqual([x.pathDeck.slice().sort(), Object.values(x.inst).some((i) => i.id === CYCLONE)], [[FOG, GENERATOR].sort(), true])
	const there = structuredClone(g)
	const f = put(there, FOG)
	assert.equal(chalOf(there, m, 'sun').pathDeck.length, 3)
	there.inst[f].exhausted = true
	assert.equal(chalOf(there, m, 'sun').pathDeck.length, 2)

	const reg = put(g, REGULATOR)
	g.rangers[0].energy.AWA = 2
	assert.equal(chalOf(g, m, 'crest').queue.length, 0)
	g.inst[reg].tokens = 5
	const asked = chalOf(g, m, 'crest')
	const paid = answer(asked, true)
	assert.deepEqual([paid.rangers[0].energy.AWA, paid.rangers[0].injuries], [1, 0])
	assert.equal(answer(asked, false).rangers[0].injuries, 1)
	g.rangers[0].energy.AWA = 0
	assert.equal(chalOf(g, m, 'crest').rangers[0].injuries, 1)
})

// ---------------------------------------------------------------- mission (20b2): The Other Side / Crossing Over

const [LAND, GATE] = ['01315', '04092']
/** Two Rangers with this side of the mission, an empty table and the two features asked for. */
const sideDay = (side: 'A' | 'B', loc = FACILITY) => {
	const g = structuredClone(newDay({ seed: 5, day: 3, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')], location: loc, terrain: 'woods', weather: SUNNY, missions: [{ id: '04108', side, day: 2 }], packs: ['SoS'] }))
	const built = g.pathDeck.concat(Object.values(g.inst).filter((i) => i.kind === 'path').map((i) => i.id))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	Object.assign(g, { phase: 'turns', queue: [], jobs: [], pathDiscard: [] })
	return { g, m: g.missions[0], built }
}
const where = (g: Game, u: number) => [g.inst[u].zone, g.inst[u].owner]

test('The Other Side and Crossing Over: nothing by hand; The Tenebrae joins the path deck, except at The Otherwoods', () => {
	for (const side of ['A', 'B'] as const) assert.ok(!/"k":"manual"|"c":"ask"/.test(JSON.stringify(parsedOf('04108', side))))
	assert.equal(sideDay('A').built.filter((id) => id === LAND).length, 1)
	assert.equal(sideDay('A', WOODS).built.includes(LAND), false)
	assert.equal(sideDay('A', WOODS).g.queue.length, 0)
})

test('The Other Side: The Tenebrae gains Deploy while it is alone in its area', () => {
	const { g, m } = sideDay('A')
	const t = put(g, LAND)
	const deploy = (x: Game) => availableTests(x, 0).filter((o) => o.name === 'Deploy').map((o) => [o.src, o.diff])
	assert.deepEqual(deploy(g), [[t, 2]])
	const fog = put(g, FOG)
	Object.assign(g.inst[fog], { zone: g.inst[t].zone, owner: g.inst[t].owner })
	assert.deepEqual(deploy(g), [])
	assert.match(String(tryApply(g, { t: 'test', ranger: 0, src: t, test: `m${m}.0` } as never).err), /no longer has this test/)
	Object.assign(g.inst[fog], { zone: 'reach', owner: 1 })
	assert.deepEqual(deploy(g), [[t, 2]])
	let x = structuredClone(g)
	x.rangers[0].energy.FOC = 3
	x = reopened(x)
	x = apply(x, { t: 'test', ranger: 0, src: t, test: `m${m}.0` } as never)
	assert.equal(x.queue[0].kind, 'test')
	x.challenge.sort((a, b) => Math.abs(CHALLENGE[b].FOC) - Math.abs(CHALLENGE[a].FOC)) // the top card changes nothing
	x = apply(x, { t: 'commit', energy: 1, discards: [], extra: 9 } as never)
	for (let n = 0; n < 9 && x.queue.length && x.queue[0].kind !== 'guide'; n++) x = x.queue[0].kind === 'choose' ? apply(x, { t: 'choose', uids: x.queue[0].options.slice(0, x.queue[0].min) }) : answer(x, false)
	assert.deepEqual(entries(x), ['1.236'])
})

test('The Other Side: the mountain moves The Tenebrae to the fullest area, a tie is yours', () => {
	const { g, m } = sideDay('A')
	assert.equal(chalOf(g, m, 'mountain').queue.length, 0)
	const t = put(g, LAND)
	Object.assign(g.inst[t], { zone: 'along', owner: null })
	const fogs = [put(g, FOG), put(g, FOG)]
	for (const f of fogs) Object.assign(g.inst[f], { zone: 'reach', owner: 1 })
	assert.deepEqual(where(chalOf(g, m, 'mountain'), t), ['reach', 1])
	Object.assign(g.inst[fogs[0]], { zone: 'reach', owner: 0 })
	const tie = chalOf(g, m, 'mountain')
	assert.ok(tie.queue[0].kind === 'choose')
	assert.deepEqual(tie.queue[0].options, [g.location, g.rangers[0].roleUid, g.rangers[1].roleUid])
	assert.deepEqual(where(apply(tie, { t: 'choose', uids: [g.rangers[0].roleUid] }), t), ['reach', 0])
	assert.deepEqual(where(apply(tie, { t: 'choose', uids: [g.location] }), t), ['along', null])
})

test('The Other Side: the crest fatigues you by its presence or costs 1 SPI; 1 fatigue if it is exhausted', () => {
	const { g, m } = sideDay('A')
	const tired = (x: Game) => x.rangers[0].fatigue.length - g.rangers[0].fatigue.length
	assert.equal(tired(chalOf(g, m, 'crest')), 0)
	const t = put(g, LAND)
	g.rangers[0].energy.SPI = 1
	const asked = chalOf(g, m, 'crest')
	const paid = answer(asked, true)
	assert.deepEqual([paid.rangers[0].energy.SPI, tired(paid)], [0, 0])
	assert.equal(tired(answer(asked, false)), presence(g, t))
	g.rangers[0].energy.SPI = 0
	assert.equal(tired(chalOf(g, m, 'crest')), presence(g, t))
	g.inst[t].exhausted = true
	assert.equal(tired(chalOf(g, m, 'crest')), 1)
})

test('Crossing Over: The Tenebrae is persistent and the mountain brings it to the rift', () => {
	const { g, m } = sideDay('B')
	const t = put(g, LAND)
	assert.ok(keywords(g, t).includes('Persistent'))
	assert.ok(!keywords({ ...g, missions: [] }, t).includes('Persistent'))
	Object.assign(g.inst[t], { zone: 'along', owner: null })
	assert.deepEqual(where(chalOf(g, m, 'mountain'), t), ['along', null])
	const rift = put(g, GATE)
	Object.assign(g.inst[rift], { zone: 'reach', owner: 1 })
	assert.deepEqual(where(chalOf(g, m, 'mountain'), t), ['reach', 1])
})

test('Crossing Over: each refresh shows 3 challenge cards of the rift; the same icon on all 3 is entry 1.237, once', () => {
	const { g, m } = sideDay('B')
	const look = (x: Game) => run(x, m, parsedOf('04108', 'B').refresh)
	const plain = CHALLENGE.map((_, k) => k).filter((k) => !CHALLENGE[k].reshuffle)
	const suns = plain.filter((k) => CHALLENGE[k].symbol === 'sun').slice(0, 3)
	const rift = put(g, GATE)
	g.inst[rift].beats = suns
	assert.equal(look(g).queue.length, 0) // no Tenebrae
	put(g, LAND)
	g.inst[rift].beats = suns.slice(0, 2)
	assert.equal(look(g).queue.length, 0)
	g.inst[rift].beats = [...suns.slice(0, 2), plain.find((k) => CHALLENGE[k].symbol === 'crest')!]
	const no = look(g)
	assert.equal(no.queue[0].kind === 'ask' && no.queue[0].faces?.length, 3)
	assert.deepEqual(entries(apply(no, { t: 'answer', yes: false, pick: 2 })), [])
	g.inst[rift].beats = suns
	const yes = apply(JSON.parse(JSON.stringify(look(g))), { t: 'answer', yes: false, pick: 1 })
	assert.deepEqual([entries(yes), yes.inst[rift].beats], [['1.237'], suns])
	yes.queue = []
	assert.equal(look(yes).queue.length, 0)
})

// ---------------------------------------------------------------- mission (20b3a): True Colors

/** Two Rangers with True Colors and an empty table. */
const colorsDay = (loc = PEAK) => {
	const g = structuredClone(newDay({ seed: 5, day: 3, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')], location: loc, terrain: 'woods', weather: SUNNY, missions: [{ id: '04109', side: 'A', day: 2 }], packs: ['SoS'] }))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	Object.assign(g, { phase: 'turns', queue: [], jobs: [], pathDiscard: [] })
	return { g, m: g.missions[0] }
}
const shimmers = (g: Game) => Object.values(g.inst).filter((i) => i.shimmer).map((i) => i.uid)
const follow = (g: Game) => availableTests(g, 0).filter((t) => t.name === 'Follow')
const shine = (g: Game, m: number, n: number) => {
	for (let k = 0; k < n; k++) g = structuredClone(chalOf(g, m, 'sun'))
	return g
}

test('True Colors: the sun turns the top card of your deck into a shimmer, except at a pivotal location', () => {
	const { g, m } = colorsDay()
	assert.ok(!/"k":"manual"|"c":"ask"/.test(JSON.stringify(parsedOf('04109', 'A'))))
	assert.deepEqual(follow(g), [])
	const [top, next] = g.rangers[0].deck
	const x = reopened(shine(g, m, 1))
	const [u] = shimmers(x)
	assert.deepEqual([x.inst[u].id, x.inst[u].faceDown, where(x, u), x.rangers[0].deck[0]], [top, true, ['reach', 0], next])
	assert.deepEqual([typeOf(x, u), presence(x, u), nameOf(x, u), textOf(x, u), keywords(x, u)], ['Feature', 0, 'Shimmer', '', []])
	assert.deepEqual(follow(x).map((t) => [t.src, t.aspect, t.approach, t.diff]), [[u, 'FOC', 'exploration', 2]])
	assert.ok(commonTargetOk(x, 'traverse', u, 0) && !commonTargetOk(x, 'connect', u, 0))
	// discarded, it goes to its Ranger's discard pile
	const gone = discardIt(x, u)
	assert.deepEqual([gone.rangers[0].discard.at(-1), gone.pathDiscard.length], [top, 0])
	const none = structuredClone(g)
	none.rangers[0].deck = []
	assert.deepEqual(shimmers(chalOf(none, m, 'sun')), [])
	const big = colorsDay(MISTS)
	assert.deepEqual(shimmers(chalOf(big.g, big.m, 'sun')), [])
})

test('True Colors: Follow sets a shimmer aside; 2[per_ranger] of them is entry 1.232, once', () => {
	const { g, m } = colorsDay()
	let x = shine(g, m, 4)
	const all = shimmers(x)
	x.rangers[0].energy.FOC = 3
	x = reopened(x)
	let t = apply(x, { t: 'test', ranger: 0, src: all[0], test: `m${m}.0` } as never)
	assert.equal(t.queue[0].kind, 'test')
	t.challenge.sort((a, b) => Math.abs(CHALLENGE[a].FOC) - Math.abs(CHALLENGE[b].FOC))
	t = apply(t, { t: 'commit', energy: 1, discards: [], extra: 9 } as never)
	assert.deepEqual([t.inst[all[0]], t.inst[m].prey], [undefined, [x.inst[all[0]].id]])
	assert.ok(!t.rangers[0].discard.includes(x.inst[all[0]].id))
	const aside = (y: Game, u: number) => {
		y = structuredClone(y)
		addJob(y, { title: 'x', eff: parsedOf('04109').tests[0].success, src: m, ranger: 0, target: u })
		return nudge(y)
	}
	for (const u of all.slice(0, 3)) x = aside(x, u)
	assert.deepEqual([x.inst[m].prey?.length, entries(x)], [3, []])
	x = aside(x, all[3])
	assert.deepEqual([x.inst[m].prey?.length, entries(x), entries(nudge(x))], [4, ['1.232'], ['1.232']])
})

test('True Colors: the crest has you draw each shimmer within your reach or suffer 1 fatigue for it', () => {
	const { g, m } = colorsDay()
	assert.equal(chalOf(g, m, 'crest').queue.length, 0)
	const x = shine(g, m, 3)
	const [a, b, c] = shimmers(x)
	x.inst[c].owner = 1
	const asked = chalOf(x, m, 'crest')
	assert.ok(asked.queue[0].kind === 'choose')
	assert.deepEqual([asked.queue[0].options, asked.queue[0].min, asked.queue[0].max], [[a, b], 0, 2])
	const tired = (y: Game) => y.rangers[0].fatigue.length - x.rangers[0].fatigue.length
	const one = apply(asked, { t: 'choose', uids: [a] })
	assert.deepEqual([one.rangers[0].hand.at(-1), tired(one), shimmers(one)], [x.inst[a].id, 1, [b, c]])
	const none = apply(asked, { t: 'choose', uids: [] })
	assert.deepEqual([tired(none), shimmers(none)], [2, [a, b, c]])
})
