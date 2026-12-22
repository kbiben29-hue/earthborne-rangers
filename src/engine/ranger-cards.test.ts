// Core Ranger cards with unusual rules: moments with their own test, moments played from the discard or a
// Reverb Locket, copied gear, and effects canceled before they happen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT, type Aspect } from '../data/data'
import { apply, asksX, newDay, parsedOf, testOptions, tryApply, type DaySetup } from './engine'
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

test('Sky Whip: its own test on a chosen being, harm equal to effort, then exhausted; the turn ends once', () => {
	let g = table()
	const doe = put(g, DOE, 'along')
	put(g, WOLHUND, 'along')
	const staff = put(g, CLOUDS, 'player', { tokens: 2 })
	g.rangers[0].hand = ['01082']
	g = apply(g, { t: 'play', ranger: 0, hand: 0 })
	assert.equal(g.inst[staff].tokens, 1)
	assert.equal(g.queue[0].kind, 'choose')
	g = apply(g, { t: 'choose', uids: [doe] })
	const h = g.queue[0]
	assert.ok(h.kind === 'test' && h.card === '01082' && h.target === doe && h.aspect === 'AWA')
	assert.match(tryApply(g, { t: 'cancelTest' }).err ?? '', /has been played/)
	g = apply(stack(g, 'AWA', 'crest'), { t: 'commit', energy: 1, discards: [], extra: 0 })
	const log = g.log.join('\n')
	assert.match(log, /1 harm added to Sitka Doe/)
	assert.match(log, /Sitka Doe is exhausted/)
	g = settle(g)
	assert.equal(g.lastTurn, 0)
	assert.equal(g.acting, null)
	assert.deepEqual(g.rangers[0].discard.filter((x) => x === '01082').length, 1)
})
test('Sky Whip needs a conduit token, energy for the test and a being', () => {
	const g = table()
	g.rangers[0].hand = ['01082']
	assert.match(tryApply(g, { t: 'play', ranger: 0, hand: 0 }).err ?? '', /conduit/)
	put(g, CLOUDS, 'player', { tokens: 1 })
	assert.match(tryApply(g, { t: 'play', ranger: 0, hand: 0 }).err ?? '', /nothing to use/)
	put(g, DOE, 'along')
	g.rangers[0].energy.AWA = 0
	assert.match(tryApply(g, { t: 'play', ranger: 0, hand: 0 }).err ?? '', /at least 1 AWA/)
	assert.equal(g.rangers[0].hand.length, 1)
})
test('Moment of Desperation: harm equal to the tokens on the discarded gear', () => {
	let g = table()
	const w = put(g, WOLHUND, 'along')
	const gear = put(g, '01042', 'player', { tokens: 2 })
	g.rangers[0].hand = ['01015']
	g = settle(apply(g, { t: 'play', ranger: 0, hand: 0 }))
	assert.equal(g.inst[gear], undefined)
	assert.match(g.log.join('\n'), /2 harm added to Prowling Wolhund/)
	assert.ok(!g.inst[w] || g.inst[w].harm === 2)
})
test('Afforded by Nature: any number of progress from a trail (the location counts) becomes harm', () => {
	let g = onTrail(table())
	const loc = g.location
	assert.match(card(g.inst[loc].id).traits ?? '', /Trail/)
	put(g, WOLHUND, 'along')
	g.rangers[0].hand = ['01044']
	assert.match(tryApply(g, { t: 'play', ranger: 0, hand: 0 }).err ?? '', /trail with progress/)
	g.inst[loc].progress = 3
	g = apply(g, { t: 'play', ranger: 0, hand: 0 })
	const h = g.queue[0]
	assert.ok(h.kind === 'ask' && h.options?.length === 3)
	g = settle(apply(g, { t: 'answer', yes: false, pick: 1 }))
	assert.equal(g.inst[loc].progress, 1)
	assert.match(g.log.join('\n'), /2 harm added to Prowling Wolhund/)
})
test("Nature's Abundance: each Ranger may use a flora, never past its harm threshold", () => {
	let g = table(2)
	const flora = put(g, '01314', 'along', { harm: 4 }) // The Whispering Fields: threshold 6
	g.rangers.forEach((R) => (R.fatigue = R.deck.splice(0, 2)))
	g.rangers[0].hand = ['01035']
	const e = g.rangers.map((R) => R.energy.AWA)
	g = settle(apply(g, { t: 'play', ranger: 0, hand: 0 }))
	assert.deepEqual(g.rangers.map((R) => R.fatigue.length), [1, 1])
	assert.deepEqual(g.rangers.map((R) => R.energy.AWA), e.map((x) => x + 1))
	assert.match(g.log.join('\n'), /The Whispering Fields clears \(harm\)/)
	assert.equal(g.inst[flora], undefined)
	// only one can when there is room for one
	let k = table(2)
	put(k, '01314', 'along', { harm: 5 })
	k.rangers.forEach((R) => (R.fatigue = R.deck.splice(0, 2)))
	k.rangers[0].hand = ['01035']
	k = settle(apply(k, { t: 'play', ranger: 0, hand: 0 }))
	assert.deepEqual(k.rangers.map((R) => R.fatigue.length), [1, 2])
})
test('Local Fare: 1 harm on a flora dodges each being in its area, and only there', () => {
	let g = table()
	const flora = put(g, '01314', 'reach')
	put(g, WOLHUND, 'reach')
	const far = put(g, idOf('Hy Pimpot, Chef'), 'along')
	g.rangers[0].hand = ['01029', '01029']
	assert.match(tryApply(g, { t: 'play', ranger: 0, hand: 0 }).err ?? '', /during a test/)
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'connect', target: far })
	const pr = g.queue[0]
	assert.ok(pr.kind === 'test')
	const x = testOptions(g, pr).extras.find((y) => /Local Fare/.test(y.label))!
	assert.ok(x)
	// all the AWA can't be spent twice, and the last copy can't also be committed
	const g1 = structuredClone(g)
	g1.rangers[0].energy.AWA = 0
	assert.equal(testOptions(g1, pr).extras.length, 0)
	assert.match(tryApply(g, { t: 'commit', energy: 1, discards: [0, 1], extra: 0, extras: [x.key] }).err ?? '', /both played and committed/)
	g = apply(stack(g, 'SPI'), { t: 'commit', energy: 1, discards: [], extra: 0, extras: [x.key] })
	const log = g.log.join('\n')
	assert.match(log, /1 harm added to The Whispering Fields/)
	assert.doesNotMatch(log, /suffers \d+ fatigue from Prowling Wolhund/)
	assert.equal(g.inst[flora].harm, 1)
	assert.equal(g.rangers[0].energy.AWA, 4)
})
test('Root Snare: only on a feature, adds 2 progress, and spends progress to dodge in its area', () => {
	let g = table()
	const f = put(g, '01314', 'reach')
	const w = put(g, WOLHUND, 'reach')
	const far = put(g, idOf('Hy Pimpot, Chef'), 'along')
	put(g, CLOUDS, 'player', { tokens: 1 })
	g.rangers[0].hand = ['01081']
	assert.match(tryApply(g, { t: 'play', ranger: 0, hand: 0, target: w }).err ?? '', /attaches to a feature/)
	g = settle(apply(g, { t: 'play', ranger: 0, hand: 0, target: f }))
	assert.equal(g.inst[f].progress, 2)
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'connect', target: far })
	const pr = g.queue[0]
	assert.ok(pr.kind === 'test')
	const xs = testOptions(g, pr).extras.filter((y) => /Root Snare/.test(y.label))
	assert.ok(xs.length >= 1 && xs.every((x) => x.group === xs[0].group))
	g = apply(stack(g, 'SPI'), { t: 'commit', energy: 1, discards: [], extra: 0, extras: xs.map((x) => x.key) })
	assert.equal(g.inst[f].progress, 1)
	assert.doesNotMatch(g.log.join('\n'), /fatigue from Prowling Wolhund/)
})
/** Perform Traverse on the location with a card in play that has a challenge effect for this symbol. */
function challenge(g: Game, symbol: string, answer?: Answer): Game {
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	return settle(apply(stack(g, 'FIT', symbol), { t: 'commit', energy: 1, discards: [], extra: 0 }), answer)
}
const symOf = (id: string) => (['sun', 'mountain', 'crest'] as const).find((s) => new RegExp(`\\[${s}\\]`).test(card(id).text ?? ''))!

