// Plays chapter 2, "Avoid and Remember", through the engine: the way it asks, and every other choice it leaves open.
import assert from 'node:assert/strict'
import test from 'node:test'
import { daySetup, tutorialCampaign } from '../campaign/campaign'
import { card } from '../data/data'
import { newDay, presence, testOptions, tryApply } from '../engine/engine'
import type { Game, Intent } from '../engine/types'
import { chapterOf, lessonAt, placeKey } from './chapters'

const C = chapterOf('avoid-remember')
const S = C.steps
const start = () => C.setup(newDay(daySetup(tutorialCampaign('Ash', C.key), C.seed)))
const uid = (g: Game, name: string) => Object.values(g.inst).find((i) => card(i.id).name === name)!.uid
const WOL = 'Prowling Wolhund'
const DOE = 'Sitka Doe'

interface Way {
	awa?: number
	fit?: number
	/** Discarded for Avoid. */
	card?: string
	insightful?: boolean
	/** Takes Persuasive and Insightful back. */
	again?: boolean
	dodge?: boolean
	/** Sends every card but the last to the bottom. */
	bury?: boolean
	/** Avoids the doe all the same. */
	doe?: boolean
	see?: (key: string, g: Game) => void
}
function follow(way: Way = {}) {
	let g = start()
	let k = 0
	let picking: string | null = null
	const shown: string[] = []
	const act = (it: Intent) => {
		const r = tryApply(g, it)
		assert.equal(r.err, null, `${S[k].key}: ${r.err}`)
		g = r.g
	}
	const commit = (energy: number, id?: string) => act({ t: 'commit', energy, discards: id ? [g.rangers[0].hand.indexOf(id)] : [], extra: 0, dodgeRole: S[k].key === 'traverse-draw' && way.dodge })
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
		if (t?.includes('.prompt')) assert.ok(h, `${s.key}: a prompt is open`)
		if (/in-way|energy"|commit/.test(t ?? '')) assert.equal(h?.kind, 'test', `${s.key}: a test is open`)
		if (typeof s.body === 'function') assert.doesNotMatch(s.body(g), /undefined|NaN/)
		if (s.next) k++
		else if (s.key === 'avoid' || s.key === 'traverse') picking = s.key
		else if (s.key === 'avoid-pick' || s.key === 'traverse-pick') {
			act({ t: 'test', ranger: 0, src: null, test: picking!, target: picking === 'traverse' ? g.location : uid(g, way.doe ? DOE : WOL) })
			picking = null
		} else if (s.key === 'avoid-other' || s.key === 'avoid-draw') commit(way.awa ?? 2, way.card)
		else if (s.key === 'traverse-draw') commit(way.fit ?? 2)
		else if (s.key === 'remember') act({ t: 'test', ranger: 0, src: null, test: 'remember' } as Intent)
		else if (s.key === 'remember-draw') commit(1, way.insightful === false ? undefined : '01093')
		else if (h?.kind === 'ask') act({ t: 'answer', yes: !!way.again })
		else if (h?.kind === 'scout') act({ t: 'scouted', top: way.bury ? h.cards.slice(-1) : h.cards, bottom: way.bury ? h.cards.slice(0, -1) : [] })
		else if (s.key === 'rest') act({ t: 'rest', ranger: 0 })
		else if (s.key === 'travel') act({ t: 'stay' })
		else assert.fail(`${s.key}: nobody told the test what to do`)
	}
	assert.fail(`stuck on ${S[k]?.key}`)
}
const SOMETIMES = ['avoid-other', 'persuasive', 'insightful', 'insightful-after', 'travel']

test('chapter 2: every step comes, in order', () => {
	const main = (l: string[]) => l.filter((k) => !SOMETIMES.includes(k))
	assert.deepEqual(main(follow().shown), main(S.map((s) => s.key)))
})

