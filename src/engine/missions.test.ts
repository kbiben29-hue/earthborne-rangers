// Core missions and weather: what they do by themselves (tables in missions.ts, missions* in engine.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT } from '../data/data'
import { finishDay, newCampaign } from '../campaign/campaign'
import { apply, attachments, equipLimit, has, newDay, nameOf, parsedOf, putPathInPlay, testOptions, zoneCards, availableTests, type DaySetup } from './engine'
import { missionChoices, missionPick } from './missions'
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

const SEEKER = by('Reclaimer Seeker')
const FLOOD = by('Flood')
const DOE = by('Sitka Doe')
const WOLHUND = by('Prowling Wolhund')
const m0 = (g: Game) => g.inst[g.missions[0]]
const on = (id: string, side: 'A' | 'B' = 'A', location = '01380', n = 1, more: Partial<DaySetup> = {}, mm: object = {}) => {
	const g = table(n, location, { missions: [{ id, side, ...mm }], ...more })
	// (the clean table took what arrival setup had it attached to)
	if (m0(g).attachedTo != null && !g.inst[m0(g).attachedTo!]) Object.assign(m0(g), { attachedTo: null, zone: 'surroundings' })
	return g
}
const enter = (g: Game, id: string, r = 0) => {
	g = structuredClone(g)
	const uid = putPathInPlay(g, id, r, 'draws', undefined, 'none')
	return { g, uid }
}
const fill = (g: Game, uid: number, what: 'progress' | 'harm', a: Answers = {}) => run(apply(g, { t: 'manual', op: { op: 'tokens', uid, what, delta: 40 } }), a)
const icon = (g: Game, sym: C['symbol'], a: Answers = {}) => {
	for (const R of g.rangers) R.energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
	return perform(g, null, 'remember', 1, a, { sym })
}
/** Challenge effects of one card, without anything else in the way. */
const guidesOf = () => [] as string[]

test('every core weather and mission effect is read (nothing left as a manual step)', () => {
	for (const c of Object.values(CARDS)) {
		if (c.pack !== 'Core' || (c.type !== 'Mission' && c.type !== 'Weather')) continue
		for (const side of ['A', 'B'] as const) {
			const p = parsedOf(c.id, side)
			const effs = [...Object.values(p.challenge), p.refresh, ...p.tests.flatMap((t) => [t.success, t.fail])].filter(Boolean)
			for (const e of effs) assert.ok(![...e!.pre, ...e!.steps].some((s) => s.k === 'manual'), `${c.name} ${side}: ${e!.text}`)
		}
	}
})

test('Howling Winds: fatigue holds the wind back; 3 wind per Ranger brings 1 more path card and the other side', () => {
	let g = table(1, undefined, { weather: '01375' })
	const w = g.weather[0]
	const f = g.rangers[0].fatigue.length
	g = icon(g, 'sun', { option: [2] })
	assert.equal(g.inst[w].tokens, 0)
	assert.equal(g.rangers[0].fatigue.length, f + 2)
	g = icon(g, 'sun', { option: [0] })
	assert.equal(g.inst[w].tokens, 2)
	const next = (g: Game) => {
		g = structuredClone(g)
		g.inst[g.location].progress = 0
		return apply(g, { t: 'rest', ranger: 0 })
	}
	let h = next(g)
	assert.equal(h.inst[w].side, 'A', '2 wind is not enough')
	g.inst[w].tokens = 3
	const before = g.log.length
	h = run(next(g))
	assert.equal(h.inst[w].side, 'B')
	assert.equal(h.inst[w].tokens, 0)
	assert.equal(h.log.slice(before).filter((l) => /^Ash draws /.test(l)).length, 2)
})

