// The tutorial's eighth chapter, "Getting around the app" (chapters.ts lists them all): nothing about the rules, only how to handle the table and its
// windows. Its steps look at `LessonUI.windows` / `minimized` (popup.tsx); a step with `over` is a small note on top of the open window.
import { card } from '../data/data'
import { tryApply } from '../engine/engine'
import type { Game, Intent } from '../engine/types'
import { tileOf, type LessonStep, type LessonUI } from './lesson'
import { idOf, take } from './lesson2'

const DOE = 'Sitka Doe'
export const SENSOR = '01042'
const HAND = [SENSOR, '01101', '01001', '01105', '01008', '01048']
/** Something to look at in the discard pile. */
const DISCARD = ['01056', '01093', '01043']

/** A quiet first turn: a doe and a bramble within reach, three cards in the discard pile. */
export function aroundSetup(g0: Game): Game {
	let g = g0
	const act = (it: Intent) => {
		const r = tryApply(g, it)
		if (r.err) throw new Error(r.err)
		g = r.g
	}
	const R = g.rangers[0]
	const all = [...R.hand, ...R.deck]
	R.hand = take(all, HAND)
	R.discard = [...R.discard, ...take(all, DISCARD)]
	R.deck = all
	// no predators: the station's arrival would shuffle the deck
	const calm = g.pathDeck.filter((id) => !/predator/i.test(card(id).traits ?? ''))
	g.pathDeck = [...take(calm, [idOf(DOE), idOf('Sunberry Bramble')]), ...calm]
	act({ t: 'keep', ranger: 0 })
	while (g.queue[0]?.kind === 'guide') act({ t: 'guideRead' })
	return g
}

// The windows' names (`name`, or else `title`, of their <Drawer>)
export const LOOK = 'Card'
export const PILE = 'Pile'
export const REF = 'Reference card'
export const LOG = 'Log'
export const MENU = 'Menu'
export const MAP = 'Map'
export const ASK = 'Ask'

const isOpen = (w: string) => (_: Game, ui: LessonUI) => !!ui.windows?.includes(w)
const isShut = (w: string) => (_: Game, ui: LessonUI) => !ui.windows?.includes(w)
const isMin = (w: string, ui: LessonUI) => !!ui.minimized?.includes(w)
const held = (g: Game) => g.rangers[0].hand.includes(SENSOR)