test('Calming Presence: no longer a predator; 2 progress cancels a challenge effect, or let it resolve', () => {
	const make = () => {
		const g = table()
		const w = put(g, WOLHUND, 'reach', { progress: 2 })
		put(g, '01026', 'attached', { attachedTo: w })
		return { g, w }
	}
	const { g, w } = make()
	let asked = 0
	const yes = challenge(g, symOf(WOLHUND), (x) => {
		const h = x.queue[0]
		if (h.kind !== 'ask' || !/Calming Presence/.test(h.yes ?? '')) return null
		asked++
		return { t: 'answer', yes: true }
	})
	assert.equal(asked, 1)
	assert.equal(yes.inst[w].progress, 0)
	assert.match(yes.log.join('\n'), /Calming Presence cancels the effect/)
	const b = make()
	const no = challenge(b.g, symOf(WOLHUND), (x) => (x.queue[0].kind === 'ask' && /Calming Presence/.test(x.queue[0].yes ?? '') ? { t: 'answer', yes: false } : null))
	assert.doesNotMatch(no.log.join('\n'), /cancels the effect/)
	assert.match(tryApply({ ...table(), rangers: [{ ...table().rangers[0], hand: ['01026'] }] }, { t: 'play', ranger: 0, hand: 0, target: 1 }).err ?? '', /predator|card/)
})
test('Harmonize: 1 energy of any type after the being resolves a challenge effect, none when it is canceled', () => {
	// a being whose effect always resolves
	const id = Object.values(CARDS).find((c) => {
		if (c.type !== 'Being' || c.back !== 'path' || c.pack !== 'Core') return false
		const e = parsedOf(c.id).challenge[symOf(c.id)]
		return !!e && !e.cond && !e.pre.length && e.auto && e.steps.every((s) => !s.when && ['fatigue', 'injury', 'fatiguesYou', 'addTok'].includes(s.k))
	})!.id
	const run = (calm: boolean) => {
		const g = table()
		const b = put(g, id, 'reach', { progress: calm ? 2 : 0 })
		put(g, '01090', 'attached', { attachedTo: b })
		if (calm) put(g, '01026', 'attached', { attachedTo: b })
		let got = 0
		challenge(g, symOf(id), (x) => {
			const h = x.queue[0]
			if (h.kind === 'aspect' && h.title === 'Harmonize') got++
			return null
		})
		return got
	}
	assert.equal(run(false), 1)
	assert.equal(run(true), 0)
})
test('Paratrepsis Whistle cancels an injury from a predator, or harm a predator would add', () => {
	const pred = Object.values(CARDS).filter((c) => c.type === 'Being' && c.back === 'path' && c.pack === 'Core' && /Predator/.test(c.traits ?? ''))
	let injuries = 0
	let harms = 0
	for (const c of pred)
		for (const s of ['sun', 'mountain', 'crest']) {
			const make = () => {
				const g = table()
				g.rangers[0].fatigue = g.rangers[0].deck.splice(0, 6)
				put(g, c.id, 'reach')
				put(g, DOE, 'reach')
				const wh = put(g, '01023', 'player')
				return { g, wh }
			}
			const { g, wh } = make()
			const end = challenge(g, s)
			if (!end.inst[wh]?.exhausted) continue
			assert.equal(end.inst[wh].tokens, 2)
			const what = end.log.join('\n')
			assert.match(what, /uses Paratrepsis Whistle/)
			if (!/suffers an injury/.test(what)) injuries += /injur/i.test(card(c.id).text ?? '') ? 1 : 0
			if (!/harm added/.test(what)) harms += 1
			// declined: nothing is spent
			const m = make()
			const kept = challenge(m.g, s, (x) => (x.queue[0].kind === 'ask' && /Whistle/.test(x.queue[0].yes ?? '') ? { t: 'answer', yes: false } : null))
			assert.ok(!kept.inst[m.wh].exhausted)
			assert.match(kept.log.join('\n'), /suffers an injury|harm added/)
		}
	assert.ok(injuries > 0 && harms > 0)
})
test('Reverb Locket: stows a moment, plays it again and again for its cost, and drops it when discarded', () => {
	let g = onTrail(table())
	g.rangers[0].hand = ['01005', '01044']
	put(g, WOLHUND, 'along')
	g = settle(apply(g, { t: 'play', ranger: 0, hand: 0 }))
	const l = uidOf(g, '01005')!
	assert.equal(g.rangers[0].hand.length, 0)
	assert.equal(g.inst[uidOf(g, '01044')!].attachedTo, l)
	assert.match(tryApply(g, { t: 'ability', ranger: 0, uid: l, line: 0 }).err ?? '', /trail with progress/)
	g = structuredClone(g)
	g.inst[g.location].progress = 1
	g.lastTurn = null
	const fit = g.rangers[0].energy.FIT
	g = settle(apply(g, { t: 'ability', ranger: 0, uid: l, line: 0 }))
	assert.equal(g.rangers[0].energy.FIT, fit - 3)
	assert.deepEqual([g.inst[l].exhausted, g.inst[l].tokens], [true, 1])
	assert.ok(uidOf(g, '01044'))
	assert.match(g.log.join('\n'), /1 harm added to Prowling Wolhund/)
	assert.equal(g.lastTurn, 0)
	g = apply(g, { t: 'manual', op: { op: 'discard', uid: l } })
	assert.deepEqual(g.rangers[0].discard.slice().sort(), ['01005', '01044'])
})
test('a response moment in a Reverb Locket is offered during a test and stays attached', () => {
	let g = table()
	put(g, '01314', 'reach')
	put(g, WOLHUND, 'reach')
	const far = put(g, idOf('Hy Pimpot, Chef'), 'along')
	const l = put(g, '01005', 'player')
	put(g, '01029', 'attached', { attachedTo: l })
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'connect', target: far })
	const pr = g.queue[0]
	assert.ok(pr.kind === 'test')
	const x = testOptions(g, pr).extras.filter((y) => /Local Fare/.test(y.label))
	assert.equal(x.length, 1)
	g = apply(stack(g, 'SPI'), { t: 'commit', energy: 1, discards: [], extra: 0, extras: [x[0].key] })
	assert.deepEqual([g.inst[l].exhausted, g.inst[l].tokens], [true, 1])
	assert.ok(uidOf(g, '01029'))
})
test('Perfect Recall: plays a moment from the discard, paying its cost in FOC', () => {
	assert.equal(asksX('01006'), false)
	let g = onTrail(table())
	put(g, WOLHUND, 'along')
	g.inst[g.location].progress = 1
	g.rangers[0].hand = ['01006']
	assert.match(tryApply(g, { t: 'play', ranger: 0, hand: 0 }).err ?? '', /no moment in your discard/)
	g.rangers[0].discard = ['01044', '01029']
	g = apply(g, { t: 'play', ranger: 0, hand: 0 })
	const h = g.queue[0]
	assert.ok(h.kind === 'pickHand' && h.from === 'discard')
	assert.deepEqual(h.options, [0]) // Local Fare waits for a test
	g = settle(g)
	assert.deepEqual([g.rangers[0].energy.FOC, g.rangers[0].energy.FIT], [2, 5])
	assert.match(g.log.join('\n'), /1 harm added to Prowling Wolhund/)
	assert.deepEqual(g.rangers[0].discard.slice().sort(), ['01006', '01029', '01044'])
	assert.equal(g.lastTurn, 0)
})
test('Perfect Recall plays a response moment from the discard at its own time', () => {
	let g = table()
	put(g, '01314', 'reach')
	put(g, WOLHUND, 'reach')
	const far = put(g, idOf('Hy Pimpot, Chef'), 'along')
	g.rangers[0].hand = ['01006']
	g.rangers[0].discard = ['01029']
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'connect', target: far })
	const pr = g.queue[0]
	assert.ok(pr.kind === 'test')
	const x = testOptions(g, pr).extras.find((y) => /Local Fare \(Perfect Recall\)/.test(y.label))!
	g = apply(stack(g, 'SPI'), { t: 'commit', energy: 1, discards: [], extra: 0, extras: [x.key] })
	assert.deepEqual([g.rangers[0].energy.FOC, g.rangers[0].energy.AWA, g.rangers[0].hand.length], [4, 5, 0])
})
test('Functional Replica: copies an exhausted, empty gear and pays with its own charge', () => {
	let g = table()
	const rep = put(g, '01013', 'player')
	assert.match(tryApply(g, { t: 'ability', ranger: 0, uid: rep, line: 0 }).err ?? '', /No equipped gear/)
	const mix = put(g, '03068', 'player', { exhausted: true, tokens: 0 }) // Dolewood Lute: soothe 1 fatigue
	g.rangers[0].fatigue = g.rangers[0].deck.splice(0, 5)
	g = settle(apply(g, { t: 'ability', ranger: 0, uid: rep, line: 0 }))
	assert.equal(g.rangers[0].fatigue.length, 4)
	assert.deepEqual([g.inst[rep].exhausted, g.inst[rep].tokens, g.inst[mix].tokens], [true, 2, 0])
})
test("Functional Replica: copies gear used during a test", () => {
	let g = table()
	const rep = put(g, '01013', 'player')
	put(g, '01042', 'player', { exhausted: true, tokens: 0 }) // Boundary Sensor: +1 on Traverse
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	const pr = g.queue[0]
	assert.ok(pr.kind === 'test')
	assert.deepEqual(testOptions(g, pr).boosts.map((b) => b.uid), [rep])
	g = apply(stack(g, 'FIT'), { t: 'commit', energy: 1, discards: [], extra: 0, boosts: [rep] })
	assert.equal(g.lastTest?.base, 2)
	assert.equal(g.inst[rep].tokens, 2)
})
