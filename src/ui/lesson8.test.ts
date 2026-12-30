// Plays chapter 8, "Getting around the app": the windows as the table would open and close them.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { daySetup, tutorialCampaign } from '../campaign/campaign'
import { card } from '../data/data'
import { newDay, tryApply } from '../engine/engine'
import type { Game } from '../engine/types'
import { chapterOf, lessonAt } from './chapters'
import type { LessonUI } from './lesson'
import { ASK, LOG, LOOK, MAP, MENU, PILE, REF, SENSOR } from './lesson8'

const C = chapterOf('around')
const S = C.steps
const start = () => C.setup(newDay(daySetup(tutorialCampaign('Ash', C.key), C.seed)))
const ui = (windows: string[] = [], minimized: string[] = []): LessonUI => ({ picking: null, windows, minimized })
const lay = (g: Game) => {
	const r = tryApply(g, { t: 'play', ranger: 0, hand: g.rangers[0].hand.indexOf(SENSOR) })
	assert.equal(r.err, null)
	return r.g
}
/** The step shown, coming from this one. */
const at = (key: string, g: Game, u = ui()) => S[lessonAt(S, g, S.findIndex((s) => s.key === key), u)].key

test('chapter 8: every step comes, in order', () => {
	const g = start()
	const played = lay(g)
	const moves: Record<string, [Game, LessonUI]> = {
		hold: [g, ui([LOOK])],
		drag: [played, ui()],
		undo: [g, ui()],
		pile: [g, ui([PILE])],
		'pile-min': [g, ui([], [PILE])],
		pill: [g, ui([PILE])],
		ref: [g, ui([REF])],
		log: [g, ui([LOG])],
		menu: [g, ui([MENU])],
		'menu-map': [g, ui([MAP])],
		ask: [g, ui([ASK])],
	}
	let k = 0
	let state: [Game, LessonUI] = [g, ui()]
	const shown: string[] = []
	for (let n = 0; n < 60; n++) {
		k = lessonAt(S, ...([state[0], k, state[1]] as const))
		const s = S[k]
		shown.push(s.key)
		if (k === S.length - 1) break
		if (moves[s.key]) state = moves[s.key]
		else if (s.key.endsWith('-close')) state = [state[0], ui()]
		else k++
	}
	assert.deepEqual(shown, S.map((s) => s.key))
})

test('chapter 8: what each step says is true', () => {
	const g = start()
	assert.deepEqual([g.phase, g.round, g.queue.length], ['turns', 1, 0])
	assert.ok(Object.values(g.inst).some((i) => card(i.id).name === 'Sitka Doe' && i.zone === 'reach'))
	assert.deepEqual([card(SENSOR).name, card(SENSOR).cost, card(SENSOR).aspect], ['Boundary Sensor', 1, 'FIT'])
	assert.equal(lay(g).queue.length, 0)
	const R = g.rangers[0]
	assert.equal(R.discard.length, 3)
	assert.equal(R.hand.length + R.deck.length + R.discard.length + R.fatigue.length, 30)
	assert.ok(g.log.length > 1)
})

test('chapter 8: other ways through never get stuck', () => {
	const g = start()
	// the pile closed instead of minimized, or a reload while it was: tap it again
	assert.equal(at('pile-min', g), 'pile')
	assert.equal(at('pill', g), 'pile')
	// a card of the pile held to read it: the pile is still there under it
	assert.equal(at('pile-min', g, ui([PILE, LOOK])), 'pile-min')
	// the menu closed again; the map reached without waiting for the words
	assert.equal(at('menu-map', g), 'menu')
	assert.equal(at('menu', g, ui([MAP])), 'map-close')
	// a reload closes every window
	for (const s of S.filter((x) => x.key.endsWith('-close'))) assert.notEqual(at(s.key, g), s.key)
	// no FIT left for the sensor (undo has nothing to take back either)
	const poor = structuredClone(g)
	poor.rangers[0].energy.FIT = 0
	assert.equal(at('drag', poor), 'pile')
	// after a reload there is nothing to undo: Next is there
	assert.equal(at('undo', lay(g)), 'undo')
	assert.ok(S.find((s) => s.key === 'undo')!.next)
})

test('chapter 8: the windows and buttons it names are there', () => {
	const src = ['Board.tsx', 'AskGemini.tsx'].map((f) => readFileSync(join(import.meta.dirname, f), 'utf8')).join('\n')
	for (const w of [LOOK, REF, LOG, MENU, MAP, ASK]) assert.ok(src.includes(`<Drawer title="${w}"`), w)
	assert.ok(src.includes(`name="${PILE}"`))
	for (const s of S)
		for (const [, a, v] of (s.target?.(start()) ?? '').matchAll(/\[(title|data-tut)="([^"]+)"\]/g)) assert.ok(src.includes(`${a}="${v}"`), `${s.key}: ${v}`)
	// a note over a window has no buttons, so it must end by what the player does
	for (const s of S.filter((x) => x.over)) assert.ok(s.done && !s.next, s.key)
})