test('Gathering Storm: at 4 rain the prey move off, roles exhaust and the rain falls', () => {
	const g = table(1, undefined, { weather: '01374', weatherSide: 'B' })
	const w = g.weather[0]
	g.inst[w].tokens = 2
	const doe = put(g, DOE, 'reach')
	g.inst[g.location].progress = 0
	const before = g.log.length
	const h = run(apply(g, { t: 'rest', ranger: 0 }))
	assert.equal(h.inst[w].side, 'A')
	assert.equal(h.inst[doe].zone, 'along')
	assert.ok(h.log.slice(before).some((l) => /role is exhausted/.test(l)))
	assert.equal(h.inst[h.rangers[0].roleUid].exhausted, true, 'after the cards ready')
})

test('Electric Fog gives 1 effort to Avoid; Clinging Mist makes every test 1 harder', () => {
	let g = table(1, undefined, { weather: '01376' })
	const w = g.weather[0]
	const doe = put(g, DOE, 'reach')
	const fog = g.inst[w].tokens
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'avoid', target: doe })
	const h = g.queue[0]
	assert.ok(h.kind === 'test')
	assert.ok(testOptions(g, h).extras.some((x) => x.key === 'fog'))
	const diff = h.diff
	g = run(apply(stack(g, zero(h.aspect)), commit(1, { extras: ['fog'], diff: 9 })))
	assert.equal(g.lastTest!.base, 2)
	assert.equal(g.rangers[0].injuries, 1, 'failed: 1 injury')
	assert.ok(g.inst[w].tokens < fog)
	let b = table(1, undefined, { weather: '01376', weatherSide: 'B' })
	const d2 = put(b, DOE, 'reach')
	b = apply(b, { t: 'test', ranger: 0, src: null, test: 'avoid', target: d2 })
	assert.ok(b.queue[0].kind === 'test' && b.queue[0].diff === diff + 1)
})

test('Reclaimer Seeker mucus is kept apart from the location and brings one Polyp', () => {
	let g = table(1, '01404')
	const struts = g.inst[g.location].tokens
	put(g, SEEKER, 'reach')
	for (let k = 0; k < 3; k++) g = icon(g, 'mountain')
	assert.equal(g.inst[g.location].tokens, struts)
	assert.equal(g.inst[g.location].mucus, 0)
	assert.equal(Object.values(g.inst).filter((i) => nameOf(g, i.uid) === 'Reclaimer Polyp').length, 1)
})

test('Biscuit Delivery flips when you travel away with Hy Pimpot in play, camping or not', () => {
	for (const camp of [false, true]) {
		const g0 = on('01417', 'A', '01378')
		put(g0, '01345', 'reach')
		let g = travelPhase(g0)
		const guides = guidesOf()
		g = run(apply(g, { t: 'travel', to: card('01378').links![0].to, camp }), { guides })
		assert.equal(m0(g).side, 'B')
		if (camp) assert.equal(g.ended?.entries?.[0].entry, '1.01')
		else {
			assert.equal(guides[0], '1.01')
			assert.equal(m0(g).zone, 'player')
		}
	}
})

test('Sensor Network: attached to a feature there, 1 progress when it clears, 3 check a bubble', () => {
	let { g, uid } = enter(on('01420', 'A', '01394'), by('Rotting Dolewood'))
	g = run(apply(g, { t: 'manual', op: { op: 'note', text: '' } }), { yes: [true] })
	assert.equal(m0(g).attachedTo, uid)
	// the crest effect: pay 1 FOC or it comes off
	g = structuredClone(g)
	const wol = put(g, WOLHUND, 'reach')
	const kept = icon(structuredClone(g), 'crest', { choose: [[g.rangers[0].roleUid]] })
	assert.equal(m0(kept).attachedTo, uid)
	const off = icon(structuredClone(g), 'crest', { choose: [[]] })
	assert.equal(m0(off).attachedTo, null)
	delete g.inst[wol]
	m0(g).progress = 2
	const guides = guidesOf()
	g = fill(g, uid, 'progress', { guides })
	assert.ok(g.inst[m0(g).uid], 'the mission stays')
	assert.equal(m0(g).zone, 'surroundings')
	assert.deepEqual([m0(g).progress, m0(g).boxes], [0, 1])
	assert.ok(guides.includes('1.09'))
	// not at other locations
	const e = enter(on('01420', 'A', '01380'), by('Rotting Dolewood'))
	assert.ok(!e.g.jobs.some((j) => j.title === 'Sensor Network'))
})

