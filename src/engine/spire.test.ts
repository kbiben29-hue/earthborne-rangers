// Spire in Bloom: the townsfolk, places and features of the festival (spire.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CARDS, PREBUILT } from '../data/data'
import { addJob, apply, newDay, parsedOf, putPathInPlay } from './engine'
import type { Game } from './types'
import type { Effect } from './dsl'

const ranger = (k: string, name: string) => ({ name, role: PREBUILT[k].role, aspect: PREBUILT[k].aspect, deck: PREBUILT[k].deck })
const id = (n: string, pack = 'SiB') => Object.values(CARDS).find((c) => c.name === n && c.pack === pack)!.id
const CROSSING = '04002'
const BROOK = '04003'

function settle(g: Game): Game {
	for (let k = 0; k < 60 && g.queue.length; k++) {
		const h = g.queue[0]
		if (h.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
		else if (h.kind === 'guide') g = apply(g, { t: 'guideRead' })
		else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(0, h.min) })
		else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: true })
		else if (h.kind === 'manual') g = apply(g, { t: 'manualDone' })
		else if (h.kind === 'scout') g = apply(g, { t: 'scouted', top: h.cards, bottom: [] })
		else break
	}
	return g
}
/** Two Rangers at a location, with nothing else on the table. */
function table(loc = CROSSING): Game {
	let g = newDay({ seed: 5, day: 1, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')], location: loc, terrain: 'thoroughfare', weather: '01373', missions: [], packs: ['SiB'] })
	g = settle(g)
	g = structuredClone(g)
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	g.queue = []
	g.jobs = []
	for (const R of g.rangers) {
		R.deck.push(...R.fatigue.splice(0))
		R.injuries = 0
		R.token = null
		g.inst[R.roleUid].exhausted = false
	}
	return g
}
const put = (g: Game, name: string, pack?: string) => {
	const u = putPathInPlay(g, id(name, pack), 0, 'draws', 'reach')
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
const role = (g: Game) => g.inst[g.rangers[0].roleUid]

test('none of these cards is by hand any more', () => {
	for (const c of ['04002', '04003', '04004', '04006', '04007', '04008', '04009', '04010', '04011', '04012', '04013', '04014', '04015', '04016', '04017', '04018', '04029'])
		for (const s of CARDS[c].B ? (['A', 'B'] as const) : (['A'] as const)) assert.ok(!/"k":"manual"|"c":"ask"/.test(JSON.stringify(parsedOf(c, s))), CARDS[c].name)
})

test('Spire Crossing: the next human, or the next being if there is none; two ready humans lose 1 progress each', () => {
	const arrive = (deck: string[]) => {
		const g = table()
		g.pathDeck = deck
		return Object.values(run(g, g.location, parsedOf(CROSSING).arrival[0].effect).inst).filter((i) => i.kind === 'path').map((i) => i.id)
	}
	assert.deepEqual(arrive([id('Cultivated Gardens'), id('Scrounging Corvids'), id('Local Townsfolk')]), [id('Local Townsfolk')])
	assert.deepEqual(arrive([id('Cultivated Gardens'), id('Scrounging Corvids')]), [id('Scrounging Corvids')])
	assert.deepEqual(arrive([id('Cultivated Gardens')]), [])
	const g = table()
	const [a, b] = [put(g, 'Local Townsfolk'), put(g, 'Rambunctious Teens')]
	g.inst[a].progress = g.inst[b].progress = 2
	const x = run(g, g.location, parsedOf(CROSSING).challenge.sun)
	assert.deepEqual([x.inst[a].progress, x.inst[b].progress], [1, 1])
	g.inst[b].exhausted = true
	assert.equal(run(g, g.location, parsedOf(CROSSING).challenge.sun).inst[a].progress, 2)
})

test('Brookside: a successful Traverse scouts 1 path card for every 2 effort', () => {
	let g = table(BROOK)
	g.rangers[0].energy.FIT = 4
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	g = apply(g, { t: 'commit', energy: 4, discards: [], extra: 3, extras: [] })
	for (let k = 0; k < 10 && g.queue[0] && g.queue[0].kind !== 'scout'; k++) g = g.queue[0].kind === 'ask' ? apply(g, { t: 'answer', yes: true }) : g.queue[0].kind === 'choose' ? apply(g, { t: 'choose', uids: g.queue[0].options.slice(0, g.queue[0].min) }) : apply(g, { t: 'guideRead' })
	const h = g.queue[0]
	assert.ok(h?.kind === 'scout' && h.deck === 'path' && h.cards.length >= 2)
})

test('Busy Marketplace: a Ranger on it swaps any number of cards from hand', () => {
	const g = table()
	const m = put(g, 'Busy Marketplace')
	g.rangers[0].token = m
	const [hand, deck, other] = [g.rangers[0].hand.length, g.rangers[0].deck.length, g.rangers[1].hand.slice()]
	let x = apply(g, { t: 'manual', op: { op: 'tokens', uid: m, what: 'progress', delta: 4 } })
	for (const index of [0, 2]) x = apply(x, { t: 'pickHand', index })
	const h = x.queue[0]
	assert.ok(h.kind === 'pickHand' && h.ranger === 0 && !h.options.includes(0) && !h.options.includes(2))
	x = apply(JSON.parse(JSON.stringify(x)), { t: 'pickHand', index: null })
	assert.equal(x.queue.length, 0)
	assert.deepEqual([x.rangers[0].hand.length, x.rangers[0].deck.length], [hand, deck])
	assert.deepEqual(x.rangers[1].hand, other)
	assert.equal(x.inst[m], undefined)
	assert.match(x.log.join('\n'), /shuffles 2 cards from their hand/)
})

test('Peddlers and Townsfolk take 2 progress from another ready human who has some', () => {
	const g = table()
	const [p, t] = [put(g, 'Pertinacious Peddlers'), put(g, 'Local Townsfolk')]
	assert.equal(chal(g, t, 'mountain').inst[t].exhausted, false)
	g.inst[p].progress = g.inst[t].progress = 3
	assert.deepEqual([chal(g, p, 'mountain').inst[t].progress, chal(g, p, 'mountain').inst[p].progress], [1, 3])
	const x = chal(g, t, 'mountain')
	assert.deepEqual([x.inst[t].exhausted, x.inst[t].progress, x.inst[p].progress], [true, 1, 1])
})

test('Teens and the Broken Sculpture: exhaust your role, or take it; with an exhausted role there is no choice', () => {
	const g = table()
	const [t, s] = [put(g, 'Rambunctious Teens'), put(g, 'Broken Sculpture')]
	const asked = chal(g, t, 'sun')
	assert.equal(asked.queue[0].kind, 'ask')
	const yes = apply(asked, { t: 'answer', yes: true })
	assert.deepEqual([role(yes).exhausted, yes.rangers[0].fatigue.length], [true, 0])
	assert.equal(apply(asked, { t: 'answer', yes: false }).rangers[0].fatigue.length, 2)
	role(g).exhausted = true
	const tired = chal(g, t, 'sun')
	assert.deepEqual([tired.queue.length, tired.rangers[0].fatigue.length], [0, 2])
	assert.equal(chal(g, s, 'crest').rangers[0].injuries, 0)
	g.rangers[0].token = s
	assert.equal(chal(g, s, 'crest').rangers[0].injuries, 1)
})

test('Broken Sculpture: entry 207 once every Ranger token is on it; 4 progress just clears it', () => {
	const g = table()
	const s = put(g, 'Broken Sculpture')
	g.rangers[0].token = s
	assert.equal(nudge(g).queue.length, 0)
	const done = apply(g, { t: 'manual', op: { op: 'tokens', uid: s, what: 'progress', delta: 4 } })
	assert.ok(!done.inst[s] && !done.queue.length)
	g.rangers[1].token = s
	const h = nudge(g).queue[0]
	assert.ok(h.kind === 'guide' && h.entry === '207')
})

test('Etra adds 1 more progress only to another human helped by this test', () => {
	const g = table()
	const [e, t] = [put(g, 'Etra, Master of Revels'), put(g, 'Local Townsfolk')]
	g.progressTo = t
	assert.equal(chal(g, e, 'mountain').inst[t].progress, 1)
	g.progressTo = e
	assert.equal(chal(g, e, 'mountain').inst[e].progress, 0)
})

test('Festival Grounds: the last task done opens entry 205.2', () => {
	const g = table()
	const f = put(g, 'Festival Grounds')
	const help = parsedOf(g.inst[f].id).tests[0].success
	const one = run(g, f, help, 1)
	assert.deepEqual([one.inst[f].tokens, one.queue.length], [1, 0])
	const h = run(one, f, help, 1).queue[0]
	assert.ok(h.kind === 'guide' && h.entry === '205.2')
})

test('Raemon trades a supply for any energy; Corvids lose 2 birds to 3 effort', () => {
	const g = table()
	const [r, c] = [put(g, 'Raemon, Caravaneer'), put(g, 'Scrounging Corvids')]
	const sum = (x: Game) => Object.values(x.rangers[0].energy).reduce((a, b) => a + b, 0)
	let x = apply(chal(g, r, 'mountain'), { t: 'answer', yes: true })
	assert.ok(x.queue[0].kind === 'aspect')
	x = apply(x, { t: 'aspect', a: 'SPI' })
	assert.deepEqual([x.inst[r].tokens, sum(x)], [1, sum(g) + 1])
	g.inst[r].tokens = 0
	assert.equal(chal(g, r, 'mountain').queue.length, 0)
	g.inst[c].tokens = 5
	const shoo = parsedOf(g.inst[c].id).tests[0].success
	assert.deepEqual([run(g, c, shoo, 2).inst[c].tokens, run(g, c, shoo, 3).inst[c].tokens], [4, 3])
})

test('Olyv learns from every cleared path card, except at a ranger station, and spends it on another card', () => {
	for (const [loc, xp] of [[CROSSING, 1], [id('Lone Tree Station', 'Core'), 0]] as const) {
		const g = table(loc)
		const [o, t] = [put(g, 'Olyv, Ranger Aspirant'), put(g, 'Local Townsfolk')]
		assert.equal(apply(g, { t: 'manual', op: { op: 'tokens', uid: t, what: 'progress', delta: 4 } }).inst[o].tokens, xp)
		assert.equal(chal(g, o, 'sun').queue.length, 0)
		g.inst[o].tokens = 1
		const x = apply(chal(g, o, 'sun'), { t: 'answer', yes: true })
		assert.deepEqual([x.inst[o].tokens, x.inst[t].progress], [0, 1])
	}
})

test('Backalley Shortcut: Discover puts your token on it, and later may take it off', () => {
	const g = table()
	const b = put(g, 'Backalley Shortcut')
	const find = parsedOf(g.inst[b].id).tests[0].success
	const on = run(g, b, find, 2)
	assert.deepEqual([on.rangers[0].token, on.queue.length], [b, 0])
	assert.equal(apply(run(on, b, find, 2), { t: 'answer', yes: false }).rangers[0].token, null)
})
