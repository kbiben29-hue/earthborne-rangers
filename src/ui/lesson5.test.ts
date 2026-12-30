// Plays chapter 5, "The wild acts on its own", through the engine: the way it asks, and the other choices it leaves open.
import assert from 'node:assert/strict'
import test from 'node:test'
import { daySetup, tutorialCampaign } from '../campaign/campaign'
import { card, CHALLENGE } from '../data/data'
import { newDay, testOptions, threshold, tryApply } from '../engine/engine'
import type { Game, Intent } from '../engine/types'
import { chapterOf, lessonAt, placeKey } from './chapters'

const C = chapterOf('wild')
const S = C.steps
const start = () => C.setup(newDay(daySetup(tutorialCampaign('Ash', C.key), C.seed)))
const inst = (g: Game, name: string) => Object.values(g.inst).find((i) => card(i.id).name === name)
const common = (g: Game, test: string, name?: string): Intent => ({ t: 'test', ranger: 0, src: null, test, ...(test === 'remember' ? {} : { target: name ? inst(g, name)!.uid : g.location }) }) as Intent

interface Way {
	spi?: number
	fit?: number
	dodge?: boolean
	help?: boolean
	/** Whom to connect with, against the advice. */
	friend?: string
	/** Tests made before the chapter asks: kind, target, energy. */
	early?: [string, string | undefined, number][]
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
		const helps = (id: string) => (card(id).icons as Record<string, number> | undefined)?.[h.approach]
		act({ t: 'commit', energy: Math.min(energy, g.rangers[0].energy[h.aspect]), discards: way.help ? g.rangers[0].hand.flatMap((id, i) => (helps(id) ? [i] : [])) : [], extra: 0, dodgeRole: way.dodge && testOptions(g, h).dodgeRole != null } as Intent)
	}
	const settle = () => {
		const h = g.queue[0]
		if (h?.kind === 'ask') act({ t: 'answer', yes: false })
		else if (h?.kind === 'scout') act({ t: 'scouted', top: h.cards, bottom: [] })
		else if (h?.kind === 'guide') act({ t: 'guideRead' })
		else return false
		return true
	}
	for (const [t, name, n] of way.early ?? []) {
		act(common(g, t, name))
		commit(n)
		while (settle());
	}
	for (let n = 0; n < 90; n++) {
		k = lessonAt(S, g, k, { picking })
		if (k >= S.length) return { g, shown }
		const s = S[k]
		const h = g.queue[0]
		if (h?.kind === 'ask') {
			settle()
			continue
		}
		shown.push(s.key)
		way.see?.(s.key, g)
		const t = s.target?.(g)
		assert.notEqual(t, null, `${s.key} points at nothing`)
		for (const u of t?.matchAll(/data-uid="(\d+)"/g) ?? []) assert.ok(g.inst[Number(u[1])], `${s.key}: its card is on the table`)
		if (t?.includes('.hurt')) assert.ok(g.rangers[0].injuries > 0)
		if (t?.includes('.prompt')) assert.ok(h, `${s.key}: a prompt is open`)
		if (/data-tut|commit/.test(t ?? '')) assert.equal(h?.kind, 'test', `${s.key}: a test is open`)
		if (typeof s.body === 'function') assert.doesNotMatch(s.body(g), /undefined|NaN|null/)
		if (s.next) k++
		else if (s.key === 'connect') picking = 'connect'
		else if (s.key === 'connect-pick') {
			act(common(g, 'connect', way.friend ?? 'Sitka Doe'))
			picking = null
		} else if (s.key === 'elsewhere' || s.key === 'connect-draw') commit(way.spi ?? 2)
		else if (s.key === 'remember') act(common(g, 'remember'))
		else if (s.key === 'remember-draw') commit(1)
		else if (s.key === 'scout') settle()
		else if (s.key === 'traverse') picking = 'traverse'
		else if (s.key === 'traverse-pick') {
			act(common(g, 'traverse'))
			picking = null
		} else if (s.key === 'traverse-draw') commit(way.fit ?? 3)
		else assert.fail(`${s.key}: nobody told the test what to do`)
	}
	assert.fail(`stuck on ${S[k]?.key}`)
}

test('chapter 5: every step comes, in order', () => {
	assert.deepEqual(follow().shown, S.map((s) => s.key).filter((k) => !['elsewhere', 'charged'].includes(k)))
})

