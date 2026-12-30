// Plays chapter 7, "Between days": the campaign page's steps as the page would show them, then the table through the engine.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { daySetup, finishDay, tutorialCampaign, type Campaign } from '../campaign/campaign'
import { card } from '../data/data'
import { newDay, threshold, tryApply } from '../engine/engine'
import type { Game, Intent } from '../engine/types'
import { canGoOn, chapterOf, lessonAt, practiceCampaign, stepCount } from './chapters'
import { MISSION, OUT, REWARD, type CampUI } from './lesson7'

const C = chapterOf('between')
const CAMP = C.camp!.steps
const S = C.steps
const fresh = (): CampUI => ({ open: [], deck: false, out: false, reading: false, read: false })
const swap = (c: Campaign, out = OUT): Campaign => {
	const deck = c.rangers[0].deck.slice()
	deck.splice(deck.indexOf(out), 1)
	return { ...c, rangers: [{ ...c.rangers[0], deck: [...deck, REWARD] }] }
}

/** Follows the page's steps to "Start day 2". */
function page(see?: (key: string, c: Campaign) => void) {
	let c = practiceCampaign(C, 'Ash')
	const ui = fresh()
	let k = 0
	const shown: string[] = []
	for (let n = 0; n < 100; n++) {
		k = lessonAt(CAMP, c, k, ui)
		const s = CAMP[k]
		shown.push(s.key)
		see?.(s.key, c)
		if (s.next) k++
		else if (s.key.endsWith('-open')) ui.open.push(s.key.slice(0, -5))
		else if (s.key === 'deck') ui.deck = true
		else if (s.key === 'out') ui.out = true
		else if (s.key === 'in') {
			c = swap(c)
			ui.out = false
		} else if (s.key === 'entry') ui.read = true
		else if (s.key === 'start') return { c, shown }
		else assert.fail(s.key)
	}
	assert.fail(`stuck on ${CAMP[k].key}`)
}
/** Follows the table's steps to the end. */
function day(c: Campaign, see?: (key: string, g: Game) => void) {
	let g = C.setup(newDay(daySetup(c, C.seed)))
	let k = 0
	const shown: string[] = []
	const act = (it: Intent) => {
		const r = tryApply(g, it)
		assert.equal(r.err, null, `${S[k].key}: ${r.err}`)
		g = r.g
	}
	for (let n = 0; n < 50; n++) {
		k = lessonAt(S, g, k)
		if (k >= S.length) return { g, shown }
		const s = S[k]
		shown.push(s.key)
		see?.(s.key, g)
		if (s.next) k++
		else if (s.key === 'play-reward') act({ t: 'play', ranger: 0, hand: g.rangers[0].hand.indexOf(REWARD) } as Intent)
		else if (s.key === 'choose-trail') {
			const h = g.queue[0]
			assert.ok(h.kind === 'choose' && h.options.includes(g.location))
			act({ t: 'choose', uids: [g.location] })
		} else assert.fail(s.key)
	}
	assert.fail(`stuck on ${S[k].key}`)
}

test('chapter 7: every step comes, in order, on the page and on the table', () => {
	const p = page()
	assert.deepEqual(p.shown, CAMP.map((s) => s.key))
	// (only one trail on the table: nothing to choose)
	assert.deepEqual(day(p.c).shown, S.map((s) => s.key).filter((k) => k !== 'choose-trail'))
	// one place is saved for both parts
	assert.equal(new Set([...CAMP, ...S].map((s) => s.key)).size, stepCount(C))
})

