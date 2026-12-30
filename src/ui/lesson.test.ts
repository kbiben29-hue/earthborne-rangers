// Plays the tutorial's stacked first day through the engine, the way the lesson asks and the ways a beginner might wander off.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { daySetup, tutorialCampaign } from '../campaign/campaign'
import { card, CHALLENGE } from '../data/data'
import { canTravel, newDay, presence, testOptions, threshold, tryApply } from '../engine/engine'
import type { Game, Intent } from '../engine/types'
import { chapterAfter, chapterDue, chapterOf, CHAPTERS, learnedFrom, lessonAt, placeFrom, placeKey, practiceCampaign, type Chapter } from './chapters'
import { LESSON } from './lesson'

const start = (c = CHAPTERS[0]) => c.setup(newDay(daySetup(practiceCampaign(c, 'Ash'), c.seed)))
const uid = (g: Game, name: string) => Object.values(g.inst).find((i) => card(i.id).name === name)!.uid
const HY = 'Hy Pimpot, Chef'
const at = (key: string) => LESSON.findIndex((s) => s.key === key)

interface Way {
	fit?: number
	spi?: number
	meticulous?: boolean
	/** Takes Meticulous back. */
	again?: boolean
	dodge?: boolean
	/** Takes Hy's mission. */
	help?: boolean
	/** Looks at the table when a step shows. */
	see?: (key: string, g: Game) => void
}
/** Follows the lesson to its end, and returns the steps it showed. */
function follow(way: Way = {}) {
	let g = start()
	let k = 0
	let picking: string | null = null
	const shown: string[] = []
	const act = (it: Intent) => {
		const r = tryApply(g, it)
		assert.equal(r.err, null, `${LESSON[k].key}: ${r.err}`)
		g = r.g
	}
	for (let n = 0; n < 80; n++) {
		k = lessonAt(LESSON, g, k, { picking })
		if (k >= LESSON.length) return { g, shown }
		const s = LESSON[k]
		const h = g.queue[0]
		const hand = g.rangers[0].hand
		shown.push(s.key)
		way.see?.(s.key, g)
		// what it points at is there
		const t = s.target?.(g)
		assert.notEqual(t, null, `${s.key} points at nothing`)
		const u = t?.match(/data-uid="(\d+)"/)?.[1]
		if (u) assert.ok(g.inst[Number(u)], `${s.key}: its card is on the table`)
		const c = t?.match(/data-card="(\d+)"/)?.[1]
		if (c) assert.ok(hand.includes(c), `${s.key}: its card is in the hand`)
		if (t?.includes('.prompt')) assert.ok(h, `${s.key}: a prompt is open`)
		if (/in-way|energy"|commit/.test(t ?? '')) assert.equal(h?.kind, 'test', `${s.key}: a test is open`)
		if (s.next) k++
		else if (s.key === 'hand') act({ t: 'keep', ranger: 0 })
		else if (h?.kind === 'guide') act({ t: 'guideRead' })
		else if (s.key === 'meticulous') act({ t: 'answer', yes: !!way.again })
		else if (s.key === 'offer') act({ t: 'answer', yes: !!way.help, pick: way.help ? 0 : 1 })
		else if (s.key === 'traverse' || s.key === 'connect') picking = s.key
		else if (s.key === 'pick' || s.key === 'connect2') {
			act({ t: 'test', ranger: 0, src: null, test: picking!, target: s.key === 'pick' ? g.location : uid(g, HY) })
			picking = null
		} else if (s.key === 'draw') act({ t: 'commit', energy: way.fit ?? 2, discards: way.meticulous ? [hand.indexOf('01101')] : [], extra: 0, dodgeRole: way.dodge })
		else if (s.key === 'connect4') act({ t: 'commit', energy: way.spi ?? 2, discards: [], extra: 0 })
		else if (s.key === 'gear') act({ t: 'play', ranger: 0, hand: hand.indexOf('01042') })
		else if (s.key === 'rest') act({ t: 'rest', ranger: 0 })
		else if (s.key === 'travel') act({ t: 'stay' })
		else assert.fail(`${s.key}: nobody told the test what to do`)
	}
	assert.fail(`stuck on ${LESSON[k]?.key}`)
}
/** The steps only some ways of playing bring up. */
const SOMETIMES = ['meticulous', 'gear-later']

test('the lesson: every step comes, in order, and points at something', () => {
	assert.deepEqual(follow().shown, LESSON.map((s) => s.key).filter((k) => !SOMETIMES.includes(k)))
})

test('the lesson: what each step says is true', () => {
	const seen: string[] = []
	const { g } = follow({
		see(key, g) {
			seen.push(key)
			const R = g.rangers[0]
			const loc = g.inst[g.location]
			const doe = () => uid(g, 'Sitka Doe')
			const h = g.queue[0]
			if (key === 'location') assert.deepEqual([card(loc.id).name, loc.progress, threshold(g, loc.uid, 'prog')], ['Lone Tree Station', 0, 3])
			if (key === 'weather') assert.equal(card(g.inst[g.weather[0]].id).name, 'A Perfect Day')
			if (key === 'guide') assert.ok(h.kind === 'guide' && h.entry === '2')
			if (key === 'doe') assert.deepEqual([g.inst[doe()].zone, presence(g, doe())], ['reach', 1])
			if (key === 'inway') assert.ok(h.kind === 'test' && testOptions(g, h).fatigue === 1 && testOptions(g, h).dodgeRole != null)
			if (key === 'commit') assert.ok(h.kind === 'test' && h.diff === 1 && R.energy.FIT === 3)
			if (key === 'icons') assert.ok(R.hand.includes('01101'))
			if (key === 'result') {
				const t = g.lastTest!
				assert.deepEqual([t.success, t.mod, t.effort, CHALLENGE[t.challenge].symbol], [true, 1, 3, 'mountain'])
				assert.equal(loc.progress, t.effort + 1)
			}
			if (key === 'fatigue') assert.equal(R.fatigue.length, 1)
			if (key === 'gear') assert.ok(card('01042').cost === 1 && card('01042').aspect === 'FIT' && R.energy.FIT === 1)
			if (key === 'connect3') assert.ok(h.kind === 'test' && h.diff === 2 && testOptions(g, h).fatigue === 0 && threshold(g, uid(g, HY), 'prog') === 2 && R.energy.SPI === 2)
			if (key === 'rest') assert.equal(Object.values(R.energy).reduce((a, b) => a + b), 3)
			if (key === 'travel') assert.equal(canTravel(g), null)
			if (key === 'refresh') assert.deepEqual([g.round, R.energy], [2, { AWA: 2, FIT: 3, FOC: 1, SPI: 2 }])
			if (key === 'obstacle') {
				const t = uid(g, 'Overgrown Thicket')
				assert.equal(g.inst[t].zone, 'along')
				assert.match(canTravel(g)!, /obstacle/)
			}
		},
	})
	assert.ok(seen.includes('obstacle'))
	const last = LESSON.at(-1)!.body
	assert.ok(typeof last === 'function' && /has the progress it needs/.test(last(g)))
})

test('the lesson: every other choice it offers still gets to the end', () => {
	for (const fit of [1, 2, 3])
		for (const spi of [1, 2])
			for (const [meticulous, again] of [[false, false], [true, false], [true, true]])
				for (const dodge of [false, true])
					for (const help of [false, true]) {
						const { shown } = follow({ fit, spi, meticulous, again, dodge, help })
						assert.equal(shown.at(-1), 'free')
						assert.equal(shown.includes('meticulous'), meticulous)
						assert.equal(shown.includes('fatigue'), !dodge || again)
						assert.ok(shown.includes('offer'))
						// all 3 FIT spent: the gear has to wait, instead of a step that can't be done
						assert.equal(shown.includes('gear-later'), fit === 3)
						assert.equal(shown.includes('gear'), fit < 3)
					}
})

test('the lesson goes back when a test is called off', () => {
	let g = start()
	g = tryApply(g, { t: 'keep', ranger: 0 }).g
	while (g.queue[0]?.kind === 'guide') g = tryApply(g, { t: 'guideRead' }).g
	const key = (k: string, picking: string | null = null) => placeKey(LESSON, lessonAt(LESSON, g, at(k), { picking }))
	assert.equal(key('traverse'), 'traverse')
	assert.equal(key('traverse', 'connect'), 'traverse') // the wrong button
	assert.equal(key('traverse', 'traverse'), 'pick')
	assert.equal(key('pick'), 'traverse') // Cancel while aiming
	g = tryApply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location }).g
	assert.equal(key('pick'), 'inway')
	assert.equal(key('draw'), 'draw')
	g = tryApply(g, { t: 'cancelTest' }).g
	for (const k of ['inway', 'commit', 'icons', 'draw']) assert.equal(key(k), 'traverse')
	for (const k of ['connect2', 'connect3', 'connect4']) assert.equal(key(k), 'connect')
})