test('chapter 2: what each step says is true', () => {
	const seen: string[] = []
	let top = ''
	follow({
		card: '01105',
		see(key, g) {
			seen.push(key)
			const R = g.rangers[0]
			const h = g.queue[0]
			const wol = g.inst[uid(g, WOL)]
			const effort = () => [g.lastTest!.success, g.lastTest!.effort]
			if (key === 'hello') {
				assert.deepEqual([g.phase, g.round, g.queue.length, R.hand.length, R.fatigue.length], ['turns', 1, 0, 6, 0])
				assert.deepEqual(R.energy, { AWA: 2, FIT: 3, FOC: 1, SPI: 2 })
				assert.deepEqual(Object.values(g.inst).filter((i) => i.zone === 'reach' || i.zone === 'along').map((i) => card(i.id).name).sort(), [WOL, DOE])
			}
			if (key === 'wolhund') {
				assert.ok(!wol.exhausted)
				assert.match(card(wol.id).text!, /3 or more fatigue/)
			}
			if (key === 'cost') {
				assert.deepEqual([presence(g, wol.uid), presence(g, uid(g, DOE))], [2, 1])
				const t = tryApply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location }).g
				const q = t.queue[0]
				assert.ok(q.kind === 'test' && testOptions(t, q).fatigue === 3)
			}
			if (key === 'avoid-energy') assert.ok(h.kind === 'test' && h.diff === 2 && h.aspect === 'AWA' && testOptions(g, h).fatigue === 0)
			if (key === 'avoid-cards') for (const id of ['01105', '01001']) assert.ok(R.hand.includes(id) && card(id).icons?.conflict === 1)
			if (key === 'exhausted') assert.ok(wol.exhausted && g.lastTest!.success)
			if (key === 'in-way') assert.ok(h.kind === 'test' && testOptions(g, h).fatigue === 1)
			if (key === 'traverse-energy') assert.ok(h.kind === 'test' && h.diff === 1 && R.energy.FIT === 3)
			if (key === 'remember') assert.deepEqual([effort(), R.energy.FOC, R.fatigue.length], [[true, 2], 1, 1])
			if (key === 'remember-cards') assert.ok(h.kind === 'test' && h.diff === 1 && card('01093').icons?.reason === 1)
			if (key === 'scout') {
				assert.ok(h.kind === 'scout' && h.drawAfter === 1)
				assert.deepEqual([effort(), h.cards.length, new Set(h.cards).size], [[true, 3], 3, 3])
				top = h.cards[0]
			}
			if (key === 'drawn') assert.ok(R.hand.includes(top))
			if (key === 'rest') assert.equal(R.energy.SPI, 2)
			if (key === 'awake') assert.deepEqual([g.round, wol.exhausted, R.energy.AWA], [2, false, 2])
		},
	})
	for (const k of ['persuasive', 'scout', 'awake']) assert.ok(seen.includes(k), k)
	assert.ok(seen.includes('insightful') !== seen.includes('insightful-after'))
})

test('chapter 2: every other choice it offers still gets to the end', () => {
	for (const awa of [1, 2])
		for (const fit of [1, 2, 3])
			for (const c of [undefined, '01105', '01001'])
				for (const insightful of [false, true])
					for (const again of [false, true])
						for (const dodge of [false, true])
							for (const bury of [false, true]) {
								const { shown } = follow({ awa, fit, card: c, insightful, again, dodge, bury })
								assert.equal(shown.at(-1), 'free')
								assert.equal(shown.includes('persuasive'), c === '01105')
								assert.equal(shown.includes('travel'), fit === 3)
								assert.ok(shown.includes('scout'))
							}
	// the doe avoided, against its advice: still true to the table
	const { shown } = follow({ doe: true })
	assert.ok(shown.includes('avoid-other') && shown.at(-1) === 'free')
})

test('chapter 2 goes back when a test is called off, and says so when the wrong animal is tapped', () => {
	let g = start()
	const key = (k: string, picking: string | null = null) => placeKey(S, lessonAt(S, g, S.findIndex((s) => s.key === k), { picking }))
	assert.equal(key('avoid', 'avoid'), 'avoid-pick')
	assert.equal(key('avoid-pick'), 'avoid')
	g = tryApply(g, { t: 'test', ranger: 0, src: null, test: 'avoid', target: uid(g, DOE) }).g
	assert.equal(key('avoid-pick'), 'avoid-other')
	g = tryApply(g, { t: 'cancelTest' }).g
	assert.equal(key('avoid-other'), 'avoid')
	g = tryApply(g, { t: 'test', ranger: 0, src: null, test: 'avoid', target: uid(g, WOL) }).g
	assert.equal(key('avoid-pick'), 'avoid-energy')
	g = tryApply(g, { t: 'cancelTest' }).g
	for (const k of ['avoid-energy', 'avoid-cards', 'avoid-draw']) assert.equal(key(k), 'avoid')
	assert.equal(key('traverse-draw'), 'traverse')
	assert.equal(key('remember-draw'), 'remember')
})
