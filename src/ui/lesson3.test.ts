// Plays chapter 3, "Your Ranger's cards", through the engine: the way it asks, and every other choice it leaves open.
import assert from 'node:assert/strict'
import test from 'node:test'
import { daySetup, tutorialCampaign } from '../campaign/campaign'
import { card } from '../data/data'
import { equipUsed, newDay, testOptions, tryApply } from '../engine/engine'
import type { Game, Intent } from '../engine/types'
import { chapterOf, lessonAt, placeKey } from './chapters'

const C = chapterOf('ranger-cards')
const S = C.steps
const start = () => C.setup(newDay(daySetup(tutorialCampaign('Ash', C.key), C.seed)))
const inst = (g: Game, name: string) => Object.values(g.inst).find((i) => card(i.id).name === name)
const hand = (g: Game, id: string) => g.rangers[0].hand.indexOf(id)
const [SENSOR, MARKERS, METICULOUS, WALK, EYE, BOOTS] = ['01042', '01056', '01101', '01048', '01001', '01008']

interface Way {
	dodge?: boolean
	boost?: boolean
	meticulous?: boolean
	walk?: boolean
	/** Takes Meticulous back. */
	again?: boolean
	boots?: boolean
	/** Trail Markers on the bramble. */
	bramble?: boolean
	/** The path card brought out by Eagle Eye. */
	pick?: number
	/** Traverses before playing anything, with this much FIT. */
	early?: number
	see?: (key: string, g: Game) => void
}
function follow(way: Way = {}) {
	const w = { dodge: true, boost: true, meticulous: true, walk: true, ...way }
	let g = start()
	let k = 0
	let picking: string | null = null
	const shown: string[] = []
	const act = (it: Intent) => {
		const r = tryApply(g, it)
		assert.equal(r.err, null, `${S[k]?.key}: ${r.err}`)
		g = r.g
	}
	const commit = (energy: number) => {
		const h = g.queue[0]
		assert.ok(h.kind === 'test')
		const opt = testOptions(g, h)
		act({ t: 'commit', energy, discards: w.meticulous ? [hand(g, METICULOUS)] : [], extra: 0, dodgeRole: w.dodge, boosts: w.boost ? opt.boosts.map((b) => b.uid) : [], responses: w.walk ? opt.responses.map((x) => x.hand) : [] } as Intent)
	}
	const traverse = () => act({ t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	if (way.early) {
		traverse()
		commit(way.early)
	}
	for (let n = 0; n < 80; n++) {
		k = lessonAt(S, g, k, { picking })
		if (k >= S.length) return { g, shown }
		const s = S[k]
		const h = g.queue[0]
		shown.push(s.key)
		way.see?.(s.key, g)
		const t = s.target?.(g)
		assert.notEqual(t, null, `${s.key} points at nothing`)
		const u = t?.match(/data-uid="(\d+)"/)?.[1]
		if (u) assert.ok(g.inst[Number(u)], `${s.key}: its card is on the table`)
		const c = t?.match(/data-card="(\d+)"/)?.[1]
		if (c) assert.ok(hand(g, c) >= 0, `${s.key}: its card is in hand`)
		if (t?.includes('.prompt')) assert.ok(h, `${s.key}: a prompt is open`)
		if (/data-tut|commit/.test(t ?? '')) assert.equal(h?.kind, 'test', `${s.key}: a test is open`)
		if (typeof s.body === 'function') assert.doesNotMatch(s.body(g), /undefined|NaN/)
		if (s.next) k++
		else if (s.key === 'gear') {
			act({ t: 'play', ranger: 0, hand: hand(g, SENSOR) })
			if (way.boots) act({ t: 'play', ranger: 0, hand: hand(g, BOOTS) })
		} else if (s.key === 'attach') act({ t: 'play', ranger: 0, hand: hand(g, MARKERS), target: way.bramble ? inst(g, 'Sunberry Bramble')!.uid : g.location })
		else if (s.key === 'traverse') picking = 'traverse'
		else if (s.key === 'traverse-pick') {
			traverse()
			picking = null
		} else if (s.key === 'traverse-draw') commit(1)
		else if (s.key === 'moment') act({ t: 'play', ranger: 0, hand: hand(g, EYE) })
		else if (h?.kind === 'ask') act({ t: 'answer', yes: !!way.again })
		else if (h?.kind === 'scout') act({ t: 'scouted', top: [h.cards[way.pick ?? 0]], bottom: h.cards.filter((_, i) => i !== (way.pick ?? 0)) })
		else if (s.key === 'rest') act({ t: 'rest', ranger: 0 })
		else if (s.key === 'travel') act({ t: 'stay' })
		else assert.fail(`${s.key}: nobody told the test what to do`)
	}
	assert.fail(`stuck on ${S[k]?.key}`)
}
const SOMETIMES = ['elsewhere', 'meticulous', 'travel']

test('chapter 3: every step comes, in order', () => {
	const main = (l: string[]) => l.filter((k) => !SOMETIMES.includes(k))
	assert.deepEqual(main(follow().shown), main(S.map((s) => s.key)))
})

test('chapter 3: what each step says is true', () => {
	const seen: string[] = []
	follow({
		see(key, g) {
			seen.push(key)
			const R = g.rangers[0]
			const h = g.queue[0]
			const opt = h?.kind === 'test' ? testOptions(g, h) : null
			const role = g.inst[R.roleUid]
			if (key === 'hello') {
				assert.deepEqual([g.phase, g.round, g.queue.length, R.hand.length, R.fatigue.length], ['turns', 1, 0, 6, 0])
				assert.deepEqual(R.energy, { AWA: 2, FIT: 3, FOC: 1, SPI: 2 })
				assert.deepEqual(Object.values(g.inst).filter((i) => i.zone === 'reach' || i.zone === 'along').map((i) => card(i.id).name), ['Sitka Doe', 'Sunberry Bramble'])
				for (const [id, aspect] of [[SENSOR, 'FIT'], [MARKERS, 'FIT'], [WALK, 'SPI'], [EYE, 'AWA']]) assert.deepEqual([card(id).cost, card(id).aspect], [1, aspect])
				assert.deepEqual([SENSOR, MARKERS, WALK, METICULOUS].map((id) => card(id).type), ['Gear', 'Attachment', 'Moment', 'Attribute'])
				for (const id of [WALK, METICULOUS]) assert.ok(tryApply(g, { t: 'play', ranger: 0, hand: hand(g, id) }).err, 'waits for its time')
				assert.ok(!R.deck.concat(R.hand).some((id) => card(id).type === 'Being'))
			}
			if (key === 'role') assert.match(card(role.id).name + card(role.id).text, /Undaunted Seeker.*dodge 1 card/)
			if (key === 'squares') assert.equal(equipUsed(g, 0), 2)
			if (key === 'traverse') assert.equal(R.energy.FIT, 1)
			if (key === 'dodge') assert.deepEqual([opt!.fatigue, opt!.dodgeRole], [2, R.roleUid])
			if (key === 'attribute') assert.equal(card(METICULOUS).icons?.exploration, 1)
			if (key === 'boost') assert.deepEqual([opt!.boosts.length, inst(g, 'Boundary Sensor')!.tokens], [1, 4])
			if (key === 'response') assert.deepEqual([opt!.responses.map((x) => x.id), R.energy.SPI], [[WALK], 2])
			if (key === 'station') {
				assert.deepEqual([g.lastTest!.success, g.lastTest!.effort, R.fatigue.length], [true, 3, 1])
				assert.equal(g.inst[g.location].progress, 4)
			}
			if (key === 'walk') assert.ok(inst(g, 'Sitka Doe')!.progress === 3 && R.discard.includes(WALK))
			if (key === 'used') assert.deepEqual([role.exhausted, inst(g, 'Boundary Sensor')!.exhausted, inst(g, 'Boundary Sensor')!.tokens], [true, true, 3])
			if (key === 'scout') assert.ok(h.kind === 'scout' && !h.drawAfter && h.cards.length === 3 && h.cards.some((id) => card(id).name === 'Overgrown Thicket'))
			if (key === 'ready') assert.deepEqual([g.round, role.exhausted, inst(g, 'Boundary Sensor')!.exhausted, inst(g, 'Boundary Sensor')!.tokens, g.queue.length], [2, false, false, 3, 0])
		},
	})
	for (const k of ['squares', 'walk', 'used', 'scout', 'ready']) assert.ok(seen.includes(k), k)
})

test('chapter 3: every other choice it offers still gets to the end', () => {
	const yn = [false, true]
	for (const dodge of yn)
		for (const boost of yn)
			for (const meticulous of yn)
				for (const walk of yn)
					for (const again of yn)
						for (const boots of yn)
							for (const bramble of yn)
								for (const pick of [0, 1, 2]) {
									const { shown } = follow({ dodge, boost, meticulous, walk, again, boots, bramble, pick })
									assert.equal(shown.at(-1), 'free')
									assert.equal(shown.includes('meticulous'), meticulous)
									assert.equal(shown.includes('walk'), walk)
									assert.equal(shown.includes('used'), dodge || boost)
								}
	// the Traverse made before anything is played
	for (const early of [1, 2, 3]) assert.equal(follow({ early }).shown.at(-1), 'free')
})

test('chapter 3 goes back when the Traverse is called off, and says so when the bramble is tapped', () => {
	let g = start()
	const key = (k: string, picking: string | null = null) => placeKey(S, lessonAt(S, g, S.findIndex((s) => s.key === k), { picking }))
	assert.equal(key('traverse', 'traverse'), 'traverse-pick')
	assert.equal(key('traverse-pick'), 'traverse')
	g = tryApply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: inst(g, 'Sunberry Bramble')!.uid }).g
	assert.equal(key('traverse-pick'), 'elsewhere')
	g = tryApply(g, { t: 'cancelTest' }).g
	assert.equal(key('elsewhere'), 'traverse')
	for (const k of ['dodge', 'attribute', 'traverse-draw']) assert.equal(key(k), 'traverse')
})