test('the place in the lesson is saved by key, and old numbers still work', () => {
	for (const { steps } of CHAPTERS) {
		assert.equal(new Set(steps.map((s) => s.key)).size, steps.length)
		steps.forEach((s, k) => assert.equal(placeFrom(steps, placeKey(steps, k)), k, s.key))
		assert.equal(placeFrom(steps, placeKey(steps, steps.length)), steps.length)
	}
	// numbers as saved before 2026-12-29
	const was: [string, string][] = [['0', 'hello'], ['8', 'hand'], ['14', 'traverse'], ['20', 'result'], ['22', 'gear'], ['23', 'gear2'], ['29', 'rest'], ['33', 'free']]
	for (const [n, key] of was) assert.equal(placeFrom(LESSON, n), at(key), n)
	for (const over of ['34', '99', null, 'no-such-step']) assert.equal(placeFrom(LESSON, over), LESSON.length)
})

test('the lesson: the fatigue step names what the fatigue came from', () => {
	const says = (way: Way) => {
		let body = ''
		follow({
			...way,
			see(key, g) {
				const b = LESSON[at('fatigue')].body
				if (key === 'fatigue' && typeof b === 'function') body = b(g)
			},
		})
		return [/Sitka Doe/.test(body), /Meticulous/.test(body)]
	}
	assert.deepEqual(says({}), [true, false])
	assert.deepEqual(says({ meticulous: true, again: true }), [true, true])
	assert.deepEqual(says({ meticulous: true, again: true, dodge: true }), [false, true])
})

