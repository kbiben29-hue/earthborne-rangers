// Legacy of the Ancestors missions: what they do by themselves (tables in loamissions.ts, legacy* in engine.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT } from '../data/data'
import { finishDay, newCampaign } from '../campaign/campaign'
import { apply, attachments, availableTests, canTravel, commonTargetOk, equipLimit, equipUsed, has, newDay, putPathInPlay, travelWays, type DaySetup } from './engine'
import { missionChoices } from './missions'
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

test('copies of the General cards the missions ask for', () => {
	for (const [id, n] of [['03345', 4], ['03347', 4], ['03352', 2], ['03354', 2]] as const) assert.equal(card(id).qty, n, card(id).name)
})

test('Search Below: trails underground, then Silaro is found and brought back to the Chimney', () => {
	let g = on('03361', 'A', '03263', 1, { day: 1 })
	let uid: number
	;({ g, uid } = enter(g, '03345'))
	assert.equal(g.inst[uid].trails, 2)
	g = fill(g, uid, 'progress')
	assert.equal(m0(g).tokens, 2)
	;({ g, uid } = enter(g, '03345'))
	const guides: string[] = []
	g = fill(g, uid, 'progress', { guides })
	assert.ok(guides.includes('1.102'))
	assert.equal(m0(g).side, 'B')
	const silaro = Object.values(g.inst).find((i) => i.id === '03309')!
	assert.equal(m0(g).attachedTo, silaro.uid)
	assert.ok(has(g, silaro.uid, 'Persistent'))
	let more: string[] = []
	const p = fill(g, silaro.uid, 'progress', { guides: more })
	assert.equal(p.inst[silaro.uid].progress, 0)
	assert.equal(more.length, 0, 'his entry is not read')
	more = []
	const h = fill(g, silaro.uid, 'harm', { guides: more })
	assert.ok(more.includes('1.102c'))
	assert.ok(h.inst[silaro.uid].faceDown)
	assert.equal(equipLimit(h, 0), 2)
	// not at the Chimney
	const c = enter(on('03361', 'A', '03251'), '03345')
	assert.equal(c.g.inst[c.uid].trails, undefined)
})

test('Search Below: after 2 days the next predator comes too; the next morning Silaro is back with you', () => {
	const g = on('03361', 'B', '03263', 1)
	const g2 = run(newDay(setup(1, '03263', { ...PACKS, day: 4, missions: [{ id: '03361', side: 'B', day: 3 }] })), { guides: [] })
	assert.ok(Object.values(g2.inst).some((i) => i.id === '03309' && g2.missions.some((m) => g2.inst[m].attachedTo === i.uid)))
	assert.ok(m0(g))
})

test('Survey the Depths: 3 surveys here check off this location, once', () => {
	let g = on('03362', 'A', '03259')
	const guides: string[] = []
	for (let k = 0; k < 3; k++) {
		let uid: number
		;({ g, uid } = enter(g, '03345'))
		g = run(g.queue.length ? g : apply(g, { t: 'manual', op: { op: 'note', text: '' } }), {})
		assert.equal(m0(g).attachedTo, uid)
		g = fill(g, uid, 'progress', { guides })
	}
	assert.ok(guides.includes('1.106'))
	assert.deepEqual([m0(g).tokens, m0(g).boxes, m0(g).checked], [0, 1, ['03259']])
	const e = enter(g, '03345')
	assert.equal(run(apply(e.g, { t: 'manual', op: { op: 'note', text: '' } })).inst[m0(g).uid].attachedTo, null, 'already surveyed')
})

