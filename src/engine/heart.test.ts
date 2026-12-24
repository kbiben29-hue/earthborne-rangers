// The Heart and the Prototype: their pulse, organs, emotions and missions (loamissions.ts, engine.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT, type Aspect } from '../data/data'
import { finishDay, newCampaign } from '../campaign/campaign'
import { apply, attachments, availableTests, equipUsed, newDay, parsedOf, putPathInPlay, testsOf, threshold, traitsOf, type DaySetup } from './engine'
import { EMOTIONS, LOA_CARDS as L } from './loamissions'
import type { Game, Inst, Intent } from './types'
import type { Sym } from './text'

const ranger = (k: string, name: string) => ({ name, role: PREBUILT[k].role, aspect: PREBUILT[k].aspect, deck: PREBUILT[k].deck })
type M = DaySetup['missions'][number]
const setup = (missions: M[], location: string, n = 1, more: Partial<DaySetup> = {}): DaySetup => ({ seed: 7, day: 5, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')].slice(0, n), location, terrain: 'cave_system', weather: '01373', missions, packs: ['Core', 'LoA'], under: { id: '03249' }, story: 'LoA', ...more })
type Answers = { choose?: number[][]; yes?: boolean[]; option?: number[]; pick?: string[]; guides?: string[]; scouted?: string[][] }
/** Answers prompts from the lists given, then with the first choice; nothing may be left to do by hand. */
function run(g: Game, a: Answers = {}): Game {
	for (let k = 0; k < 90 && g.queue.length && !g.ended; k++) {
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
		else if (h.kind === 'scout') {
			a.scouted?.push(h.cards)
			g = apply(g, { t: 'scouted', top: h.cards, bottom: [] })
		} else if (h.kind === 'pickHand') {
			const want = a.pick?.shift()
			const pile = h.from === 'list' ? h.cards! : h.from === 'hand' ? g.rangers[h.ranger].hand : g.rangers[h.ranger].discard
			const at = want ? h.options.find((i) => pile[i] === want) : undefined
			if (want) assert.notEqual(at, undefined, `${want} isn't offered`)
			g = apply(g, { t: 'pickHand', index: at ?? (h.optional ? null : h.options[0]) })
		} else {
			assert.notEqual(h.kind, 'manual', `by hand: ${h.kind === 'manual' ? `${h.title}: ${h.text}` : ''}`)
			break
		}
	}
	return g
}
/** A clean table there: no path cards in play, empty hands, plenty of energy. */
function table(missions: M[], location: string = L.drenching, n = 1, more: Partial<DaySetup> = {}, a: Answers = {}): Game {
	const g = structuredClone(run(newDay(setup(missions, location, n, more)), a))
	for (const i of Object.values(g.inst)) if (i.kind === 'path' && i.attachedTo == null) delete g.inst[i.uid]
	for (const u of g.missions) if (g.inst[u].attachedTo != null && !g.inst[g.inst[u].attachedTo!]) Object.assign(g.inst[u], { attachedTo: null, zone: 'surroundings' })
	for (const R of g.rangers) Object.assign(R, { energy: { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }, hand: [], fatigue: [] })
	return g
}
const mis = (g: Game, id: string) => g.missions.map((u) => g.inst[u]).find((m) => m.id === id)!
function put(g: Game, id: string, zone: Inst['zone'], extra: Partial<Inst> = {}): number {
	const uid = g.next++
	g.inst[uid] = { uid, id, side: 'A', exhausted: false, progress: 0, harm: 0, tokens: card(id).tokens?.n ?? 0, zone, owner: zone === 'along' ? null : 0, attachedTo: null, kind: 'path', ...extra }
	return uid
}
/** Puts a card into play the way the game does, so missions see it. */
function enter(g: Game, id: string, a: Answers = {}): { g: Game; uid: number } {
	g = structuredClone(g)
	const uid = putPathInPlay(g, id, 0, 'draws')
	return { g: run(nudged(g), a), uid }
}
const nudged = (g: Game) => apply(g, { t: 'manual', op: { op: 'note', text: 'x' } })
const nudge = (g: Game, a: Answers = {}) => run(nudged(structuredClone(g)), a)
const stack = (g: Game, a: Aspect, sym: Sym) => {
	const k = g.challenge.findIndex((c) => CHALLENGE[c][a] === 0 && CHALLENGE[c].symbol === sym && !CHALLENGE[c].reshuffle)
	const j = k >= 0 ? k : g.challenge.findIndex((c) => CHALLENGE[c].symbol === sym && !CHALLENGE[c].reshuffle)
	g.challenge.unshift(...g.challenge.splice(j, 1))
	return -CHALLENGE[g.challenge[0]][a]
}
/** Takes a challenge card with this icon (no reshuffle) out of the deck. */
const takeSym = (g: Game, sym: Sym) => g.challenge.splice(g.challenge.findIndex((c, k) => k > 0 && CHALLENGE[c].symbol === sym && !CHALLENGE[c].reshuffle), 1)[0]
/** Performs a test; the challenge card has this icon and changes nothing. */
function perform(g: Game, src: number | null, t: number | string, energy: number, o: { target?: number; sym?: Sym; a?: Answers; diff?: number; r?: number; then?: Sym[] } = {}): Game {
	g = structuredClone(apply(g, { t: 'test', ranger: o.r ?? 0, src, test: t, target: o.target ?? null, useRole: true }))
	const h = g.queue[0]
	assert.ok(h.kind === 'test')
	const extra = stack(g, h.aspect, o.sym ?? 'sun')
	g.challenge.splice(1, 0, ...(o.then ?? []).map((s) => takeSym(g, s)))
	return run(apply(g, { t: 'commit', energy, discards: [], extra, diff: o.diff ?? 0 } as Intent), o.a)
}
const testNo = (g: Game, uid: number, name: string) => testsOf(g, uid).findIndex((t) => t.name === name)
const find = (f: (c: (typeof CARDS)[string]) => boolean) => Object.values(CARDS).find((c) => c.back === 'path' && f(c))!.id
const DOE = find((c) => c.name === 'Sitka Doe')
const WOLHUND = '01262'
const clearIt = (g: Game, uid: number, a: Answers = {}, what: 'progress' | 'harm' = 'progress') => {
	g = structuredClone(g)
	g.inst[uid][what] = threshold(g, uid, what === 'harm' ? 'harm' : 'prog') as number
	return nudge(g, a)
}

const cage = (missions: M[] = [], n = 1) => {
	const g = table(missions, L.cage, n)
	const heart = put(g, L.heart, 'along', { side: 'A' })
	const doe = put(g, DOE, 'along')
	return { g, heart, doe }
}
const beats = (g: Game, u: number, ...l: Sym[]) => (g.inst[u].beats = [...(g.inst[u].beats ?? []), ...l.map((s) => takeSym(g, s))])
const total = (g: Game) => g.challenge.length + g.challengeDiscard.length + Object.values(g.inst).reduce((n, i) => n + (i.beats?.length ?? 0), 0)

test('nothing about the Heart is left to do by hand', () => {
	const hand: string[] = []
	for (const id of [L.cage, L.heart, L.prototype, L.regulator, L.injector, L.capacitor, L.guardian, ...EMOTIONS])
		for (const side of ['A', 'B'] as const) {
			if (side === 'B' && !card(id).B) continue
			const p = parsedOf(id, side)
			JSON.stringify([p.challenge, p.tests.map((t) => [t.success, t.fail]), p.arrival, p.enters, p.clear], (_, v) => {
				if (v && typeof v === 'object' && (v.k === 'manual' || v.c === 'ask')) hand.push(`${card(id).name} ${side}: ${v.text}`)
				return v
			})
		}
	assert.deepEqual(hand, [])
})
test('The Cage: the Heart itself enters play, expanded (not one of its emotions)', () => {
	for (const seed of [1, 2, 3]) {
		const g = run(newDay(setup([], L.cage, 1, { seed, terrain: 'ancient_ruins' })))
		const h = Object.values(g.inst).filter((i) => i.id === L.heart)
		assert.deepEqual(h.map((i) => [i.side, i.zone]), [['B', 'along']])
		assert.ok(!Object.values(g.inst).some((i) => EMOTIONS.includes(i.id)))
	}
})
test('The Heart: sun attaches a challenge card; the third flips it, and each one resolves while it is exhausted', () => {
	const { g, heart, doe } = cage()
	const all = total(g)
	const one = perform(g, null, 'connect', 1, { target: doe, sym: 'sun', then: ['crest'] })
	assert.deepEqual([one.inst[heart].beats?.length, one.inst[heart].side, total(one)], [1, 'A', all])
	// a Wolhund within reach resolves its own effects for the attached cards: count them in the log
	beats(g, heart, 'mountain', 'crest')
	const x = perform(g, null, 'connect', 1, { target: doe, sym: 'sun', then: ['crest'] })
	assert.deepEqual([x.inst[heart].side, x.inst[heart].beats?.length, x.inst[heart].exhausted], ['B', 0, false])
	assert.equal(x.inst[heart].harm, 0, 'exhausted: its own crest effect does not resolve')
	assert.equal(x.log.filter((l) => /challenge card resolves/.test(l)).length, 3)
	assert.equal(total(x), all)
})
test('The attached cards resolve on the other active cards', () => {
	const { g, heart, doe } = cage([{ id: '03371', side: 'B' }])
	const crumbles = mis(g, '03371')
	beats(g, heart, 'mountain', 'mountain')
	const x = perform(g, null, 'connect', 1, { target: doe, sym: 'sun', then: ['mountain'] })
	// The Cage Crumbles: 1 fracture for each mountain, after the ones it had were discarded
	assert.equal(x.inst[crumbles.uid].tokens, 3)
	x.inst[heart].beats = []
	beats(x, heart, 'crest', 'crest')
	const y = perform(x, null, 'connect', 1, { target: doe, sym: 'sun', then: ['crest'] })
	assert.equal(y.inst[crumbles.uid].tokens, 0)
	assert.equal(Object.values(y.inst).filter((i) => i.id === L.rubble).length, 3)
	const z = perform({ ...x, inst: { ...x.inst } }, crumbles.uid, 0, 2, { sym: 'crest' })
	assert.equal(z.inst[crumbles.uid].tokens, 1)
})
test('Heart (Contracted) crest: power moves, 1 harm, then 1 AWA or an injury', () => {
	const { g, heart, doe } = cage()
	const a = put(g, L.regulator, 'reach', { tokens: 1 })
	const b = put(g, L.capacitor, 'reach', { tokens: 0 })
	const x = perform(g, null, 'connect', 1, { target: doe, sym: 'crest', a: { yes: [true] } })
	assert.deepEqual([x.inst[a].tokens, x.inst[b].tokens, x.inst[heart].harm, x.rangers[0].energy.AWA, x.rangers[0].injuries], [0, 1, 1, 4, 0])
	const poor = structuredClone(g)
	poor.rangers[0].energy.AWA = 0
	assert.equal(perform(poor, null, 'connect', 1, { target: doe, sym: 'crest' }).rangers[0].injuries, 1)
	poor.rangers[0].energy.AWA = 1
	const last = perform(poor, null, 'connect', 1, { target: doe, sym: 'crest', a: { yes: [true] } })
	assert.deepEqual([last.rangers[0].energy.AWA, last.rangers[0].injuries], [0, 0], 'the last AWA is enough')
	// no power to move: nothing after ⏩
	delete g.inst[a]
	const dry = perform(g, null, 'connect', 1, { target: doe, sym: 'crest' })
	assert.deepEqual([dry.inst[heart].harm, dry.rangers[0].injuries, dry.rangers[0].energy.AWA], [1, 0, 5])
})
test('Beat Regulator: only 1 card resolves, and Stimulate discards one', () => {
	const { g, heart, doe } = cage([{ id: '03371', side: 'B' }])
	const reg = put(g, L.regulator, 'reach', { tokens: 1 })
	beats(g, heart, 'mountain', 'mountain')
	const x = perform(g, null, 'connect', 1, { target: doe, sym: 'sun', then: ['mountain'], a: { option: [1] } })
	assert.equal(mis(x, '03371').tokens, 1)
	assert.ok(!x.regulated)
	const y = perform(g, reg, 0, 1, { sym: 'mountain', a: { option: [1] } })
	assert.deepEqual([y.inst[heart].beats?.length, y.inst[reg].tokens], [1, 0])
	assert.equal(total(y), total(g))
})
test('Nutrient Injector and Vagus Capacitor', () => {
	const { g, heart, doe } = cage()
	g.inst[heart].side = 'B'
	const inj = put(g, L.injector, 'reach', { tokens: 1 })
	g.inst[heart].harm = 1
	const x = perform(g, null, 'connect', 1, { target: doe, sym: 'crest' })
	assert.deepEqual([x.inst[heart].harm, x.inst[heart].beats?.length ?? 0], [0, 0])
	const y = perform(x, null, 'connect', 1, { target: doe, sym: 'crest', then: ['sun'] })
	assert.equal(y.inst[heart].beats?.length, 1)
	delete g.inst[inj]
	const v = put(g, L.capacitor, 'reach', { tokens: 1 })
	g.rangers[0].token = v
	const pay = perform(g, null, 'connect', 1, { target: doe, sym: 'crest', a: { yes: [true] } })
	assert.deepEqual([pay.inst[v].tokens, pay.rangers[0].injuries], [0, 0])
	g.inst[v].tokens = 0
	assert.equal(perform(g, null, 'connect', 1, { target: doe, sym: 'crest' }).rangers[0].injuries, 1)
})
test('Emotions: they grip the Heart, move to another organ, and come back', () => {
	const { g, heart, doe } = cage()
	const reg = put(g, L.regulator, 'reach', { tokens: 1 })
	const e = enter(g, EMOTIONS[2])
	assert.equal(e.g.inst[e.uid].attachedTo, heart)
	const moved = perform(e.g, e.uid, 0, 3, { sym: 'mountain' })
	assert.equal(moved.inst[e.uid].attachedTo, reg)
	const keep = perform(moved, null, 'connect', 1, { target: doe, sym: 'sun', then: ['crest'], a: { yes: [true] } })
	assert.deepEqual([keep.inst[e.uid].attachedTo, keep.inst[reg].tokens], [reg, 0])
	keep.inst[heart].beats = []
	keep.rangers[0].energy.SPI = 5
	const back = perform(keep, null, 'connect', 1, { target: doe, sym: 'sun', then: ['crest'] })
	assert.equal(back.inst[e.uid].attachedTo, heart)
	// Sorrow drains power only
	back.inst[heart].side = 'B'
	const reg2 = back.inst[reg]
	reg2.tokens = 2
	back.inst[back.weather[0]].tokens = 3
	const s = perform(back, null, 'connect', 1, { target: doe, sym: 'crest' })
	assert.deepEqual([s.inst[reg].tokens, s.inst[s.weather[0]].tokens], [1, 3])
})
test('The Heart cannot be discarded by a card, and killing it ends the day', () => {
	const { g, heart } = cage([{ id: '03367' }, { id: '03377' }])
	const guides: string[] = []
	const x = clearIt(g, heart, { guides }, 'harm')
	assert.deepEqual([guides, !!x.ended, x.wrote, x.missions.length], [['140'], true, ['KILLED THE HEART'], 0])
	const c = { ...newCampaign('T', [{ ...ranger('UndauntedSeeker', 'Ash'), setAside: [] }], ['LoA'], 'LoA'), day: 5, dayEntries: { 6: ['199.2'], 7: ['199.3', '12'] }, missions: [{ id: '03367', side: 'A' as const, day: 1, note: '', boxes: 0 }, { id: '03377', side: 'A' as const, day: 1, note: '', boxes: 0 }] }
	const n = finishDay(c, x)
	assert.deepEqual([n.dayEntries, n.missions, n.events.includes('KILLED THE HEART')], [{ 6: ['1.129'], 7: ['12'] }, [], true])
	const next = run(newDay(setup([], L.cage, 1, { day: 6, entries: ['1.129'], events: n.events })))
	assert.ok(!Object.values(next.inst).some((i) => i.id === L.heart))
	assert.ok(mis(next, '03372'))
	assert.ok(finishDay(n, apply(next, { t: 'endDay', reason: 'x' })).missions.some((m) => m.id === '03372'))
})
test('Heart Attack: machines can be sabotaged; cleared by harm, they add up on the Heart', () => {
	const { g, heart } = cage([{ id: '03367', side: 'B' }])
	const gd = put(g, L.guardian, 'reach')
	const x = perform(g, gd, testNo(g, gd, 'Sabotage'), 4, { sym: 'mountain' })
	assert.equal(x.inst[gd].harm, 2)
	assert.ok(!testsOf(g, heart).length)
	const y = clearIt(x, gd, {}, 'harm')
	assert.equal(y.inst[heart].marks?.sabotage, 1)
	y.inst[heart].marks = { sabotage: 3 }
	const guides: string[] = []
	const z = nudge(y, { guides })
	assert.deepEqual([guides, !!z.ended, z.wrote], [['1.125'], true, ['KILLED THE HEART']])
})
test('To the Heart of It, at the Cage: what you did decides the missions', () => {
	const at = (events: string[], a: Answers) => run(newDay(setup([{ id: '03367' }], L.cage, 2, { events })), a)
	const both = at(['Consulted the Spirits', 'JURY RIGGED A SOLUTION'], { option: [1] })
	const all = [...both.pathDeck, ...both.pathDiscard, ...Object.values(both.inst).map((i) => i.id)]
	assert.equal(all.filter((id) => id === L.guardian).length, 2)
	assert.ok(EMOTIONS.every((id) => all.includes(id)))
	assert.deepEqual([mis(both, '03370').side, mis(both, '03371').side], ['A', 'A'])
	const spirits = at(['CONSULTED THE SPIRITS'], { option: [1, 0] })
	assert.deepEqual([mis(spirits, '03370').side, mis(spirits, '03371').side], ['A', 'B'])
	const rigged = at([], { option: [1, 3] })
	assert.deepEqual([mis(rigged, '03370').side, mis(rigged, '03371').side], ['B', 'A'])
	assert.ok(![...rigged.pathDeck, ...rigged.pathDiscard].some((id) => EMOTIONS.includes(id)))
	const none = at([], { option: [1, 0] })
	assert.deepEqual(none.missions.map((u) => [none.inst[u].id, none.inst[u].side]), [['03367', 'B']])
	assert.deepEqual(at([], { option: [0] }).missions.length, 1)
	const camp = at([], { option: [2] })
	assert.ok(camp.ended?.camp)
	const c = { ...newCampaign('T', [{ ...ranger('UndauntedSeeker', 'Ash'), setAside: [] }], ['LoA'], 'LoA'), missions: [{ id: '03367', side: 'A' as const, day: 1, note: '', boxes: 0 }] }
	assert.deepEqual(finishDay(c, apply(none, { t: 'endDay', reason: 'x' })).missions.map((m) => [m.id, m.side]), [['03367', 'B']])
	const lost = apply(both, { t: 'endDay', reason: 'x' })
	assert.deepEqual([lost.ended?.entries?.map((e) => e.entry), lost.wrote], [['1.125a'], ['KILLED THE HEART']])
})
test('Cardiac Therapy, then Clear!: the heart is saved', () => {
	const { g, heart } = cage([{ id: '03370' }, { id: '03371' }])
	const reg = put(g, L.regulator, 'reach')
	for (const id of EMOTIONS) put(g, id, 'attached', { attachedTo: reg, owner: null })
	assert.equal(testsOf(g, heart).length, 0)
	const x = clearIt(g, reg)
	assert.deepEqual(attachments(x, mis(x, '03370').uid).map((i) => i.faceDown), [true, true, true, true])
	const guides: string[] = []
	const half = perform(x, heart, testNo(x, heart, 'Revitalize'), 3, { sym: 'mountain', a: { guides, yes: [true] } })
	assert.deepEqual([guides, half.missions.length, half.ended], [['1.126'], 1, undefined])
	const quit = perform(x, heart, 0, 3, { sym: 'mountain', a: { yes: [false] } })
	assert.deepEqual([quit.wrote, quit.ended?.entries?.map((e) => e.entry), quit.tomorrow], [['SILENCED THE HEART'], ['1.126a'], ['1.129']])
	for (const id of [L.regulator, L.injector, L.capacitor]) put(half, id, 'along', { exhausted: true, tokens: 1 })
	Object.assign(half.rangers[0].energy, { FIT: 5 })
	const saved = perform(half, heart, testNo(half, heart, 'Climb'), 3, { sym: 'mountain', a: { guides, yes: [false] } })
	assert.ok(guides.includes('1.127') && guides.includes('1.128'))
	assert.deepEqual([saved.wrote, saved.ended, saved.missions.map((u) => saved.inst[u].id)], [['SAVED THE HEART'], undefined, ['03358']])
	const later = newDay(setup([], L.drenching, 1, { events: ['SAVED THE HEART'] }))
	assert.ok(!later.pathDeck.includes('03340'))
})
test('With The Cage Crumbles, the heart can only be silenced', () => {
	const { g, heart } = cage([{ id: '03371' }, { id: '03370', side: 'B' }])
	for (const id of [L.regulator, L.injector, L.capacitor]) put(g, id, 'along', { exhausted: true, tokens: 1 })
	const x = perform(g, heart, testNo(g, heart, 'Climb'), 3, { sym: 'crest' })
	assert.deepEqual([x.wrote, !!x.ended], [['SILENCED THE HEART'], true])
})
test('Overgrown: vines on the Prototype, pulled onto flora until none are left', () => {
	const start = run(newDay(setup([{ id: '03369' }], L.verdant, 2)))
	const p0 = Object.values(start.inst).find((i) => i.id === L.prototype)!
	assert.deepEqual([p0.side, p0.vines], ['A', 5])
	const g = table([{ id: '03369' }], L.verdant)
	const p = put(g, L.prototype, 'along', { vines: 3 })
	const v = put(g, L.verdessian, 'reach')
	const m = mis(g, '03369').uid
	const x = perform(g, m, 0, 1, { sym: 'mountain' })
	assert.deepEqual([x.inst[p].vines, x.inst[v].vines], [2, 1])
	const guides: string[] = []
	const y = clearIt(x, v, { guides })
	assert.ok(guides[0] === '1.121' && guides.includes('1.122'))
	assert.deepEqual([y.inst[p].vines, y.inst[v].vines, y.inst[v].progress], [0, 3, 0])
	const jr = mis(y, '03369')
	assert.deepEqual([jr.side, jr.zone, jr.owner], ['B', 'player', 0])
	assert.ok(!testsOf(y, m).length)
	// 2 or more vines within reach: 1 fatigue
	const d = put(x, DOE, 'along')
	x.inst[v].vines = 2
	x.inst[v].exhausted = true
	x.rangers[0].fatigue = []
	x.rangers[0].energy.SPI = 5
	assert.equal(perform(x, null, 'connect', 1, { target: d, sym: 'sun', then: ['crest'] }).rangers[0].fatigue.length, 1)
})
test('Jury Rigged: one of each component, heavier each time, then Combine', () => {
	let g = table([{ id: '03369', side: 'B', boxes: 0 }], L.drenching)
	const m = mis(g, '03369').uid
	assert.equal(g.inst[m].zone, 'player')
	const base = equipUsed(g, 0)
	const mushrooms = Object.values(CARDS).filter((c) => /Fungus/.test(c.traits ?? '') && c.type === 'Feature' && c.prog && c.pack === 'LoA').map((c) => c.id)
	for (const id of [L.leech, L.leech, mushrooms[0], mushrooms[1], L.circuits]) {
		const u = put(g, id, 'along')
		g.inst[u].progress = 99
		g = nudge(g)
		assert.ok(!g.inst[u], card(id).name)
	}
	assert.deepEqual([g.inst[m].boxes, g.inst[m].saved], [3, [L.leech, mushrooms[0], L.circuits]])
	assert.equal(equipUsed(g, 0), base + 3)
	const guides: string[] = []
	const x = perform(g, m, 0, 2, { sym: 'crest', a: { guides } })
	assert.deepEqual([guides, x.missions.length, x.wrote], [['1.123'], 0, ['JURY RIGGED A SOLUTION']])
})