test('Rising Waters: clearing a flooded card shuffles the Flood back; the third reads 1.07 and the Floods go', () => {
	let g = on('01419', 'A', '01381')
	const doe = put(g, DOE, 'reach')
	const f = put(g, FLOOD, 'attached', { attachedTo: doe })
	g = fill(g, doe, 'progress')
	assert.equal(m0(g).progress, 1)
	assert.equal(g.inst[f], undefined)
	assert.ok(g.pathDeck.includes(FLOOD))
	g = structuredClone(g)
	m0(g).progress = 2
	const d2 = put(g, DOE, 'reach')
	put(g, FLOOD, 'attached', { attachedTo: d2 })
	const guides = guidesOf()
	g = fill(g, d2, 'progress', { guides })
	assert.ok(guides.includes('1.07'))
	assert.ok(!g.pathDeck.includes(FLOOD))
	assert.equal(m0(g).boxes, 1)
})

test('Trail of Vines: vines on entering flora, moved, counted within reach, and gathered', () => {
	const KELP = by('Fresh Blue Kelpweed')
	let { g, uid } = enter(on('01421'), KELP)
	assert.equal(g.inst[uid].vines, 1)
	const o = put(g, by('Rotting Dolewood'), 'along')
	const flora2 = put(g, by('Mourning Root'), 'reach')
	g = icon(g, 'mountain', { choose: [[flora2]] })
	assert.equal(g.inst[flora2].vines, 1)
	g = icon(g, 'sun', { choose: [[uid], [flora2]] })
	assert.equal(g.inst[uid].vines, 0)
	assert.equal(g.inst[flora2].vines, 2)
	assert.ok(g.inst[o])
	const guides = guidesOf()
	g = fill(g, flora2, g.inst[flora2] && card(g.inst[flora2].id).prog?.n ? 'progress' : 'harm', { guides })
	assert.ok(guides.includes('1.11'))
	assert.deepEqual([m0(g).tokens, m0(g).boxes], [0, 1])
})

test('Find the Nest: tagging a Reclaimer Seeker, then following it', () => {
	let g = on('01422')
	const s = put(g, SEEKER, 'reach')
	g = perform(g, m0(g).uid, 0, 3, {}, { sym: 'mountain' })
	assert.equal(m0(g).attachedTo, s)
	const guides = guidesOf()
	g = icon(g, 'sun', { guides })
	assert.equal(g.inst[s], undefined)
	assert.ok(guides.includes('1.15'))
	assert.equal(m0(g).attachedTo, null)
})

test('Secret Invasion: its search is only for non-pivotal locations, and finds Reclaimers', () => {
	const piv = on('01420', 'B', '01378')
	assert.ok(!availableTests(piv, 0).some((t) => t.src === m0(piv).uid))
	let g = on('01420', 'B', '01380')
	g.pathDeck = [DOE, SEEKER, WOLHUND, DOE]
	g = perform(g, m0(g).uid, 0, 2)
	assert.ok(Object.values(g.inst).some((i) => i.id === SEEKER))
	assert.deepEqual(g.pathDeck, [DOE, WOLHUND, DOE])
	const s = Object.values(g.inst).find((i) => i.id === SEEKER)!.uid
	const guides = guidesOf()
	g = fill(g, s, 'harm', { guides })
	assert.ok(guides.includes('1.10'))
	assert.equal(m0(g).boxes, 1)
})

