// Plays chapter 6, "Travel and camp", through the engine: the way it asks, and the other choices it leaves open.
import assert from 'node:assert/strict'
import test from 'node:test'
import { daySetup, finishDay, tutorialCampaign } from '../campaign/campaign'
import { card } from '../data/data'
import { canTravel, newDay, testOptions, threshold, travelWays, tryApply } from '../engine/engine'
import type { Game, Intent } from '../engine/types'
import { chapterOf, lessonAt, placeKey } from './chapters'
import { GROVE } from './lesson6'

const C = chapterOf('travel')
const S = C.steps
const campaign = tutorialCampaign('Ash', C.key)
const start = () => C.setup(newDay(daySetup(campaign, C.seed)))
const inst = (g: Game, name: string) => Object.values(g.inst).find((i) => card(i.id).name === name)
const traverse = (g: Game, target = g.location) => ({ t: 'test', ranger: 0, src: null, test: 'traverse', target }) as Intent
const hunt = (g: Game) => ({ t: 'test', ranger: 0, src: inst(g, 'Overgrown Thicket')!.uid, test: 0 }) as Intent

interface Way {
	awa?: number
	fit?: number
	sensor?: boolean
	dodge?: boolean
	/** Where to go first. */
	to?: string
	/** Camps at the first place already. */
	campNow?: boolean
	/** Stays this many times when travel is offered. */
	stays?: number
	/** Goes on this many times when asked to camp. */
	onward?: number
	/** Before the chapter asks. */
	early?: 'traverse' | 'rest'
	see?: (key: string, g: Game) => void
}
function follow(way: Way = {}) {
	let g = start()
	let k = 0
	let picking: string | null = null
	let stays = way.stays ?? 0
	let onward = way.onward ?? 0
	const shown: string[] = []
	const act = (it: Intent) => {
		const r = tryApply(g, it)
		assert.equal(r.err, null, `${S[k]?.key}: ${r.err}`)
		g = r.g
	}
	const commit = (energy: number) => {
		const h = g.queue[0]
		assert.ok(h.kind === 'test')
		act({ t: 'commit', energy: Math.min(energy, g.rangers[0].energy[h.aspect]), discards: [], extra: 0, dodgeRole: way.dodge && testOptions(g, h).dodgeRole != null } as Intent)
	}
	/** Whatever a card asks: the simplest answer. */
	const settle = () => {
		const h = g.queue[0]
		if (h?.kind === 'guide') act({ t: 'guideRead' })
		else if (h?.kind === 'ask') act({ t: 'answer', yes: false, ...(h.options ? { pick: h.options.length - 1 } : {}) } as Intent)
		else if (h?.kind === 'scout') act({ t: 'scouted', top: h.cards, bottom: [] })
		else if (h?.kind === 'choose') act({ t: 'choose', uids: [h.options[0]] })
		else if (h?.kind === 'pickHand') act({ t: 'pickHand', index: h.optional ? null : h.options[0] })
		else if (h?.kind === 'aspect') act({ t: 'aspect', a: 'FIT' })
		else assert.fail(`${S[k]?.key}: nobody told the test what to do with ${h?.kind}`)
	}
	/** A beginner's round: Traverse what is in the way, else rest. */
	const work = () => {
		const h = g.queue[0]
		if (h?.kind === 'test') return commit(way.fit ?? 3)
		if (h) return settle()
		const ob = Object.values(g.inst).find((i) => (i.zone === 'along' || i.zone === 'reach') && !i.exhausted && /Obstacle/.test(card(i.id).traits ?? ''))
		if (g.rangers[0].energy.FIT && !tryApply(g, traverse(g, ob?.uid)).err) act(traverse(g, ob?.uid))
		else act({ t: 'rest', ranger: 0 })
	}
	if (way.early === 'traverse') {
		act(traverse(g, inst(g, 'Overgrown Thicket')!.uid))
		commit(2)
	} else if (way.early === 'rest') act({ t: 'rest', ranger: 0 })
	for (let n = 0; n < 250; n++) {
		k = lessonAt(S, g, k, { picking })
		if (k >= S.length) return { g, shown }
		const s = S[k]
		const h = g.queue[0]
		if (shown.at(-1) !== s.key) shown.push(s.key)
		way.see?.(s.key, g)
		const t = s.target?.(g)
		assert.notEqual(t, null, `${s.key} points at nothing`)
		for (const u of t?.matchAll(/data-uid="(\d+)"/g) ?? []) assert.ok(g.inst[Number(u[1])], `${s.key}: its card is on the table`)
		if (t?.includes('.tray')) assert.ok(h, `${s.key}: a prompt is open`)
		if (/data-tut|commit/.test(t ?? '')) assert.equal(h?.kind, 'test', `${s.key}: a test is open`)
		if (typeof s.body === 'function') assert.doesNotMatch(s.body(g), /undefined|NaN|null|^\./)
		if (s.next) k++
		else if (h && /^(hunt|traverse|traverse-pick)$/.test(s.key)) settle() // (a round ended early: what its path card asks comes first)
		else if (s.key === 'hunt') act(hunt(g))
		else if (s.key === 'hunt-draw') commit(way.awa ?? 2)
		else if (s.key === 'traverse') picking = 'traverse'
		else if (s.key === 'traverse-pick') {
			act(traverse(g))
			picking = null
		} else if (s.key === 'traverse-draw') commit(way.fit ?? 3)
		else if (/^(work|again)(-draw)?$/.test(s.key)) work()
		else if (s.key === 'rest' || s.key === 'rest-again') h ? settle() : act({ t: 'rest', ranger: 0 })
		else if (s.key === 'arrive') settle()
		else if (s.key === 'choose' && stays-- > 0) act({ t: 'stay' })
		else if (s.key === 'choose') act({ t: 'travel', to: way.to ?? GROVE, camp: !!way.campNow })
		else if (s.key === 'camp') act({ t: 'travel', to: travelWays(g).find((w) => !w.why)!.to, camp: onward-- <= 0 })
		else assert.fail(`${s.key}: nobody told the test what to do`)
	}
	assert.fail(`stuck on ${S[k]?.key}`)
}

