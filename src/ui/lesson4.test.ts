// Plays chapter 4, "Getting hurt and recovering", through the engine: the way it asks, and every other choice it leaves open.
import assert from 'node:assert/strict'
import test from 'node:test'
import { daySetup, finishDay, tutorialCampaign } from '../campaign/campaign'
import { card, CHALLENGE } from '../data/data'
import { newDay, sufferFatigue, injure, testOptions, tryApply } from '../engine/engine'
import type { Game, Intent } from '../engine/types'
import { chapterOf, lessonAt, placeKey } from './chapters'

const C = chapterOf('hurt')
const S = C.steps
const camp = tutorialCampaign('Ash', C.key)
const start = () => C.setup(newDay(daySetup(camp, C.seed)))
const inst = (g: Game, name: string) => Object.values(g.inst).find((i) => card(i.id).name === name)
const own = (g: Game, name: string): Intent => ({ t: 'test', ranger: 0, src: inst(g, name)!.uid, test: 0 }) as Intent
const traverse = (g: Game, target = g.location): Intent => ({ t: 'test', ranger: 0, src: null, test: 'traverse', target }) as Intent

interface Way {
	pluck?: number
	fit?: number
	dodge?: boolean
	eat?: number
	/** Adds every card that helps, to every test. */
	help?: boolean
	/** Takes such a card back. */
	again?: boolean
	/** Done before the chapter asks: a Traverse with this much FIT, or all AWA spent on Avoid. */
	early?: number
	dozy?: boolean
	see?: (key: string, g: Game) => void
}
function follow(way: Way = {}) {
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
		const helps = (id: string) => (card(id).icons as Record<string, number> | undefined)?.[h.approach] && id !== '01003'
		act({ t: 'commit', energy, discards: way.help ? g.rangers[0].hand.flatMap((id, i) => (helps(id) ? [i] : [])) : [], extra: 0, dodgeRole: way.dodge && testOptions(g, h).dodgeRole != null } as Intent)
	}
	if (way.early) {
		act(traverse(g))
		commit(way.early)
	}
	if (way.dozy) {
		act({ t: 'test', ranger: 0, src: null, test: 'avoid', target: inst(g, 'Sitka Doe')!.uid } as Intent)
		commit(2)
	}
	for (let n = 0; n < 90; n++) {
		k = lessonAt(S, g, k, { picking })
		if (k >= S.length) return { g, shown }
		const s = S[k]
		const h = g.queue[0]
		if (h?.kind === 'ask') {
			act({ t: 'answer', yes: !!way.again })
			continue
		}
		shown.push(s.key)
		way.see?.(s.key, g)
		const t = s.target?.(g)
		assert.notEqual(t, null, `${s.key} points at nothing`)
		const u = t?.match(/data-uid="(\d+)"/)?.[1]
		if (u) assert.ok(g.inst[Number(u)], `${s.key}: its card is on the table`)
		if (t?.includes('.hurt')) assert.ok(g.rangers[0].injuries > 0, `${s.key}: the ✚ is there`)
		if (t?.includes('.prompt')) assert.ok(h, `${s.key}: a prompt is open`)
		if (/data-tut|commit/.test(t ?? '')) assert.equal(h?.kind, 'test', `${s.key}: a test is open`)
		if (typeof s.body === 'function') assert.doesNotMatch(s.body(g), /undefined|NaN/)
		if (s.next) k++
		else if (s.key === 'pluck') act(own(g, 'Sunberry Bramble'))
		else if (s.key === 'pluck-draw') commit(way.pluck ?? 2)
		else if (s.key === 'traverse') picking = 'traverse'
		else if (s.key === 'traverse-pick') {
			act(traverse(g))
			picking = null
		} else if (s.key === 'traverse-draw') commit(way.fit ?? 1)
		else if (s.key === 'rest') act({ t: 'rest', ranger: 0 })
		else if (s.key === 'travel') act({ t: 'stay' })
		else if (h?.kind === 'guide') act({ t: 'guideRead' })
		else if (s.key === 'eat') act(own(g, 'Hanging Gardens'))
		else if (s.key === 'eat-draw') commit(way.eat ?? 2)
		else assert.fail(`${s.key}: nobody told the test what to do`)
	}
	assert.fail(`stuck on ${S[k]?.key}`)
}
const SOMETIMES = ['elsewhere', 'lucky', 'travel']

test('chapter 4: every step comes, in order', () => {
	assert.deepEqual(follow().shown, S.map((s) => s.key).filter((k) => !SOMETIMES.includes(k)))
})