export const AROUND: LessonStep[] = [
	{
		key: 'hello',
		title: 'Getting around the app',
		body: 'No new rules here: this chapter is about the table itself. How to read any card, put windows away, take a move back and find help.',
		next: true,
	},
	{
		key: 'hold',
		title: 'Hold to read',
		body: 'A quick tap on a card shows what you can do with it. To read it, hold your finger on it. Hold the Sitka Doe.',
		target: (g) => tileOf(g, DOE),
		done: isOpen(LOOK),
		todo: 'Hold the doe for a moment',
	},
	{
		key: 'hold-close',
		title: 'Swipe it away',
		body: 'Swipe right, anywhere. That closes any window.',
		over: true,
		done: isShut(LOOK),
	},
	{
		key: 'drag',
		title: 'Drag to play',
		body: 'Cards in your hand work the same way: hold one to read it. To play one, drag it up onto the table. A green glow means you can play it now. Drag Boundary Sensor up (1 FIT).',
		target: () => `.hand.fan [data-card="${SENSOR}"]`,
		done: (g) => !held(g),
		skip: (g) => held(g) && g.rangers[0].energy.FIT < 1,
		todo: 'Drag it onto the table',
	},
	{
		key: 'undo',
		title: 'Take it back',
		body: 'Changed your mind? Tap ↶. The card is back in your hand and so is your energy. You can go back many moves. Try it, or tap Next.',
		target: () => '.topbar [title="Undo"]',
		next: true,
		done: held,
	},
	{
		key: 'pile',
		title: 'Look through a pile',
		body: 'You can look through any discard pile, any time. Tap yours.',
		target: () => '[data-anchor="discard-0"]',
		done: isOpen(PILE),
		todo: 'Tap your discard pile',
	},
	{
		key: 'pile-min',
		title: 'Put it aside',
		body: 'Need to see the table, but not done here? Tap Minimize.',
		target: () => '.drawer-body > .min-btn',
		over: true,
		done: (_, ui) => isMin(PILE, ui),
		back: (_, ui) => (ui.windows?.includes(PILE) ? null : 'pile'),
	},
	{
		key: 'pill',
		title: 'It waits here',
		body: 'Every window can wait like this, even one that asks you to choose. Tap it to get the pile back.',
		target: () => '.pop-pill',
		done: isOpen(PILE),
		back: (_, ui) => (isMin(PILE, ui) ? null : 'pile'),
		todo: 'Tap the small button',
	},
	{
		key: 'pile-close',
		title: 'Just as you left it',
		body: 'Swipe right to close it.',
		over: true,
		done: isShut(PILE),
	},
	{
		key: 'ref',
		title: 'Reference cards',
		body: 'Forgot a rule? The top card sums up the four tests, the one under it the order of a round. Tap one.',
		target: () => '.siderail .ref-card',
		done: isOpen(REF),
		todo: 'Tap a reference card',
	},
	{
		key: 'ref-close',
		title: 'Always at hand',
		body: 'Swipe right when you are done reading.',
		over: true,
		done: isShut(REF),
	},
	{
		key: 'log',
		title: 'What just happened?',
		body: 'When a lot happens at once, the log tells you what, line by line. Tap ☷.',
		target: () => '.topbar [title="Log"]',
		done: isOpen(LOG),
		todo: 'Tap ☷',
	},
	{
		key: 'log-close',
		title: 'The log',
		body: 'The newest line is at the top. Swipe right to close it.',
		over: true,
		done: isShut(LOG),
	},
	{
		key: 'menu',
		title: 'The menu',
		body: 'Everything else is in the menu. Tap ☰.',
		target: () => '.topbar [title="Menu"]',
		done: (_, ui) => !!ui.windows?.some((w) => w === MENU || w === MAP),
		todo: 'Tap ☰',
	},
	{
		key: 'menu-map',
		title: 'Find your way',
		body: 'Tap Map. The buttons further down change the game by hand: you rarely need them.',
		target: () => '.drawer-body [data-tut="map"]',
		over: true,
		done: isOpen(MAP),
		back: (_, ui) => (ui.windows?.includes(MENU) ? null : 'menu'),
	},
	{
		key: 'map-close',
		title: 'The valley',
		body: 'The lines between places are the paths you can travel. Swipe right to close it.',
		over: true,
		done: isShut(MAP),
	},
	{
		key: 'ask',
		title: 'Ask a question',
		body: 'Stuck? Ask about a card, a choice or what just happened. An AI, Google’s Gemini, looks at your table and answers. Tap Ask.',
		target: () => '.siderail .ask-btn',
		done: isOpen(ASK),
		todo: 'Tap Ask',
	},
	{
		key: 'ask-close',
		title: 'Only if you like',
		body: 'It needs a free key from Google, once. It can be wrong. Swipe right to close it.',
		over: true,
		done: isShut(ASK),
	},
	{
		key: 'friend',
		title: 'Play with a friend',
		body: 'In a real campaign you can invite a friend: tap “Play with a friend” on the campaign page or in the menu. They scan the code with their own phone and play their own Ranger. Not in this practice day.',
		next: true,
	},
	{
		key: 'tutorial',
		title: 'Help on or off',
		body: 'This button turns the tutorial off and on: these lessons, and the coach that suggests moves after them.',
		target: () => '.topbar .tut-toggle',
		next: true,
	},
	{
		key: 'free',
		title: 'That’s the app',
		body: 'Hold to read, drag to play, swipe right to close. The game saves itself after every move, so you can stop at any moment and go on later.',
		next: true,
	},
]