test('Survey the Depths: surveys are lost when you travel, and the dark presses in', () => {
	let g = on('03362', 'A', '03259')
	let uid: number
	;({ g, uid } = enter(g, '03345'))
	g = run(apply(g, { t: 'manual', op: { op: 'note', text: '' } }))
	assert.ok(icon(g, 'mountain').log.includes('Ash suffers 1 fatigue from Survey the Depths ⛰.'))
	const lit = structuredClone(g)
	lit.lit = [uid]
	assert.ok(!icon(lit, 'mountain').log.includes('Ash suffers 1 fatigue from Survey the Depths ⛰.'))
	g = structuredClone(g)
	delete g.inst[uid]
	Object.assign(m0(g), { attachedTo: null, zone: 'surroundings', tokens: 2 })
	g = travelPhase(g)
	const w = travelWays(g).find((x) => !x.why)!
	g = apply(g, { t: 'travel', to: w.to, path: w.path, camp: false })
	assert.equal(m0(g).tokens, 0)
})

test('Power Up: 2 Unstable Ziggurats, their power goes to the location, and the objective tidies up', () => {
	const fresh = run(newDay(setup(1, '01398', { ...PACKS, missions: [{ id: '03362', side: 'B' }] })))
	const all = [...fresh.pathDeck, ...Object.values(fresh.inst).map((i) => i.id), ...fresh.pathDiscard]
	assert.equal(all.filter((x) => x === '03354').length, 2)
	let g = on('03362', 'B', '01398')
	let uid: number
	;({ g, uid } = enter(g, '03354'))
	assert.ok(!availableTests(g, 0).some((t) => t.src === uid && t.name === 'Redirect'))
	g.rangers[0].token = uid
	g = perform(g, uid, 1, 3)
	assert.equal(g.inst[uid].tokens, 3)
	g = icon(g, 'crest')
	assert.deepEqual([g.inst[uid].tokens, g.rangers[0].injuries], [2, 1])
	g = icon(g, 'mountain')
	assert.equal(g.inst[g.location].tokens, 0)
	g = structuredClone(g)
	g.inst[uid].tokens = 4
	const guides: string[] = []
	const p = g.inst[g.location].progress
	g = fill(g, uid, 'progress', { guides })
	assert.ok(guides.includes('1.109'))
	assert.deepEqual([g.inst[g.location].tokens, g.inst[g.location].progress], [0, p + 4])
	assert.ok(![...g.pathDeck, ...g.pathDiscard].includes('03354'))
})

test('Collapse!: which location is UNEXPLORED, a sinkhole in the Valley, FOC or fatigue', () => {
	const g = run(newDay(setup(1, '01380', { ...PACKS, missions: [{ id: '03363' }] })), { pick: [] })
	assert.equal(m0(g).place, '03259')
	assert.equal([...g.pathDeck, ...g.pathDiscard, ...Object.values(g.inst).map((i) => i.id)].filter((x) => x === '01320').length, 1)
	const t = on('03363', 'A', '03251', 1, { place: '03259' })
	const paid = icon(t, 'crest', {})
	assert.equal(paid.rangers[0].energy.FOC, 3, '1 for the test, 1 for the mission')
	const none = structuredClone(t)
	const f = none.rangers[0].fatigue.length
	none.rangers[0].energy.FOC = 0
	const h = perform(none, null, 'traverse', 1, {}, { target: none.location, sym: 'crest' })
	assert.equal(h.rangers[0].fatigue.length, f + 1)
})