test('chapter 4: what each step says is true', () => {
	let deck = 0
	let back: string[] = []
	follow({
		see(key, g) {
			const R = g.rangers[0]
			const h = g.queue[0]
			const opt = h?.kind === 'test' ? testOptions(g, h) : null
			const t = g.lastTest
			if (key === 'hello') {
				assert.deepEqual([g.phase, g.round, g.queue.length, R.hand.length, R.fatigue.length, R.injuries], ['turns', 1, 0, 6, 3, 0])
				assert.deepEqual(R.energy, { AWA: 2, FIT: 3, FOC: 1, SPI: 2 })
				assert.deepEqual(Object.values(g.inst).filter((i) => i.zone === 'reach' || i.zone === 'along').map((i) => card(i.id).name), ['Sitka Doe', 'Sunberry Bramble'])
				back = R.fatigue.slice(1)
			}
			if (key === 'pluck-energy') {
				assert.ok(h.kind === 'test' && h.diff === 2 && h.aspect === 'AWA' && opt!.fatigue === 0)
				assert.match(card(inst(g, 'Sunberry Bramble')!.id).text!, /soothe 2 fatigue\. If you fail, this feature fatigues you/)
			}
			if (key === 'soothed') assert.deepEqual([R.fatigue.length, R.hand.length, back.every((id) => R.hand.includes(id))], [1, 8, true])
			if (key === 'in-way') assert.ok(h.kind === 'test' && h.diff === 1 && opt!.fatigue === 2)
			if (key === 'failed') assert.deepEqual([t!.success, t!.mod, t!.effort, CHALLENGE[t!.challenge].symbol, g.inst[g.location].progress, R.energy.FIT], [false, -1, 0, 'sun', 0, 2])
			if (key === 'injury') assert.equal(R.injuries, 1)
			if (key === 'lost') assert.deepEqual([R.fatigue.length, R.discard.length], [0, 3])
			if (key === 'rest') deck = R.deck.length
			if (key === 'toll') assert.deepEqual([g.round, R.fatigue.length, R.deck.length, R.energy.AWA, g.queue.length], [2, 1, deck - 2, 2, 0])
			if (key === 'eat-energy') assert.ok(h.kind === 'test' && h.diff === 1 && h.aspect === 'AWA' && opt!.fatigue === 0)
			if (key === 'healed') assert.deepEqual([t!.success, R.injuries, R.fatigue.length, R.discard.length], [true, 0, 0, 3])
		},
	})
})

test('chapter 4: a third injury and an empty deck end the day as it says, and tomorrow starts fresh', () => {
	const g = start()
	injure(g, 0, 2)
	assert.equal(g.endAfterTurn, undefined)
	injure(g, 0)
	assert.ok(!g.ended && g.endAfterTurn)
	const end = tryApply(g, { t: 'rest', ranger: 0 }).g
	assert.ok(end.ended)
	const next = finishDay({ ...camp, game: end }, end)
	assert.ok(next.rangers[0].deck.some((id) => card(id).name === 'Lingering Injury'))
	const day2 = newDay(daySetup(next, 1)).rangers[0]
	assert.deepEqual([day2.injuries, day2.fatigue.length, day2.discard.length, day2.deck.length + day2.hand.length], [0, 0, 0, next.rangers[0].deck.length])
	const tired = start()
	sufferFatigue(tired, 0, tired.rangers[0].deck.length)
	assert.ok(!tired.ended, 'exactly enough cards')
	sufferFatigue(tired, 0, 1)
	assert.ok(tired.ended)
})

test('chapter 4: every other choice it offers still gets to the end', () => {
	const yn = [false, true]
	for (const pluck of [1, 2])
		for (const fit of [1, 2, 3])
			for (const eat of [1, 2])
				for (const dodge of yn)
					for (const help of yn)
						for (const again of yn) {
							const { shown, g } = follow({ pluck, fit, eat, dodge, help, again })
							const hurt = fit === 1 && !help
							assert.equal(shown.at(-1), 'free')
							for (const k of ['failed', 'injury', 'lost', 'toll', 'healed']) assert.equal(shown.includes(k), hurt, `${k} ${fit} ${help}`)
							assert.equal(shown.includes('lucky'), !hurt)
							assert.equal(g.rangers[0].injuries, 0)
						}
	for (const early of [1, 2, 3]) assert.equal(follow({ early }).shown.at(-1), 'free')
	assert.ok(!follow({ dozy: true }).shown.includes('pluck'))
	// everything spent on something else first: no step asks for what can't be done
	const g = start()
	g.rangers[0].energy = { AWA: 0, FIT: 0, FOC: 0, SPI: 0 }
	for (const k of ['pluck', 'pluck-energy', 'pluck-draw', 'traverse', 'traverse-pick', 'in-way', 'traverse-draw']) assert.equal(placeKey(S, lessonAt(S, g, S.findIndex((s) => s.key === k))), 'third', k)
})

test('chapter 4 goes back when a test is called off, and says so when the bramble is tapped', () => {
	let g = start()
	const key = (k: string, picking: string | null = null) => placeKey(S, lessonAt(S, g, S.findIndex((s) => s.key === k), { picking }))
	g = tryApply(g, own(g, 'Sunberry Bramble')).g
	assert.equal(key('pluck'), 'pluck-energy')
	g = tryApply(g, { t: 'cancelTest' }).g
	for (const k of ['pluck-energy', 'pluck-draw']) assert.equal(key(k), 'pluck')
	assert.equal(key('traverse', 'traverse'), 'traverse-pick')
	assert.equal(key('traverse-pick'), 'traverse')
	g = tryApply(g, traverse(g, inst(g, 'Sunberry Bramble')!.uid)).g
	assert.equal(key('traverse-pick'), 'elsewhere')
	g = tryApply(g, { t: 'cancelTest' }).g
	for (const k of ['elsewhere', 'in-way', 'too-little', 'traverse-draw']) assert.equal(key(k), 'traverse')
})