test('the lesson points at things the table really has', () => {
	const ui = readdirSync(import.meta.dirname).filter((f) => f.endsWith('.tsx')).map((f) => readFileSync(join(import.meta.dirname, f), 'utf8')).join('\n')
	for (const c of CHAPTERS)
		for (const s of c.steps)
			for (const cls of s.target?.(start(c))?.replace(/\[[^\]]*\]/g, '').match(/\.[\w-]+/g) ?? [])
				assert.match(ui, new RegExp(`className=[{"\`][^>]*\\b${cls.slice(1)}\\b`), `${s.key}: nothing on the table is a ${cls}`)
})

test('chapters: played in turn, ticked, and old practice days are the first one', () => {
	assert.equal(new Set(CHAPTERS.map((c) => c.key)).size, CHAPTERS.length)
	assert.equal(CHAPTERS[0].key, 'first-round') // saved on players' devices
	for (const k of [undefined, 'gone']) assert.equal(chapterOf(k), CHAPTERS[0])
	for (const c of CHAPTERS) {
		assert.equal(chapterOf(tutorialCampaign('Ash', c.key).chapter), c)
		assert.deepEqual(start(c), start(c), `${c.key}: always the same table`)
		// its last step is the one that offers what to do next
		assert.ok(c.steps.at(-1)!.next, c.key)
	}
	const all = ['a', 'b', 'c'].map((key): Chapter => ({ ...CHAPTERS[0], key }))
	assert.equal(chapterAfter(all[0], all), all[1])
	assert.equal(chapterAfter(all[2], all), undefined)
	assert.equal(chapterDue([], all), all[0])
	assert.equal(chapterDue(['a', 'c'], all), all[1])
	assert.equal(chapterDue(['c', 'b', 'a'], all), undefined)
	assert.deepEqual(learnedFrom('{"done":["a",3],"name":"Ash"}'), { done: ['a'], name: 'Ash' })
	for (const bad of [null, '', 'null', '[]', '{"done":1}']) assert.deepEqual(learnedFrom(bad), { done: [], name: '' })
})
