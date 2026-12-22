// Core Ranger cards, second batch: food, cloaks, conduits, cards that add effort to a test, and cards that change a
// revealed challenge card.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT, type Aspect } from '../data/data'
import { apply, attachments, newDay, parsedOf, presence, testOnly, testOptions, travelOptions, tryApply, type DaySetup } from './engine'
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

test('snacks: a chosen Ranger soothes fatigue equal to their own energy of that type', () => {
	for (const [name, a] of [['Trail Mix', 'FIT'], ["Philosopher's Honey", 'FOC'], ["Quisi's Favorite Snack", 'SPI']] as [string, Aspect][]) {
		const g = table(2)
		const s = put(g, byName(name), 'player')
		g.rangers[1].fatigue = g.rangers[1].deck.splice(0, 5)
		g.rangers[1].energy[a] = 3
		const e = settle(use(g, s), (x) => (x.queue[0].kind === 'choose' ? { t: 'choose', uids: [x.rangers[1].roleUid] } : null))
		assert.equal(e.rangers[1].fatigue.length, 2, name)
		assert.equal(e.inst[s].exhausted, true)
	}
})
test('Loose-Leaf Tea Kit and Static Sifter: a token when you add harm to a flora, not when a path card does', () => {
	let g = table(2)
	const tea = put(g, byName('Loose-Leaf Tea Kit'), 'player')
	const sift = put(g, byName('Static Sifter'), 'player')
	put(g, FLORA, 'along')
	g.rangers[0].hand = ['01035'] // Nature's Abundance
	g = settle(apply(g, { t: 'play', ranger: 0, hand: 0 }))
	assert.deepEqual([g.inst[tea].tokens, g.inst[sift].tokens], [1, 1]) // Bo's harm doesn't count
	const e = settle(use(g, tea, 1), (x) => (x.queue[0].kind === 'choose' ? { t: 'choose', uids: [x.rangers[1].roleUid] } : null))
	assert.equal(e.rangers[1].energy.AWA, g.rangers[1].energy.AWA + 1)
})
test('Infusion Canteen: the aspect is chosen when it is played', () => {
	let g = table()
	g.rangers[0].hand = [byName('Infusion Canteen')]
	g = apply(g, { t: 'play', ranger: 0, hand: 0 })
	assert.equal(g.queue[0].kind, 'aspect')
	g = settle(apply(g, { t: 'aspect', a: 'SPI' }))
	const u = uidOf(g, byName('Infusion Canteen'))!
	assert.equal(g.inst[u].aspect, 'SPI')
	g = use(g, u)
	assert.equal(g.queue.length, 0)
	assert.deepEqual([g.rangers[0].energy.SPI, g.inst[u].tokens], [6, 2])
})
test('Masterwork: +1 on tests from the attached gear only, and it only goes on gear', () => {
	const g = table()
	const gear = Object.values(CARDS).find((c) => c.pack === 'Core' && c.type === 'Gear' && /\[(AWA|FIT|FOC|SPI)\] \+/.test(c.text ?? ''))!.id
	const w = put(g, gear, 'player', { tokens: 3 })
	const b = put(g, DOE, 'along')
	put(g, byName('Masterwork'), 'attached', { attachedTo: w })
	assert.ok(opts(start(g, 0, b, w)).mods.some((m) => m.label === 'Masterwork' && m.effort === 1))
	assert.equal(opts(start(g, 'connect', b)).mods.length, 0)
	const k = table()
	const being = put(k, DOE, 'along')
	k.rangers[0].hand = [byName('Masterwork')]
	assert.match(tryApply(k, { t: 'play', ranger: 0, hand: 0, target: being }).err ?? '', /equipped gear/)
})
test('One Eye Open: beings exhausted when you rest do not fatigue you', () => {
	const id = Object.values(CARDS).find((c) => c.type === 'Being' && c.back === 'path' && c.pack === 'Core' && (c.kw ?? []).some((k) => /Fatiguing/.test(k)))!.id
	const run = (pick: boolean) => {
		let g = table(2)
		const b = put(g, id, 'reach')
		g.rangers[0].energy.AWA = 1
		g.rangers[0].hand = [byName('One Eye Open')]
		assert.ok(testOnly(byName('One Eye Open')))
		g = apply(g, { t: 'rest', ranger: 0 })
		g = settle(g, (x) => (x.queue[0].kind === 'ask' ? { t: 'answer', yes: pick } : x.queue[0].kind === 'choose' ? { t: 'choose', uids: [b] } : null))
		assert.equal(g.lastTurn, 0)
		return g.rangers[0].fatigue.length
	}
	assert.equal(run(true), 0)
	assert.ok(run(false) > 0)
})
test('resting: the last Ranger to rest ends the round once', () => {
	let g = table()
	put(g, byName('Field Journal'), 'player')
	const n = g.round
	g = settle(apply(g, { t: 'rest', ranger: 0 }), (x) => (x.queue[0].kind === 'manual' ? { t: 'manualDone' } : null))
	assert.ok(g.round === n + 1 || g.ended)
	assert.equal(g.inst[uidOf(g, byName('Field Journal'))!].tokens, 5)
})
test('Phonoscopic Headset: 1 more card, asked before anything is seen', () => {
	const g = table()
	const h = put(g, byName('Phonoscopic Headset'), 'player')
	let p = go(stack(start(g, 'remember', null), 'FOC'), [], { energy: 2 })
	assert.ok(p.queue[0].kind === 'ask' && /scout 3/.test(p.queue[0].yes!))
	const kept = apply(p, no)
	assert.ok(kept.queue[0].kind === 'scout' && kept.queue[0].cards.length === 2)
	p = apply(p, { t: 'answer', yes: true })
	assert.ok(p.queue[0].kind === 'scout' && p.queue[0].cards.length === 3 && p.inst[h].exhausted)
	const hand = p.rangers[0].hand.length
	p = settle(p)
	assert.equal(p.rangers[0].hand.length, hand + 1)
})
test('Field Journal, Memorill Sketchpad and Tracked: +1 effort once each per test', () => {
	const g = table()
	const f = put(g, FLORA, 'reach')
	const b = put(g, DOE, 'reach', { exhausted: true })
	const j = put(g, byName('Field Journal'), 'player', { tokens: 2 })
	put(g, byName('Memorill Sketchpad'), 'player', { tokens: 1 })
	put(g, byName('Tracked'), 'attached', { attachedTo: b, tokens: 1 })
	const t = start(g, 'traverse', f)
	assert.equal(opts(t).extras.length, 3)
	const e = go(stack(t, 'FIT'), opts(t).extras.map((x) => x.key))
	assert.equal(e.lastTest?.base, 4)
	assert.equal(e.inst[j].tokens, 1)
	assert.equal(opts(start(g, 'connect', b)).extras.length, 1) // a being: only Tracked
})
test('Memorill Sketchpad: 1 inkrill for a cleared path card, none for a Ranger card', () => {
	const run = (id: string) => {
		let g = table()
		const s = put(g, byName('Memorill Sketchpad'), 'player')
		put(g, id, 'reach', { harm: 9 })
		g = settle(apply(g, { t: 'manual', op: { op: 'note', text: 'go' } }))
		return g.inst[s].tokens
	}
	assert.equal(run(FLORA), 1)
	assert.equal(run(byName('Scuttler Tunnel')), 0)
})
test('Tracked: a track after each challenge effect of the attached being', () => {
	const g = table()
	const w = put(g, WOLHUND, 'reach')
	put(g, DOE, 'reach')
	const t = put(g, byName('Tracked'), 'attached', { attachedTo: w })
	const got = (['sun', 'mountain', 'crest'] as const).map((s) => challenge(g, s).inst[t]?.tokens ?? 0)
	assert.ok(Math.max(...got) === 4, String(got))
})
test('Hidden Trail: attaches to the location when cleared, then reaches two paths away', () => {
	let g = table()
	const direct = travelOptions(g).map((o) => o.to)
	const h = put(g, byName('Hidden Trail'), 'reach', { progress: 3 })
	g = settle(apply(g, { t: 'manual', op: { op: 'note', text: 'go' } }))
	assert.equal(g.inst[h].attachedTo, g.location)
	assert.deepEqual([g.inst[h].progress, g.rangers[0].discard.length], [0, 0])
	const far = travelOptions(g).filter((o) => o.trail)
	assert.ok(far.length > 0 && far.some((o) => !direct.includes(o.to)))
	const o = far.find((x) => !direct.includes(x.to))!
	g.inst[g.location].progress = 99
	g.phase = 'travel'
	g.queue = [{ kind: 'travel' }]
	assert.match(tryApply(g, { t: 'travel', to: o.to, camp: true }).err ?? '', /isn't connected/)
	g = apply(g, { t: 'travel', to: o.to, camp: true, trail: o.path })
	assert.equal(g.inst[g.location].id, o.to)
	assert.equal(g.terrain, o.path)
	assert.equal(g.inst[h], undefined)
})
test('Breathe Into It: 2 fatigue discarded for each effort', () => {
	const g = table()
	g.rangers[0].fatigue = g.rangers[0].deck.splice(0, 5)
	g.rangers[0].hand = [byName('Breathe Into It')]
	const t = start(g, 'traverse', g.location)
	const xs = extra(t, /Breathe Into It/)
	assert.equal(xs.length, 2)
	const e = go(stack(t, 'FIT'), [xs[1].key])
	assert.deepEqual([e.lastTest?.base, e.rangers[0].fatigue.length, e.rangers[0].energy.SPI, e.rangers[0].discard.length], [3, 1, 3, 5])
})
test('Carbonforged Cable: Lead moves the predator, and a length keeps it exhausted', () => {
	let g = table()
	const w = put(g, WOLHUND, 'reach')
	const c = put(g, byName('Carbonforged Cable'), 'attached', { attachedTo: w })
	g = settle(go(stack(start(g, 0, null, c), 'FIT', 'crest')))
	assert.ok(g.lastTest?.success)
	assert.match(g.log.join('\n'), /Prowling Wolhund moves along the way/)
})
test('Trail Markers: the location becomes a trail and gets 1 more progress', () => {
	let g = table()
	g.rangers[0].hand = [byName('Trail Markers')]
	const b = put(g, DOE, 'along')
	assert.match(tryApply(g, { t: 'play', ranger: 0, hand: 0, target: b }).err ?? '', /location or feature/)
	g = settle(apply(g, { t: 'play', ranger: 0, hand: 0, target: g.location }))
	g = structuredClone(g)
	delete g.inst[b]
	const p = g.inst[g.location].progress
	const t = start(g, 'traverse', g.location)
	const e = go(stack(t, 'FIT'), [], { energy: 2 })
	assert.ok(e.lastTest?.success)
	assert.equal(e.inst[e.location].progress, p + 3)
})
test('cloaks: fatigue from a path card is reduced to 0, one card at a time, and declining still hurts', () => {
	for (const name of ['Camoweave Cloak', 'Lynx Fur Cloak']) {
		const make = () => {
			const g = table()
			const c = put(g, byName(name), 'player')
			put(g, WOLHUND, 'reach')
			put(g, WOLHUND, 'reach')
			const far = put(g, HY, 'along')
			return { g: go(stack(start(g, 'connect', far), 'SPI')), c }
		}
		const each = presence(make().g, uidOf(make().g, WOLHUND)!)
		const a = make()
		let asked = 0
		const first = settle(a.g, (x) => (/Cloak/.test(x.queue[0].kind === 'ask' ? (x.queue[0].yes ?? '') : '') ? (asked++, { t: 'answer', yes: asked === 1 }) : null))
		assert.equal((first.log.join('\n').match(new RegExp(`suffers ${each} fatigue from Prowling Wolhund\\.`, 'g')) ?? []).length, 1, name)
		assert.equal(asked, name === 'Lynx Fur Cloak' ? 1 : 2) // exhausted: not offered again
		// not for fatigue that isn't from a path card
		const g = table()
		put(g, byName(name), 'player')
		const m = apply(g, { t: 'manual', op: { op: 'fatigue', ranger: 0, n: 2 } })
		assert.equal(m.rangers[0].fatigue.length, 2)
	}
})
test("Guardian: a being's presence is 0 until the end of the turn", () => {
	let g = table()
	const role = byName('Guardian')
	g.inst[g.rangers[0].roleUid].id = role
	assert.match(tryApply(g, { t: 'ability', ranger: 0, uid: g.rangers[0].roleUid, line: 0 }).err ?? '', /nothing to use/)
	const w = put(g, WOLHUND, 'reach')
	const was = presence(g, w)
	const far = put(g, DOE, 'along')
	g = settle(use(g, g.rangers[0].roleUid), () => ({ t: 'choose', uids: [w] }))
	assert.equal(presence(g, w), 0)
	g = settle(go(stack(start(g, 'connect', far), 'SPI')))
	assert.doesNotMatch(g.log.join('\n'), /suffers \d+ fatigue from Prowling Wolhund\./)
	if (g.inst[w]) assert.equal(presence(g, w), was)
})
test('Safeguard: another Ranger takes the injury, or a being is spared harm', () => {
	const SAFE = byName('Safeguard')
	// an injury: Ash fails Traverse, Bo steps in
	const g = table(2)
	g.rangers[1].hand = [SAFE]
	g.inst[g.location].tokens = 0
	const t = apply(stack(start(g, 'traverse', g.location), 'FIT'), { t: 'commit', energy: 1, discards: [], extra: -1, diff: 5 })
	assert.ok(t.queue[0].kind === 'ask' && /Safeguard/.test(t.queue[0].yes!))
	const e = settle(t)
	assert.deepEqual(e.rangers.map((R) => R.injuries), [0, 1])
	assert.deepEqual(settle(apply(t, no)).rangers.map((R) => R.injuries), [1, 0])
	// not for your own injury
	const own = table()
	own.rangers[0].hand = [SAFE]
	assert.equal(settle(apply(stack(start(own, 'traverse', own.location), 'FIT'), { t: 'commit', energy: 1, discards: [], extra: -1, diff: 5 })).rangers[0].injuries, 1)
	// harm from a predator's challenge effect
	let spared = 0
	for (const s of ['sun', 'mountain', 'crest']) {
		const h = table()
		h.rangers[0].hand = [SAFE]
		put(h, WOLHUND, 'reach')
		put(h, DOE, 'reach')
		const end = challenge(h, s)
		if (!/the harm is canceled/.test(end.log.join('\n'))) continue
		spared++
		assert.equal(end.rangers[0].injuries, 1)
		assert.doesNotMatch(end.log.join('\n'), /harm added to Sitka Doe/)
	}
	assert.ok(spared > 0)
})
test('Nidocyte Sentinel: 1 alarm cancels a challenge effect', () => {
	const make = () => {
		const g = table()
		g.rangers[0].fatigue = g.rangers[0].deck.splice(0, 6)
		put(g, DOE, 'reach')
		const w = put(g, WOLHUND, 'reach')
		return { g, n: put(g, byName('Nidocyte Sentinel'), 'attached', { attachedTo: w }) }
	}
	const done = (['sun', 'mountain', 'crest'] as const).map((s) => {
		const { g, n } = make()
		return { e: challenge(g, s), n }
	})
	assert.ok(done.some(({ e, n }) => e.inst[n]?.tokens === 1 && /Nidocyte Sentinel \(use 1 alarm\) cancels/.test(e.log.join('\n'))))
})
test('Pokodo: 1 progress becomes a token on an aid card and 2 progress on another being', () => {
	const g = table()
	const p = put(g, byName('Pokodo the Ferret'), 'reach')
	const mix = put(g, byName('Trail Mix'), 'player')
	const b = put(g, Object.values(CARDS).find((c) => c.type === 'Being' && c.back === 'path' && c.pack === 'Core' && (c.prog?.n ?? 0) >= 4)!.id, 'along')
	assert.match(tryApply(g, { t: 'ability', ranger: 0, uid: p, line: 0 }).err ?? '', /needs 1 progress/)
	g.inst[p].progress = 1
	const e = settle(use(g, p))
	assert.deepEqual([e.inst[p].progress, e.inst[mix].tokens, e.inst[b].progress], [0, 3, 2])
})
test('A Dear Friend: the progress of the cleared human goes to other beings, divided as you choose', () => {
	let g = table()
	const h = put(g, HY, 'along', { progress: 9 })
	put(g, byName('A Dear Friend'), 'attached', { attachedTo: h })
	const big = Object.values(CARDS).filter((c) => c.type === 'Being' && c.back === 'path' && c.pack === 'Core' && (c.prog?.n ?? 0) >= 5)
	const a = put(g, big[0].id, 'along')
	const b = put(g, big[1].id, 'along')
	g = apply(g, { t: 'manual', op: { op: 'note', text: 'go' } })
	const seq = [a, b]
	g = settle(g, (x) => {
		const q = x.queue[0]
		if (q.kind === 'choose') return { t: 'choose', uids: seq.length ? [seq.shift()!] : [] }
		if (q.kind === 'ask' && /how much/.test(q.text)) return { t: 'answer', yes: false, pick: 1 }
		return null
	})
	assert.equal(g.inst[h], undefined)
	assert.deepEqual([g.inst[a].progress, g.inst[b].progress], [2, 2])
})
test('Prodigy of the Floating Tower: a manifestation back from the discard', () => {
	let g = table()
	g.inst[g.rangers[0].roleUid].id = byName('Prodigy of the Floating Tower')
	g.rangers[0].discard = ['01044']
	assert.match(tryApply(g, { t: 'ability', ranger: 0, uid: g.rangers[0].roleUid, line: 0 }).err ?? '', /no manifestation/)
	g.rangers[0].discard = ['01044', '01082']
	g = settle(use(g, g.rangers[0].roleUid))
	assert.deepEqual([g.rangers[0].hand, g.rangers[0].discard], [['01082'], ['01044']])
})
test('conduits: use X tokens', () => {
	const run = (name: string, target?: string) => {
		const g = table()
		const c = put(g, byName(name), 'player', { tokens: 3 })
		if (target) put(g, target, 'along')
		let e = use(g, c, 1)
		assert.ok(e.queue[0].kind === 'ask' && e.queue[0].options?.length === 3, name)
		e = apply(e, { t: 'answer', yes: false, pick: 1 })
		assert.deepEqual([e.inst[c].tokens, e.inst[c].exhausted], [1, true])
		return e
	}
	for (const [n, d] of [['Stave of the Sun', 'path'], ['Rod of the Clouds', 'ranger']]) {
		const q = run(n).queue[0]
		assert.ok(q.kind === 'scout' && q.deck === d && q.cards.length === 2)
	}
	const s = run('Scepter of Harmony', HY)
	assert.equal(s.inst[uidOf(s, HY)!].progress, 2)
	const g = onTrail(table())
	const st = put(g, byName('Staff of the Wanderer'), 'player', { tokens: 1 })
	assert.equal(use(g, st, 1).inst[g.location].progress, 1)
	assert.match(tryApply(table(), { t: 'ability', ranger: 0, uid: 999, line: 0 }).err ?? '', /gone/)
})
test('conduits: how each one gains tokens', () => {
	const g = table()
	const stave = put(g, byName('Stave of the Sun'), 'player')
	const rod = put(g, byName('Rod of the Clouds'), 'player')
	const scep = put(g, byName('Scepter of Harmony'), 'player')
	const t = start(g, 'remember', null)
	const name = (s: string) => extra(t, new RegExp(`name .* ${s} `))[0].key
	const plain = top(t, (c) => c.symbol === 'sun' && !c.reshuffle)
	const hit = settle(go(plain, [name('sun')]))
	assert.deepEqual([hit.inst[rod].tokens, hit.inst[stave].tokens, hit.inst[scep].tokens], [2, 1, 2])
	assert.equal(settle(go(plain, [name('crest')])).inst[rod].tokens, 1)
	assert.equal(settle(go(top(t, (c) => c.reshuffle))).inst[stave].tokens, 2)
	// a challenge effect resolved: no song
	const k = structuredClone(g)
	const id = Object.values(CARDS).find((c) => c.type === 'Being' && c.back === 'path' && c.pack === 'Core' && /\[sun\]<?\/?b?>? ?(Suffer|This being fatigues you|Add 1)/i.test(c.text ?? ''))
	if (id) {
		put(k, id.id, 'reach')
		assert.equal(challenge(k, 'sun').inst[scep].tokens, 1)
	}
})
test('What Should Never Be: draws until there is a +1, and each card discarded is 1 fatigue', () => {
	const g = table()
	const staff = put(g, CLOUDS, 'player', { tokens: 1 })
	g.rangers[0].hand = [byName('What Should Never Be')]
	let t = start(g, 'remember', null)
	const x = extra(t, /What Should Never Be/)
	assert.equal(x.length, 1)
	t = structuredClone(t)
	const pos = t.challenge.findIndex((c) => CHALLENGE[c].FOC === 1)
	const e = go(t, [x[0].key])
	assert.equal(e.lastTest?.mod, 1)
	assert.equal(e.rangers[0].fatigue.length, pos)
	assert.deepEqual([e.inst[staff].tokens, e.rangers[0].energy.FIT], [0, 4])
	assert.match(tryApply(g, { t: 'play', ranger: 0, hand: 0 }).err ?? '', /during a test/)
})
test('Probability Compass: another modifier for 1 energy, decided after the card is revealed', () => {
	const g = table()
	const c = put(g, byName('Probability Compass'), 'player')
	// 00004: AWA −1, SPI +1, FIT +1, FOC −1
	const t = top(start(g, 'remember', null), (x) => x.id === '00004')
	const r = go(t)
	const q = r.queue[0]
	assert.ok(q.kind === 'reveal' && q.options[0].done)
	assert.equal(r.rangers[0].energy.FOC, 5) // nothing has happened yet
	assert.match(tryApply(r, { t: 'cancelTest' }).err ?? '', /No test/)
	const spi = q.options.findIndex((o) => /SPI \+1/.test(o.label))
	assert.equal(q.options.length, 3) // keep, SPI, FIT
	const e = settle(apply(r, { t: 'reveal', index: spi }))
	assert.deepEqual([e.lastTest?.mod, e.lastTest?.effort, e.rangers[0].energy.SPI, e.rangers[0].energy.FOC, e.inst[c].tokens], [1, 2, 4, 4, 3])
	const k = settle(apply(r, { t: 'reveal', index: 0 }))
	assert.deepEqual([k.lastTest?.mod, k.inst[c].tokens, k.rangers[0].energy.SPI], [-1, 4, 5])
	// nothing better on the card: no question
	assert.notEqual(go(top(start(g, 'traverse', g.location), (x) => x.id === '00004')).queue[0]?.kind, 'reveal')
})
test('Throng of Life: choose the modifier and one more icon to resolve', () => {
	const g = table(2)
	const id = byName('Throng of Life')
	g.rangers[1].hand = [id]
	const staff = put(g, CLOUDS, 'player', { tokens: 1, owner: 1, deckOf: 1 })
	put(g, WOLHUND, 'reach', { exhausted: true })
	const t = top(start(g, 'remember', null), (x) => x.id === '00004') // mountain
	let e = go(t)
	const pick = (re: RegExp) => {
		const q = e.queue[0]
		assert.ok(q.kind === 'reveal')
		const i = q.options.findIndex((o) => re.test(o.label))
		assert.ok(i >= 0, JSON.stringify(q.options.map((o) => o.label)))
		e = apply(e, { t: 'reveal', index: i })
	}
	pick(/Bo plays Throng of Life/)
	pick(/FIT \+1/)
	pick(/crest/)
	if (e.queue[0]?.kind === 'reveal') pick(/Keep/)
	assert.equal(e.lastTest?.mod, 1)
	assert.deepEqual([e.inst[staff].tokens, e.rangers[1].hand.length, e.rangers[1].energy.FOC], [0, 0, 4])
	assert.match(e.log.join('\n'), /crest effects resolve too/)
	// without a conduit token it isn't offered
	const dry = structuredClone(t)
	dry.inst[staff].tokens = 0
	assert.notEqual(go(dry).queue[0]?.kind, 'reveal')
})
test('Novice Lens: 1 FOC for committing a manifestation, and a challenge card scouted when you rest', () => {
	const g = table(2)
	put(g, byName('Novice Lens'), 'player')
	g.rangers[0].hand = [byName('Throng of Life')] // conflict, connection
	const b = put(g, DOE, 'along')
	const e = settle(go(stack(start(g, 'connect', b), 'SPI'), [], { discards: [0] }))
	assert.equal(e.rangers[0].energy.FOC, 6)
	const r = apply(g, { t: 'rest', ranger: 0 })
	const q = r.queue[0]
	assert.ok(q.kind === 'scout' && q.deck === 'challenge' && q.cards.length === 1)
	const first = r.challenge[0]
	const low = apply(r, { t: 'scouted', top: [], bottom: q.cards })
	assert.equal(low.challenge.at(-1), first)
	assert.equal(low.challenge.length, r.challenge.length)
	assert.equal(low.lastTurn, 0)
	const poor = structuredClone(g)
	poor.rangers[0].energy.FOC = 0
	assert.equal(apply(poor, { t: 'rest', ranger: 0 }).queue.length, 0)
})
test('Scuttler Tunnel: 1 harm dodges its area while your token is on it; clearing it by harm injures you', () => {
	const g = table()
	const u = put(g, byName('Scuttler Tunnel'), 'reach', { harm: 2 })
	put(g, WOLHUND, 'reach')
	const far = put(g, HY, 'along')
	assert.equal(extra(start(g, 'connect', far), /Tunnel/).length, 0)
	g.rangers[0].token = u
	const t = start(g, 'connect', far)
	const e = settle(go(stack(t, 'SPI'), [extra(t, /Tunnel/)[0].key]))
	assert.doesNotMatch(e.log.join('\n'), /fatigue from Prowling Wolhund\.|fatigue from Scuttler/)
	assert.equal(e.inst[u], undefined)
	assert.equal(e.rangers[0].injuries, 1)
})
test('Kinetic Glass Sculpture: exhausts and moves one being', () => {
	const g = table()
	const k = put(g, byName('Kinetic Glass Sculpture'), 'player')
	assert.match(tryApply(g, { t: 'ability', ranger: 0, uid: k, line: 0 }).err ?? '', /nothing to use/)
	const w = put(g, WOLHUND, 'reach')
	put(g, DOE, 'reach')
	const e = settle(use(g, k), () => ({ t: 'choose', uids: [w] }))
	assert.deepEqual([e.inst[w].exhausted, e.inst[w].zone, e.inst[k].tokens], [true, 'along', 2])
})
test('Translocator: dodges everything, 1 injury if the test fails', () => {
	const g = table()
	const u = put(g, byName('Translocator'), 'player')
	put(g, WOLHUND, 'reach')
	put(g, WOLHUND, 'reach')
	const far = put(g, HY, 'along')
	const t = start(g, 'connect', far)
	const key = extra(t, /Translocator/)[0].key
	const ok = go(stack(t, 'SPI'), [key], { diff: 1 })
	assert.doesNotMatch(ok.log.join('\n'), /fatigue from Prowling Wolhund\./)
	assert.deepEqual([ok.inst[u].exhausted, ok.inst[u].tokens], [true, 2])
	const bad = go(stack(t, 'SPI'), [key], { diff: 9 })
	assert.match(bad.log.join('\n') + settle(bad).log.join('\n'), /Ash suffers an injury/)
	assert.doesNotMatch(settle(ok).log.join('\n'), /Ash suffers an injury/)
})
test('Face Your Fears: any Ranger commits X effort for X FOC', () => {
	const g = table(2)
	g.rangers[1].hand = [byName('Face Your Fears')]
	const t = start(g, 'traverse', g.location)
	const xs = extra(t, /Face Your Fears/)
	assert.equal(xs.length, 5)
	const e = go(stack(t, 'FIT'), [xs[2].key])
	assert.deepEqual([e.lastTest?.base, e.rangers[1].energy.FOC, e.rangers[1].hand.length], [4, 2, 0])
	// the same FOC can't also be committed
	const own = table()
	own.rangers[0].hand = [byName('Face Your Fears')]
	const f = start(own, 'remember', null)
	assert.match(tryApply(f, { t: 'commit', energy: 3, discards: [], extra: 0, extras: [extra(f, /\+3/)[0].key] }).err ?? '', /Not enough FOC/)
})
test('Biosign Sensor: scouts a card for each being when its feature is cleared', () => {
	let g = table()
	const f = put(g, FLORA, 'along', { harm: 9 })
	put(g, byName('Biosign Sensor'), 'attached', { attachedTo: f })
	put(g, DOE, 'along')
	put(g, HY, 'along')
	g = settle(apply(g, { t: 'manual', op: { op: 'note', text: 'go' } }), (x) => (x.queue[0].kind === 'guide' ? { t: 'guideRead' } : null))
	assert.match(g.log.join('\n'), /scouts 2 path cards/)
})
test('Harvest Crown: +2 to Connect with a human; a Functional Replica can copy it', () => {
	const g = table()
	const c = put(g, byName('Harvest Crown'), 'player')
	const rep = put(g, '01013', 'player')
	const h = put(g, HY, 'reach')
	const d = put(g, DOE, 'reach')
	const t = start(g, 'connect', h)
	assert.equal(extra(t, /Harvest Crown/).length, 2)
	const e = go(stack(t, 'SPI'), extra(t, /Harvest Crown/).map((x) => x.key))
	assert.equal(e.lastTest?.base, 5)
	assert.deepEqual([e.inst[c].exhausted, e.inst[rep].exhausted, e.inst[rep].tokens], [true, true, 2])
	assert.equal(extra(start(g, 'connect', d), /Harvest Crown/).length, 0)
})
test('Ranger Badge: attaches to your role by itself and readies it', () => {
	let g = table(2)
	g.rangers[0].hand = [byName('Ranger Badge')]
	g = settle(apply(g, { t: 'play', ranger: 0, hand: 0 }))
	const role = g.rangers[0].roleUid
	const b = attachments(g, role)[0].uid
	assert.match(tryApply(g, { t: 'ability', ranger: 0, uid: b, line: 0 }).err ?? '', /already ready/)
	g = structuredClone(g)
	g.inst[role].exhausted = true
	g = use(g, b)
	assert.deepEqual([g.inst[role].exhausted, g.inst[b].exhausted, g.inst[b].tokens], [false, true, 2])
})
test('no card of this batch leaves anything to do by hand', () => {
	for (const c of Object.values(CARDS)) if (c.pack === 'Core' && c.back === 'player' && /Trail Mix|Biosign|Pokodo|Dear Friend|Canteen|Guardian|Prodigy|Badge/.test(c.name)) assert.doesNotMatch(JSON.stringify(parsedOf(c.id).abilities.map((a) => a.effect)), /"k":"manual"/, c.name)
})
