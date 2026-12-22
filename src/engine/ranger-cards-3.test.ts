// Core Ranger cards, third batch: the last ones that left a step to do by hand. Also: aiming a gear's test before it starts,
// dodging past obstacles, and choosing where a moved card goes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT, type Aspect } from '../data/data'
import { aimAt, apply, attachments, newDay, parsedOf, presence, testOnly, testOptions, tryApply, type DaySetup } from './engine'
import { newCampaign, finishDay } from '../campaign/campaign'
import { effect } from './dsl'
import type { Game, Inst, Intent } from './types'

const ranger = (k: string, name: string) => ({ name, role: PREBUILT[k].role, aspect: PREBUILT[k].aspect, deck: PREBUILT[k].deck })
const setup = (n: number): DaySetup => ({ seed: 7, day: 1, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('UndauntedSeeker', 'Bo')].slice(0, n), location: '01378', terrain: 'woods', weather: '01373', missions: [] })
type Answer = (g: Game) => Intent | null
/** Answer prompts (by `answer` first, then the first choice) until a test or nothing is left. */
function settle(g: Game, answer: Answer = () => null): Game {
	for (let k = 0; k < 40 && g.queue.length && !g.ended; k++) {
		const h = g.queue[0]
		const a = answer(g)
		if (a) g = apply(g, a)
		else if (h.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
		else if (h.kind === 'guide') g = apply(g, { t: 'guideRead' })
		else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(0, h.min) })
		else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: true, pick: 0 })
		else if (h.kind === 'aspect') g = apply(g, { t: 'aspect', a: h.options[0] })
		else if (h.kind === 'scout') g = apply(g, { t: 'scouted', top: h.cards, bottom: [] })
		else if (h.kind === 'pickHand') g = apply(g, { t: 'pickHand', index: h.options[0] })
		else if (h.kind === 'manual') assert.fail(`left to the player: ${h.text}`)
		else break
	}
	return g
}
/** A clean table: no path cards, no hand, plenty of energy, quiet weather. */
function table(n = 1): Game {
	const g = structuredClone(settle(newDay(setup(n)), (x) => (x.queue[0].kind === 'manual' ? { t: 'manualDone' } : null)))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	for (const R of g.rangers) {
		R.energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
		R.hand = []
		R.discard = []
	}
	return g
}
function put(g: Game, id: string, zone: Inst['zone'], extra: Partial<Inst> = {}): number {
	const uid = g.next++
	const path = card(id).back === 'path'
	g.inst[uid] = { uid, id, side: 'A', exhausted: false, progress: 0, harm: 0, tokens: card(id).tokens?.n ?? 0, zone, owner: zone === 'along' ? null : 0, attachedTo: null, kind: path ? 'path' : 'ranger', ...(path ? {} : { deckOf: 0 }), ...extra }
	return uid
}
/** At a location that is a trail (Meadow). */
function onTrail(g: Game): Game {
	g.inst[g.location].id = Object.values(CARDS).find((c) => c.type === 'Location' && c.name === 'Meadow')!.id
	return g
}
/** The challenge card on top: no change to this aspect, with this symbol if given. */
function stack(g: Game, a: Aspect, symbol?: string): Game {
	g = structuredClone(g)
	const c = g.challenge.concat(g.challengeDiscard).find((x) => CHALLENGE[x][a] === 0 && (!symbol || CHALLENGE[x].symbol === symbol))
	assert.ok(c != null)
	g.challenge.unshift(c)
	return g
}
const idOf = (name: string) => Object.values(CARDS).find((c) => c.name === name && c.back === 'path')!.id
const uidOf = (g: Game, id: string) => Object.values(g.inst).find((i) => i.id === id)?.uid
/** A path being with a challenge effect that hurts: used as "the attached card". */
const WOLHUND = idOf('Prowling Wolhund')
const DOE = idOf('Sitka Doe')
const CLOUDS = '01086' // Staff of the Wanderer, a conduit

/** Perform Traverse on the location with a card in play that has a challenge effect for this symbol. */
function challenge(g: Game, symbol: string, answer?: Answer): Game {
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	return settle(apply(stack(g, 'FIT', symbol), { t: 'commit', energy: 1, discards: [], extra: 0 }), answer)
}