test('Buried Survey Team: the rescue deck, digging, and everyone safe', () => {
	let g = on('03363', 'B', '03259', 2, { place: '03259' })
	assert.deepEqual(names(g.decks!.rescue).sort(), ['Crimson Guardian', 'Crimson Guardian', 'Harlan Vos, Explorer', 'Kal Iver, Proficient Ranger', 'Quisi Vos, Rapscallion', 'Shifting Rubble', 'Shifting Rubble'])
	g = structuredClone(g)
	g.decks!.rescue = ['03330', '03345', '03311', '03312']
	let d = perform(g, m0(g).uid, 0, 2, {})
	assert.ok(Object.values(d.inst).some((i) => i.id === '03345'), 'rubble goes on top')
	assert.deepEqual(d.decks!.rescue, ['03330', '03311', '03312'])
	const guides: string[] = []
	d = perform(structuredClone({ ...g, decks: { rescue: ['03311', '03312', '03330'] } }), m0(g).uid, 0, 1, { guides })
	const quisi = Object.values(d.inst).find((i) => i.id === '03311')!
	assert.ok(guides.includes('1.110'))
	const lost = fill(d, quisi.uid, 'harm')
	assert.ok(lost.decks!.rescue.includes('03311'))
	d = fill(d, quisi.uid, 'progress')
	assert.deepEqual(m0(d).checked, ['03311'])
	assert.ok(!d.pathDiscard.includes('03311'))
	d = structuredClone(d)
	d.lastTurn = null
	const h = putPathInPlay(d, d.decks!.rescue.splice(0, 1)[0], 0, 'digs up')
	d = run(d.queue.length ? d : apply(d, { t: 'manual', op: { op: 'note', text: '' } }))
	assert.equal(d.inst[h].progress, 4, 'Quisi is safe: Harlan gets 2 progress per Ranger')
	d = fill(d, h, 'progress')
	const kal = putPathInPlay((d = structuredClone(d)), '03330', 0, 'digs up')
	const end: string[] = []
	d = fill(d, kal, 'progress', { guides: end })
	assert.ok(end.includes('1.111'))
	assert.equal(m0(d).boxes, 3)
})

test('Breathe Easier: rubble underground gives quantum cubes; its icons do nothing on other tests', () => {
	const fresh = run(newDay(setup(1, '03263', { ...PACKS, missions: [{ id: '03364' }] })))
	assert.equal([...fresh.pathDeck, ...fresh.pathDiscard, ...Object.values(fresh.inst).map((i) => i.id)].filter((x) => x === '03345').length, 4)
	let g = on('03364')
	assert.equal(icon(g, 'sun').inst[m0(g).uid].tokens, 0)
	let uid: number
	;({ g, uid } = enter(g, '03345'))
	g = fill(stack(g, (c) => c.symbol === 'sun'), uid, 'progress')
	assert.equal(m0(g).tokens, 2)
	;({ g, uid } = enter(g, '03345'))
	const guides: string[] = []
	g = fill(stack(g, (c) => c.symbol === 'sun'), uid, 'progress', { guides })
	assert.ok(guides.includes('1.112'))
})

test('Spore Specimens: collect, spread, flip on the road, and test them with Spore Clouds', () => {
	let g = on('03365')
	let a: number, b: number
	;({ g, uid: a } = enter(g, '03286', 'along'))
	;({ g, uid: b } = enter(g, '03345', 'along'))
	assert.equal(g.inst[a].marks?.spore, 1)
	const grown = icon(g, 'mountain')
	assert.equal(grown.inst[a].marks?.spore, 2)
	const spread = icon(grown, 'sun')
	assert.deepEqual([spread.inst[a].marks?.spore, spread.inst[b].marks?.spore], [0, 2])
	const key = given(grown, a)!
	assert.ok(key)
	assert.equal(given(grown, b), undefined)
	g = perform(grown, a, key, 3)
	assert.deepEqual([g.inst[a].marks?.spore, m0(g).tokens], [0, 2])
	assert.ok(!availableTests(g, 0).some((t) => t.src === m0(g).uid))
	g = apply(g, { t: 'manual', op: { op: 'flip', uid: m0(g).uid } })
	assert.deepEqual([m0(g).side, m0(g).tokens], ['B', 2])
	const guides: string[] = []
	for (let k = 0; k < 3; k++) {
		g = structuredClone(g)
		g.lastTurn = null
		m0(g).tokens = 2
		g.rangers[0].energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
		let u: number
		;({ g, uid: u } = enter(g, '03291', 'along'))
		g = perform(g, m0(g).uid, 0, 2, { choose: [[u]] })
		const cloud = attachments(g, u).find((x) => x.id === '03352')!
		assert.ok(cloud, 'a cloud is on it')
		if (!k) {
			const puff = icon(g, 'sun')
			assert.equal(puff.inst[cloud.uid]?.tokens, 1, 'the cloud’s own effect replaces the maw’s')
			assert.ok(!icon(puff, 'sun').inst[cloud.uid], 'no spores: discarded')
		}
		g = fill(g, u, 'harm', { guides })
		assert.equal(m0(g).prey?.length, k + 1)
	}
	assert.ok(guides.includes('1.114'))
})

