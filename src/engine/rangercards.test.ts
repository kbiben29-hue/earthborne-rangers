// Core box Ranger cards that used to be resolved by hand (rangercards.ts and the test extras).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT, type Aspect } from '../data/data'
import { finishDay, newCampaign } from '../campaign/campaign'
import { apply, equipUsed, newDay, presence, testOptions, traitsOf, tryApply, type DaySetup } from './engine'
import type { Game, Inst, Intent } from './types'

const ranger = (k: string, name: string) => ({ name, role: PREBUILT[k].role, aspect: PREBUILT[k].aspect, deck: PREBUILT[k].deck })
const setup = (n = 1): DaySetup => ({ seed: 7, day: 1, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')].slice(0, n), location: '01378', terrain: 'woods', weather: '01373', missions: [] })
type Answers = { pick?: string[]; yes?: (string | boolean)[]; choose?: number[][]; option?: number[]; aspect?: Aspect[] }
/** Answers prompts: from the lists given, then the first choice. Stops at a test. */
function run(g: Game, a: Answers = {}): Game {
	for (let k = 0; k < 40 && g.queue.length && !g.ended; k++) {
		const h = g.queue[0]
		if (h.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
		else if (h.kind === 'guide') g = apply(g, { t: 'guideRead' })
		else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: a.choose?.shift() ?? h.options.slice(0, h.min) })
		else if (h.kind === 'ask' && h.options) {
			const o = a.option?.shift() ?? 0
			g = apply(g, { t: 'answer', yes: o === 0, pick: o })
		} else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: (a.yes?.shift() ?? true) as boolean })
		else if (h.kind === 'aspect') g = apply(g, { t: 'aspect', a: a.aspect?.shift() ?? h.options[0] })
		else if (h.kind === 'scout') g = apply(g, { t: 'scouted', top: h.cards, bottom: [] })
		else if (h.kind === 'pickHand') {
			const want = a.pick?.shift()
			const pile = h.from === 'list' ? h.cards! : h.from === 'hand' ? g.rangers[h.ranger].hand : g.rangers[h.ranger].discard
			g = apply(g, { t: 'pickHand', index: want ? h.options.find((i) => pile[i] === want)! : h.optional ? null : h.options[0] })
		} else {
			assert.notEqual(h.kind, 'manual', `by hand: ${h.kind === 'manual' ? h.text : ''}`)
			break
		}
	}
	return g
}
/** A clean table: no path cards, empty hands, plenty of energy, quiet weather and location. */
function table(n = 1): Game {
	const g = structuredClone(run(newDay(setup(n))))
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
const play = (g: Game, id: string, a: Answers = {}, more: Partial<Extract<Intent, { t: 'play' }>> = {}) => {
	g = structuredClone(g)
	g.rangers[0].hand.push(id)
	return run(apply(g, { t: 'play', ranger: 0, hand: g.rangers[0].hand.length - 1, ...more }), a)
}
const use = (g: Game, uid: number, line: number, a: Answers = {}) => run(apply(g, { t: 'ability', ranger: 0, uid, line }), a)
/** Puts a challenge card matching `f` on top. */
const stack = (g: Game, f: (c: (typeof CHALLENGE)[number]) => boolean) => {
	g = structuredClone(g)
	const k = g.challenge.findIndex((c) => f(CHALLENGE[c]))
	g.challenge.unshift(...g.challenge.splice(k, 1))
	return g
}
const quiet = (c: (typeof CHALLENGE)[number]) => c.symbol === 'sun' && [c.AWA, c.FIT, c.FOC, c.SPI].every((n) => n >= -1) && !c.reshuffle
const WOLHUND = '01262' // Prowling Wolhund: a predator
const DOE = Object.values(CARDS).find((c) => c.name === 'Sitka Doe')!.id
const FLORA = '01278' // Fresh Blue Kelpweed
const TRAIL = Object.values(CARDS).find((c) => c.pack === 'Core' && c.back === 'path' && c.type === 'Feature' && /\bTrail\b/.test(c.traits ?? '') && !/Flora/.test(c.traits ?? ''))!.id

test('Moment of Desperation: the gear’s tokens become harm', () => {
	let g = table()
	put(g, '01063', 'player') // Camoweave Cloak, 3 charges
	const b = put(g, WOLHUND, 'along')
	g = play(g, '01015')
	assert.equal(g.inst[b]?.harm ?? 3, 3)
	assert.ok(g.rangers[0].discard.includes('01063'))
})
test('Afforded by Nature: choose how much progress becomes harm', () => {
	let g = table()
	const t = put(g, TRAIL, 'along', { progress: 2 })
	const b = put(g, WOLHUND, 'along')
	g = play(g, '01044', { option: [0] })
	assert.equal(g.inst[t].progress, 1)
	assert.equal(g.inst[b].harm, 1)
})
test('Nature’s Abundance: harm on a flora for fatigue and energy, never past its threshold', () => {
	let g = table()
	const f = put(g, FLORA, 'along')
	g.rangers[0].fatigue = ['01001']
	g = play(g, '01035', { aspect: ['FIT'] })
	assert.equal(g.inst[f]?.harm ?? 1, 1)
	assert.equal(g.rangers[0].energy.FIT, 6)
	assert.deepEqual(g.rangers[0].fatigue, [])
})
test('Perfect Recall plays a moment from the discard, paying FOC', () => {
	let g = table()
	const t = put(g, TRAIL, 'along')
	const f = put(g, FLORA, 'along')
	g.rangers[0].discard = ['01031'] // Familiar Ground
	g = play(g, '01006')
	assert.equal(g.inst[f]?.harm ?? 1, 1)
	assert.ok((g.inst[t]?.progress ?? 3) >= 3)
	assert.equal(g.rangers[0].energy.FOC, 5 - (card('01031').cost as number))
	assert.deepEqual([...g.rangers[0].discard].sort(), ['01006', '01031'])
	assert.match(tryApply({ ...g, rangers: [{ ...g.rangers[0], hand: ['01006'], discard: [] }] }, { t: 'play', ranger: 0, hand: 0 }).err ?? '', /no moment/)
})
test('Perfect Recall can play A Leaf in the Breeze during a Traverse test', () => {
	let g = table()
	put(g, WOLHUND, 'reach')
	g.rangers[0].hand = ['01006']
	g.rangers[0].discard = ['01039']
	g = apply(stack(g, quiet), { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	const x = testOptions(g, g.queue[0] as never).extras.find((e) => /Leaf in the Breeze with Perfect Recall/.test(e.label))!
	g = run(apply(g, { t: 'commit', energy: 2, discards: [], extra: 0, extras: [x.key] }), { yes: [false, false, false] })
	assert.ok(!g.log.some((l) => /fatigue from Prowling Wolhund/.test(l)))
	assert.deepEqual(g.rangers[0].hand, [])
})
test('Reverb Locket: a moment is attached when played and can be played again and again', () => {
	let g = table()
	g.rangers[0].hand = ['01031']
	g = play(g, '01005')
	const loc = Object.values(g.inst).find((i) => i.id === '01005')!
	assert.equal(Object.values(g.inst).find((i) => i.id === '01031')?.attachedTo, loc.uid)
	const f = put((g = structuredClone(g)), FLORA, 'along')
	put(g, TRAIL, 'along')
	const e0 = g.rangers[0].energy[card('01031').aspect!]
	g = use(g, loc.uid, 0)
	assert.equal(g.inst[f]?.harm ?? 1, 1)
	assert.equal(g.inst[loc.uid].tokens, 1)
	assert.ok(g.inst[loc.uid].exhausted)
	assert.equal(g.rangers[0].energy[card('01031').aspect!], e0 - (card('01031').cost as number))
	assert.ok(Object.values(g.inst).some((i) => i.id === '01031'), 'it stays attached')
})
test('Functional Replica copies another gear without using its tokens', () => {
	let g = table()
	const rep = put(g, '01013', 'player')
	const honey = put(g, '01227', 'player')
	g.rangers[0].fatigue = ['01001', '01001', '01001']
	g = use(g, rep, 0)
	assert.equal(g.rangers[0].fatigue.length, 0)
	assert.equal(g.inst[rep].tokens, 2)
	assert.equal(g.inst[honey].tokens, 3)
	assert.ok(!g.inst[honey].exhausted)
})
test('Calming Presence: no longer a predator; 2 progress cancels a challenge effect', () => {
	for (const yes of [true, false]) {
		let g = table()
		const p = Object.values(CARDS).find((c) => c.pack === 'Core' && /\bPredator\b/.test(c.traits ?? '') && /\[sun\]/.test(c.text ?? '') && !/^\s*Friendly/.test(c.text ?? '') && c.id !== '01316')!.id
		const u = put(g, p, 'along', { progress: 2 })
		put(g, '01026', 'attached', { attachedTo: u })
		assert.ok(!traitsOf(g, u).includes('predator'))
		g = apply(stack(g, quiet), { t: 'test', ranger: 0, src: null, test: 'remember' })
		g = run(apply(g, { t: 'commit', energy: 1, discards: [], extra: 0 }), { yes: [yes] })
		assert.equal(g.log.some((l) => /Calming Presence cancels/.test(l)), yes)
	}
})
test('Harmonize and Tracked: something each time a challenge effect on the being resolves', () => {
	let g = table()
	const u = put(g, WOLHUND, 'along', { progress: 0 })
	const sym = (['sun', 'mountain', 'crest'] as const).find((s) => new RegExp(`\\[${s}\\]`).test(card(WOLHUND).text!))!
	put(g, DOE, 'along')
	put(g, '01090', 'attached', { attachedTo: u })
	const tr = put(g, '01072', 'attached', { attachedTo: u })
	const before = Object.values(g.rangers[0].energy).reduce((a, b) => a + b, 0)
	g = apply(stack(g, (c) => c.symbol === sym && !c.reshuffle), { t: 'test', ranger: 0, src: null, test: 'remember' })
	g = run(apply(g, { t: 'commit', energy: 1, discards: [], extra: 0 }), {})
	const done = g.log.some((l) => /1 track/.test(l))
	assert.equal(g.inst[tr]?.tokens ?? 3, done ? 4 : 3)
	assert.equal(Object.values(g.rangers[0].energy).reduce((a, b) => a + b, 0), before - 1 + (done ? 1 : 0))
	assert.ok(done, 'the Wolhund went after the doe')
})
test('Paratrepsis Whistle cancels a predator’s injury', () => {
	let g = table()
	put(g, WOLHUND, 'along')
	const w = put(g, '01023', 'player')
	g.rangers[0].fatigue = ['01001', '01001', '01001']
	g = apply(stack(g, (c) => c.symbol === 'crest' && !c.reshuffle), { t: 'test', ranger: 0, src: null, test: 'remember' })
	g = run(apply(g, { t: 'commit', energy: 1, discards: [], extra: 0 }))
	assert.equal(g.inst[w].tokens, 2)
	assert.equal(g.rangers[0].injuries, 0)
})
test('Root Snare and Local Fare dodge only cards in the same area', () => {
	let g = table()
	const flora = put(g, FLORA, 'reach')
	const near = put(g, WOLHUND, 'reach')
	const far = put(g, DOE, 'along')
	g.rangers[0].hand = ['01029']
	put(g, '01079', 'player') // a conduit, if it is one
	put(g, '01081', 'attached', { attachedTo: flora })
	g.inst[flora].progress = 1
	g = apply(stack(g, quiet), { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	const ex = testOptions(g, g.queue[0] as never).extras
	const snare = ex.find((e) => /Root Snare/.test(e.label))!
	const fare = ex.find((e) => /Local Fare/.test(e.label))!
	// each is a card to tap: the gear in play, the moment in hand
	assert.deepEqual([snare.face!.id, fare.face!.id], ['01081', '01029'])
	assert.match(snare.face!.does, /^Discard 1 progress/)
	assert.ok(snare.among!.includes(near) && !snare.among!.includes(far))
	assert.ok(fare.among!.includes(near) && !fare.among!.includes(far))
	g = run(apply(g, { t: 'commit', energy: 2, discards: [], extra: 0, extras: [fare.key] }), { yes: [false, false] })
	assert.ok(!g.log.some((l) => /fatigue from Prowling Wolhund\./.test(l)))
	assert.ok(g.log.some((l) => /fatigue from Sitka Doe/.test(l)))
	assert.ok(g.rangers[0].discard.includes('01029'))
})
test('Sky Whip: its test hits a being for your effort and exhausts it', () => {
	let g = table()
	const conduit = Object.values(CARDS).find((c) => c.pack === 'Core' && /^Conduit/.test((c.text ?? '').replace(/<[^>]+>/g, '')))!.id
	const con = put(g, conduit, 'player', { tokens: 1 })
	const b = put(g, '01268', 'along') // Circling Irix
	g = play(g, '01082')
	assert.equal(g.queue[0].kind, 'test')
	assert.equal(g.inst[con].tokens, 0)
	g = run(apply(stack(g, (c) => c.AWA === 0 && !c.reshuffle), { t: 'commit', energy: 2, discards: [], extra: 0 }), {})
	assert.ok(!g.inst[b] || (g.inst[b].harm === 2 && g.inst[b].exhausted))
	assert.equal(g.phase, 'turns')
	assert.equal(g.lastTurn, 0)
})
test('Guardian: presence 0 lasts until the turn ends, not just the test', () => {
	let g = table()
	g.inst[g.rangers[0].roleUid].id = '01065'
	const b = put(g, WOLHUND, 'reach')
	g = use(g, g.rangers[0].roleUid, 0)
	assert.equal(presence(g, b), 0)
	g = run(apply(apply(stack(g, quiet), { t: 'test', ranger: 0, src: null, test: 'remember' }), { t: 'commit', energy: 1, discards: [], extra: 0 }), { yes: [false] })
	if (g.inst[b]) assert.equal(presence(g, b), card(WOLHUND).presence)
})
test('Camoweave Cloak is offered before a path card fatigues you', () => {
	let g = table()
	put(g, WOLHUND, 'reach')
	const c = put(g, '01063', 'player')
	const f0 = g.rangers[0].fatigue.length
	g = apply(stack(g, quiet), { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	g = run(apply(g, { t: 'commit', energy: 2, discards: [], extra: 0 }), {})
	assert.equal(g.inst[c].tokens, 2)
	assert.ok(!g.log.some((l) => /suffers \d fatigue from Prowling Wolhund\./.test(l)))
	assert.ok(g.rangers[0].fatigue.length >= f0)
})
test('extras can’t spend energy you’ve already committed', () => {
	let g = table()
	g.rangers[0].energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 2 }
	g.rangers[0].hand = ['01049'] // Breathe Into It, 2 SPI
	g.rangers[0].fatigue = ['01001', '01001']
	const b = put(g, DOE, 'along')
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'connect', target: b })
	const x = testOptions(g, g.queue[0] as never).extras.find((e) => /Breathe Into It/.test(e.label))!
	assert.match(tryApply(g, { t: 'commit', energy: 1, discards: [], extra: 0, extras: [x.key] }).err ?? '', /enough SPI/)
})
test('Lingering Injury, once treated, is gone for the next day', () => {
	let g = table()
	const l = put(g, '01240', 'attached', { attachedTo: g.rangers[0].roleUid })
	g = apply(stack(g, (c) => c.FIT >= 0 && c.symbol === 'sun'), { t: 'test', ranger: 0, src: l, test: 0 })
	g = run(apply(g, { t: 'commit', energy: 3, discards: [], extra: 0 }))
	assert.ok(!g.inst[l])
	const c = newCampaign('x', [{ ...ranger('UndauntedSeeker', 'Ash'), deck: [...PREBUILT.UndauntedSeeker.deck, '01240'], setAside: [] }])
	g = apply(g, { t: 'endDay', reason: 'done' })
	assert.ok(!finishDay(c, g).rangers[0].deck.includes('01240'))
})
test('Pocketed Belt Pouch makes room for gear', () => {
	const g = table()
	put(g, '01063', 'player')
	const n = equipUsed(g, 0)
	put(g, '01011', 'player')
	assert.equal(equipUsed(g, 0), Math.max(1, n - 1) + 1)
})
test('every core moment and gear ability runs without a “do this by hand” step', () => {
	const skip = new Set(['01087']) // Throng of Life: chosen after the challenge card is revealed
	for (const c of Object.values(CARDS)) {
		if (c.pack !== 'Core' || c.back !== 'player' || c.type !== 'Moment' || skip.has(c.id)) continue
		const g = table(2)
		put(g, WOLHUND, 'along', { progress: 1 })
		put(g, DOE, 'reach', { progress: 1 })
		put(g, FLORA, 'reach')
		put(g, TRAIL, 'along', { progress: 2 })
		put(g, '01083', 'player')
		put(g, '01063', 'player')
		g.rangers[0].hand = [c.id]
		g.rangers[0].discard = ['01031', '01072', '01093']
		const { g: n, err } = tryApply(g, { t: 'play', ranger: 0, hand: 0, x: 1 })
		if (err) assert.match(err, /its moment comes/, `${c.name}: ${err}`)
		else run(n, { yes: [true, false, true, false, true, false, true, false, true, false] })
	}
})

test('Trail Markers only go on a location or feature', () => {
	const g = structuredClone(run(newDay(setup())))
	g.rangers[0].hand = ['01056']
	const role = g.rangers[0].roleUid
	const onto = (target: number) => tryApply(g, { t: 'play', ranger: 0, hand: 0, target })
	assert.match(onto(role).err!, /location or feature/)
	const r = onto(g.location)
	assert.equal(r.err, null)
	assert.ok(Object.values(r.g.inst).some((i) => i.id === '01056' && i.attachedTo === g.location))
})

test('“a trail” can be the location, if it has the trait (Tala’s Perseverance, Orlin Hiking Stave)', () => {
	const at = (location: string, terrain: string) => {
		let g = run(newDay({ ...setup(), location, terrain }))
		for (const i of Object.values(g.inst)) if (i.zone === 'along' || i.zone === 'reach') delete g.inst[i.uid]
		g.rangers[0].hand = ['01216', '01043']
		g.rangers[0].energy.FIT = 5
		g.inst[g.location].progress = 0
		return g
	}
	const play = (g: Game) => run(apply(g, { t: 'play', ranger: 0, hand: 0 } as Intent))
	const grove = play(at('01384', 'old_growth'))
	assert.equal(grove.inst[grove.location].progress, 3)
	// a mountain gets 2 more
	const mound = at('01402', 'mountain_pass')
	const m = play(mound)
	assert.equal(m.inst[m.location].progress, 5)
	// Lone Tree Station is no trail
	const lone = play(at('01378', 'woods'))
	assert.equal(lone.inst[lone.location].progress, 0)
	// the stave's stride
	let g = run(apply(at('01384', 'old_growth'), { t: 'play', ranger: 0, hand: 1 } as Intent))
	const stave = Object.values(g.inst).find((i) => i.id === '01043')!
	g = use(g, stave.uid, 0)
	assert.equal(g.inst[g.location].progress, 1)
})