const byName = (n: string) => Object.values(CARDS).find((c) => c.name === n && c.pack === 'Core')!.id
const HY = idOf('Hy Pimpot, Chef') // a human
const FLORA = '01314' // The Whispering Fields
const use = (g: Game, uid: number, line = 0) => apply(g, { t: 'ability', ranger: 0, uid, line })
const start = (g: Game, test: string | number, target: number | null, src: number | null = null, ranger = 0) => apply(g, { t: 'test', ranger, src, test, target })
const opts = (g: Game) => {
	const h = g.queue[0]
	assert.ok(h.kind === 'test')
	return testOptions(g, h)
}
const extra = (g: Game, re: RegExp) => opts(g).extras.filter((x) => re.test(x.label))
const go = (g: Game, extras: string[] = [], more: object = {}) => apply(g, { t: 'commit', energy: 1, discards: [], extra: 0, extras, ...more })
const no: Intent = { t: 'answer', yes: false, pick: 1 }
/** Put this exact challenge card on top. */
function top(g: Game, f: (c: (typeof CHALLENGE)[number]) => boolean): Game {
	g = structuredClone(g)
	const at = g.challenge.findIndex((x) => f(CHALLENGE[x]))
	assert.ok(at >= 0)
	g.challenge.unshift(...g.challenge.splice(at, 1))
	return g
}

/** Play the only card in hand. */
const playIt = (g: Game, name: string, answer?: Answer) => {
	g = structuredClone(g)
	g.rangers[0].hand = [byName(name)]
	return settle(apply(g, { t: 'play', ranger: 0, hand: 0 }), answer)
}
const cant = (g: Game, name: string) => {
	g = structuredClone(g)
	g.rangers[0].hand = [byName(name)]
	return tryApply(g, { t: 'play', ranger: 0, hand: 0 }).err ?? ''
}
const pickCard = (uid: number): Answer => (g) => (g.queue[0].kind === 'choose' && g.queue[0].options.includes(uid) ? { t: 'choose', uids: [uid] } : null)
/** A gear's own test, committed with plenty of effort (or failing with a hard difficulty). */
const gearTest = (g: Game, gear: number, aspect: Aspect, target: number | null, o: { test?: number; energy?: number; diff?: number } = {}, answer?: Answer) =>
	settle(apply(stack(start(g, o.test ?? 0, target, gear), aspect), { t: 'commit', energy: o.energy ?? 3, discards: [], extra: 0, diff: o.diff }), answer)
const SCREE = '01273' // Shale Scree, an obstacle (presence 2)
const THICKET = '01267' // Overgrown Thicket, an obstacle (presence 1)
const STREAM = '01280' // Tributary Stream, water and an obstacle
const MULCHER = '01265' // Caustic Mulcher: sun and crest
const MOMENT = '01039' // A Leaf in the Breeze
const ATTR = Object.values(CARDS).find((c) => c.type === 'Attribute' && c.pack === 'Core')!.id