test('Artificial Adaptation: adapters from machines, a guardian for the greedy', () => {
	let g = on('03366')
	let a: number
	;({ g, uid: a } = enter(g, '03347', 'along'))
	assert.equal(g.inst[a].marks?.adapter, 2)
	const arc = icon(g, 'mountain')
	assert.deepEqual([arc.inst[a].marks?.adapter, arc.inst[a].tokens], [1, 3])
	const guides: string[] = []
	g = perform(g, a, given(g, a)!, 2, { guides })
	assert.ok(guides.includes('1.115'))
	assert.deepEqual([m0(g).tokens, m0(g).boxes], [0, 1])
	assert.equal(Object.values(g.inst).filter((i) => i.id === '03347').length, 2)
})

test('Assembly Required: only at Orlin’s Vault', () => {
	assert.ok(!availableTests(on('03366', 'B', '03259'), 0).some((t) => t.name === 'Assemble'))
	let g = on('03366', 'B')
	g = icon(g, 'mountain', { yes: [false] })
	assert.equal(m0(g).tokens, 1)
	g = structuredClone(g)
	g.rangers[0].energy.FOC = 5
	g = perform(g, m0(g).uid, 0, 3, {}, { sym: 'sun' })
	assert.deepEqual([m0(g).progress, m0(g).tokens], [1, 0])
})

test('Contact Nal: not yet, or the vision with the three spirits and back again', () => {
	const g = on('03368', 'A', '03263')
	const no = perform(g, m0(g).uid, 0, 1, { yes: [false] }, { sym: 'mountain' })
	assert.equal(m0(no).side, 'A')
	assert.equal(no.rangers[0].token, null)
	const deck = no.pathDeck
	let v = perform(g, m0(g).uid, 0, 1, { yes: [true] }, { sym: 'mountain' })
	assert.equal(m0(v).side, 'B')
	assert.equal(card(v.inst[v.location].id).name, 'Greenbriar Knoll')
	const nal = Object.values(v.inst).find((i) => i.id === '01344')!
	assert.equal(nal.marks?.guidance, 1)
	assert.equal(v.round, g.round + 1, 'a new round begins')
	const here = [...v.pathDeck, ...v.pathDiscard, ...Object.values(v.inst).map((i) => i.id)]
	for (const s of ['03316', '03337', '03322']) assert.ok(here.includes(s))
	const stay = fill(v, nal.uid, 'progress')
	assert.equal(stay.inst[nal.uid].progress, 0, 'she stays')
	assert.match(canTravel(v)!, /Estian spirits/)
	// the day ends in the vision: you wake up where you were, and the mission is still Contact Nal
	const over = apply(v, { t: 'endDay', reason: 'enough' })
	assert.equal(over.inst[over.location].id, '03263')
	assert.ok(over.ended!.entries!.some((e) => e.entry === '1.120a' && e.pack === 'LoA'))
	v = structuredClone(v)
	for (const i of Object.values(v.inst)) if (i.kind === 'path' && i.id !== '01344') delete v.inst[i.uid]
	for (const s of ['03316', '03337', '03322']) putPathInPlay(v, s, 0, 'draws', 'along', 'none', true)
	v.inst[v.location].progress = 99
	const guides: string[] = []
	v = run(apply(v, { t: 'rest', ranger: 0 }), { guides })
	assert.ok(guides.includes('1.120'))
	assert.equal(v.inst[v.location].id, '03263')
	assert.equal(v.missions.length, 0)
	assert.ok(v.completed!.some((c) => c.id === '03368'))
	assert.ok(deck.every((id) => [...v.pathDeck, ...v.pathDiscard, ...Object.values(v.inst).map((i) => i.id)].includes(id)))
	assert.ok(!Object.values(v.inst).some((i) => i.id === '01344'))
})

