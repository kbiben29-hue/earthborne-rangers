// Stewards of the Valley: what the seven spirits do on the path; and how many steps are still done by hand, box by box.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, PREBUILT } from '../data/data'
import { addJob, apply, newDay, parsedOf, presence, putPathInPlay, travelWays } from './engine'
import type { Sym } from './text'
import type { Game, Inst } from './types'

/** `manual` steps left in the cards' texts (some of them the engine does elsewhere, so a player meets fewer). Lower the number when a card starts to work; never raise it. */
const BY_HAND: Record<string, number> = { Core: 87, SoV: 51, LoA: 67, MoP: 40, MoV: 44, SiB: 62, SoS: 86, 'One-Day': 0 }

test('steps done by hand only go down, in every box', () => {
	const n: Record<string, number> = {}
	for (const c of Object.values(CARDS))
		for (const side of c.B ? (['A', 'B'] as const) : (['A'] as const)) n[c.pack] = (n[c.pack] ?? 0) + (JSON.stringify(parsedOf(c.id, side)).match(/"k":"manual"/g)?.length ?? 0)
	assert.deepEqual(n, BY_HAND)
})

/** A clean table on day 1, with no path cards. */
function table(): Game {
	const p = PREBUILT.UndauntedSeeker
	let g = newDay({ seed: 7, day: 1, rangers: [{ name: 'Ash', role: p.role, aspect: p.aspect, deck: p.deck }], location: '01378', terrain: 'woods', weather: '01373', missions: [] })
	for (let k = 0; k < 20 && g.queue.length; k++) {
		const h = g.queue[0]
		if (h.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
		else if (h.kind === 'guide') g = apply(g, { t: 'guideRead' })
		else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(0, h.min) })
		else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: true })
		else break
	}
	g = structuredClone(g)
	g.queue = []
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	return g
}
function put(g: Game, id: string, zone: Inst['zone'], progress = 0): number {
	const uid = g.next++
	const path = card(id).back === 'path'
	g.inst[uid] = { uid, id, side: 'A', exhausted: false, progress, harm: 0, tokens: 0, zone, owner: zone === 'reach' ? 0 : null, attachedTo: null, kind: path ? 'path' : 'ranger', ...(path ? {} : { deckOf: 0 }) }
	return uid
}
/** Resolves that card's challenge effect; `answers`: which option (ask) or cards (choose), in order. */
function resolve(g: Game, uid: number, sym: Sym, answers: (number | number[])[]): Game {
	g = structuredClone(g)
	addJob(g, { title: 'x', eff: parsedOf(g.inst[uid].id).challenge[sym]!, src: uid, ranger: 0, chal: true, cid: g.next++ })
	return answer(apply(g, { t: 'manual', op: { op: 'ready', uid } }), answers)
}
function answer(g: Game, answers: (number | number[])[]): Game {
	for (const a of answers) {
		const h = g.queue[0]
		assert.equal(h?.kind, Array.isArray(a) ? 'choose' : 'ask')
		g = Array.isArray(a) ? apply(g, { t: 'choose', uids: a }) : apply(g, { t: 'answer', yes: a === 0, pick: a as number })
	}
	assert.equal(g.queue.length, 0)
	return g
}
const feature = Object.values(CARDS).find((c) => c.pack === 'Core' && c.back === 'path' && c.type === 'Feature' && typeof c.prog === 'object' && (c.prog.n ?? 0) >= 4)!.id
const ATROX = '01269'
const IRIX = '01268'
const LUTRINAL = '01276'

test('Atrox Spirit and Lutrinal Spirit move up to 3 progress to a card in the same area, for a price', () => {
	for (const [id, to] of [['03046', feature], ['03054', ATROX]]) {
		const g = table()
		const sp = put(g, id, 'reach', 5)
		const near = put(g, to, 'reach')
		put(g, to, 'along')
		let x = resolve(g, sp, 'sun', [0, 2])
		assert.deepEqual([x.inst[sp].exhausted, x.inst[sp].progress, x.inst[near].progress], [true, 2, 3])
		x = resolve(g, sp, 'sun', [1, 1])
		assert.deepEqual([x.inst[sp].exhausted, x.inst[sp].progress, x.inst[near].progress], [false, 1, 2])
		x = resolve(g, sp, 'sun', [2])
		assert.deepEqual([x.inst[sp].progress, x.inst[near].progress], [5, 0])
		// nothing in its area: not even a question
		delete g.inst[near]
		resolve(g, sp, 'sun', [])
	}
})

