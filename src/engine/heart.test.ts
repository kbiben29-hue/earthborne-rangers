// The heart chapter of Legacy of the Ancestors (tables in heart.ts, heart* in engine.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT } from '../data/data'
import { finishDay, newCampaign } from '../campaign/campaign'
import { apply, attachments, availableTests, canTravel, commonTargetOk, equipLimit, equipUsed, has, newDay, putPathInPlay, travelWays, type DaySetup } from './engine'
import type { Game, Inst, Intent } from './types'

const ranger = (k: string, name: string) => ({ name, role: PREBUILT[k].role, aspect: PREBUILT[k].aspect, deck: PREBUILT[k].deck })
const setup = (n = 1, location = '01378', more: Partial<DaySetup> = {}): DaySetup => ({ seed: 7, day: 1, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')].slice(0, n), location, terrain: 'woods', weather: '01373', missions: [], ...more })
const by = (name: string) => Object.values(CARDS).find((c) => c.pack === 'Core' && c.name === name)!.id
type Answers = { pick?: string[]; choose?: number[][]; option?: number[]; yes?: boolean[]; guides?: string[] }
/** Answers prompts (from the lists, then the first choice); nothing may be left to do by hand. */
function run(g: Game, a: Answers = {}): Game {
	for (let k = 0; k < 60 && g.queue.length && !g.ended; k++) {
		const h = g.queue[0]
		if (h.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
		else if (h.kind === 'guide') {
			a.guides?.push(h.entry)
			g = apply(g, { t: 'guideRead' })
		} else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: a.choose?.shift() ?? h.options.slice(0, h.min) })
		else if (h.kind === 'ask' && h.options) {
			const o = a.option?.shift() ?? 0
			g = apply(g, { t: 'answer', yes: o === 0, pick: o })
		} else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: a.yes?.shift() ?? true })
		else if (h.kind === 'aspect') g = apply(g, { t: 'aspect', a: h.options[0] })
		else if (h.kind === 'scout') g = apply(g, { t: 'scouted', top: h.cards, bottom: [] })
		else if (h.kind === 'pickHand') {
			const want = a.pick?.shift()
			const pile = h.from === 'list' ? h.cards! : h.from === 'hand' ? g.rangers[h.ranger].hand : g.rangers[h.ranger].discard
			const at = want ? h.options.find((i) => pile[i] === want) : undefined
			if (want) assert.notEqual(at, undefined, `${card(want).name} isn't offered`)
			g = apply(g, { t: 'pickHand', index: at ?? (h.optional ? null : h.options[0]) })
		} else {
			assert.notEqual(h.kind, 'manual', `by hand: ${h.kind === 'manual' ? h.text : ''}`)
			break
		}
	}
	return g
}
/** A clean table: no path cards, empty hands, plenty of energy. */
function table(n = 1, location?: string, more: Partial<DaySetup> = {}): Game {
	const g = structuredClone(run(newDay(setup(n, location, more))))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	for (const R of g.rangers) {
		R.energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
		R.hand = []
	}
	return g
}
function put(g: Game, id: string, zone: Inst['zone'], extra: Partial<Inst> = {}): number {
	const uid = g.next++
	const path = card(id).back === 'path'
	g.inst[uid] = { uid, id, side: 'A', exhausted: false, progress: 0, harm: 0, tokens: card(id).tokens?.n ?? 0, zone, owner: zone === 'along' ? null : 0, attachedTo: null, kind: path ? 'path' : 'ranger', ...(path ? {} : { deckOf: 0 }), ...extra }
	return uid
}
const stack = (g: Game, f: (c: (typeof CHALLENGE)[number]) => boolean) => {
	g = structuredClone(g)
	const k = g.challenge.findIndex((c) => f(CHALLENGE[c]))
	assert.ok(k >= 0)
	g.challenge.unshift(...g.challenge.splice(k, 1))
	return g
}
type C = (typeof CHALLENGE)[number]
const zero = (a: 'AWA' | 'FIT' | 'FOC' | 'SPI', sym: C['symbol'] = 'sun') => (c: C) => c[a] === 0 && c.symbol === sym && !c.reshuffle
const commit = (energy: number, more: Partial<Extract<Intent, { t: 'commit' }>> = {}): Intent => ({ t: 'commit', energy, discards: [], extra: 0, ...more })
/** Performs a test with a challenge card that adds 0 (the first icon that exists), and answers what follows. */
function perform(g: Game, src: number | null, testNo: number | string, energy: number, a: Answers = {}, o: { target?: number; more?: Partial<Extract<Intent, { t: 'commit' }>>; sym?: C['symbol'] } = {}): Game {
	g = apply(g, { t: 'test', ranger: 0, src, test: testNo, target: o.target })
	const h = g.queue[0]
	assert.ok(h.kind === 'test')
	const syms = o.sym ? [o.sym] : (['sun', 'mountain', 'crest'] as const)
	const sym = syms.find((y) => g.challenge.some((c) => zero(h.aspect, y)(CHALLENGE[c])))
	g = stack(g, zero(h.aspect, sym))
	return run(apply(g, commit(energy, o.more)), a)
}
const travelPhase = (g: Game) => {
	g = structuredClone(g)
	g.inst[g.location].progress = 99
	for (const i of Object.values(g.inst)) if (has(g, i.uid, 'Obstacle')) i.exhausted = true
	for (let r = 0; r < g.rangers.length; r++) g = run(apply(g, { t: 'rest', ranger: r }))
	assert.equal(g.queue[0]?.kind, 'travel')
	return g
}