test('Gruesome Feast: enough Reclaimers attach it to the location; travelling away reads 1.27, ending the day 1.28', () => {
	let g = on('01425', 'B', '01404')
	for (let k = 0; k < 3; k++) put(g, SEEKER, 'reach')
	g = run(apply(g, { t: 'manual', op: { op: 'note', text: '' } }))
	assert.equal(m0(g).attachedTo, g.location)
	const end = apply(g, { t: 'endDay', reason: 'x' })
	assert.deepEqual(end.ended!.entries!.map((e) => e.entry), ['1.28'])
	const guides = guidesOf()
	g = structuredClone(g)
	g.inst[g.location].progress = 99
	g.inst[g.location].tokens = 0
	for (const i of Object.values(g.inst)) if (i.kind === 'path') i.exhausted = true
	g = run(apply(g, { t: 'rest', ranger: 0 }))
	assert.equal(g.queue[0]?.kind, 'travel')
	g = run(apply(g, { t: 'travel', to: '01408', camp: false }), { guides })
	assert.ok(guides.includes('1.27'))
	assert.equal(m0(g).attachedTo, null)
	assert.equal(m0(g).zone, 'surroundings')
})

test('Invasion adds Reclaimers by destination and days since', () => {
	const seekers = (id: string, side: 'A' | 'B', loc: string, day: number) => newDay(setup(1, loc, { day, missions: [{ id, side, day: 1 }] })).pathDeck.filter((x) => x === SEEKER).length
	assert.equal(seekers('01426', 'A', '01410', 2), 3)
	assert.equal(seekers('01426', 'A', '01406', 2), 0)
	assert.equal(seekers('01426', 'A', '01406', 4), 3)
	assert.equal(seekers('01426', 'A', '01380', 4), 0)
	assert.equal(seekers('01426', 'A', '01380', 6), 3)
	assert.equal(seekers('01426', 'B', '01380', 1), 1)
	assert.equal(seekers('01426', 'B', '01380', 7), 3)
	assert.equal(seekers('01426', 'B', '01395', 4), 2)
})

test('Accommodation: tokens the Mulcher lets go of gather on the mission; helping Kordo instead drops them', () => {
	const MULCHER = by('Caustic Mulcher')
	let g = on('01418')
	const mu = put(g, MULCHER, 'reach')
	g.rangers[0].token = mu
	const guides = guidesOf()
	const first = m0(g).uid
	g = perform(g, mu, 0, 3, { guides })
	assert.ok(guides.includes('1.40'))
	assert.ok(!g.inst[first], 'the entry completes it')
	g = on('01418')
	put(g, MULCHER, 'reach')
	g.rangers[0].token = m0(g).uid
	g = apply(g, { t: 'manual', op: { op: 'flip', uid: m0(g).uid } })
	assert.equal(g.rangers[0].token, null)
	const g2 = guidesOf()
	fill(g, mu, 'harm', { guides: g2 })
	assert.ok(g2.includes('1.41'))
})

test('Lure: prey is set aside, 5 presence draws the predator out, and Confront has its own endings', () => {
	const QUIET = '01327'
	let g = on('01428', 'A', '01380', 1, {}, { subject: QUIET })
	assert.ok(!g.pathDeck.includes(QUIET), 'the subject is under the mission')
	let n = 0
	while (n < 5) {
		g = structuredClone(g)
		const d = put(g, DOE, 'reach')
		n += Number(card(DOE).presence)
		g = fill(g, d, 'harm')
	}
	assert.ok(!g.pathDiscard.includes(DOE))
	g = travelPhase(g)
	const guides = guidesOf()
	g = run(apply(g, { t: 'travel', to: card('01380').links!.find((l) => l.path !== 'river' && l.to.startsWith('01'))!.to, camp: false }), { guides })
	assert.ok(guides.includes('1.42'))
	assert.ok(!guides.includes(parsedOf(QUIET).guide!), 'her own entry is not read')
	assert.equal(m0(g).side, 'B')
	const q = Object.values(g.inst).find((i) => i.id === QUIET)!
	assert.equal(q.zone, 'reach')
	for (const [how, e] of [['progress', '1.43'], ['harm', '1.44']] as const) {
		const gs = guidesOf()
		fill(structuredClone(g), q.uid, how, { guides: gs })
		assert.ok(gs.includes(e), how)
	}
	// unfinished: tomorrow it's Lure again
	const c = newCampaign('x', [])
	c.missions = [{ id: '01428', side: 'A', subject: QUIET, day: 1, note: '', boxes: 0 }]
	assert.equal(finishDay(c, apply(g, { t: 'endDay', reason: 'x' })).missions[0].side, 'A')
})