test('Jury Rigged: equipped, and the three components', () => {
	let g = on('03369', 'B')
	Object.assign(m0(g), { zone: 'player', owner: 0 })
	assert.ok(!availableTests(g, 0).some((t) => t.name === 'Combine'))
	const base = equipUsed(g, 0)
	for (const id of ['03272', '03272', '03280', '03286']) {
		let uid: number
		;({ g, uid } = enter(g, id, 'along'))
		g = fill(g, uid, 'progress')
	}
	assert.equal(m0(g).boxes, 3)
	assert.equal(equipUsed(g, 0), base + 3)
	const guides: string[] = []
	g = perform(g, m0(g).uid, 0, 1, { guides })
	assert.ok(guides.includes('1.123'))
})

test('Escape!: debris while there is less than 1 per Ranger; the end of the day', () => {
	let g = icon(on('03372', 'A', '03263', 2), 'sun')
	g = structuredClone(g)
	const n = () => Object.values(g.inst).filter((i) => i.id === '03345').length
	assert.equal(n(), 1)
	assert.ok(apply(g, { t: 'endDay', reason: 'x' }).ended!.entries!.some((e) => e.entry === '1.130'))
})

test('One Thousand Legs: camouflage, the blind, and the ride', () => {
	let g = on('03374', 'A', '03252')
	let uid: number
	;({ g, uid } = enter(g, '03345', 'along'))
	g = fill(g, uid, 'progress')
	assert.equal(m0(g).prey?.length, 1)
	const f = g.rangers[0].fatigue.length
	const tired = icon(g, 'crest')
	assert.equal(tired.rangers[0].fatigue.length, f + 1)
	const hidden = icon(g, 'crest', { pick: ['03345'] })
	assert.equal(m0(hidden).prey?.length, 0)
	g = structuredClone(g)
	m0(g).prey = ['03302', '03302', '03345']
	const guides: string[] = []
	g = icon(g, 'crest', { guides })
	assert.ok(guides.includes('1.133'))
	const bus = Object.values(g.inst).find((i) => i.id === '03314')!
	assert.deepEqual([m0(g).side, m0(g).attachedTo], ['B', bus.uid])
	g.rangers[0].energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
	const off = perform(g, null, 'connect', 4, {}, { target: bus.uid, sym: 'sun' })
	assert.equal(off.inst[bus.uid].progress, 0, 'not on it yet')
	g = perform(g, bus.uid, given(g, bus.uid)!, 1, {}, { sym: 'sun' })
	assert.equal(g.rangers[0].token, bus.uid)
	const fell = icon(g, 'mountain', { yes: [false] })
	assert.equal(fell.rangers[0].token, null)
	g = structuredClone(g)
	g.rangers[0].energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
	const riding = perform(g, null, 'connect', 4, {}, { target: bus.uid, sym: 'sun' })
	assert.ok(riding.inst[bus.uid].progress > 0)
	const end: string[] = []
	fill(g, bus.uid, 'progress', { guides: end })
	assert.deepEqual(end.filter((e) => e.startsWith('1.')), ['1.135'])
})