test('chapter 6: every step comes, in order', () => {
	assert.deepEqual(follow().shown, S.map((s) => s.key).filter((k) => !k.startsWith('work')))
})

test('chapter 6: what each step says is true', () => {
	let old: string[] = []
	const { g } = follow({
		see(key, g) {
			const R = g.rangers[0]
			const h = g.queue[0]
			if (key === 'hello') {
				old = g.pathDeck
				assert.deepEqual([g.phase, g.round, g.queue.length, R.fatigue.length], ['turns', 1, 0, 0])
				assert.deepEqual(R.energy, { AWA: 2, FIT: 3, FOC: 1, SPI: 2 })
				assert.deepEqual([inst(g, 'Sitka Doe')!.zone, inst(g, 'Overgrown Thicket')!.zone, inst(g, 'Boundary Sensor')!.zone], ['reach', 'along', 'player'])
			}
			if (key === 'goal') assert.deepEqual([g.inst[g.location].progress, threshold(g, g.location, 'prog')], [0, 3])
			if (key === 'obstacle') {
				assert.ok(tryApply(g, traverse(g)).err, 'the station is out of reach')
				assert.equal(threshold(g, inst(g, 'Overgrown Thicket')!.uid, 'prog'), 2)
			}
			if (key === 'hunt-energy') assert.ok(h.kind === 'test' && h.aspect === 'AWA' && testOptions(g, h).fatigue === 1)
			if (key === 'cleared') assert.equal(card(g.pathDiscard.at(-1)!).name, 'Overgrown Thicket')
			if (key === 'ready') assert.equal(canTravel(g), null)
			if (key === 'new-deck') {
				assert.equal(g.inst[g.location].id, GROVE)
				assert.equal(inst(g, 'Sitka Doe'), undefined)
				assert.ok(inst(g, 'Boundary Sensor') && R.fatigue.length > 0)
				assert.notDeepEqual(g.pathDeck, old)
				assert.ok(g.pathDeck.some((id) => card(id).set === 'Old-Growth') && !g.pathDeck.some((id) => card(id).set === 'Woods'))
				assert.match((S.find((s) => s.key === key)!.body as (g: Game) => string)(g), /Old-Growth cards.*3 random/)
			}
			if (key === 'new-round') assert.deepEqual([g.round, R.energy], [2, { AWA: 2, FIT: 3, FOC: 1, SPI: 2 }])
			if (key === 'again' && h?.kind === 'test') assert.ok(R.energy.FIT > 0)
			if (key === 'why-camp') assert.equal(g.round, 2, 'one good Traverse is enough')
		},
	})
	assert.ok(g.ended?.camp)
	// tomorrow: there, rewards allowed, everything back in the deck
	const c = finishDay(campaign, g)
	assert.deepEqual([c.location, c.camped], [g.inst[g.location].id, true])
	const next = newDay(daySetup(c, 5))
	const R = next.rangers[0]
	assert.deepEqual([R.fatigue.length, R.injuries, R.hand.length + R.deck.length, Object.values(next.inst).some((i) => i.zone === 'player' && i.kind !== 'role')], [0, 0, 30, false])
})

test('chapter 6: every other choice still gets to the end', () => {
	for (const awa of [1, 2]) for (const fit of [1, 2, 3]) for (const dodge of [false, true]) for (const to of [GROVE, '01380', '01377', '01383']) {
		const { shown } = follow({ awa, fit, dodge, to })
		assert.equal(shown.at(-1), 'free', `${awa} ${fit} ${dodge} ${to}`)
	}
	for (const early of ['traverse', 'rest'] as const) assert.equal(follow({ early }).shown.at(-1), 'free', early)
	const soon = follow({ campNow: true }).shown
	assert.ok(!soon.includes('new-deck') && soon.includes('day-over') && soon.at(-1) === 'free')
	assert.equal(follow({ stays: 2 }).shown.at(-1), 'free')
	assert.equal(follow({ onward: 2 }).shown.at(-1), 'free')
})

test('chapter 6: a day that ends early skips to the end, and a test called off goes back', () => {
	let g = start()
	const key = (k: string, picking: string | null = null) => placeKey(S, lessonAt(S, g, S.findIndex((s) => s.key === k), { picking }))
	g = tryApply(g, hunt(g)).g
	assert.equal(key('hunt'), 'hunt-energy')
	g = tryApply(g, { t: 'cancelTest' }).g
	for (const k of ['hunt-energy', 'hunt-draw']) assert.equal(key(k), 'hunt')
	for (const k of ['rest', 'choose']) assert.equal(key(k), 'work')
	g = tryApply(g, { t: 'endDay', reason: 'x' }).g
	assert.equal(key('hunt'), 'tomorrow')
})