test('chapter 5: what each step says is true', () => {
	const says = (key: string, g: Game) => {
		const b = S.find((s) => s.key === key)!.body
		return typeof b === 'string' ? b : b(g)
	}
	follow({
		see(key, g) {
			const R = g.rangers[0]
			const h = g.queue[0]
			const opt = h?.kind === 'test' ? testOptions(g, h) : null
			const sym = g.lastTest && CHALLENGE[g.lastTest.challenge].symbol
			const [doe, buck, wolf] = ['Sitka Doe', 'Sitka Buck', 'Prowling Wolhund'].map((n) => inst(g, n))
			if (key === 'hello') {
				assert.deepEqual([g.phase, g.round, g.queue.length, R.hand.length, R.fatigue.length, R.injuries], ['turns', 1, 0, 6, 0, 0])
				assert.deepEqual(R.energy, { AWA: 2, FIT: 3, FOC: 1, SPI: 2 })
				assert.deepEqual([doe!.zone, wolf!.zone, buck!.zone], ['reach', 'reach', 'along'])
				assert.equal(Object.values(g.inst).filter((i) => i.zone === 'reach' || i.zone === 'along').length, 3)
				assert.ok(!wolf!.exhausted)
			}
			if (key === 'reach') for (const n of ['Sitka Doe', 'Prowling Wolhund']) assert.equal(tested(g, 'connect', n).fatigue, 0)
			if (key === 'along') {
				assert.equal(tested(g, 'connect', 'Sitka Buck').fatigue, 3)
				assert.match(says(key, g), /costs 3 fatigue/)
				assert.equal(tested(g, 'traverse').fatigue, 4)
			}
			if (key === 'connect-energy') assert.ok(h.kind === 'test' && h.diff === 1 && opt!.fatigue === 0 && threshold(g, doe!.uid, 'prog') === 4)
			if (key === 'sun') assert.deepEqual([sym, g.lastTest!.success, doe!.progress], ['sun', true, 3])
			if (key === 'called') assert.equal(buck!.zone, 'reach')
			if (key === 'mountain') assert.equal(sym, 'mountain')
			if (key === 'hunt') assert.deepEqual([wolf!.exhausted, doe, R.injuries], [true, undefined, 0])
			if (key === 'harm') assert.equal(card(g.pathDiscard.at(-1)!).name, 'Sitka Doe')
			if (key === 'either') {
				assert.match(says(key, g), /5 progress or 3 harm/)
				assert.ok(R.hand.some((id) => /Strike/.test(card(id).text ?? '')))
			}
			if (key === 'in-way') {
				assert.equal(opt!.fatigue, 1)
				assert.match(says(key, g), /here: Sitka Buck\./)
			}
			if (key === 'crest') assert.deepEqual([sym, g.lastTest!.success], ['crest', true])
			if (key === 'quiet') assert.deepEqual([R.injuries, R.fatigue.length, wolf!.exhausted], [0, 1, true])
		},
	})
})
const tested = (g: Game, t: string, name?: string) => {
	const x = tryApply(g, common(g, t, name)).g
	const h = x.queue[0]
	assert.ok(h.kind === 'test')
	return testOptions(x, h)
}

test('chapter 5: a crest while the doe is there does injure you, near or far, even if the test failed', () => {
	for (const near of [false, true]) {
		let g = start()
		g.challenge = [9, ...g.challenge]
		if (near) g = tryApply(g, { t: 'manual', op: { op: 'move', uid: inst(g, 'Sitka Buck')!.uid, zone: 'reach' } } as Intent).g
		g = tryApply(g, common(g, 'remember')).g
		g = tryApply(g, { t: 'commit', energy: 1, discards: [], extra: 0 } as unknown as Intent).g
		assert.deepEqual([g.lastTest!.success, g.rangers[0].injuries], [false, 1])
	}
})

test('chapter 5: every other choice still gets to the end', () => {
	const yn = [false, true]
	for (const spi of [1, 2]) for (const fit of [1, 2, 3]) for (const dodge of yn) for (const help of yn) {
		const { shown } = follow({ spi, fit, dodge, help })
		assert.equal(shown.at(-1), 'free')
		for (const k of ['called', 'hunt', 'harm', 'quiet']) assert.ok(shown.includes(k), `${k} ${spi} ${fit} ${dodge} ${help}`)
	}
	for (const friend of ['Sitka Buck', 'Prowling Wolhund']) {
		const { shown } = follow({ friend })
		assert.ok(shown.includes('elsewhere') && shown.at(-1) === 'free', friend)
	}
	const T: [string, string | undefined, number][] = [['traverse', undefined, 3], ['remember', undefined, 1], ['avoid', 'Prowling Wolhund', 2], ['avoid', 'Sitka Doe', 2], ['connect', 'Sitka Buck', 2], ['connect', 'Sitka Doe', 1]]
	for (const a of T) {
		for (const help of yn) assert.equal(follow({ early: [a], help }).shown.at(-1), 'free')
		for (const b of T) if (b[0] !== a[0]) {
			const { shown, g } = follow({ early: [a, b], help: true })
			assert.equal(shown.at(-1), 'free')
			assert.equal(shown.includes('charged'), g.rangers[0].injuries > 0)
		}
	}
})

test('chapter 5 goes back when a test is called off', () => {
	let g = start()
	const key = (k: string, picking: string | null = null) => placeKey(S, lessonAt(S, g, S.findIndex((s) => s.key === k), { picking }))
	assert.equal(key('connect', 'connect'), 'connect-pick')
	g = tryApply(g, common(g, 'connect', 'Prowling Wolhund')).g
	assert.equal(key('connect-pick'), 'elsewhere')
	g = tryApply(g, { t: 'cancelTest' }).g
	for (const k of ['connect-pick', 'elsewhere', 'connect-energy', 'connect-draw']) assert.equal(key(k), 'connect')
	assert.equal(key('remember-draw'), 'remember')
	for (const k of ['traverse-pick', 'in-way', 'traverse-energy', 'traverse-draw']) assert.equal(key(k), 'traverse')
})