test('Atrox Spirit: Pouncing Atrox enters play without ambush', () => {
	const g = table()
	const sp = put(g, '03046', 'along', 3)
	const f = g.rangers[0].fatigue.length
	putPathInPlay(g, ATROX, 0)
	assert.deepEqual([g.inst[sp].progress, g.rangers[0].fatigue.length], [1, f])
	putPathInPlay(g, ATROX, 0)
	assert.deepEqual([g.inst[sp].progress, g.rangers[0].fatigue.length], [1, f + 2])
})

test('Irix Spirit: resolves an effect on another being; Circling Irix stay behind when you travel', () => {
	let g = table()
	const sp = put(g, '03050', 'along', 3)
	const irix = put(g, IRIX, 'along')
	const x = resolve(g, sp, 'mountain', [1, 0])
	assert.deepEqual([x.inst[sp].progress, x.inst[irix].zone], [2, 'reach'])
	for (const progress of [2, 1]) {
		const t = structuredClone(g)
		t.inst[sp].progress = progress
		t.inst[t.location].progress = 99
		t.phase = 'travel'
		t.queue = [{ kind: 'travel' } as Game['queue'][0]]
		const y = apply(t, { t: 'travel', to: travelWays(t)[0].to, camp: false })
		assert.equal(!!y.inst[irix], progress < 2)
		assert.equal(y.inst[sp].progress, progress % 2)
	}
})

test('Lutrinal Spirit: a Romping Lutrinal does not move', () => {
	let g = table()
	const sp = put(g, '03054', 'reach', 1)
	const l = put(g, LUTRINAL, 'along')
	const move = (g: Game) => {
		g = structuredClone(g)
		addJob(g, { title: 'x', eff: { text: '', pre: [], steps: [{ k: 'move', to: { r: 'card', uid: l } }], auto: true }, src: null, ranger: 0 })
		return apply(g, { t: 'manual', op: { op: 'ready', uid: sp } })
	}
	g = move(g)
	assert.deepEqual([g.inst[l].zone, g.inst[sp].progress], ['along', 0])
	assert.equal(move(g).inst[l].zone, 'reach')
})

test('Sitka Spirit exhausts a being for progress equal to its presence', () => {
	const g = table()
	const sp = put(g, '03042', 'reach', 3)
	const a = put(g, ATROX, 'reach')
	const x = resolve(g, sp, 'crest', [[a]])
	assert.deepEqual([x.inst[a].exhausted, x.inst[sp].progress], [true, 1])
	assert.equal(resolve(g, sp, 'crest', [[]]).inst[sp].progress, 3)
	g.inst[sp].progress = 1
	resolve(g, sp, 'crest', [])
})

test('Spirit of the Verdessa lowers presence until the end of the turn, and finds a being or feature', () => {
	let g = table()
	const sp = put(g, '03043', 'reach', 3)
	const a = put(g, ATROX, 'reach')
	const x = answer(apply(g, { t: 'ability', ranger: 0, uid: sp, line: 0 }), [0])
	assert.deepEqual([presence(x, a), x.inst[sp].progress], [1, 2])
	const y = apply(x, { t: 'rest', ranger: 0 })
	assert.equal(y.dim, undefined)
	g.pathDeck = [feature, ...g.pathDeck]
	const z = structuredClone(g)
	const before = new Set(Object.keys(z.inst))
	const f = resolve(z, sp, 'sun', [0])
	const found = Object.values(f.inst).find((i) => !before.has(String(i.uid)) && i.id === feature)!
	assert.deepEqual([found.progress, f.inst[sp].progress], [2, 1])
	const no = resolve(g, sp, 'sun', [1])
	assert.deepEqual([no.inst[a].progress, no.inst[sp].progress], [0, 3])
})

test("Spirit of the Silverfin: a path card's challenge effects don't resolve during this test", () => {
	const g = table()
	const sp = put(g, '03055', 'reach', 2)
	const i = put(g, IRIX, 'along')
	const x = resolve(g, sp, 'crest', [0])
	assert.deepEqual([x.inst[sp].progress, x.hush], [0, [i]])
	assert.equal(resolve(x, i, 'sun', []).inst[i].zone, 'along')
	delete x.hush
	assert.equal(resolve(x, i, 'sun', []).inst[i].zone, 'reach')
})
