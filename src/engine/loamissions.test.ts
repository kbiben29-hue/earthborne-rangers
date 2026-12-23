// Legacy of the Ancestors missions (loamissions.ts): what they do by themselves.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT, type Aspect } from '../data/data'
import { finishDay, newCampaign } from '../campaign/campaign'
import { apply, attachments, availableTests, canTravel, commonTargetOk, has, nameOf, newDay, parsedOf, putPathInPlay, testsOf, threshold, traitsOf, tryApply, zoneCards, type DaySetup } from './engine'
import { LOA_CARDS as L, SWAPPABLES } from './loamissions'
import { missionChoices } from './missions'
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
/** Performs a test; the challenge card has this icon and changes nothing. */
function perform(g: Game, src: number | null, t: number | string, energy: number, o: { target?: number; sym?: Sym; a?: Answers; diff?: number; r?: number } = {}): Game {
	g = structuredClone(apply(g, { t: 'test', ranger: o.r ?? 0, src, test: t, target: o.target ?? null, useRole: true }))
	const h = g.queue[0]
	assert.ok(h.kind === 'test')
	const extra = stack(g, h.aspect, o.sym ?? 'sun')
	return run(apply(g, { t: 'commit', energy, discards: [], extra, diff: o.diff ?? 0 } as Intent), o.a)
}
const testNo = (g: Game, uid: number, name: string) => testsOf(g, uid).findIndex((t) => t.name === name)
const find = (f: (c: (typeof CARDS)[string]) => boolean) => Object.values(CARDS).find((c) => c.back === 'path' && f(c))!.id
const PLAIN = find((c) => c.pack === 'Core' && c.type === 'Feature' && !/Ruin|Machine|Flora|Water/.test(c.traits ?? '') && (c.prog?.n ?? 0) >= 3 && !c.prog?.per && !c.kw?.length && Number(c.presence) > 0 && !/Clear/.test(c.text ?? ''))
const DOE = find((c) => c.name === 'Sitka Doe')
const WOLHUND = '01262'
const KELP = '01278'
const MACHINE = find((c) => c.pack === 'LoA' && c.type === 'Feature' && /Machine/.test(c.traits ?? '') && c.tokens?.name === 'power' && Number(c.presence) > 0 && c.name !== 'Locked Passage')
const MYCELIAL = find((c) => c.pack === 'LoA' && c.type === 'Feature' && !!c.kw?.includes('Mycelial'))
const clearIt = (g: Game, uid: number, a: Answers = {}, what: 'progress' | 'harm' = 'progress') => {
	g = structuredClone(g)
	g.inst[uid][what] = threshold(g, uid, what === 'harm' ? 'harm' : 'prog') as number
	return nudge(g, a)
}