test('chapter 7: what each step says is true', () => {
	const { c } = page((key, c) => {
		const R = c.rangers[0]
		if (key === 'days') assert.deepEqual([c.day, c.history.length, c.camped], [2, 1, true])
		if (key === 'place') assert.deepEqual([card(c.location).name, c.terrain], ["Ancestor's Grove", 'old_growth'])
		if (key === 'mission') assert.deepEqual(c.missions.map((m) => [m.id, m.side]), [[MISSION, 'A']])
		if (key === 'event') assert.equal(c.events.length, 1)
		if (key === 'reward') assert.ok(c.rewards.includes(REWARD) && !R.deck.includes(REWARD))
		if (key === 'out') {
			assert.equal(R.deck.length, 30)
			assert.deepEqual([card(OUT).cost, card(OUT).aspect, card(R.aspect).aspects!.FIT], [3, 'FIT', 3])
		}
		if (key === 'swapped') assert.equal(R.deck.length, 30)
	})
	const { g } = day(c, (key, g) => {
		if (key === 'table') assert.deepEqual([g.phase, g.round, g.queue.length, g.rangers[0].hand.length], ['turns', 1, 0, 6])
		if (key === 'mission-here') assert.ok(g.missions.some((u) => g.inst[u].id === MISSION))
		if (key === 'play-reward') assert.deepEqual([card(REWARD).cost, g.rangers[0].energy.FIT], [1, 3])
		if (key === 'worth-it') assert.deepEqual([g.inst[g.location].progress, threshold(g, g.location, 'prog')], [3, 4])
	})
	// what the last steps promise: tomorrow the mission, the event, the reward and the deck are still there
	const next = finishDay(c, tryApply(g, { t: 'endDay', reason: 'x' }).g)
	assert.deepEqual([next.day, next.missions.length, next.events, next.rewards], [3, 1, c.events, c.rewards])
	assert.equal(next.rangers[0].deck.filter((id) => id === REWARD).length, 1)
})

test('chapter 7: other choices on the page still get to the end', () => {
	const c = practiceCampaign(C, 'Ash')
	// the day started without the swap, with the mission taken off the list
	assert.deepEqual(day(c).shown, ['table', 'mission-here', 'tonight', 'free'])
	assert.deepEqual(day({ ...c, missions: [] }).shown, ['table', 'tonight', 'free'])
	for (const id of new Set(c.rangers[0].deck)) assert.ok(day(swap(c, id)).shown.includes('worth-it'), card(id).name)
	// a part closed again, or a card put back, goes back a step; nothing loops
	const at = (key: string, ui: Partial<CampUI>, x = c) => CAMP[lessonAt(CAMP, x, CAMP.findIndex((s) => s.key === key), { ...fresh(), ...ui })].key
	assert.equal(at('mission', {}), 'missions-open')
	assert.equal(at('in', { open: ['rangers'], deck: true }), 'out')
	assert.equal(at('out', { open: ['rangers'] }), 'deck')
	assert.equal(at('out', {}), 'rangers-open')
	assert.equal(at('swapped', {}, swap(c)), 'rangers-open')
	assert.equal(at('rangers-open', { open: ['rangers'] }, swap(c)), 'swapped')
	assert.equal(at('entry', { open: ['guide'], read: true, reading: true }), 'entry')
	assert.equal(at('mission', { open: ['missions'] }, { ...c, missions: [] }), 'events-open')
	assert.equal(at('out', { open: ['rangers'], deck: true }, { ...c, rangers: [{ ...c.rangers[0], deck: c.rangers[0].deck.filter((id) => id !== OUT) }] }), 'out')
})

test('chapter 7: its steps point at things the campaign page has', () => {
	const ui = readFileSync(join(import.meta.dirname, 'Screens.tsx'), 'utf8')
	const c = practiceCampaign(C, 'Ash')
	for (const s of CAMP) {
		const t = s.target?.(c) ?? ''
		for (const [, k] of t.matchAll(/data-guide="([\w-]+)"/g)) assert.ok(ui.includes(`data-guide="${k}"`) || ui.includes(`fold('${k}')`), `${s.key}: ${k}`)
		for (const [, k] of t.replace(/\[[^\]]*\]/g, '').matchAll(/\.([\w-]+)/g)) assert.ok(k === 'hand-card' || new RegExp(`className="[^"]*\\b${k}\\b`).test(ui), `${s.key}: ${k}`)
	}
})

test('chapter 7: Home goes on with it from the page or the table, and not once the day is over', () => {
	const c = practiceCampaign(C, 'Ash')
	const g = C.setup(newDay(daySetup(c, C.seed)))
	assert.deepEqual([canGoOn(c), canGoOn({ ...c, game: g }), canGoOn({ ...c, game: tryApply(g, { t: 'endDay', reason: 'x' }).g })], [true, true, false])
	assert.equal(canGoOn(tutorialCampaign('Ash', 'travel')), false)
	assert.equal(canGoOn({ ...c, tutorial: undefined }), false)
})