test('Mycelial Networking / Ghost in the Mycelia: the voice', () => {
	let g = on('03375')
	const ids: number[] = []
	const guides: string[] = []
	for (const id of ['03286', '03299', '03303']) {
		const e = enter(g, id, 'along')
		g = e.g
		ids.push(e.uid)
	}
	g = run(apply(g, { t: 'manual', op: { op: 'note', text: '' } }), { guides, choose: [[ids[0]]] })
	assert.ok(guides.includes('1.136'))
	assert.equal(m0(g).side, 'B')
	assert.equal(g.inst[ids[0]].marks?.voice, 1)
	assert.ok(commonTargetOk(g, 'connect', ids[1], 0))
	const next: string[] = []
	const c = fill(g, ids[0], 'progress', { guides: next, choose: [[ids[1]]] })
	assert.ok(next.includes('1.137'))
	assert.deepEqual([m0(c).boxes, c.inst[ids[1]].marks?.voice], [1, 1])
	const moved = icon(g, 'sun', { yes: [true], choose: [[ids[2]]] })
	assert.equal(moved.inst[ids[2]].marks?.voice, 1)
	const few = structuredClone(g)
	delete few.inst[ids[2]] // (with 3 fungi still in play the voice is found again at once)
	const lost = icon(icon(few, 'mountain'), 'crest')
	assert.equal(m0(lost).side, 'A')
})

test('At the Source / Reclaimers’ Fate: the roots at both locations', () => {
	const fresh = run(newDay(setup(2, '03269', { ...PACKS, terrain: 'cave_system', missions: [{ id: '03376' }] })))
	const all = [...fresh.pathDeck, ...fresh.pathDiscard, ...Object.values(fresh.inst).map((i) => i.id)]
	assert.ok(all.includes('03294') && all.includes('03344') && all.filter((x) => x === '03291').length === 2)
	let g = on('03376', 'B', '03265')
	const s = enter(enter(g, '01332', 'along').g, '03286', 'along')
	const seeker = Object.values(s.g.inst).find((i) => i.id === '01332')!
	s.g.inst[s.uid].exhausted = false
	const p = icon(s.g, 'mountain')
	assert.ok(p.inst[s.uid].exhausted)
	assert.equal(p.inst[seeker.uid].harm, 0, 'its presence is 0')
	let uid: number
	;({ g, uid } = enter(g, '03294', 'along'))
	const guides: string[] = []
	g = structuredClone(g)
	g.rangers[0].token = uid
	g = run(apply(g, { t: 'manual', op: { op: 'note', text: '' } }), { guides })
	assert.ok(guides.includes('1.139'))
	assert.deepEqual([m0(g).side, m0(g).checked], ['A', ['03265']])
})

test('Rattling the Cage: the morning entries', () => {
	for (const [day, e] of [[4, '196.1'], [5, null], [14, '196.6']] as const) {
		const guides: string[] = []
		run(newDay(setup(1, '03263', { ...PACKS, day, missions: [{ id: '03377', day: 1 }] })), { guides })
		assert.equal(guides.find((x) => x.startsWith('196')) ?? null, e)
	}
})

test('Following a Lead: attached to a feature that stays with you, for today only', () => {
	let g = on('03377')
	let uid: number
	;({ g, uid } = enter(g, '03345', 'along'))
	g = run(apply(g, { t: 'manual', op: { op: 'mission', id: '03359' } }))
	assert.ok(has(g, uid, 'Persistent'))
})

test('the campaign keeps which bubbles are checked, and the other side only where it is a new mission', () => {
	const c = newCampaign('x', [], ['LoA'], 'LoA')
	c.missions = [
		{ id: '03363', side: 'B', day: 1, note: '', boxes: 0, place: '03259' },
		{ id: '03374', side: 'A', day: 1, note: '', boxes: 0, subject: '03314' },
	]
	const g = table(1, '03259', { ...PACKS, missions: c.missions })
	Object.assign(g.inst[g.missions[0]], { boxes: 1, checked: ['03330'] })
	g.inst[g.missions[1]].side = 'B'
	const n = finishDay(c, g)
	assert.deepEqual([n.missions[0].boxes, n.missions[0].checked, n.missions[0].place, n.missions[1].side], [1, ['03330'], '03259', 'A'])
	assert.ok(missionChoices(['LoA']).some((m) => /Search Below \(Silaro/.test(m.label)))
})