test('no Legacy mission leaves a step by hand, but the Heart’s and the Prototype’s', () => {
	const later = ['03367', '03369', '03370', '03371']
	const hand: string[] = []
	for (const c of Object.values(CARDS)) {
		if (c.pack !== 'LoA' || c.type !== 'Mission' || later.includes(c.id)) continue
		for (const side of ['A', 'B'] as const) {
			const p = parsedOf(c.id, side)
			JSON.stringify([p.challenge, p.tests.map((t) => [t.success, t.fail]), p.startOfDay, p.refresh], (_, v) => {
				if (v && typeof v === 'object' && (v.k === 'manual' || v.c === 'ask')) hand.push(`${c.name} ${side}: ${v.text}`)
				return v
			})
		}
	}
	assert.deepEqual(hand, [])
	assert.equal(card(L.rubble).qty, 4)
	assert.equal(card(L.ziggurat).qty, 2)
})
test('Search Below: trail tokens underground, then Silaro turns up with a predator after 2 days', () => {
	const g = table([{ id: '03361', day: 2 }])
	const e = enter(g, PLAIN)
	assert.equal(e.g.inst[e.uid].trails, 2)
	const c = enter(table([{ id: '03361' }], L.chimney), PLAIN)
	assert.ok(!c.g.inst[c.uid].trails, 'not at the Chimney')
	const m = mis(e.g, '03361')
	m.tokens = 2
	const guides: string[] = []
	e.g.pathDeck.unshift(WOLHUND)
	const x = clearIt(e.g, e.uid, { guides })
	assert.deepEqual(guides, ['1.102'])
	const s = Object.values(x.inst).find((i) => i.id === L.silaro)!
	assert.deepEqual([mis(x, '03361').side, mis(x, '03361').attachedTo, s.zone], ['B', s.uid, 'reach'])
	assert.ok(has(x, s.uid, 'Persistent'))
	assert.ok(Object.values(x.inst).some((i) => traitsOf(x, i.uid).includes('predator')))
	// he can't be cleared with progress; harm: someone carries him
	assert.equal(clearIt(x, s.uid).inst[s.uid].progress, 0)
	const g2: string[] = []
	const hurt = clearIt(x, s.uid, { guides: g2 }, 'harm')
	assert.deepEqual([g2[0], hurt.inst[s.uid].faceDown, hurt.inst[s.uid].attachedTo], ['1.102c', true, hurt.rangers[0].roleUid])
})
test('Search Below’s crest: a being on top of the path deck enters play', () => {
	const g = table([{ id: '03361' }])
	const d = put(g, DOE, 'along')
	g.pathDeck.unshift(WOLHUND)
	const x = perform(g, null, 'connect', 1, { target: d, sym: 'crest' })
	assert.ok(Object.values(x.inst).some((i) => i.id === WOLHUND))
})
test('Return to Base Camp: he is there at the start of the day, and home at the Chimney', () => {
	const guides: string[] = []
	const g = run(newDay(setup([{ id: '03361', side: 'B' }], L.drenching)), { guides })
	assert.ok(guides.includes('1.102d'))
	assert.ok(Object.values(g.inst).some((i) => i.id === L.silaro))
	const x = travel(g, L.chimney)
	assert.ok(x.guides.includes('1.102b'))
	assert.equal(mis(x.g, '03361'), undefined)
	assert.deepEqual(x.g.completed?.map((c) => c.id), ['03361'])
})
/** Clears the way and travels. */
function travel(g: Game, to: string, a: Answers = {}, path?: string): { g: Game; guides: string[] } {
	g = structuredClone(g)
	for (const i of Object.values(g.inst)) if (i.kind === 'path' && (i.zone === 'along' || i.zone === 'reach') && !has(g, i.uid, 'Persistent')) delete g.inst[i.uid]
	const guides = (a.guides ??= [])
	g.inst[g.location].tokens = 0
	g.inst[g.location].progress = 40
	g.phase = 'travel'
	g.queue = [{ kind: 'travel' }]
	g.jobs = []
	const l = card(g.inst[g.location].id).links!.find((x) => x.to === to && (!path || x.path === path))
	assert.ok(l, `no path from ${nameOf(g, g.location)} to ${card(to).name}`)
	return { g: run(apply(g, { t: 'travel', to, path: l!.path, camp: false }), a), guides }
}
test('Survey the Depths: attach, survey, lose them by travelling; 3 surveys check the location off for good', () => {
	const g = table([{ id: '03362' }])
	const e = enter(g, PLAIN, { yes: [true] })
	assert.equal(mis(e.g, '03362').attachedTo, e.uid)
	// not illuminated: 1 fatigue
	const f = enter(e.g, DOE)
	const dark = perform(f.g, null, 'connect', 1, { target: f.uid, sym: 'mountain' })
	assert.ok(dark.rangers[0].fatigue.length >= 1)
	const x = clearIt(e.g, e.uid)
	assert.deepEqual([mis(x, '03362').tokens, mis(x, '03362').attachedTo], [1, null])
	assert.equal(mis(travel(x, L.chimney).g, '03362').tokens, 0)
	mis(x, '03362').tokens = 3
	const guides: string[] = []
	const y = nudge(x, { guides })
	assert.deepEqual([guides, mis(y, '03362').boxes, mis(y, '03362').saved, mis(y, '03362').tokens], [['1.106'], 1, [L.drenching], 0])
	const again = enter(y, PLAIN)
	assert.equal(mis(again.g, '03362').attachedTo, null, 'already surveyed here')
	const c = { ...newCampaign('T', [{ ...ranger('UndauntedSeeker', 'Ash'), setAside: [] }], ['LoA'], 'LoA'), missions: [{ id: '03362', side: 'A' as const, day: 1, note: '', boxes: 0 }] }
	assert.deepEqual(finishDay(c, y).missions[0].saved, [L.drenching])
})
test('Power Up: two Ziggurats join the deck, power is redirected from on top of them, and goes to the location', () => {
	const guides: string[] = []
	const day = run(newDay(setup([{ id: '03362', side: 'B' }], L.ziggurats)), { guides })
	assert.ok(guides.includes('1.108'))
	assert.equal([...day.pathDeck, ...day.pathDiscard, ...Object.values(day.inst).map((i) => i.id)].filter((id) => id === L.ziggurat).length, 2)
	const g = table([{ id: '03362', side: 'B' }], L.ziggurats)
	const z = put(g, L.ziggurat, 'along')
	assert.ok(!availableTests(g, 0).some((t) => t.name === 'Redirect'))
	assert.match(tryApply(g, { t: 'test', ranger: 0, src: z, test: 1 }).err ?? '', /token must be on/)
	g.rangers[0].token = z
	let x = perform(g, z, 1, 3, { sym: 'mountain', a: { option: [3] } })
	assert.equal(x.inst[z].tokens, 3)
	x.inst[z].tokens = 4
	const surge = perform(x, z, 1, 1, { sym: 'crest', a: { option: [0] } })
	assert.deepEqual([surge.inst[z].tokens, surge.rangers[0].injuries], [3, 1])
	const g2: string[] = []
	x = clearIt(x, z, { guides: g2 })
	assert.equal(x.inst[x.location].marks?.power, 4)
	assert.ok(g2.includes('1.109'))
	x = structuredClone(x)
	const z2 = put(x, L.ziggurat, 'along')
	const d = put(x, DOE, 'along')
	const y = perform(x, null, 'connect', 1, { target: d, sym: 'mountain' })
	assert.deepEqual([y.inst[y.location].marks?.power, y.inst[z2].tokens], [3, 1])
})
test('Collapse!: Sinkholes in the Valley, and the rescue deck at the unexplored location', () => {
	const v = newDay(setup([{ id: '03363', subject: L.drenching }], '01378'))
	assert.ok(v.pathDeck.some((id) => card(id).name === 'Arcology Sinkhole'))
	const g = table([{ id: '03363', subject: L.drenching }], L.chimney)
	assert.equal(nameOf(g, mis(g, '03363').uid), 'Collapse! (unexplored: Drenching Chamber)')
	const t = travel(g, L.drenching)
	assert.equal(t.guides.filter((e) => e === '1.110').length, 1)
	assert.equal(mis(t.g, '03363').side, 'B')
	assert.deepEqual(t.g.decks?.rescue.slice().sort(), [L.rubble, L.guardian, L.guardian, L.kal, L.quisi, L.harlan].sort())
	const poor = table([{ id: '03363', subject: L.orlin }])
	poor.rangers[0].energy.FOC = 0
	const d = put(poor, DOE, 'along')
	assert.equal(perform(poor, null, 'connect', 1, { target: d, sym: 'crest' }).rangers[0].fatigue.length, 1)
})
test('Buried Survey Team: rubble stays on top; progress saves someone, harm buries them again', () => {
	const g = table([{ id: '03363', side: 'B', subject: L.drenching, boxes: 1, saved: [L.quisi] }])
	const m = mis(g, '03363').uid
	assert.ok(!g.decks!.rescue.includes(L.quisi))
	g.decks!.rescue = [L.kal, L.rubble, L.guardian, L.harlan]
	const x = perform(g, m, 0, 2, { sym: 'crest' })
	assert.ok(Object.values(x.inst).some((i) => i.id === L.rubble))
	assert.deepEqual(x.decks!.rescue, [L.kal, L.guardian, L.harlan])
	// (it's an obstacle: out of the way first)
	delete x.inst[Object.values(x.inst).find((i) => i.id === L.rubble)!.uid]
	const guides: string[] = []
	const y = perform(x, m, 0, 1, { sym: 'crest', a: { guides }, r: 0 })
	const kal = Object.values(y.inst).find((i) => i.id === L.kal)!
	assert.deepEqual(guides, ['1.110'])
	const safe = clearIt(y, kal.uid)
	assert.deepEqual([safe.inst[kal.uid], mis(safe, '03363').saved, mis(safe, '03363').boxes], [undefined, [L.quisi, L.kal], 2])
	const hurt = clearIt(y, kal.uid, {}, 'harm')
	assert.ok(hurt.decks!.rescue.includes(L.kal) && !hurt.pathDiscard.includes(L.kal))
	const end: string[] = []
	const h = structuredClone(safe)
	const u = put(h, L.harlan, 'reach')
	clearIt(h, u, { guides: end })
	assert.deepEqual(end, ['1.110', '1.111'])
})
test('Breathe Easier: 4 Shifting Rubble underground, and a challenge card for each one cleared', () => {
	assert.equal(newDay(setup([{ id: '03364' }], L.drenching)).pathDeck.filter((id) => id === L.rubble).length, 4)
	assert.equal(newDay(setup([{ id: '03364' }], '01378')).pathDeck.filter((id) => id === L.rubble).length, 0)
	assert.deepEqual(parsedOf('03364').challenge, {})
	const g = table([{ id: '03364' }])
	const r = put(g, L.rubble, 'reach')
	stack(g, 'AWA', 'sun')
	assert.equal(mis(clearIt(g, r), '03364').tokens, 2)
	stack(g, 'AWA', 'mountain')
	g.pathDeck.unshift(DOE)
	mis(g, '03364').tokens = 2
	const guides: string[] = []
	const y = clearIt(g, r, { guides })
	assert.equal(mis(y, '03364').tokens, 3)
	assert.ok(guides.includes('1.112') && Object.values(y.inst).some((i) => i.id === DOE))
})
test('Spore Specimens: gathering', () => {
	const g = table([{ id: '03365' }], L.orlin, 1, { terrain: 'fungal_forest', seed: 9 })
	const e = enter(g, MYCELIAL)
	assert.equal(e.g.inst[e.uid].marks?.spores, 1)
	e.g.inst[e.uid].marks = { spores: 3 }
	const k = testNo(e.g, e.uid, 'Collect')
	assert.ok(!availableTests(e.g, 0).some((t) => t.src === mis(e.g, '03365').uid))
	const x = perform(e.g, e.uid, k, 2, { sym: 'crest' })
	assert.deepEqual([x.inst[e.uid].marks?.spores, mis(x, '03365').tokens], [1, 2])
	const h = structuredClone(e.g)
	const a = put(h, PLAIN, 'along')
	const b = put(h, DOE, 'along')
	const y = perform(h, null, 'traverse', 1, { target: a, sym: 'sun', a: { choose: [[b]] } })
	assert.deepEqual([e.uid, a, b].map((u) => y.inst[u].marks?.spores ?? 0), [0, 1, 2])
	const z = perform(h, null, 'traverse', 1, { target: a, sym: 'mountain' })
	assert.equal(z.inst[e.uid].marks?.spores, 4)
})
test('Spore Specimens: testing with Spore Clouds; it flips with the terrain and keeps its spores', () => {
	const g = table([{ id: '03365', side: 'B' }])
	const m = mis(g, '03365').uid
	g.inst[m].tokens = 3
	const w = put(g, WOLHUND, 'along')
	const x = perform(g, m, 0, 2, { sym: 'crest' })
	const cloud = attachments(x, w)[0]
	assert.deepEqual([cloud.id, cloud.tokens, x.inst[m].tokens], [L.cloud, 2, 1])
	// the cloud's effects instead of the wolhund's
	x.inst[w].zone = 'reach'
	x.inst[w].owner = 0
	const d = put(x, DOE, 'reach')
	const y = perform(x, null, 'connect', 1, { target: d, sym: 'sun' })
	assert.deepEqual([y.inst[w].zone, y.inst[cloud.uid].tokens], ['along', 1])
	const z = perform(y, null, 'connect', 1, { target: d, sym: 'sun' })
	assert.equal(z.inst[cloud.uid], undefined, 'spent')
	assert.ok(!z.pathDiscard.includes(L.cloud))
	const c = clearIt(x, w)
	assert.deepEqual(attachments(c, m).map((i) => [i.id, i.faceDown]), [[WOLHUND, true]])
	const guides: string[] = []
	for (let k = 0; k < 2; k++) put(c, DOE, 'attached', { attachedTo: m, faceDown: true })
	nudge(c, { guides })
	assert.deepEqual(guides, ['1.114'])
	const f = card(L.chimney).links!.find((l) => l.path !== 'fungal_forest')!
	const keep = table([{ id: '03365' }], L.chimney)
	mis(keep, '03365').tokens = 2
	const t = travel(keep, f.to, {}, f.path)
	assert.deepEqual([mis(t.g, '03365').side, mis(t.g, '03365').tokens, mis(t.g, '03365').since], ['B', 2, 5])
})
test('Artificial Adaptation and Assembly Required', () => {
	const g = table([{ id: '03366' }])
	const e = enter(g, MACHINE)
	const n = e.g.inst[e.uid].marks?.adapters ?? 0
	assert.equal(n, card(MACHINE).presence)
	e.g.inst[e.uid].marks = { adapters: 3 }
	e.g.inst[e.uid].tokens = 2
	const guides: string[] = []
	const x = perform(e.g, e.uid, testNo(e.g, e.uid, 'Extract'), 2, { sym: 'crest', a: { guides } })
	assert.ok(guides.includes('1.115'))
	assert.deepEqual([x.inst[e.uid].marks?.adapters, mis(x, '03366').tokens, mis(x, '03366').boxes], [1, 0, 1])
	const guard = Object.values(x.inst).find((i) => i.id === L.guardian)!
	assert.equal(guard.marks?.adapters, 2, 'the Guardian is a machine too')
	const h = structuredClone(e.g)
	const d = put(h, DOE, 'along')
	const y = perform(h, null, 'connect', 1, { target: d, sym: 'mountain' })
	assert.deepEqual([y.inst[e.uid].marks?.adapters, y.inst[e.uid].tokens], [2, 1])
	assert.equal(testsOf(table([{ id: '03366', side: 'B' }]), 1).length, 0)
	const o = table([{ id: '03366', side: 'B' }], L.orlin)
	const m = mis(o, '03366').uid
	o.rangers[0].energy.AWA = 0
	const err = perform(o, m, 0, 1, { sym: 'mountain' })
	assert.deepEqual([err.inst[m].progress, err.inst[m].tokens], [1, 1])
	const g2: string[] = []
	const fin = perform(err, m, 0, 3, { sym: 'crest', a: { guides: g2 } })
	assert.deepEqual([fin.inst[m].progress, fin.inst[m].tokens, g2], [2, 0, ['1.116']])
	const away = table([{ id: '03366', side: 'B' }])
	assert.ok(!availableTests(away, 0).some((t) => t.name === 'Assemble'))
})
const nal = () => {
	const g = table([{ id: '03368' }])
	const p = put(g, PLAIN, 'along')
	g.inst[g.location].progress = 2
	g.rangers[0].fatigue = g.rangers[0].deck.splice(0, 3)
	return { g, p, m: mis(g, '03368').uid }
}
test('Contact Nal: another day, or into the vision', () => {
	const { g, m, p } = nal()
	const later = perform(g, m, 0, 1, { sym: 'crest', a: { yes: [false] } })
	// 3, and 1 from the feature in the way, less 2
	assert.deepEqual([later.rangers[0].fatigue.length, later.inst[m].side], [2, 'A'])
	const guides: string[] = []
	const x = perform(g, m, 0, 1, { sym: 'crest', a: { guides, yes: [true] } })
	assert.ok(guides.includes('1.118'))
	assert.equal(x.inst[m].side, 'B')
	assert.equal(x.inst[x.location].id, L.knoll)
	assert.equal(x.inst[p], undefined)
	const n = Object.values(x.inst).find((i) => i.id === L.nal)!
	assert.ok(n && (n.marks?.guidance ?? 0) >= 1)
	assert.equal(x.phase, 'turns')
	assert.equal(x.round, g.round + 1)
	const all = [...x.pathDeck, ...x.pathDiscard, ...Object.values(x.inst).map((i) => i.id)]
	for (const s of ['Gardener Spirit', 'Wanderer Spirit', 'Archivist Spirit']) assert.ok(all.some((id) => card(id).name === s), s)
	// the day ends in the vision: back where they were, and Contact Nal again tomorrow
	const over = apply(x, { t: 'endDay', reason: 'x' })
	assert.equal(over.inst[over.location].id, L.drenching)
	assert.equal(over.inst[over.location].progress, 2)
	assert.ok(over.ended?.entries?.some((e) => e.entry === '1.120a' && e.pack === 'LoA'))
	const c = { ...newCampaign('T', [{ ...ranger('UndauntedSeeker', 'Ash'), setAside: [] }], ['LoA'], 'LoA'), missions: [{ id: '03368', side: 'A' as const, day: 1, note: '', boxes: 0 }] }
	const next = finishDay(c, over)
	assert.deepEqual([next.location, next.missions[0].side, next.missions[0].day], [L.drenching, 'A', 1])
})
test('Spirit Council: guidance, spirits that stay, and leaving with three of them', () => {
	const { g, m } = nal()
	const x = structuredClone(perform(g, m, 0, 1, { sym: 'crest', a: { yes: [true] } }))
	for (const i of Object.values(x.inst)) if (i.kind === 'path' && i.id !== L.nal) delete x.inst[i.uid]
	const e = enter(x, WOLHUND)
	assert.equal(e.g.inst[e.uid].marks?.guidance, 1)
	assert.ok(traitsOf(e.g, e.uid).includes('spirit'))
	const n = Object.values(e.g.inst).find((i) => i.id === L.nal)!.uid
	e.g.inst[n].marks = { guidance: 1 }
	e.g.inst[e.uid].marks = { guidance: 2 }
	Object.assign(e.g.inst[e.uid], { zone: 'reach', owner: 0 })
	e.g.rangers[0].energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
	const sun = perform(e.g, null, 'connect', 1, { target: n, sym: 'sun' })
	assert.equal(sun.inst[n].marks?.guidance, 3)
	const mt = perform(e.g, null, 'connect', 1, { target: n, sym: 'mountain' })
	assert.deepEqual([mt.inst[e.uid].zone, mt.inst[e.uid].marks?.guidance], ['along', 4])
	const scouted: string[][] = []
	clearIt(e.g, e.uid, { scouted }, 'harm')
	assert.equal(scouted[0].length, 2)
	const guides: string[] = []
	const stays = clearIt(e.g, n, { guides, scouted: [] })
	assert.deepEqual([stays.inst[n].progress, guides], [0, ['1.119']])
	e.g.inst[e.g.location].progress = 9
	delete e.g.inst[e.uid]
	assert.match(canTravel(e.g) ?? '', /3 Estian spirits/)
	for (const id of ['03316', '03337', '03322']) put(e.g, id, 'along')
	assert.equal(canTravel(e.g), null)
	const g2: string[] = []
	const out = run(apply(e.g, { t: 'rest', ranger: 0 }), { guides: g2 })
	assert.ok(g2.includes('1.120'))
	assert.equal(out.inst[out.location].id, L.drenching)
	assert.equal(out.inst[out.location].progress, 2)
	assert.deepEqual([out.missions.length, out.completed?.[0].id, out.phase], [0, '03368', 'turns'])
	assert.ok(!Object.values(out.inst).some((i) => i.id === L.nal))
})
test('Escape!: rubble keeps falling, up to 1 per Ranger, and the day’s end has an entry', () => {
	const g = table([{ id: '03372' }])
	const d = put(g, DOE, 'along')
	const x = perform(g, null, 'connect', 1, { target: d })
	assert.equal(Object.values(x.inst).filter((i) => i.id === L.rubble).length, 1)
	delete x.inst[Object.values(x.inst).find((i) => i.id === L.rubble)!.uid]
	put(x, L.rubble, 'attached', { attachedTo: d })
	const y = perform(x, null, 'connect', 1, { target: d })
	assert.equal(Object.values(y.inst).filter((i) => i.id === L.rubble).length, 1)
	assert.deepEqual(apply(g, { t: 'endDay', reason: 'x' }).ended?.entries, [{ entry: '1.130', why: "Escape!: the day ends and you haven't completed it", pack: 'LoA' }])
})
test('One Thousand Legs: camouflage, then the Wild Scuttlebus', () => {
	const g = table([{ id: '03374' }], '03252')
	const f = put(g, PLAIN, 'along')
	const x = clearIt(g, f)
	assert.deepEqual([mis(x, '03374').prey, x.pathDiscard.includes(PLAIN)], [[PLAIN], false])
	const d = put(x, DOE, 'along')
	const paid = perform(x, null, 'connect', 1, { target: d, sym: 'crest', a: { pick: [PLAIN] } })
	assert.deepEqual([mis(paid, '03374').prey, paid.rangers[0].fatigue.length], [[], 0])
	assert.equal(perform(x, null, 'connect', 1, { target: d, sym: 'crest' }).rangers[0].fatigue.length, 1)
	mis(x, '03374').prey = Array(6).fill(PLAIN)
	const guides: string[] = []
	const y = perform(x, null, 'connect', 1, { target: d, sym: 'crest', a: { guides } })
	const bus = Object.values(y.inst).find((i) => i.id === L.scuttlebus)!
	assert.ok(guides.includes('1.133'))
	assert.deepEqual([mis(y, '03374').side, mis(y, '03374').attachedTo], ['B', bus.uid])
	// only from its back
	Object.assign(y.rangers[0].energy, { AWA: 5, FIT: 5, FOC: 5, SPI: 5 })
	bus.exhausted = false
	assert.equal(perform(y, null, 'connect', 2, { target: bus.uid, sym: 'crest' }).inst[bus.uid].progress, 0)
	const on = perform(y, bus.uid, testNo(y, bus.uid, 'Jump'), 1, { sym: 'crest' })
	assert.equal(on.rangers[0].token, bus.uid)
	Object.assign(on.rangers[0].energy, { FOC: 1 })
	const held = perform(on, null, 'connect', 1, { target: bus.uid, sym: 'mountain', a: { yes: [true] } })
	assert.deepEqual([held.inst[bus.uid].progress, held.rangers[0].token, held.rangers[0].energy.FOC], [1, bus.uid, 0])
	const fell = perform(held, null, 'connect', 1, { target: bus.uid, sym: 'mountain' })
	assert.equal(fell.rangers[0].token, null)
	const g2: string[] = []
	clearIt(y, bus.uid, { guides: g2 })
	clearIt(y, bus.uid, { guides: g2 }, 'harm')
	assert.deepEqual(g2, ['1.135', '1.134'])
})
test('Mycelial Networking and Ghost in the Mycelia: chasing the voice', () => {
	const fungi = Object.values(CARDS).filter((c) => c.back === 'path' && c.pack === 'LoA' && c.type === 'Feature' && /Fung/.test(c.traits ?? '')).map((c) => c.id)
	const g = table([{ id: '03375' }])
	const [a, b] = fungi.slice(0, 2).map((id) => put(g, id, 'along'))
	assert.equal(mis(nudge(g), '03375').side, 'A')
	put(g, fungi[2], 'along')
	const guides: string[] = []
	const x = nudge(g, { guides, choose: [[a]] })
	assert.deepEqual([guides, mis(x, '03375').side, x.inst[a].marks?.voice], [['1.136'], 'B', 1])
	assert.ok(commonTargetOk(x, 'connect', a))
	const mv = perform(x, null, 'traverse', 1, { target: b, sym: 'sun', a: { yes: [true], choose: [[b]] } })
	assert.deepEqual([mv.inst[a].marks?.voice, mv.inst[b].marks?.voice], [undefined, 1])
	const dim = perform(x, null, 'traverse', 1, { target: b, sym: 'mountain' })
	assert.ok(dim.inst[a].exhausted)
	delete dim.inst[Object.values(dim.inst).find((i) => i.id === fungi[2])!.uid]
	const lost = perform(dim, null, 'traverse', 1, { target: b, sym: 'crest' })
	assert.deepEqual([lost.inst[a].marks?.voice, mis(lost, '03375').side], [undefined, 'A'])
	const g2: string[] = []
	const y = clearIt(x, a, { guides: g2, choose: [[b]] })
	assert.ok(g2.includes('1.137'))
	assert.deepEqual([mis(y, '03375').boxes, y.inst[b]?.marks?.voice], [1, 1])
})
test('At the Source: the roots are there whatever the path, and each location counts once', () => {
	const guides: string[] = []
	const day = run(newDay(setup([{ id: '03376' }], L.rootway)), { guides, yes: [true] })
	assert.ok(guides.includes('1.138'))
	assert.equal(mis(day, '03376').side, 'B')
	const all = [...day.pathDeck, ...day.pathDiscard, ...Object.values(day.inst).map((i) => i.id)].map((id) => card(id).name)
	for (const n of ['Snarling Roots', 'Snapping Maw', 'Reclaimer Seeker', 'Locked Passage']) assert.ok(all.includes(n), n)
	assert.equal(mis(run(newDay(setup([{ id: '03376' }], L.cistern)), { yes: [false] }), '03376').side, 'A')
	const g = structuredClone(day)
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	const roots = put(g, '03294', 'along')
	g.rangers[0].token = roots
	const g2: string[] = []
	const x = nudge(g, { guides: g2 })
	assert.deepEqual([g2, mis(x, '03376').side, mis(x, '03376').boxes, mis(x, '03376').saved], [['1.139'], 'A', 1, [L.rootway]])
	const h = structuredClone(g)
	delete h.inst[roots]
	h.rangers[0].token = null
	Object.assign(h.rangers[0].energy, { SPI: 5 })
	const rec = put(h, '01332', 'along')
	const fl = put(h, KELP, 'along')
	const k = put(h, '03291', 'along', { exhausted: true })
	const d = put(h, DOE, 'along')
	const y = perform(h, null, 'connect', 1, { target: d, sym: 'mountain' })
	assert.ok(y.inst[fl].exhausted)
	assert.equal(y.inst[rec].harm, card(KELP).presence)
	void k
})
test('Rattling the Cage reads its entry on the right days', () => {
	const read = (day: number) => {
		const guides: string[] = []
		run(newDay(setup([{ id: '03377', day }], L.drenching)), { guides })
		return guides.filter((e) => e.startsWith('196'))
	}
	assert.deepEqual([read(2), read(3), read(5)], [['196.1'], [], []])
})
test('Following a Lead stays on its feature through the travel, for today only', () => {
	const g = table([])
	const f = put(g, PLAIN, 'along')
	const x = run(apply(g, { t: 'manual', op: { op: 'mission', id: '03359' } }), { choose: [[f]] })
	assert.equal(mis(x, '03359').attachedTo, f)
	assert.ok(has(x, f, 'Persistent'))
	assert.ok(missionChoices(['LoA']).some((m) => m.label === 'Collapse! (unexplored: Orlin\'s Vault)'))
})
test('Kobo’s Swap Meet: set up on arrival, trade, and over when you leave', () => {
	const from = Object.values(CARDS).find((c) => c.type === 'Location' && c.pack === 'Core' && c.links?.some((l) => l.to === L.market && l.path !== 'river'))!.id
	const g = table([{ id: '03360' }], from, 1, { terrain: 'woods', rewards: [SWAPPABLES[0]] })
	const t = travel(g, L.market, { yes: [true] })
	assert.equal(t.guides.filter((e) => e === '1.103').length, 1)
	const x = structuredClone(t.g)
	assert.equal(mis(x, '03360').side, 'B')
	assert.equal(x.swap!.offer.length, 3)
	assert.equal(x.swap!.deck.length, 26 - 3)
	assert.ok(![...x.swap!.deck, ...x.swap!.offer].includes(SWAPPABLES[0]))
	const kobo = Object.values(x.inst).find((i) => i.id === L.kobo)!
	for (const i of Object.values(x.inst)) if (i.kind === 'path' && i.uid !== kobo.uid) delete x.inst[i.uid]
	Object.assign(kobo, { zone: 'reach', owner: 0, exhausted: false })
	Object.assign(x.rangers[0], { energy: { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }, aspects: { AWA: 3, FIT: 3, FOC: 3, SPI: 3 } })
	const give = x.rangers[0].deckList.find((id) => card(id).type !== 'Attribute')!
	x.rangers[0].hand = [give]
	const want = x.swap!.offer[1]
	const y = perform(x, kobo.uid, testNo(x, kobo.uid, 'Barter'), 1, { sym: 'crest', a: { pick: [want, give] } })
	assert.deepEqual([y.rangers[0].hand, y.swap!.offer.length, y.claimed], [[want], 3, [want]])
	const sun = perform(x, kobo.uid, testNo(x, kobo.uid, 'Barter'), 1, { sym: 'sun' })
	assert.deepEqual([sun.swap!.discard.length, sun.swap!.offer.length], [1, 3])
	const home = travel(y, from)
	assert.ok(home.guides.includes('1.104') && !home.g.swap && !home.g.missions.length)
	const c = { ...newCampaign('T', [{ ...ranger('UndauntedSeeker', 'Ash'), setAside: [] }], ['LoA'], 'LoA'), missions: [{ id: '03360', side: 'A' as const, day: 1, note: '', boxes: 0 }] }
	const n = finishDay(c, apply(home.g, { t: 'endDay', reason: 'x' }))
	assert.ok(n.rewards.includes(want) && n.rangers[0].deck.includes(want) && n.rangers[0].setAside.includes(give))
	assert.equal(n.rangers[0].deck.length, c.rangers[0].deck.length)
	assert.equal(n.missions.length, 0)
	assert.ok(zoneCards(home.g, 'player', 0).length)
})