test('Lure: two active predators cost 1 set-aside prey, and nothing happens without any', () => {
	for (const prey of [[], [DOE]]) {
		let g = on('01428', 'A', '01380', 1, {}, { subject: '01327' })
		m0(g).prey = prey.slice()
		// (away from each other's own effects: only the mission's)
		const a = put(g, WOLHUND, 'along')
		const b = put(g, by('Pouncing Atrox'), 'along')
		const n = g.log.length
		g = icon(g, 'crest')
		assert.equal(g.log.slice(n).some((l) => /is lost/.test(l)), prey.length > 0)
		assert.equal(m0(g).prey!.length, 0)
		if (prey.length) assert.ok(g.inst[a].exhausted && g.inst[b].exhausted)
	}
})

test('Thunderhead: progress comes off path cards and the location', () => {
	let g = table(1, '01380', { weather: '01375', weatherSide: 'B' })
	const doe = put(g, DOE, 'along', { progress: 2 })
	g.inst[g.location].progress = 2
	g = icon(g, 'sun')
	assert.equal(g.inst[doe].progress, 1)
	assert.equal(g.inst[g.location].progress, 1)
})

test('Search → Rescue: trail tokens, the person joins you, is carried, and is safe at a Ranger Station', () => {
	const LUNN = '01338'
	let { g, uid } = enter(on('01429', 'A', '01380', 1, {}, { subject: LUNN }), by('Rotting Dolewood'))
	assert.equal(g.inst[uid].trails, 2)
	const f2 = put(g, by('Rotting Dolewood'), 'along', { trails: 2 })
	g = fill(g, uid, 'progress')
	assert.equal(m0(g).tokens, 2)
	const guides = guidesOf()
	g = fill(g, f2, 'progress', { guides })
	assert.ok(guides.includes('1.45'))
	assert.equal(m0(g).side, 'B')
	const lunn = Object.values(g.inst).find((i) => i.id === LUNN)!
	assert.equal(m0(g).attachedTo, lunn.uid)
	assert.ok(has(g, lunn.uid, 'Persistent'))
	g = fill(g, lunn.uid, 'progress')
	assert.equal(g.inst[lunn.uid]?.progress, 0, 'progress does not clear him')
	const g2 = guidesOf()
	g = fill(g, lunn.uid, 'harm', { guides: g2 })
	assert.deepEqual(g2, ['1.48a'])
	assert.equal(g.inst[lunn.uid].attachedTo, g.rangers[0].roleUid)
	assert.equal(g.inst[lunn.uid].faceDown, true)
	assert.equal(equipLimit(g, 0), 2)
	assert.ok(!g.ended)
	// the next morning
	const g3 = guidesOf()
	const d = run(newDay(setup(1, '01380', { missions: [{ id: '01429', side: 'B', subject: LUNN }] })), { guides: g3 })
	assert.ok(g3.includes('1.47'))
	const l2 = Object.values(d.inst).find((i) => i.id === LUNN)!
	assert.equal(attachments(d, l2.uid)[0].id, '01429')
	const done = apply(d, { t: 'manual', op: { op: 'removeMission', uid: m0(d).uid } })
	assert.ok(!Object.values(done.inst).some((i) => i.id === LUNN))
})

test('Journey and Rescue: arriving', () => {
	const from = Object.values(CARDS).find((c) => c.type === 'Location' && c.pack === 'Core' && c.links?.some((l) => l.to === '01378' && l.path !== 'river') && !c.pivotal)!
	const go = (id: string, side: 'A' | 'B', subject: string) => {
		const guides = guidesOf()
		const g = travelPhase(on(id, side, from.id, 1, {}, { subject }))
		run(apply(g, { t: 'travel', to: '01378', camp: false }), { guides })
		return guides
	}
	assert.ok(go('01414', 'A', '01378').includes('1.50'))
	assert.ok(!go('01414', 'A', '01385').includes('1.50'))
	assert.ok(go('01429', 'B', '01338').includes('1.46'))
})

