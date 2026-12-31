// Legacy of the Ancestors: the spirits' "if this clears it", and the reward cards (legacyrewards.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT, type Aspect } from '../data/data'
import { apply, areaLit, attachments, availableTests, commonTargetOk, has, newDay, parsedOf, presence, testOptions, threshold, travelWays, tryApply, type DaySetup } from './engine'
import type { Game, Inst, Intent } from './types'
import type { Sym } from './text'

const ranger = (k: string, name: string) => ({ name, role: PREBUILT[k].role, aspect: PREBUILT[k].aspect, deck: PREBUILT[k].deck })
const setup = (n: number): DaySetup => ({ seed: 7, day: 1, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')].slice(0, n), location: '01378', terrain: 'woods', weather: '01373', missions: [], packs: ['Core', 'LoA'], under: { id: '03249' }, story: 'LoA' })
type Answers = { choose?: number[][]; yes?: boolean[]; option?: number[]; pick?: string[] }
/** Answers prompts from the lists given, then with the first choice; nothing may be left to do by hand. */
function run(g: Game, a: Answers = {}): Game {
	for (let k = 0; k < 60 && g.queue.length && !g.ended; k++) {
		const h = g.queue[0]
		if (h.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
		else if (h.kind === 'guide') g = apply(g, { t: 'guideRead' })
		else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: a.choose?.shift() ?? h.options.slice(0, h.min) })
		else if (h.kind === 'ask' && h.options) {
			const o = a.option?.shift() ?? 0
			g = apply(g, { t: 'answer', yes: o === 0, pick: o })
		} else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: a.yes?.shift() ?? true })
		else if (h.kind === 'aspect') g = apply(g, { t: 'aspect', a: h.options[0] })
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
function table(n = 1): Game {
	const g = structuredClone(run(newDay(setup(n))))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	for (const R of g.rangers) {
		R.energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
		R.hand = []
		R.fatigue = []
	}
	g.queue = []
	g.jobs = []
	return g
}
function put(g: Game, id: string, zone: Inst['zone'], extra: Partial<Inst> = {}): number {
	const uid = g.next++
	const path = card(id).back === 'path'
	g.inst[uid] = { uid, id, side: 'A', exhausted: false, progress: 0, harm: 0, tokens: card(id).tokens?.n ?? 0, zone, owner: zone === 'along' ? null : 0, attachedTo: null, kind: path ? 'path' : 'ranger', ...(path ? {} : { deckOf: 0 }), ...extra }
	return uid
}
const on = (g: Game, id: string, host: number) => put(g, id, 'attached', { attachedTo: host, owner: g.inst[host].owner })
const loa = (n: string) => Object.values(CARDS).find((c) => c.name === n && c.pack === 'LoA' && c.back === 'path')!.id
const core = (n: string) => Object.values(CARDS).find((c) => c.name === n && c.pack === 'Core' && c.back === 'path')!.id
/** The next challenge card: this icon, +0 in the aspect. */
const stack = (g: Game, a: Aspect, sym: Sym = 'sun', mod = 0) => {
	const k = g.challenge.findIndex((c) => CHALLENGE[c][a] === mod && CHALLENGE[c].symbol === sym && !CHALLENGE[c].reshuffle)
	assert.ok(k >= 0, 'no such challenge card')
	g.challenge.unshift(...g.challenge.splice(k, 1))
}
type Commit = Partial<Extract<Intent, { t: 'commit' }>>
const start = (g: Game, src: number | null, t: number | string = 0, target: number | null = null, r = 0) => apply(g, { t: 'test', ranger: r, src, test: t, target })
/** Performs a test with this effort (a +0 challenge card with this icon). */
function perform(g: Game, src: number | null, energy: number, o: { t?: number | string; target?: number; sym?: Sym; commit?: Commit; a?: Answers } = {}): Game {
	g = structuredClone(start(g, src, o.t ?? 0, o.target ?? null))
	const h = g.queue[0]
	assert.ok(h.kind === 'test')
	stack(g, h.aspect, o.sym)
	return run(apply(g, { t: 'commit', energy, discards: [], extra: 0, ...o.commit }), o.a)
}
const play = (g: Game, id: string, a: Answers = {}, more: Partial<Extract<Intent, { t: 'play' }>> = {}) => {
	g = structuredClone(g)
	g.rangers[0].hand.push(id)
	return run(apply(g, { t: 'play', ranger: 0, hand: g.rangers[0].hand.length - 1, ...more }), a)
}
const use = (g: Game, uid: number, a: Answers = {}, line = 0) => run(apply(g, { t: 'ability', ranger: 0, uid, line }), a)
const nudge = (g: Game) => run(apply(g, { t: 'manual', op: { op: 'note', text: 'x' } }))
const fatigue = (g: Game, n: number, r = 0) => g.rangers[r].fatigue.push(...g.rangers[r].deck.splice(0, n))
const WOLHUND = '01262' // predator, presence 2 or so
const DOE = core('Sitka Doe') // prey
const KELP = '01278' // flora feature
const pick = (f: (c: (typeof CARDS)[string]) => boolean) => Object.values(CARDS).find((c) => c.back === 'path' && f(c))!.id
const RUIN = pick((c) => c.pack === 'LoA' && c.type === 'Feature' && /Ruin/.test(c.traits ?? '') && !!c.prog?.n && !/Untraversable|cannot be added|double/.test(c.text ?? ''))
const MACHINE = pick((c) => c.pack === 'LoA' && c.type === 'Feature' && /Machine/.test(c.traits ?? '') && !!c.tokens)
const PLAIN = pick((c) => c.pack === 'Core' && c.type === 'Feature' && !/Ruin|Machine|Flora|Water/.test(c.traits ?? '') && (c.prog?.n ?? 0) >= 3 && !c.kw?.length && typeof c.presence === 'number' && c.presence > 0)

// ---- the spirits
test('Gardener Spirit: the progress of the flora it cleared follows to the spirit; not if it does not clear', () => {
	const g = table()
	const s = put(g, '03316', 'reach')
	const f = put(g, KELP, 'along')
	const need = threshold(g, f, 'prog') as number
	const no = perform(g, s, 2, { sym: 'crest', commit: { diff: 0, extra: Math.min(0, need - 3) } })
	if (need > 1) assert.ok(no.inst[f] && no.inst[s].progress === 0)
	const yes = perform(g, s, 3, { sym: 'crest', commit: { extra: need - 3 + 1 } })
	assert.equal(yes.inst[f], undefined)
	assert.equal(yes.inst[s]?.progress ?? need + 1, need + 1)
	assert.ok(yes.log.some((l) => new RegExp(`${need + 1} progress moved from .* to Gardener Spirit`).test(l)))
})
test('Wanderer Spirit: same for a ruin; cleared later by someone else, nothing moves', () => {
	const g = table()
	const s = put(g, '03337', 'reach')
	const f = put(g, RUIN, 'along')
	const need = threshold(g, f, 'prog') as number
	const yes = perform(g, s, 3, { sym: 'sun', commit: { extra: need - 3 } })
	assert.equal(yes.inst[f], undefined)
	assert.ok(yes.log.some((l) => new RegExp(`${need} progress moved from .* to Wanderer Spirit`).test(l)))
	const half = perform(g, s, 2, { sym: 'sun', commit: { diff: 0, extra: -1 } })
	assert.ok(half.inst[f])
	half.inst[f].progress = need
	const later = nudge(half)
	assert.equal(later.inst[f], undefined)
	assert.equal(later.inst[s].progress, 0)
})
test('the spirits’ challenge effects: the Gardener goes to a flora elsewhere, the Wanderer stops being friendly for a while', () => {
	const g = table()
	const s = put(g, '03316', 'reach')
	put(g, KELP, 'along')
	const d = put(g, DOE, 'along')
	const x = perform(g, null, 1, { t: 'connect', target: d, sym: 'mountain' })
	assert.equal(x.inst[s].zone, 'along')
	const h = table()
	const w = put(h, '03337', 'reach')
	const e = put(h, DOE, 'along')
	let y = perform(h, null, 1, { t: 'connect', target: e, sym: 'mountain' })
	assert.ok(!has(y, w, 'Friendly'))
	y = perform(y, null, 1, { t: 'connect', target: e, sym: 'sun' })
	assert.ok(has(y, w, 'Friendly'), 'friendly again after the next turn')
})
test('Kal Iver gains an edge only if his progress clears the feature, and entry 144.7 comes at 3 edge', () => {
	const g = table()
	const k = put(g, '03330', 'along')
	const d = put(g, DOE, 'along')
	const f = put(g, PLAIN, 'along', { progress: 1 })
	put(g, PLAIN, 'along')
	const need = threshold(g, f, 'prog') as number
	let x = perform(g, null, 1, { t: 'connect', target: d })
	if (need > 4) assert.deepEqual([x.inst[f].progress, x.inst[k].tokens], [4, 0])
	g.inst[f].progress = need - 1
	g.inst[k].tokens = 2
	x = structuredClone(start(g, null, 'connect', d))
	stack(x, 'SPI')
	x = apply(x, { t: 'commit', energy: 1, discards: [], extra: 0 })
	const entries: string[] = []
	while (x.queue[0]?.kind === 'guide') {
		entries.push(x.queue[0].entry)
		x = apply(x, { t: 'guideRead' })
	}
	assert.equal(x.inst[f], undefined)
	assert.equal(x.inst[k].tokens, 3)
	assert.ok(entries.includes('144.7'))
})
test('the path Archivist Spirit has only the two challenge effects printed on it', () => {
	assert.deepEqual(Object.keys(parsedOf('03322').challenge).sort(), ['mountain', 'sun'])
})

// ---- rewards
test('no reward card of the box leaves a step to do by hand', () => {
	const hand: string[] = []
	const look = (id: string, part: string, x: unknown) => JSON.stringify(x ?? null, (_, v) => {
		if (v && typeof v === 'object' && v.k === 'manual') hand.push(`${card(id).name} ${part}: ${v.text}`)
		return v
	})
	// these happen inside a test, a clear or the travel phase: the engine does them there
	const inside = new Set(['02202:ab0', '02206:ab0', '02208:ab0', '02214:ab1', '02216:ab0', '02218:ab0', '02220:ab0', '02221:ab0', '02222:ab0', '02223:ab0'])
	const all = Object.values(CARDS).filter((c) => c.pack === 'LoA' && c.set === 'Reward')
	assert.equal(all.length, 29)
	for (const { id, type } of all) {
		const p = parsedOf(id)
		p.tests.forEach((t, k) => look(id, `test${k}`, [t.success, t.fail]))
		p.abilities.forEach((a, k) => inside.has(`${id}:ab${k}`) || look(id, `ab${k}`, a.effect))
		look(id, 'challenge', p.challenge)
		if (type === 'Moment' && id !== '02220') assert.ok(p.choice, `${card(id).name} is built`)
		look(id, 'play', p.choice)
	}
	assert.deepEqual(hand, [])
})
test('Lambance Rig and Portable Generator give light until the end of the turn; a machine gets a token', () => {
	const g = table()
	const rig = put(g, '02201', 'player')
	const m = put(g, MACHINE, 'along', { tokens: 0 })
	assert.ok(!areaLit(g, 'along'))
	const x = use(g, rig)
	assert.ok(areaLit(x, 'along'))
	assert.equal(x.inst[rig].tokens, 2)
	const gen = on(g, '02210', m)
	const y = use(g, gen)
	assert.ok(areaLit(y, 'along'))
	assert.equal(y.inst[m].tokens, 1)
})
test('“Lucky” Cloak: soothe instead, no fatigue, or 1 more (or lose the cloak)', () => {
	const make = (sym: Sym, a: Answers) => {
		const g = table()
		const c = put(g, '02202', 'player')
		put(g, WOLHUND, 'reach')
		const far = put(g, DOE, 'along')
		fatigue(g, 3)
		const n = presence(g, Object.values(g.inst).find((i) => i.id === WOLHUND)!.uid)
		let x = structuredClone(start(g, null, 'connect', far))
		stack(x, 'SPI', 'sun')
		// the cloak's card comes right after the test's
		const k = x.challenge.findIndex((q, j) => j > 0 && CHALLENGE[q].symbol === sym)
		x.challenge.splice(1, 0, ...x.challenge.splice(k, 1))
		x = run(apply(x, { t: 'commit', energy: 1, discards: [], extra: 0 }), a)
		return { left: x.rangers[0].fatigue.length, n, cloak: x.inst[c], x }
	}
	const sun = make('sun', {})
	assert.ok(sun.left <= 3 - sun.n + 2 && sun.cloak.exhausted)
	assert.ok(sun.x.log.some((l) => /Ash soothes/.test(l)))
	const mt = make('mountain', {})
	assert.ok(mt.x.log.some((l) => /Lucky.* prevents the fatigue/.test(l)))
	const more = make('crest', { yes: [true] })
	assert.ok(more.x.log.some((l) => l.includes(`suffers ${more.n + 1} fatigue`)))
	const drop = make('crest', { yes: [false] })
	assert.equal(drop.cloak, undefined)
	assert.ok(drop.x.log.some((l) => l.includes(`suffers ${drop.n} fatigue`)))
	// its icons aren't challenge effects of its own
	assert.deepEqual(parsedOf('02202').challenge, {})
})
test('A Frog this Way Comes costs X: exhaust X path cards, or shuffle one away with a Fractal Frog', () => {
	const g = table()
	const a = put(g, WOLHUND, 'along')
	const b = put(g, DOE, 'along')
	const c = put(g, KELP, 'along')
	const x = play(g, '02203', { yes: [true], choose: [[a, c]] }, { x: 2 })
	assert.deepEqual([a, b, c].map((u) => x.inst[u].exhausted), [true, false, true])
	assert.equal(x.rangers[0].energy.AWA, 3)
	const n0 = g.pathDeck.length
	const y = play(g, '02203', { yes: [false], choose: [[a]] }, { x: presence(g, a) })
	assert.equal(y.inst[a], undefined)
	assert.ok(y.pathDeck.includes(WOLHUND) && y.pathDeck.includes('03346'))
	assert.equal(y.pathDeck.length, n0 + 2)
})
test('The Shapeshifter takes a non-human shape, then a predator harms, a prey helps, and anything else exhausts', () => {
	const g = table()
	const s = put(g, '02204', 'reach')
	const human = pick((c) => c.type === 'Being' && /Human/.test(c.traits ?? ''))
	g.pathDiscard = [WOLHUND, human, KELP]
	assert.match(tryApply(g, { t: 'ability', ranger: 0, uid: s, line: 0 }).err ?? '', /no being attached/)
	let x = perform(g, s, 1, { sym: 'crest' })
	assert.ok(x.inst[s].exhausted)
	const a = attachments(x, s)
	assert.deepEqual(a.map((i) => [i.id, i.faceDown]), [[WOLHUND, true]])
	assert.ok(!availableTests(x, 0).some((t) => t.src === s), 'no test while it has a shape')
	x.inst[s].exhausted = false
	put(x, WOLHUND, 'along')
	x = use(x, s)
	assert.ok(x.log.some((l) => /3 harm added/.test(l)))
	assert.ok(x.pathDeck.includes(WOLHUND) && !attachments(x, s).length)
	const h = table()
	const s2 = put(h, '02204', 'reach')
	Object.assign(h.inst[on(h, DOE, s2)], { faceDown: true })
	put(h, WOLHUND, 'along')
	assert.ok(use(h, s2).log.some((l) => /4 progress added to Prowling Wolhund/.test(l)))
})
test('Grasp of the Verdessa: a path card on top of the deck, a biomeld at the bottom', () => {
	const g = table()
	const conduit = Object.values(CARDS).find((c) => c.type === 'Gear' && /\bConduit\b/.test((c.text ?? '').split('\n')[0]) && c.pack === 'Core')!.id
	put(g, conduit, 'player', { tokens: 3 })
	const f = put(g, KELP, 'along')
	const w = put(g, WOLHUND, 'along')
	const x = play(g, '02205', { choose: [[w]] })
	assert.equal(x.pathDeck[0], WOLHUND)
	assert.ok(!x.inst[f] || x.inst[f].harm === 1)
	const bio = pick((c) => c.type === 'Being' && /Biomeld/.test(c.traits ?? '') && !/Flora/.test(c.traits ?? ''))
	const b = put(g, bio, 'along')
	const y = play(g, '02205', { choose: [[b]] })
	assert.equal(y.pathDeck[y.pathDeck.length - 1], bio)
	delete g.inst[f]
	const none = play(g, '02205')
	assert.ok(none.inst[w] && none.inst[b], 'no flora, no effect')
})
test('Silaro’s Fastidiousness looks at what the test cleared', () => {
	const make = (id: string | null) => {
		const g = table()
		const book = put(g, '02212', 'player')
		on(g, '02206', book)
		if (id) {
			const f = put(g, id, 'along')
			g.inst[f].progress = (threshold(g, f, 'prog') as number) - 1
		} else put(g, PLAIN, 'along')
		return { g, book }
	}
	const a = make(RUIN)
	const x = perform(a.g, a.book, 2)
	assert.equal(x.inst[x.location].progress, a.g.inst[a.g.location].progress + 2)
	assert.equal(x.inst[a.book].tokens, 2)
	const b = make(null)
	const y = perform(b.g, b.book, 2)
	assert.equal(y.inst[y.location].progress, b.g.inst[b.g.location].progress)
	assert.ok(y.log.some((l) => /scouts 1 ranger card/.test(l)))
})
test('Fate of the Reclaimers needs a weapon; 2 or more fatigue adds 2 harm', () => {
	const g = table()
	const big = pick((c) => c.type === 'Being' && typeof c.presence === 'number' && c.presence >= 2 && (c.harm?.n ?? 0) >= 6 && !c.kw?.length && !/maximum/.test(c.text ?? ''))
	const b = put(g, big, 'along')
	assert.equal(play(g, '02207').inst[b].harm, 0)
	put(g, Object.values(CARDS).find((c) => c.type === 'Gear' && /Weapon/.test(c.traits ?? ''))!.id, 'player')
	const x = play(g, '02207')
	assert.equal(x.inst[b]?.harm ?? 5, 5)
	assert.equal(x.rangers[0].fatigue.length, presence(g, b))
})
test('Rebreather, Lunn’s Door Opener, Repellent Spores: 2 effort for the right card', () => {
	const g = table()
	for (const id of ['02208', '02216', '02223']) put(g, id, 'player')
	const labels = (id: string) => {
		const x = structuredClone(g)
		const u = put(x, id, 'along')
		const y = start(x, null, 'traverse', u)
		const h = y.queue[0]
		assert.ok(h.kind === 'test')
		return testOptions(y, h).extras.map((e) => e.label.split(':')[0])
	}
	assert.deepEqual(labels(MACHINE), ['Lunn\'s Door Opener'])
	assert.deepEqual(labels(PLAIN), [])
	assert.ok(labels(KELP).includes('Repellent Spores'))
	const m = put(g, MACHINE, 'along')
	const opener = Object.values(g.inst).find((i) => i.id === '02216')!.uid
	const x = perform(g, null, 1, { t: 'traverse', target: m, commit: { extras: [`u${opener}`] } })
	assert.equal(x.lastTest?.effort, 3)
	assert.ok(x.inst[opener].exhausted && x.inst[opener].tokens === 3)
	const y = perform(g, opener, 4, { sym: 'crest' })
	assert.equal(y.inst[m].tokens, g.inst[m].tokens + 2)
})
test('Repellent Spores can also exhaust a prey', () => {
	const g = table()
	const s = put(g, '02223', 'player')
	const d = put(g, DOE, 'along')
	assert.ok(perform(g, s, 1, { sym: 'crest' }).inst[d].exhausted)
})
test('Gus the Mole: the top card’s presence, on a card of its type', () => {
	const g = table()
	const gus = put(g, '02209', 'reach')
	const f = put(g, PLAIN, 'along')
	const d = put(g, WOLHUND, 'along')
	g.pathDeck.unshift(PLAIN)
	const x = use(g, gus)
	assert.equal(x.inst[f].progress, card(PLAIN).presence)
	assert.equal(x.inst[d].progress, 0)
	assert.equal(x.pathDeck[0], PLAIN)
	delete g.inst[f]
	assert.ok(use(g, gus).inst[gus].exhausted)
})
test('reward spirits: Wanderer moves progress to the location, Archivist hides this test’s fatigue, Gardener finds a nature card', () => {
	const g = table()
	const w = put(g, '02211', 'reach', { progress: 5 })
	const a = put(g, '02219', 'reach', { progress: 4 })
	const n = put(g, '02227', 'reach', { progress: 3 })
	put(g, WOLHUND, 'reach')
	const f = put(g, PLAIN, 'along')
	const at = g.inst[g.location].progress
	const x = perform(g, null, 1, { t: 'traverse', target: f, sym: 'mountain', a: { option: [1] } })
	assert.deepEqual([x.inst[w].progress, x.inst[w].exhausted, x.inst[x.location].progress - at], [3, true, 2])
	fatigue(g, 1)
	const old = g.rangers[0].fatigue[0]
	const y = perform(g, null, 1, { t: 'traverse', target: f, sym: 'crest' })
	assert.equal(y.rangers[0].fatigue[0], old)
	assert.deepEqual([y.inst[a].progress, y.inst[a].exhausted], [1, true])
	assert.ok(y.log.some((l) => /fatigue on the bottom of their deck/.test(l)))
	const nature = Object.values(CARDS).find((c) => c.back === 'player' && /Nature/.test(c.traits ?? '') && c.type === 'Moment')!.id
	g.rangers[0].discard = [nature, '01001']
	const z = perform(g, null, 1, { t: 'traverse', target: f, sym: 'sun' })
	assert.ok(z.rangers[0].hand.includes(nature))
	assert.deepEqual([z.inst[n].progress, z.inst[n].exhausted], [0, true])
	const no = perform(g, null, 1, { t: 'traverse', target: f, sym: 'sun', a: { yes: [false] } })
	assert.equal(no.inst[n].progress, 3)
})
test('Gardener Spirit (reward): 1 harm off a flora soothes 2 fatigue; off another feature it doesn’t', () => {
	const make = (id: string) => {
		const g = table()
		const s = put(g, '02227', 'reach')
		const f = put(g, id, 'along', { harm: 1 })
		fatigue(g, 3)
		const x = perform(g, s, 2, { sym: 'crest', a: { choose: [[f]] } })
		return [x.inst[f].harm, x.rangers[0].fatigue.length]
	}
	assert.deepEqual(make(loa('New Growth')), [0, 1])
	assert.deepEqual(make(PLAIN), [0, 3])
})
test('Expedition Logbook: half effort on a plain feature, all of it on a ruin, then entry 197', () => {
	const make = (id: string) => {
		const g = table()
		const b = put(g, '02212', 'player')
		const f = put(g, id, 'along')
		const x = perform(g, b, 2, { sym: 'crest' })
		return x.inst[f]?.progress ?? 'cleared'
	}
	assert.equal(make(PLAIN), 1)
	assert.ok([2, 'cleared'].includes(make(RUIN)))
	assert.ok(JSON.stringify(parsedOf('02212').tests[0].success).includes('"entry":"197"'))
})
test('The Ambition and The Audacity of the Estians', () => {
	const g = table()
	const f = put(g, PLAIN, 'along')
	fatigue(g, 1)
	const n = presence(g, f)
	const need = threshold(g, f, 'prog') as number
	const x = play(g, '02213')
	assert.equal(x.rangers[0].fatigue.length, 1 + n)
	assert.equal(x.inst[f]?.progress ?? need, Math.min(need, 1 + n))
	assert.ok(!x.inst[f] || x.inst[f].zone === 'reach')
	const h = table()
	fatigue(h, 2)
	const top = h.rangers[0].fatigue.slice()
	h.rangers[0].hand = ['01001', '01002']
	const y = play(h, '02228', { pick: ['01001', '01002'] })
	assert.deepEqual(y.rangers[0].fatigue, ['01001', '01002'])
	assert.deepEqual([...y.rangers[0].hand].sort(), [...top].sort())
})
test('Ren Kobo’s Hat: as much progress as fatigue; gone at 1 fatigue or less', () => {
	const g = table()
	const hat = put(g, '02214', 'player')
	put(g, WOLHUND, 'reach')
	const d = put(g, DOE, 'along')
	fatigue(g, 2)
	const at = g.inst[g.location].progress
	const n = presence(g, Object.values(g.inst).find((i) => i.id === WOLHUND)!.uid)
	const x = perform(g, null, 1, { t: 'connect', target: d, sym: 'mountain' })
	// (A Perfect Day adds 1 more to what was just added)
	assert.equal(x.inst[x.location].progress - at, n + 1)
	assert.ok(x.log.some((l) => l.startsWith(`${n} progress added to`)))
	assert.ok(x.inst[hat])
	g.rangers[0].discard.push(...g.rangers[0].fatigue.splice(1))
	assert.equal(nudge(g).inst[hat], undefined)
})
test('As Above, So Below: each Ranger may move their token, or not', () => {
	const g = table(2)
	const f = put(g, PLAIN, 'along')
	const x = play(g, '02215', { choose: [[f], []] })
	assert.deepEqual(x.rangers.map((R) => R.token), [f, null])
	assert.equal(play(g, '02215', { choose: [[g.location], [f]] }).rangers[0].token, g.location)
})
test('Stripe: moves itself, and 3 progress resolve a challenge effect on a being', () => {
	const g = table()
	const s = put(g, '02217', 'reach')
	const f = put(g, PLAIN, 'along')
	const x = perform(g, s, 4, { sym: 'crest' })
	assert.deepEqual([x.inst[f].progress, x.inst[f].zone, x.inst[s].progress, x.inst[s].zone], [2, 'along', 2, 'along'])
	assert.match(tryApply(g, { t: 'ability', ranger: 0, uid: s, line: 0 }).err ?? '', /needs 3 progress/)
	assert.ok(!g.inst[s].exhausted)
	g.inst[s].progress = 3
	const d = put(g, WOLHUND, 'along')
	const y = use(g, s, { choose: [[d]] })
	assert.equal(y.inst[s].progress, 0)
})
test('Carried by the Wind: past every obstacle, and no injury on a failure', () => {
	const g = table()
	const ob = put(g, pick((c) => c.pack === 'Core' && !!c.kw?.includes('Obstacle') && c.type === 'Feature' && Number(c.presence) > 0), 'reach')
	const f = put(g, PLAIN, 'along')
	assert.match(tryApply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: f }).err ?? '', /in the way/)
	const w = on(g, '02218', f)
	const x = perform(g, null, 2, { t: 'traverse', target: f, sym: 'crest' })
	assert.equal(x.inst[f].progress, 2)
	assert.equal(x.rangers[0].fatigue.length, 0)
	assert.ok(x.inst[ob] && x.inst[w])
	const y = perform(g, null, 1, { t: 'traverse', target: f, sym: 'crest', commit: { diff: 9 } })
	assert.equal(y.rangers[0].injuries, 0)
	assert.deepEqual([y.inst[w], y.rangers[0].hand], [undefined, ['02218']])
})
test('Quisi’s Lantern: light and 1 more presence within reach while it’s ready, or dodge them all', () => {
	const g = table()
	const a = put(g, WOLHUND, 'reach')
	const d = put(g, DOE, 'along')
	const p0 = presence(g, a)
	const l = put(g, '02221', 'player')
	assert.equal(presence(g, a), p0 + 1)
	assert.ok(areaLit(g, 'reach:0') && !areaLit(g, 'along'))
	const x = perform(g, null, 1, { t: 'connect', target: d, sym: 'crest', commit: { extras: [`u${l}`] } })
	assert.equal(x.rangers[0].fatigue.length, 0)
	assert.deepEqual([x.inst[l].exhausted, x.inst[l].tokens, presence(x, a)], [true, 1, p0])
	assert.ok(!areaLit(x, 'reach:0'))
})
test('Echoes of the Estians: 2 effort, even with no energy at all', () => {
	const g = table()
	const d = put(g, DOE, 'along')
	g.rangers[0].energy.SPI = 0
	assert.match(tryApply(g, { t: 'test', ranger: 0, src: null, test: 'connect', target: d }).err ?? '', /needs at least 1/)
	const e = on(g, '02222', d)
	const s = start(g, null, 'connect', d)
	assert.ok(tryApply(s, { t: 'commit', energy: 0, discards: [], extra: 0 }).err, 'only with the Echoes')
	const x = perform(g, null, 0, { t: 'connect', target: d, sym: 'crest', commit: { extras: [`u${e}`] } })
	assert.equal(x.lastTest?.effort, 2)
	assert.ok(x.inst[e].exhausted)
})
test('Bursting with Life: a flora, then a being next to it that isn’t a biomeld', () => {
	const g = table()
	const conduit = Object.values(CARDS).find((c) => c.type === 'Gear' && /\bConduit\b/.test((c.text ?? '').split('\n')[0]) && c.pack === 'Core')!.id
	put(g, conduit, 'player', { tokens: 3 })
	const f = put(g, loa('New Growth'), 'along', { harm: 1 })
	put(g, WOLHUND, 'along')
	const far = put(g, WOLHUND, 'reach')
	// both choices show the flora
	const h = structuredClone(g)
	h.rangers[0].hand.push('02224')
	let q = apply(h, { t: 'play', ranger: 0, hand: h.rangers[0].hand.length - 1 })
	if (q.queue[0].kind === 'choose') q = apply(q, { t: 'choose', uids: [f] })
	assert.deepEqual(q.queue[0].kind === 'ask' && q.queue[0].cards, [g.inst[f].id, g.inst[f].id])
	const x = play(g, '02224', { yes: [true] })
	assert.equal(x.inst[f].harm, 0)
	assert.ok(x.log.some((l) => /4 progress added to Prowling Wolhund/.test(l)))
	assert.equal(x.inst[far].progress, 0)
})
test('Memlev Hammock: 1 more on beings, 1 less on features, only while ready, and 2 fatigue when you rest', () => {
	const g = table()
	const h = put(g, '02225', 'player')
	const d = put(g, WOLHUND, 'along')
	const f = put(g, PLAIN, 'along')
	const x = perform(g, null, 2, { t: 'connect', target: d, sym: 'crest' })
	assert.ok(x.log.some((l) => /3 progress added to Prowling Wolhund/.test(l)))
	assert.equal(perform(g, null, 2, { t: 'traverse', target: f, sym: 'crest' }).inst[f].progress, 1)
	fatigue(g, 3)
	const rested = (y: Game) => run(apply(y, { t: 'rest', ranger: 0 })).log.filter((l) => /Ash soothes 2/.test(l)).length
	assert.equal(rested(g), 1)
	g.inst[h].exhausted = true
	assert.equal(perform(g, null, 2, { t: 'traverse', target: f, sym: 'crest' }).inst[f].progress, 2)
	assert.equal(rested(g), 0)
})
test('Mycelial Incense: Connect with flora, soothe 1, and the other mycelial flora grow too', () => {
	const g = table(2)
	const my = Object.values(CARDS).filter((c) => c.pack === 'LoA' && c.back === 'path' && c.type === 'Feature' && c.kw?.includes('Mycelial') && /Flora/.test(c.traits ?? '')).map((c) => c.id)
	const a = put(g, my[0], 'along')
	put(g, my[1], 'along')
	assert.ok(!commonTargetOk(g, 'connect', a, 0))
	put(g, '02226', 'player')
	assert.ok(commonTargetOk(g, 'connect', a, 0) && !commonTargetOk(g, 'connect', a, 1))
	fatigue(g, 2)
	const x = perform(g, null, 1, { t: 'connect', target: a, sym: 'crest', commit: { diff: 0 } })
	assert.ok(x.log.some((l) => /Ash soothes 1/.test(l)))
	assert.equal(x.log.filter((l) => /^1 progress added to/.test(l)).length, 2)
})
test('Flowsteel Lithophone: soothe 1, and a tale gives its aspect’s energy', () => {
	const g = table()
	const l = put(g, '02229', 'player')
	put(g, PLAIN, 'along')
	fatigue(g, 1)
	const x = play(g, '02213')
	assert.equal(x.rangers[0].energy.FIT, 5 - 1 + 1)
	assert.equal(x.inst[l].tokens, 2)
	const y = play(g, '02215')
	assert.equal(y.rangers[0].energy.FIT, 3)
})
test('Call the Scuttlebus: leave early at 2 per Ranger, two paths away at 5; saying no goes on as usual', () => {
	const make = (progress: number) => {
		const g = table()
		g.inst[g.location].progress = progress
		g.rangers[0].hand = ['02220']
		return apply(g, { t: 'rest', ranger: 0 })
	}
	const none = make(1)
	assert.equal(none.queue[0], undefined)
	assert.equal(none.phase, 'turns')
	const early = make(2)
	assert.ok(early.queue[0].kind === 'ask' && early.phase === 'travel')
	const go = apply(early, { t: 'answer', yes: true, pick: 0 })
	assert.ok(go.queue[0].kind === 'travel')
	assert.equal(go.rangers[0].energy.FOC, 4)
	assert.ok(go.rangers[0].discard.includes('02220'))
	const near = travelWays(go)
	const there = near.find((w) => !w.why)!
	const x = run(apply(go, { t: 'travel', to: there.to, path: there.path, camp: false }))
	assert.equal(x.inst[x.location].id, there.to)
	assert.ok(x.phase === 'turns' && x.round === early.round + 1 && !x.bus)
	const no = run(apply(early, { t: 'answer', yes: false, pick: 1 }))
	assert.equal(no.phase, 'turns')
	assert.ok(no.rangers[0].hand.includes('02220'))
	const far = apply(make(5), { t: 'answer', yes: true, pick: 0 })
	assert.ok(travelWays(far).length > near.length)
	const stay = run(apply(far, { t: 'stay' }))
	assert.ok(!stay.bus && stay.phase === 'turns')
	assert.match(tryApply({ ...table(), rangers: [{ ...table().rangers[0], hand: ['02220'] }] }, { t: 'play', ranger: 0, hand: 0 }).err ?? '', /Response/)
})