const PACKS = { packs: ['LoA'], story: 'LoA' }
const m0 = (g: Game) => g.inst[g.missions[0]]
const on = (id: string, side: 'A' | 'B' = 'A', location = '03263', n = 1, mm: object = {}) => {
	const g = table(n, location, { ...PACKS, weather: '01373', missions: [{ id, side, ...mm }] })
	if (m0(g)?.attachedTo != null && !g.inst[m0(g).attachedTo!]) Object.assign(m0(g), { attachedTo: null, zone: 'surroundings' })
	return g
}
const enter = (g: Game, id: string, area?: 'along' | 'reach') => {
	g = structuredClone(g)
	const uid = putPathInPlay(g, id, 0, 'draws', area, 'none', true)
	return { g, uid }
}
const fill = (g: Game, uid: number, what: 'progress' | 'harm', a: Answers = {}) => run(apply(g, { t: 'manual', op: { op: 'tokens', uid, what, delta: 40 } }), a)
const icon = (g: Game, sym: C['symbol'], a: Answers = {}) => {
	g = structuredClone(g)
	for (const R of g.rangers) R.energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
	return perform(g, null, 'remember', 1, a, { sym })
}
/** A test a card has because of a mission. */
const given = (g: Game, uid: number) => availableTests(g, 0).find((t) => t.src === uid && typeof t.test === 'string' && t.test.startsWith('m'))?.test
const names = (l: string[]) => l.map((id) => card(id).name)