test('Washed Away: a Reclaimer swept off by a Flood is progress, not fatigue', () => {
	let g = on('01424', 'B', '01410')
	const s = put(g, SEEKER, 'along')
	put(g, FLOOD, 'attached', { attachedTo: s, tokens: 9 })
	put(g, DOE, 'along')
	const f = g.rangers[0].fatigue.length
	g = icon(g, 'crest')
	assert.equal(m0(g).progress, 1)
	assert.equal(g.inst[s], undefined)
	assert.ok(!g.log.some((l) => /suffers 3 fatigue/.test(l)))
	assert.ok(g.rangers[0].fatigue.length >= f)
})

test('The Fall of Spire: collapse, and the three groups', () => {
	let g = on('01427', 'B', '01385')
	put(g, SEEKER, 'along', { exhausted: true })
	put(g, by('Reclaimer Polyp'), 'along', { exhausted: true, harm: 0 })
	const t = put(g, by('Rotting Dolewood'), 'along')
	g = icon(g, 'crest', { choose: [[t]] })
	assert.equal(g.inst[t]?.harm ?? 2, 2)
	for (const id of ['01361', '01362', '01363']) {
		g = structuredClone(g)
		g = fill(g, put(g, id, 'reach'), 'progress')
	}
	assert.equal(m0(g).saved?.length, 3)
	g = travelPhase(g)
	g = apply(g, { t: 'travel', to: card('01385').links!.find((l) => l.path !== 'river' && l.to.startsWith('01'))!.to, camp: false })
	assert.ok(g.queue.some((q) => q.kind === 'guide' && q.entry === '1.30'))
})

test('end of the day: bubbles, completed missions and new sides reach the tracker', () => {
	const c = newCampaign('x', [])
	c.missions = [
		{ id: '01427', side: 'A', day: 1, note: '', boxes: 1 },
		{ id: '01414', side: 'A', subject: '01385', day: 1, note: '', boxes: 0 },
	]
	let g = run(newDay(setup(1, '01380', { missions: c.missions })))
	g = apply(g, { t: 'manual', op: { op: 'removeMission', uid: g.missions[1] } })
	const n = finishDay(c, apply(g, { t: 'endDay', reason: 'x' }))
	assert.deepEqual(n.missions.map((m) => [m.id, m.boxes]), [['01427', 2]])
	assert.match(n.events.at(-1)!, /Completed: Journey \(Spire\)/)
})

test('Arcology Archaeology and Helping Hand', () => {
	let g = on('01430', 'A', '01380', 1, {}, { boxes: 1 })
	const ruin = Object.values(CARDS).find((c) => c.pack === 'Core' && c.back === 'path' && /Ruin/.test(c.traits ?? '') && c.type === 'Feature' && c.prog?.n)!
	const guides = guidesOf()
	g = structuredClone(g)
	g = fill(g, put(g, ruin.id, 'along'), 'progress', { guides })
	assert.ok(guides.includes('1.49'))
	assert.equal(m0(g).boxes, 2)
	let h = table()
	const k = put(h, '01342', 'reach')
	h = run(apply(h, { t: 'manual', op: { op: 'mission', id: '01415' } }))
	assert.equal(Object.values(h.inst).find((i) => i.id === '01415')?.attachedTo, k)
	assert.ok(has(h, k, 'Persistent'))
})

test('the list of missions names both sides and every subject', () => {
	const l = missionChoices(['Core'])
	const names = l.map((x) => x.label)
	for (const n of ['Journey (Spire)', 'Lure (Umbra)', 'Rescue (Vira)', 'Watcher in the Brush', 'Washed away', 'Biscuit Delivery']) assert.ok(names.includes(n), n)
	assert.ok(!names.includes('Biscuit Basket'))
	assert.equal(new Set(names).size, names.length)
	for (const x of l) assert.deepEqual(missionPick(x.key), { id: x.pick.id, side: x.pick.side, ...(x.pick.subject ? { subject: x.pick.subject } : {}) })
})