test("Paths We've Roamed Before: up to 4 cards from any discards, the first one tapped on top, never itself", () => {
	const g = table(2)
	g.rangers[0].discard = [MOMENT, ATTR, byName('Field Journal')]
	g.rangers[1].discard = [ATTR, MOMENT, ATTR]
	let asked = 0
	const e = playIt(g, "Paths We've Roamed Before", (x) => {
		const h = x.queue[0]
		if (h.kind !== 'pickHand') return null
		asked++
		if (h.of === 0) assert.deepEqual(h.options, [0, 1])
		else assert.equal(h.max, 2)
		return { t: 'pickHand', index: null, picks: h.options.slice(0, h.max) }
	})
	assert.equal(asked, 2)
	assert.deepEqual(e.rangers[0].fatigue, [ATTR, MOMENT]) // the end is the top
	assert.deepEqual(e.rangers[0].discard, [byName('Field Journal'), byName("Paths We've Roamed Before")])
	assert.equal(e.rangers[1].fatigue.length, 2)
	assert.match(cant(table(), "Paths We've Roamed Before"), /no moments/)
})
test('Meditation Pillow: shuffles as many fatigue cards back as your effort', () => {
	const g = table()
	const p = put(g, byName('Meditation Pillow'), 'player')
	g.rangers[0].fatigue = g.rangers[0].deck.splice(0, 5)
	const n = g.rangers[0].deck.length
	const e = gearTest(g, p, 'FOC', null)
	assert.deepEqual([e.rangers[0].fatigue.length, e.rangers[0].deck.length, e.inst[p].tokens], [2, n + 3, 2])
})
test('The Right Tool: a Ranger swaps an equipped gear for one from their deck, for free', () => {
	const g = table(2)
	const old = put(g, byName('Field Journal'), 'player', { owner: 1, deckOf: 1 })
	g.rangers[1].deck = [ATTR, byName('Meditation Pillow'), ATTR]
	const energy = { ...g.rangers[1].energy }
	const e = playIt(g, 'The Right Tool', (x) => (x.queue[0].kind === 'choose' ? { t: 'choose', uids: [old] } : null))
	assert.equal(e.inst[old], undefined)
	assert.ok(e.rangers[1].discard.includes(byName('Field Journal')))
	assert.equal(e.inst[uidOf(e, byName('Meditation Pillow'))!].owner, 1)
	assert.deepEqual([e.rangers[1].deck.length, e.rangers[1].energy], [2, energy])
	const no = playIt(g, 'The Right Tool', (x) => (x.queue[0].kind === 'choose' ? { t: 'choose', uids: [] } : null))
	assert.ok(no.inst[old])
	assert.match(cant(table(), 'The Right Tool'), /equipped gear/)
})
test('The Mother of Invention: an attachment played from a discard, at its cost, where it can go', () => {
	const g = table()
	const d = put(g, DOE, 'along')
	const f = put(g, FLORA, 'along')
	g.rangers[0].discard = [byName('Tracked'), byName('Masterwork'), byName('Lingering Injury')]
	const fit = g.rangers[0].energy.FIT
	const e = playIt(g, 'The Mother of Invention', (x) => (x.queue[0].kind === 'pickHand' ? (assert.deepEqual(x.queue[0].options, [0]), null) : null))
	assert.deepEqual(attachments(e, d).map((i) => i.id), [byName('Tracked')])
	assert.equal(attachments(e, f).length, 0)
	assert.equal(e.rangers[0].energy.FIT, fit - (card(byName('Tracked')).cost as number))
	assert.ok(!e.rangers[0].discard.includes(byName('Tracked')))
	g.rangers[0].energy.FIT = 0
	assert.match(cant(g, 'The Mother of Invention'), /attachment/)
})
test('A Gentle Nudge: each Ranger may move a being within their own reach, 1 progress each', () => {
	const g = table(2)
	const a = put(g, DOE, 'reach')
	const b = put(g, WOLHUND, 'reach', { owner: 1 })
	const seen: number[][] = []
	const e = playIt(g, 'A Gentle Nudge', (x) => {
		const h = x.queue[0]
		if (h.kind !== 'choose') return null
		seen.push(h.options)
		return { t: 'choose', uids: h.ranger === 0 ? [a] : [] }
	})
	assert.deepEqual(seen, [[a], [b]])
	assert.deepEqual([e.inst[a].zone, e.inst[a].progress, e.inst[b].zone, e.inst[b].progress], ['along', 1, 'reach', 0])
})
test('moving a card without a destination: along the way or within reach of any Ranger', () => {
	const g = table(2)
	const a = put(g, DOE, 'reach')
	const e = playIt(g, 'A Gentle Nudge', (x) => {
		const h = x.queue[0]
		if (h.kind === 'choose') return { t: 'choose', uids: h.ranger === 0 ? [a] : [] }
		if (h.kind !== 'ask') return null
		assert.equal(h.options!.length, 2)
		return { t: 'answer', yes: false, pick: 1 }
	})
	assert.deepEqual([e.inst[a].zone, e.inst[a].owner, e.inst[a].progress], ['reach', 1, 1])
})
test('A Deeper Understanding: 1 progress to each of the cards you choose', () => {
	const g = table()
	const b = put(g, WOLHUND, 'along', { progress: 2 })
	const x1 = put(g, DOE, 'along')
	const x2 = put(g, FLORA, 'along')
	const e = playIt(g, 'A Deeper Understanding', (x) => {
		const h = x.queue[0]
		if (h.kind !== 'choose') return null
		assert.ok(h.max === 2 && h.options.includes(g.location) && !h.options.includes(b))
		return { t: 'choose', uids: [x1, g.location] }
	})
	assert.deepEqual([e.inst[b].progress, e.inst[x1].progress, e.inst[x2].progress, e.inst[g.location].progress], [0, 1, 0, 1])
	assert.match(cant(table(), 'A Deeper Understanding'), /progress/)
})
test('Healing Touch: harm off a being for 3 progress, or an injury healed; only what can be done is asked', () => {
	const g = table(2)
	const b = put(g, WOLHUND, 'along', { harm: 2 })
	put(g, DOE, 'along')
	const e = playIt(g, 'Healing Touch', () => assert.fail('nothing to ask'))
	assert.deepEqual([e.inst[b].harm, e.inst[b].progress], [1, 3])
	g.rangers[1].injuries = 1
	const k = playIt(g, 'Healing Touch', (x) => (x.queue[0].kind === 'ask' ? no : null))
	assert.deepEqual([k.rangers[1].injuries, k.inst[b].harm], [0, 2])
	assert.match(cant(table(), 'Healing Touch'), /No being/)
})
test('Carbonforged Trowel: Tend adds or removes harm on a flora, Strike hits a being', () => {
	const g = table()
	const t = put(g, byName('Carbonforged Trowel'), 'player')
	const f = put(g, '01288', 'reach', { harm: 2 })
	const e = gearTest(g, t, 'SPI', null, { energy: 2 }, (x) => (x.queue[0].kind === 'ask' ? no : null))
	assert.equal(e.inst[f].harm, 0)
	assert.equal(gearTest(g, t, 'SPI', f, { energy: 2 }).inst[f].harm, 4)
	const b = put(g, WOLHUND, 'reach')
	assert.equal(gearTest(g, t, 'FIT', b, { test: 1, energy: 4 }).inst[b].harm, 2)
	assert.equal(gearTest(g, t, 'FIT', b, { test: 1, energy: 1 }).rangers[0].injuries, 1)
})
test('A Leaf in the Breeze, Walk With Me, Follow in Footsteps: offered by the test, not played on their own', () => {
	for (const n of ['A Leaf in the Breeze', 'Walk With Me', 'Follow in Footsteps', 'Thoroughly Prepared']) {
		assert.ok(testOnly(byName(n)), n)
		assert.match(cant(table(), n), /offers|offered/, n)
	}
	let g = table()
	const b = put(g, DOE, 'reach')
	put(g, FLORA, 'reach')
	g.rangers[0].hand = [byName('Walk With Me')]
	g = settle(go(stack(start(g, 'traverse', g.location), 'FIT'), [], { energy: 2, responses: [0], diff: 1 }))
	assert.equal(g.inst[b].progress, 2)
})
test('dodging gets you past an obstacle; without a dodge the test stops there', () => {
	const g = table()
	const s = put(g, SCREE, 'reach')
	g.inst[g.rangers[0].roleUid].exhausted = true
	assert.match(tryApply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location }).err ?? '', /obstacle/)
	g.rangers[0].hand = [byName('A Leaf in the Breeze')]
	put(g, WOLHUND, 'reach')
	const t = stack(start(g, 'traverse', g.location), 'FIT')
	assert.match(tryApply(t, { t: 'commit', energy: 2, discards: [], extra: 0 }).err ?? '', /dodge it/)
	const e = settle(go(t, [], { energy: 2, responses: [0] }))
	assert.deepEqual([e.rangers[0].fatigue.length, e.inst[g.location].progress], [0, 2])
	assert.ok(e.inst[s])
	assert.equal(apply(t, { t: 'cancelTest' }).queue.length, 0)
})
test('Hydrolens Goggles: scouts your effort, then draws a path card', () => {
	const g = table()
	const h = put(g, byName('Hydrolens Goggles'), 'player')
	g.pathDeck = [DOE, '01288', WOLHUND, SCREE]
	let n = 0
	const e = gearTest(g, h, 'AWA', null, { energy: 2 }, (x) => {
		const q = x.queue[0]
		if (q.kind !== 'scout') return null
		n = q.cards.length
		return { t: 'scouted', top: [q.cards[1]], bottom: [q.cards[0]] }
	})
	assert.equal(n, 2)
	assert.ok(uidOf(e, '01288') != null)
	assert.deepEqual(e.pathDeck, [WOLHUND, SCREE, DOE])
})
test("Share in the Valley's Secrets: every ready obstacle exhausted, 1 fatigue for each", () => {
	const g = table()
	const a = put(g, SCREE, 'reach')
	const b = put(g, THICKET, 'along')
	put(g, STREAM, 'along', { exhausted: true })
	const e = playIt(g, "Share in the Valley's Secrets")
	assert.deepEqual([e.inst[a].exhausted, e.inst[b].exhausted, e.rangers[0].fatigue.length], [true, true, 2])
	assert.match(cant(table(), "Share in the Valley's Secrets"), /obstacle/)
})
test('Cradled by the Earth: the progress on a trail, divided between the Rangers', () => {
	const g = onTrail(table(2))
	g.inst[g.location].progress = 4
	for (const R of g.rangers) R.fatigue = R.deck.splice(0, 3)
	const e = playIt(g, 'Cradled by the Earth', (x) => {
		const h = x.queue[0]
		if (h.kind !== 'ask') return null
		assert.deepEqual(h.options, ['3', '2', '1'])
		return { t: 'answer', yes: false, pick: 2 }
	})
	assert.deepEqual(e.rangers.map((R) => R.fatigue.length), [2, 0])
	assert.equal(e.inst[g.location].progress, 4)
})
test('Wrist-mounted Darter: the being is chosen first and everything in between is dodged, hit or miss', () => {
	const g = table()
	const w = put(g, byName('Wrist-mounted Darter'), 'player')
	put(g, SCREE, 'reach')
	const a = put(g, WOLHUND, 'along')
	put(g, DOE, 'along')
	put(g, HY, 'along') // friendly: a weapon can't be used on it
	assert.equal(aimAt(g, 0, w, 0)!.length, 2)
	assert.match(tryApply(g, { t: 'test', ranger: 0, src: w, test: 0, target: null }).err ?? '', /Choose/)
	const e = gearTest(g, w, 'FOC', a, { energy: 2 })
	assert.deepEqual([e.inst[a].harm, e.rangers[0].fatigue.length, e.inst[w].tokens], [2, 0, 2])
	const m = gearTest(g, w, 'FOC', a, { energy: 1, diff: 9 })
	assert.deepEqual([m.inst[a].harm, m.rangers[0].fatigue.length], [0, 0])
	assert.equal(apply(start(g, 0, a, w), { t: 'cancelTest' }).inst[w].tokens, 3)
})
test('a gear used on a card past others: they fatigue you', () => {
	const g = table()
	const t = put(g, byName('Orlin Hiking Stave'), 'player')
	put(g, WOLHUND, 'reach')
	const a = put(g, DOE, 'along')
	assert.equal(gearTest(g, t, 'FIT', a, { energy: 2 }).rangers[0].fatigue.length, 2)
})
test('Thoroughly Prepared: soothe instead of suffering, for any Ranger; or take it', () => {
	const g = table(2)
	put(g, WOLHUND, 'reach', { owner: 1 })
	g.rangers[0].hand = [byName('Thoroughly Prepared')]
	g.rangers[1].fatigue = g.rangers[1].deck.splice(0, 5)
	const run = (yes: boolean) => settle(go(stack(start(g, 'traverse', g.location, null, 1), 'FIT')), (x) => (x.queue[0].kind === 'ask' ? { t: 'answer', yes } : null))
	const e = run(true)
	assert.deepEqual([e.rangers[1].fatigue.length, e.rangers[0].energy.SPI, e.rangers[0].hand.length], [3, 4, 0])
	const f = run(false)
	assert.deepEqual([f.rangers[1].fatigue.length, f.rangers[0].hand.length], [7, 1])
})
test('Orlin Thumper: harm and exhaust; failing takes 1 progress, or the being fatigues you', () => {
	const g = table()
	const t = put(g, byName('Orlin Thumper'), 'player')
	const b = put(g, WOLHUND, 'reach', { progress: 1 })
	const e = gearTest(g, t, 'FIT', b, { energy: 2 })
	assert.deepEqual([e.inst[b].harm, e.inst[b].exhausted], [1, true])
	const f = gearTest(g, t, 'FIT', b, { energy: 1 })
	assert.deepEqual([f.inst[b].progress, f.rangers[0].fatigue.length], [0, 0])
	g.inst[b].progress = 0
	assert.equal(gearTest(g, t, 'FIT', b, { energy: 1 }).rangers[0].fatigue.length, 2)
})
test('Ancestral Teachings: counts the exhausted beings within reach, itself included', () => {
	const g = table()
	const b = put(g, WOLHUND, 'reach')
	put(g, DOE, 'reach', { exhausted: true })
	put(g, HY, 'along', { exhausted: true })
	const e = playIt(g, 'Ancestral Teachings')
	assert.deepEqual([e.inst[b].exhausted, e.inst[b].progress], [true, 2])
})
test("Sil's Sketchbook: Sketch adds a card's presence; exhausting a card costs its presence", () => {
	const g = table()
	const s = put(g, byName("Sil's Sketchbook"), 'player', { tokens: 1 })
	const w = put(g, WOLHUND, 'reach')
	assert.match(tryApply(g, { t: 'ability', ranger: 0, uid: s, line: 0 }).err ?? '', /presence/)
	const e = gearTest(g, s, 'AWA', w, { energy: 2 })
	assert.equal(e.lastTest?.diff, 2)
	assert.equal(e.inst[s].tokens, 3)
	const u = settle(use(e, s))
	assert.deepEqual([u.inst[w].exhausted, u.inst[s].tokens, u.inst[s].exhausted], [true, 1, true])
})
test("Ar Tel's Vaulting Rod: Fish needs water; the last vault discards it after the obstacle is exhausted", () => {
	const g = table()
	const v = put(g, byName("Ar Tel's Vaulting Rod"), 'player', { tokens: 1 })
	assert.match(tryApply(g, { t: 'test', ranger: 0, src: v, test: 0, target: null }).err ?? '', /water/)
	assert.match(tryApply(g, { t: 'ability', ranger: 0, uid: v, line: 0 }).err ?? '', /nothing/)
	const s = put(g, STREAM, 'reach')
	const w = put(g, '01278', 'reach')
	g.rangers[0].fatigue = g.rangers[0].deck.splice(0, 3)
	const e = gearTest(g, v, 'AWA', w)
	assert.deepEqual([e.inst[w].progress, e.rangers[0].fatigue.length], [2, 1])
	const u = settle(use(g, v))
	assert.equal(u.inst[s].exhausted, true)
	assert.equal(u.inst[v], undefined)
	assert.ok(u.rangers[0].discard.includes(byName("Ar Tel's Vaulting Rod")))
})
test('The Kasende Technique: 5 harm with a weapon equipped, and fatigue for the harm over the threshold', () => {
	const g = table()
	put(g, DOE, 'along') // threshold 2
	put(g, HY, 'along')
	assert.match(cant(g, 'The Kasende Technique'), /weapon/)
	put(g, byName('Orlin Thumper'), 'player')
	const e = playIt(g, 'The Kasende Technique')
	assert.equal(e.rangers[0].fatigue.length, 3)
	assert.equal(uidOf(e, DOE), undefined)
})
test("Tala's Perseverance: 3 progress on a trail, 5 if it is also an obstacle", () => {
	const g = table()
	const a = put(g, '01305', 'along') // Black Mud, trail and obstacle: clears at 3
	const b = put(g, '01308', 'along') // Heart of the Swamp, a trail
	const run = (u: number) => playIt(g, "Tala's Perseverance", pickCard(u))
	assert.equal(run(b).inst[b].progress, 3)
	assert.match(run(a).log.join('\n'), /5 progress added to Black Mud/)
})
test("Umbra's Shadow: moves the beings you pick, then a challenge effect even on an exhausted being", () => {
	const g = table()
	const a = put(g, DOE, 'along')
	const b = put(g, MULCHER, 'reach', { exhausted: true })
	const e = playIt(g, "Umbra's Shadow", (x) => {
		const h = x.queue[0]
		if (h.kind === 'choose' && h.min === 0) return (assert.equal(h.max, 2), { t: 'choose', uids: [a] })
		if (h.kind === 'choose') return { t: 'choose', uids: [b] }
		if (h.kind === 'ask') return { t: 'answer', yes: false, pick: h.options!.findIndex((o) => /sun/.test(o)) }
		return null
	})
	assert.deepEqual([e.inst[a].zone, e.inst[b].zone], ['attached', 'reach'])
	assert.deepEqual([e.inst[a].attachedTo, e.inst[a].exhausted], [b, true]) // its sun effect took the other being
})
test("Silaro's Insight: a path card, a challenge card, and a Ranger card from each deck", () => {
	const seen: string[] = []
	playIt(table(2), "Silaro's Insight", (x) => {
		const h = x.queue[0]
		if (h.kind === 'scout') seen.push(`${h.deck}${h.deck === 'ranger' ? h.ranger : ''}:${h.cards.length}`)
		return null
	})
	assert.deepEqual(seen, ['path:1', 'challenge:1', 'ranger0:1', 'ranger1:1'])
})
test('Clarity of the Headwaters: any cards from your deck on your fatigue stack, in your order', () => {
	const g = table()
	const d = g.rangers[0].deck.slice()
	const e = playIt(g, 'Clarity of the Headwaters', (x) => (x.queue[0].kind === 'pickHand' ? { t: 'pickHand', index: null, picks: [4, 1] } : null))
	assert.deepEqual(e.rangers[0].fatigue, [d[1], d[4]])
	assert.deepEqual(e.rangers[0].deck.slice().sort(), d.filter((_, k) => k !== 1 && k !== 4).sort())
	assert.equal(playIt(g, 'Clarity of the Headwaters', (x) => (x.queue[0].kind === 'pickHand' ? { t: 'pickHand', index: null, picks: [] } : null)).rangers[0].fatigue.length, 0)
})
test("Nal's Understanding: 5 progress, then every challenge effect unless it cleared", () => {
	const g = table()
	const b = put(g, MULCHER, 'reach', { exhausted: true }) // clears at 9; alone, its sun effect takes your Ranger token
	const e = playIt(g, "Nal's Understanding")
	assert.deepEqual([e.inst[b].progress, e.rangers[0].token, e.rangers[0].injuries], [5, b, 1])
	g.inst[b].progress = 4
	const c = playIt(g, "Nal's Understanding")
	assert.equal(c.inst[b], undefined)
	assert.equal(c.rangers[0].injuries, 0)
})
test("Hy Pimpot's Secret Recipe: X is the total harm added", () => {
	const g = table(2)
	put(g, '01288', 'along')
	put(g, '01340', 'along')
	const b = put(g, WOLHUND, 'along')
	const h = put(g, HY, 'reach')
	for (const R of g.rangers) R.fatigue = R.deck.splice(0, 5)
	const e = playIt(g, "Hy Pimpot's Secret Recipe")
	assert.deepEqual([e.inst[b].progress, e.inst[h].progress], [2, 2])
	assert.deepEqual(e.rangers.map((R) => R.fatigue.length), [3, 3])
})
test('Connectedness of All Things: every Ranger soothes everything', () => {
	const g = table(2)
	for (const R of g.rangers) R.fatigue = R.deck.splice(0, 5)
	assert.deepEqual(playIt(g, 'Connectedness of All Things').rangers.map((R) => [R.fatigue.length, R.hand.length]), [[0, 5], [0, 5]])
})
test('Lingering Injury: treated, it leaves the deck for good', () => {
	let g = table()
	const id = byName('Lingering Injury')
	const u = put(g, id, 'attached', { attachedTo: g.rangers[0].roleUid })
	g = settle(apply(stack(start(g, 0, null, u), 'FIT'), { t: 'commit', energy: 3, discards: [], extra: 0 }))
	assert.equal(g.inst[u], undefined)
	assert.ok(!g.rangers[0].discard.includes(id))
	const c = newCampaign('x', [{ name: 'Ash', role: PREBUILT.UndauntedSeeker.role, aspect: PREBUILT.UndauntedSeeker.aspect, deck: [...PREBUILT.UndauntedSeeker.deck, id] }] as never)
	assert.ok(!finishDay(c, g).rangers[0].deck.includes(id))
	assert.ok(finishDay(c, { ...g, treated: undefined }).rangers[0].deck.includes(id))
})
test('Hy Pimpot, Chef: Harvest attaches a flora facedown, and the third one sends you to the guide', () => {
	let g = table()
	const h = put(g, HY, 'reach')
	assert.match(tryApply(g, { t: 'test', ranger: 0, src: h, test: 0, target: null }).err ?? '', /flora/)
	const read: string[] = []
	for (let n = 1; n <= 3; n++) {
		g = structuredClone(g)
		put(g, FLORA, 'reach')
		g.rangers[0].energy.AWA = 5
		g = settle(apply(stack(start(g, 0, null, h), 'AWA'), { t: 'commit', energy: 3, discards: [], extra: 0 }), (x) => {
			if (x.queue[0].kind === 'guide') read.push(x.queue[0].entry)
			return null
		})
		assert.equal(attachments(g, h).filter((a) => a.faceDown).length, n)
		assert.equal(read.filter((e) => e === '47.4').length, n === 3 ? 1 : 0)
	}
})
test('One With Nature: presence 0 until the end of the next turn', () => {
	const g = table(2)
	const w = put(g, WOLHUND, 'reach', { owner: 1 })
	let e = playIt(g, 'One With Nature')
	assert.equal(presence(e, w), 0)
	e = settle(go(stack(start(e, 'traverse', e.location, null, 1), 'FIT')))
	assert.deepEqual([e.rangers[1].fatigue.length, presence(e, w)], [0, 2])
})
test('Shape the Earth: 1 progress on each feature and the location, then moved around as you like', () => {
	const g = table()
	put(g, CLOUDS, 'player', { tokens: 2 })
	const f = put(g, '01308', 'along')
	const b = put(g, DOE, 'along')
	const e = playIt(g, 'Shape the Earth', (x) => {
		const h = x.queue[0]
		return h.kind === 'choose' && h.min === 0 ? { t: 'choose', uids: x.inst[f].progress === 1 ? [f] : [] } : null
	})
	assert.deepEqual([e.inst[f].progress, e.inst[g.location].progress, e.inst[b].progress], [0, 2, 0])
})
test('Seen Through Cycles: one being into the path deck, one of your choice out of it', () => {
	const g = table()
	put(g, CLOUDS, 'player', { tokens: 2 })
	const b = put(g, WOLHUND, 'reach')
	g.pathDeck = [SCREE, DOE]
	g.pathDiscard = [MULCHER]
	const e = playIt(g, 'Seen Through Cycles', (x) => {
		const h = x.queue[0]
		return h.kind === 'pickHand' ? (assert.equal(h.options.length, 3), { t: 'pickHand', index: [...x.pathDeck, ...x.pathDiscard].indexOf(MULCHER) }) : null
	})
	assert.ok(!e.inst[b] && uidOf(e, MULCHER) != null)
	assert.deepEqual([e.pathDeck.slice().sort(), e.pathDiscard], [[WOLHUND, SCREE, DOE].sort(), []])
})
test('Light As a Feather: path cards within reach go into the path deck, then you draw one', () => {
	const g = table()
	put(g, CLOUDS, 'player', { tokens: 2 })
	const b = put(g, WOLHUND, 'reach')
	const s = put(g, SCREE, 'reach')
	g.pathDeck = []
	const e = playIt(g, 'Light As a Feather', (x) => (x.queue[0].kind === 'choose' && x.queue[0].min === 0 ? { t: 'choose', uids: [b, s] } : null))
	assert.ok(!e.inst[b] && !e.inst[s])
	assert.equal(e.pathDeck.length, 1)
})
test('Touch of the Verdessa: 1 harm on a flora for 4 on a path card, 6 on a biomeld', () => {
	const g = table()
	put(g, CLOUDS, 'player', { tokens: 2 })
	const f = put(g, '01288', 'along')
	const m = put(g, MULCHER, 'along')
	const e = playIt(g, 'Touch of the Verdessa', pickCard(m))
	assert.deepEqual([e.inst[f].harm, e.inst[m].progress], [1, 6])
})
test('no core Ranger card leaves anything to do by hand', () => {
	const left: string[] = []
	for (const c of Object.values(CARDS)) {
		if (c.pack !== 'Core' || (c.back !== 'player' && c.id !== HY)) continue
		const p = parsedOf(c.id)
		const bad = (e: unknown) => /"k":"manual"/.test(JSON.stringify(e ?? null))
		// what playMoment() runs (Perfect Recall has its own step)
		if (c.type === 'Moment' && !testOnly(c.id) && c.id !== '01006') {
			const effs = p.choice ? [p.choice] : [...p.abilities.filter((a) => a.kind !== 'other').map((a) => a.effect), ...p.other.filter((l) => !/^(Manifestation|Choose one)\b/i.test(l)).map((l) => effect(l))]
			if (effs.some(bad)) left.push(c.name)
		}
		if (p.tests.some((t) => bad(t.success) || bad(t.fail) || bad(t.always))) left.push(`${c.name} (test)`)
	}
	assert.deepEqual(left, [])
})