const CAGE = '03258'
const SPHERE = '03257'
const [HEART, PROTO, REG, INJ, VAGUS] = ['03355', '03356', '03327', '03328', '03329']
const find = (g: Game, id: string) => Object.values(g.inst).find((i) => i.id === id)!
const chal = (sym: C['symbol'], reshuffle = false) => CHALLENGE.findIndex((c) => c.symbol === sym && !!c.reshuffle === reshuffle)
const up = (g: Game) => g.missions.map((u) => g.inst[u].id + g.inst[u].side).sort()
/** At the Cage with the Heart and these missions. */
const cage = (ids: [string, 'A' | 'B'][], n = 1) => {
	const g = table(n, CAGE, { ...PACKS, missions: ids.map(([id, side]) => ({ id, side })) })
	put(g, HEART, 'along')
	return g
}
/** A day's start, up to the first question that isn't a guide entry. */
const start = (location: string, more: Partial<DaySetup>, n = 1) => {
	let g = newDay(setup(n, location, { ...PACKS, ...more }))
	const guides: string[] = []
	for (let k = 0; k < 30; k++) {
		const h = g.queue[0]
		if (h?.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
		else if (h?.kind === 'guide') {
			guides.push(h.entry)
			g = apply(g, { t: 'guideRead' })
		} else break
	}
	return { g, guides }
}

test('The Heart enters play expanded at the Cage', () => {
	const g = run(newDay(setup(1, CAGE, PACKS)))
	assert.equal(find(g, HEART).side, 'B')
	assert.equal(find(g, HEART).zone, 'along')
})

test('The Heart: the third challenge card makes it flip, resolves them all and discards them', () => {
	let g = cage([])
	const h = find(g, HEART).uid
	const total = () => g.challenge.length + g.challengeDiscard.length + (g.inst[h].beats?.length ?? 0)
	const all = total()
	g = icon(g, 'sun')
	g = icon(g, 'sun')
	assert.equal(g.inst[h].beats!.length, 2)
	assert.equal(total(), all)
	assert.equal(g.inst[h].side, 'A')
	g = icon(g, 'sun')
	assert.equal(g.inst[h].side, 'B')
	assert.deepEqual(g.inst[h].beats, [])
	assert.equal(g.inst[h].exhausted, false)
	assert.equal(total(), all)
})

test('The Heart: while its cards resolve it is exhausted, and the others act', () => {
	let g = structuredClone(cage([]))
	const h = find(g, HEART).uid
	const crest = chal('crest')
	for (const c of [crest, chal('mountain')]) g.challenge.splice(g.challenge.indexOf(c), 1)
	g.inst[h].beats = [crest, chal('mountain')]
	const v = put(g, VAGUS, 'reach', { tokens: 0 })
	g.rangers[0].token = v
	const n = g.rangers[0].injuries
	g = run(apply(g, { t: 'manual', op: { op: 'flip', uid: h } }))
	assert.equal(g.rangers[0].injuries, n + 1, 'the capacitor shocks you, once')
	assert.equal(g.inst[h].harm, 0, 'its own crest effect doesn’t resolve')
	assert.deepEqual(g.inst[h].beats, [])
})

test('An attached challenge card with the reshuffle icon reshuffles the deck when it is discarded', () => {
	let g = structuredClone(cage([]))
	const h = find(g, HEART).uid
	const c = CHALLENGE.findIndex((x) => x.reshuffle)
	g.challenge.splice(g.challenge.indexOf(c), 1)
	g.challengeDiscard.push(...g.challenge.splice(0, 5))
	g.inst[h].beats = [c]
	g = run(apply(g, { t: 'manual', op: { op: 'flip', uid: h } }))
	assert.equal(g.challengeDiscard.length, 0)
	assert.equal(g.challenge.length, CHALLENGE.length)
})

test('The Heart (Contracted) crest: power moves, 1 harm, and 1 AWA or an injury', () => {
	let g = structuredClone(cage([]))
	const h = find(g, HEART).uid
	const a = put(g, REG, 'along', { tokens: 2 })
	const b = put(g, INJ, 'along', { tokens: 0 })
	g.inst[h].harm = 0
	g = icon(g, 'crest', { option: [1], yes: [false] })
	assert.equal(g.inst[a].tokens, 1)
	assert.equal(g.inst[b].tokens, 1)
	assert.equal(g.rangers[0].injuries, 1)
	// no power anywhere: the harm still comes, nothing after it
	g = structuredClone(cage([]))
	g = icon(g, 'crest')
	assert.equal(find(g, HEART).harm, 1)
	assert.equal(g.rangers[0].injuries, 0)
})

test('Beat Regulator: discards one of the Heart’s cards; with power only 1 resolves on the next flip', () => {
	let g = structuredClone(cage([]))
	const h = find(g, HEART).uid
	const r = put(g, REG, 'reach', { tokens: 2 })
	for (const c of [chal('mountain'), chal('crest')]) {
		g.challenge.splice(g.challenge.indexOf(c), 1)
		g.inst[h].beats = [...(g.inst[h].beats ?? []), c]
	}
	const p = perform(g, r, 0, 2, { option: [1] }, { sym: 'mountain' })
	assert.deepEqual(p.inst[h].beats, [chal('mountain')])
	assert.equal(p.inst[r].tokens, 1)
	const v = put(g, VAGUS, 'reach', { tokens: 0 })
	g.rangers[0].token = v
	// the sun card attached now is the third; the mountain one is chosen, so nobody is shocked
	g = icon(g, 'sun', { option: [0] })
	assert.equal(g.inst[h].side, 'B')
	assert.equal(g.rangers[0].injuries, 0)
	assert.equal(g.steady, undefined)
	assert.ok(g.log.some((l) => /only 1 of its challenge cards/.test(l)))
})

test('Nutrient Injector: heals the Heart, or gives it a challenge card', () => {
	let g = structuredClone(cage([]))
	const h = find(g, HEART)
	h.side = 'B'
	h.harm = 1
	put(g, INJ, 'reach', { tokens: 1 })
	g = icon(g, 'crest')
	assert.equal(g.inst[h.uid].harm, 0)
	g = icon(g, 'crest')
	assert.equal(g.inst[h.uid].beats!.length, 1)
})

test('The Heart cleared by harm: the day ends, everything is written down, and tomorrow is Escape!', () => {
	let g = cage([['03367', 'A'], ['03377', 'A']])
	const c0 = { ...newCampaign('x', [{ name: 'Ash', role: PREBUILT.UndauntedSeeker.role, aspect: PREBUILT.UndauntedSeeker.aspect, deck: PREBUILT.UndauntedSeeker.deck, setAside: [] }], [], 'LoA'), location: CAGE, missions: [{ id: '03367', side: 'A' as const, day: 1, note: '', boxes: 0 }], dayEntries: { 9: ['199.1', '5'] } }
	g = fill(g, find(g, HEART).uid, 'harm')
	assert.ok(g.ended)
	const c = finishDay(c0, g)
	assert.ok(c.events.some((e) => /KILLED THE HEART/.test(e)))
	assert.deepEqual(c.missions, [])
	assert.deepEqual(c.dayEntries![2], ['1.129'])
	assert.deepEqual(c.dayEntries![9], ['5'])
	const d = run(newDay(setup(1, CAGE, { ...PACKS, day: 2, entries: ['1.129'], events: c.events })))
	assert.deepEqual(up(d), ['03372A'])
	assert.equal(find(d, HEART), undefined)
	assert.equal(finishDay(c, apply(d, { t: 'endDay', reason: 'x' })).missions[0].id, '03372')
})

test('Heart Attack: sabotage the machines', () => {
	let g = cage([['03367', 'B']])
	for (let k = 0; k < 3; k++) {
		const u = put((g = structuredClone(g)), '03347', 'along')
		const t = given(g, u)!
		assert.ok(t)
		if (!k) {
			const p = perform(g, u, t, 4, {}, { sym: 'mountain', more: { extra: 1 } })
			assert.equal(p.inst[u].harm, 2)
		}
		const guides: string[] = []
		g = fill(g, u, 'harm', { guides })
		if (k < 2) assert.equal(find(g, HEART).marks!.sabotage, k + 1)
		else assert.ok(guides.includes('1.125'))
	}
	assert.ok(g.ended)
	assert.ok(g.tracker!.events.includes('KILLED THE HEART'))
	// only at the Cage
	const o = on('03367', 'B', '03263')
	assert.equal(given(o, put(o, '03347', 'along')), undefined)
})

test('To the Heart of It at the Verdant Sphere: Overgrown, the vines, and Jury Rigged', () => {
	let g = run(newDay(setup(2, SPHERE, { ...PACKS, missions: [{ id: '03367', side: 'A' }] })))
	assert.deepEqual(up(g), ['03367A', '03369A'])
	const p = find(g, PROTO)
	assert.equal(p.vines, 5)
	g = structuredClone(g)
	for (const i of Object.values(g.inst)) if (i.kind === 'path' && i.uid !== p.uid) delete g.inst[i.uid]
	const m = g.missions.find((u) => g.inst[u].id === '03369')!
	// the Verdessian helps, and stays
	const f = put(g, '03326', 'reach')
	const guides: string[] = []
	g = fill(g, f, 'progress', { guides })
	assert.ok(guides.includes('1.121'))
	assert.equal(g.inst[p.uid].vines, 3)
	assert.equal(g.inst[f].vines, 2)
	assert.equal(g.inst[f].progress, 0)
	const by: string[] = []
	fill(g, f, 'harm', { guides: by })
	assert.ok(by.includes('139'))
	for (const R of g.rangers) R.energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
	const tired = g.rangers[0].fatigue.length
	g = perform(g, m, 0, 1, {}, { sym: 'sun' })
	assert.equal(g.inst[p.uid].vines, 2)
	assert.ok(g.rangers[0].fatigue.length > tired, 'tangled')
	g = structuredClone(g)
	g.inst[p.uid].vines = 0
	g = run(apply(g, { t: 'manual', op: { op: 'note', text: '' } }), { guides })
	assert.ok(guides.includes('1.122'))
	assert.ok(up(g).includes('03369B'))
	// once done, it isn't given again
	const again = run(newDay(setup(1, SPHERE, { ...PACKS, missions: [{ id: '03367', side: 'A' }], events: ['JURY RIGGED A SOLUTION (day 3)'] })))
	assert.deepEqual(up(again), ['03367A'])
})

test('At the Cage with To the Heart of It: what you know decides the missions', () => {
	const at = (events: string[], n = 2) => {
		const { g, guides } = start(CAGE, { missions: [{ id: '03367', side: 'A' }, { id: '03377', side: 'A' }], events }, n)
		assert.ok(guides.includes('107'))
		assert.ok(g.queue[0].kind === 'ask' && g.queue[0].options!.length === 3)
		return g
	}
	const S = 'CONSULTED THE SPIRITS'
	const J = 'Completed: Jury Rigged (day 7)'
	const count = (g: Game, id: string) => [...g.pathDeck, ...g.pathDiscard, ...Object.values(g.inst).map((i) => i.id)].filter((x) => x === id).length
	let g = run(at([S, J]), { option: [1] })
	assert.deepEqual(up(g), ['03367A', '03370A', '03371A', '03377A'])
	assert.equal(count(g, '03347'), 2)
	for (const e of ['03348', '03349', '03350', '03351']) assert.equal(count(g, e), 1)
	assert.deepEqual(up(run(at([S]), { option: [1] })), ['03367A', '03370A', '03371B', '03377A'])
	g = run(at([J]), { option: [1] })
	assert.deepEqual(up(g), ['03367A', '03370B', '03371A', '03377A'])
	assert.equal(count(g, '03348'), 0)
	assert.deepEqual(up(run(at([]), { option: [1] })), ['03367B', '03377A'])
	assert.deepEqual(up(run(at([]), { option: [0] })), ['03367A', '03377A'])
	assert.equal(run(at([]), { option: [2] }).ended!.camp, true)
})

test('The emotions: attached to the Heart, moved to another organ, back again, released', () => {
	let g = cage([['03370', 'A']])
	const h = find(g, HEART).uid
	let e: number
	;({ g, uid: e } = enter(g, '03349'))
	g = run(apply(g, { t: 'manual', op: { op: 'note', text: '' } }))
	assert.equal(g.inst[e].attachedTo, h)
	const r = put((g = structuredClone(g)), REG, 'reach', { tokens: 1 })
	g = perform(g, e, 0, 4, {}, { sym: 'mountain' })
	assert.equal(g.inst[e].attachedTo, r)
	g = icon(g, 'sun')
	assert.equal(g.inst[r].tokens, 0)
	assert.equal(g.inst[e].attachedTo, r)
	const back = icon(g, 'sun')
	assert.equal(back.inst[e].attachedTo, h)
	g = fill(g, r, 'progress')
	assert.equal(g.inst[e], undefined)
	assert.deepEqual(m0(g).prey, ['03349'])
	assert.equal(given(g, h), undefined)
	// the Heart's Sorrow only takes power
	let s: number
	;({ g, uid: s } = enter(g, '03350'))
	const l = put(g, VAGUS, 'along', { tokens: 2 })
	g = run(apply(g, { t: 'manual', op: { op: 'note', text: '' } }))
	g = icon(g, 'crest')
	assert.equal(g.inst[s].attachedTo, h)
	assert.equal(g.inst[l].tokens, 1)
})

test('Cardiac Therapy: revitalize the Heart, then choose', () => {
	const ready = (more: [string, 'A' | 'B'][] = []) => {
		const g = structuredClone(cage([['03370', 'A'], ...more]))
		m0(g).prey = ['03348', '03349', '03350', '03351']
		return g
	}
	let g = ready()
	const done = (x: Game, a: Answers = {}) => perform(x, find(x, HEART).uid, given(x, find(x, HEART).uid)!, 5, a, { sym: 'mountain' })
	const a = done(g, { option: [0] })
	assert.ok(a.ended!.entries!.some((e) => e.entry === '1.126a'))
	assert.ok(!a.ended!.entries!.some((e) => e.entry === '1.125a'))
	assert.deepEqual(a.tracker!.events, ['SILENCED THE HEART'])
	const b = done(ready([['03371', 'A']]), { option: [1] })
	assert.ok(!b.ended)
	assert.deepEqual(up(b), ['03371A'])
	const c = done(ready([['03371', 'B']]))
	assert.deepEqual(c.tracker!.events, ['SILENCED THE HEART'])
	// then Clear!
	g = structuredClone(b)
	g.rangers[0].energy.FIT = 5
	assert.equal(given(g, find(g, HEART).uid), undefined)
	for (const id of [REG, INJ, VAGUS]) put(g, id, 'along', { tokens: 1 })
	const guides: string[] = []
	g = done(g, { guides, yes: [false] })
	assert.ok(guides.includes('1.127') && guides.includes('1.128'))
	assert.deepEqual(g.tracker!.events, ['SAVED THE HEART'])
	assert.deepEqual(up(g), ['03358B'])
	assert.ok(!g.ended)
	// the Guardians are gone for good
	const later = newDay(setup(1, '03263', { ...PACKS, events: ['SAVED THE HEART (day 20)'], missions: [{ id: '03366', side: 'A' }] }))
	assert.ok(!later.pathDeck.includes('03347'))
})

test('Cardiac Therapy or Clear! not completed: the Heart dies as the day ends', () => {
	const g = apply(cage([['03370', 'A'], ['03371', 'A']]), { t: 'endDay', reason: 'x' })
	assert.equal(g.ended!.entries!.filter((e) => e.entry === '1.125a').length, 1)
	assert.deepEqual(g.tracker!.events, ['KILLED THE HEART'])
})

test('The Cage Crumbles: fractures become rubble when the Heart flips', () => {
	let g = cage([['03371', 'B']], 2)
	g = icon(g, 'mountain')
	assert.equal(m0(g).tokens, 1)
	g = structuredClone(g)
	m0(g).tokens = 5
	g.lastTurn = null
	const s = perform(g, m0(g).uid, 0, 3, {}, { sym: 'sun' })
	assert.equal(m0(s).tokens, 2)
	g = run(apply(g, { t: 'manual', op: { op: 'flip', uid: find(g, HEART).uid } }))
	assert.equal(m0(g).tokens, 0)
	assert.equal(Object.values(g.inst).filter((i) => i.id === '03345').length, 2)
})

test('Jury Rigged at the Cage: completed, written down, and the question comes back', () => {
	let g = structuredClone(cage([['03367', 'A'], ['03369', 'B']]))
	const m = g.inst[g.missions[1]]
	Object.assign(m, { zone: 'player', owner: 0, boxes: 3 })
	const guides: string[] = []
	g = perform(g, m.uid, 0, 2, { guides, option: [0] }, { sym: 'mountain' })
	assert.ok(guides.includes('1.123') && guides.includes('107.1'))
	assert.deepEqual(up(g), ['03367A'])
	assert.deepEqual(g.tracker!.events, ['JURY RIGGED A SOLUTION'])
})

test('Whole days at the Cage and the Sphere leave nothing to do by hand', () => {
	const mine = /Heart|Prototype|Regulator|Injector|Capacitor|Cardiac|Clear!|Crumbles|Overgrown|Attack|Verdessian/
	const sets: [string, DaySetup['missions'], string[]][] = [
		[CAGE, [{ id: '03367', side: 'A' }], ['CONSULTED THE SPIRITS', 'JURY RIGGED A SOLUTION']],
		[CAGE, [{ id: '03367', side: 'A' }], ['CONSULTED THE SPIRITS']],
		[CAGE, [{ id: '03367', side: 'A' }], []],
		[SPHERE, [{ id: '03367', side: 'A' }], []],
	]
	let flips = 0
	for (let seed = 1; seed <= 24; seed++) {
		const [loc, missions, events] = sets[seed % 4]
		let g = newDay(setup(1 + (seed % 2), loc, { ...PACKS, seed, missions, events }))
		let x = seed
		const rnd = (n: number) => (x = (x * 1103515245 + 12345) % 2147483648) % n
		for (let k = 0; k < 400 && !g.ended; k++) {
			const h = g.queue[0]
			if (h?.kind === 'ask' && h.options?.[0] === 'Keep working on a solution') g = apply(g, { t: 'answer', yes: false, pick: 1 })
			else if (h?.kind === 'ask') {
				const p = rnd(h.options?.length ?? 2)
				g = apply(g, { t: 'answer', yes: p === 0, pick: p })
			} else if (h?.kind === 'manual') {
				assert.ok(!mine.test(h.title), `${h.title}: ${h.text}`)
				g = apply(g, { t: 'manualDone' })
			} else if (h?.kind === 'test') g = apply(g, commit(1, { extra: rnd(4) }))
			else if (h?.kind === 'travel') g = apply(g, { t: 'stay' })
			else if (h?.kind === 'equip') break
			else if (h?.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
			else if (h?.kind === 'guide') g = apply(g, { t: 'guideRead' })
			else if (h?.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(0, Math.max(h.min, Math.min(1, h.max))) })
			else if (h?.kind === 'aspect') g = apply(g, { t: 'aspect', a: h.options[0] })
			else if (h?.kind === 'scout') g = apply(g, { t: 'scouted', top: h.cards, bottom: [] })
			else if (h?.kind === 'pickHand') g = apply(g, { t: 'pickHand', index: h.options[0] ?? null })
			else {
				const r = g.rangers.findIndex((R) => !R.rested)
				if (r < 0) break
				const ts = availableTests(g, r).filter((t) => t.src != null && g.rangers[r].energy[t.aspect] > 0)
				const t = ts[rnd(ts.length || 1)]
				try {
					g = t && rnd(5) ? apply(g, { t: 'test', ranger: r, src: t.src, test: t.test }) : apply(g, { t: 'rest', ranger: r })
				} catch {
					g = apply(g, { t: 'rest', ranger: r })
				}
			}
		}
		assert.ok(g.round > 1 || g.ended, `seed ${seed} got stuck in round ${g.round}: ${g.queue[0]?.kind}`)
		flips += g.log.filter((l) => /flips to (The Heart|Prototype)/.test(l)).length
		const beats = Object.values(g.inst).reduce((n, i) => n + (i.beats?.length ?? 0), 0)
		assert.equal(g.challenge.length + g.challengeDiscard.length + beats, CHALLENGE.length)
	}
	assert.ok(flips > 5, `${flips} flips`)
})
