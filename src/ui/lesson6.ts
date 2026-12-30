// The tutorial's sixth chapter, "Travel and camp" (chapters.ts lists them all): clear an obstacle and the station, travel (the path deck is built
// anew), then clear the new place and travel once more, this time to make camp. The player may go anywhere: only facts about the table are said.
import { card, TERRAINS } from '../data/data'
import { canTravel, has, inPlay, nameOf, threshold, tryApply } from '../engine/engine'
import type { Game, Intent } from '../engine/types'
import { aiming, during, head, testing, tileOf, uidOf, type LessonStep } from './lesson'
import { idOf, over, take } from './lesson2'

const DOE = 'Sitka Doe'
const THICKET = 'Overgrown Thicket'
export const GROVE = '01384'
const SENSOR = '01042'
const HAND = [SENSOR, '01101', '01093', '01008', '01048', '01056', '01105']
/** Hunt +1 AWA (sun), then two Traverses at +1 and +0 FIT (mountain: the weather adds 1 more), then a sun. */
const CHALLENGE = [22, 3, 0, 21]

/** Stacks the decks and plays up to the first turn, with Boundary Sensor already on the mat. */
export function travelSetup(g0: Game): Game {
	let g = g0
	const act = (it: Intent) => {
		const r = tryApply(g, it)
		if (r.err) throw new Error(r.err)
		g = r.g
	}
	const R = g.rangers[0]
	const all = [...R.hand, ...R.deck]
	R.hand = take(all, HAND)
	R.deck = all
	const calm = g.pathDeck.filter((id) => !/predator/i.test(card(id).traits ?? ''))
	g.pathDeck = [...take(calm, [idOf(DOE), idOf(THICKET)]), ...calm]
	g.challenge = [...CHALLENGE, ...g.challenge.filter((c) => !CHALLENGE.includes(c))]
	act({ t: 'keep', ranger: 0 })
	while (g.queue[0]?.kind === 'guide') act({ t: 'guideRead' })
	act({ t: 'play', ranger: 0, hand: g.rangers[0].hand.indexOf(SENSOR) } as Intent)
	g.rangers[0].energy.FIT = g.rangers[0].aspects.FIT
	g.log = ['A Sitka Doe is within reach. An Overgrown Thicket is along the way.']
	return g
}

const me = (g: Game) => g.rangers[0]
const here = (g: Game) => nameOf(g, g.location)
const moved = (g: Game) => !!g.from
const leaving = (g: Game) => head(g) === 'travel'
const open = (g: Game) => canTravel(g) === null
const cards = (n: number) => `${n} card${n === 1 ? '' : 's'}`
const spent = (g: Game, a: 'AWA' | 'FIT', name: string) => me(g).energy[a] < 1 && !testing(g, name)
const noHunt = (g: Game) => over('Hunt')(g) || uidOf(g, THICKET) == null || spent(g, 'AWA', 'Hunt')
const noTraverse = (g: Game) => (over('Traverse')(g) && open(g)) || (!testing(g, 'Traverse') && (uidOf(g, THICKET) != null || open(g) || me(g).energy.FIT < 1))
/** An open prompt if there is one (so it isn't folded away), else the location. */
const promptOrPlace = (g: Game) => (g.queue.length ? '.tray .prompt' : `[data-uid="${g.location}"]`)
/** What still keeps the Rangers here, in plain words. */
const missing = (g: Game) => {
	const need = threshold(g, g.location, 'prog')
	const loc = g.inst[g.location]
	const obs = inPlay(g).filter((i) => !i.exhausted && has(g, i.uid, 'Obstacle')).map((i) => nameOf(g, i.uid))
	const a = typeof need === 'number' && loc.progress < need ? [`${here(g)} has ${loc.progress} of the ${need} progress it needs`] : []
	return [...a, ...(obs.length ? [`${obs.join(' and ')} blocks the path`] : [])].join(', and ')
}
/** Working on until the way is clear: any number of tests and rounds. */
const settled = (g: Game) => leaving(g) || (g.phase === 'turns' && !g.queue.length && open(g))
const toRest = (key: string) => (g: Game) => (leaving(g) || (open(g) && !g.queue.length) ? null : key)
const toWork = (key: string) => (g: Game) => (leaving(g) ? null : key)

/** The sensor can still help this Traverse. */
const helps = (g: Game) => testing(g, 'Traverse') && Object.values(g.inst).some((i) => i.id === SENSOR && !i.exhausted && i.tokens > 0)
const noTest = (g: Game) => head(g) !== 'test'
/** Any test made while working on: one thing at a time, so the draw button is never covered. */
const anyTest = (key: string): LessonStep[] => [
	{
		key: `${key}-energy`,
		title: 'Spend enough',
		body: 'Tap + to spend what you need. Every effort counts, and your energy comes back next round.',
		target: () => '[data-tut="energy"]',
		next: true,
		skip: noTest,
	},
	{
		key: `${key}-sensor`,
		title: 'Your gear helps',
		body: 'Tick Boundary Sensor for 1 more effort. It came along with you, so use it.',
		target: () => '[data-tut="boosts"]',
		next: true,
		skip: (g) => !helps(g),
	},
	{
		key: `${key}-draw`,
		keepResult: true,
		title: 'Flip the challenge card',
		body: 'Ready? Then draw.',
		target: () => '.commit-btn',
		done: noTest,
		todo: 'Tap “Draw a challenge card”',
	},
]

/** At Lone Tree Station. */
const FIRST: LessonStep[] = [
	{
		key: 'hello',
		title: 'Travel and camp',
		body: 'The Valley is big, and a day is short. In this chapter you clear the way, walk to a new place, and end the day at a camp.',
		next: true,
	},
	{
		key: 'goal',
		title: 'What you need to leave',
		body: 'Two things. First, the location needs enough progress: Lone Tree Station needs 3, and has 0.',
		target: (g) => `[data-uid="${g.location}"]`,
		next: true,
	},
	{
		key: 'obstacle',
		title: 'No obstacles',
		body: 'Second, no ready obstacle may be in play. Overgrown Thicket is one. You can’t reach anything beyond it either, not even the station, so it has to go first.',
		target: (g) => tileOf(g, THICKET),
		next: true,
	},
	{
		key: 'hunt',
		title: 'Find a way through',
		body: 'The thicket needs 2 progress. It has its own test for that, Hunt, which uses Awareness, so you save your Fitness for the station. Tap the thicket, then tap Hunt.',
		target: (g) => tileOf(g, THICKET) && `${tileOf(g, THICKET)}, .bubble:not(.hand-tip)`,
		done: (g) => testing(g, 'Hunt'),
		skip: noHunt,
		todo: 'Tap the thicket, then Hunt',
	},
	{
		key: 'hunt-energy',
		title: 'Spend your Awareness',
		body: 'Tap + to spend both AWA. The doe is in your way, so this costs 1 fatigue too.',
		target: () => '[data-tut="energy"]',
		next: true,
		back: during('Hunt'),
		skip: noHunt,
	},
	{
		key: 'hunt-draw',
		keepResult: true,
		title: 'Flip the challenge card',
		body: 'Tap “Draw a challenge card”.',
		target: () => '.commit-btn',
		done: over('Hunt'),
		back: during('Hunt'),
		skip: noHunt,
		todo: 'Tap “Draw a challenge card”',
	},
	{
		key: 'cleared',
		keepResult: false,
		title: 'The path is open',
		body: 'The thicket is cleared and lies in the path discard. Traverse would have worked too: it adds progress to any feature, just like to a location.',
		target: () => '[data-anchor="path-discard"]',
		next: true,
		skip: (g) => uidOf(g, THICKET) != null,
	},
	{
		key: 'traverse',
		title: 'Now the station',
		body: 'Tap Traverse.',
		target: () => '[data-act="traverse"]',
		done: (g, ui) => ui.picking === 'traverse' || testing(g, 'Traverse'),
		skip: noTraverse,
		todo: 'Tap Traverse',
	},
	{
		key: 'traverse-pick',
		title: 'Choose the station',
		body: 'Tap Lone Tree Station.',
		target: (g) => `[data-uid="${g.location}"]`,
		done: (g) => testing(g, 'Traverse'),
		skip: noTraverse,
		back: aiming('Traverse'),
		todo: 'Tap Lone Tree Station',
	},
	{
		key: 'traverse-energy',
		title: 'Spend your Fitness',
		body: 'Every effort is 1 progress. Tap + to spend all your FIT: you need nothing else this round, and it comes back.',
		target: () => '[data-tut="energy"]',
		next: true,
		back: during('Traverse'),
		skip: noTraverse,
	},
	{
		key: 'traverse-draw',
		keepResult: true,
		title: 'Flip the challenge card',
		body: 'Tap “Draw a challenge card”.',
		target: () => '.commit-btn',
		done: over('Traverse'),
		back: during('Traverse'),
		skip: noTraverse,
		todo: 'Tap “Draw a challenge card”',
	},
	{
		key: 'work',
		title: 'Not yet',
		body: (g) => (g.queue.length ? 'Finish this first.' : `You can’t travel yet: ${missing(g)}. Make another test, or rest to get your energy back and try next round.`),
		target: promptOrPlace,
		done: (g) => settled(g) || !noTest(g),
		todo: 'Clear the way',
	},
	...anyTest('work'),
	{
		key: 'ready',
		keepResult: false,
		title: 'You can leave',
		body: 'The station has its progress and no obstacle is left. You don’t leave at once: the Rangers travel together at the end of the round, when everyone has rested.',
		target: (g) => `[data-uid="${g.location}"]`,
		next: true,
		skip: leaving,
		back: toRest('work'),
	},
	{
		key: 'stays',
		keepResult: false,
		title: 'What stays behind',
		body: 'When you travel, the path cards on the table go away: the doe won’t follow you. Only a card that says Persistent does. So don’t waste energy on what you are about to leave.',
		target: (g) => tileOf(g, DOE),
		next: true,
		skip: (g) => leaving(g) || g.round > 1,
	},
	{
		key: 'comes',
		keepResult: false,
		title: 'What comes with you',
		body: 'Your hand, your gear, your fatigue and your injuries all come along. Travelling is not a rest.',
		target: () => '.mat.me .gear',
		next: true,
		skip: (g) => leaving(g) || g.round > 1 || !Object.values(g.inst).some((i) => i.id === SENSOR),
	},
	{
		key: 'rest',
		keepResult: false,
		title: 'End your round',
		body: 'The round ends once every Ranger has rested. You are alone, so that is right away.',
		target: () => '[data-act="rest"]',
		done: leaving,
		back: toRest('work'),
		todo: 'Tap Rest',
	},
	{
		key: 'choose',
		keepResult: false,
		title: 'Where to?',
		body: 'Pick Ancestor’s Grove. The path there goes through old-growth forest: that decides which cards you meet. Then choose Travel, not the tent ⛺.',
		target: () => `.tray .go-btn[data-look="${GROVE}"]`,
		done: moved,
		back: toWork('work'),
		todo: 'Tap Ancestor’s Grove, then Travel',
	},
]

/** After travelling. */
const SECOND: LessonStep[] = [
	{
		key: 'arrive',
		keepResult: false,
		title: 'You arrive',
		body: (g) => (head(g) === 'guide' ? 'A new place often has something to tell. Open the entry, read the part that fits, then tap “Done reading”.' : 'Arriving can ask something of you. Choose what you like.'),
		target: () => '.tray .prompt',
		done: (g) => !g.queue.length,
		skip: (g) => !g.queue.length || g.phase === 'turns',
		todo: 'Finish arriving',
	},
	{
		key: 'new-deck',
		keepResult: false,
		title: 'A new path deck',
		body: (g) => `The old path deck is gone. This one was built for ${here(g)}: the ${TERRAINS[g.terrain] ?? g.terrain} cards of the path you took, ${card(g.inst[g.location].id).pivotal ? 'and this place’s own cards' : 'and 3 random cards from the whole Valley'}. A place with a ✦ on the travel cards is pivotal: it has its own cards instead of those 3.`,
		target: () => '[data-anchor="path-deck"]',
		next: true,
	},
	{
		key: 'new-round',
		keepResult: false,
		title: 'A new round',
		body: 'Travelling ended the round as usual: you drew a card, your energy came back, and new path cards came out.',
		target: () => '.mat.me .energy',
		next: true,
	},
	{
		key: 'clock',
		keepResult: false,
		title: 'How long is a day?',
		body: (g) => `As long as your deck lasts. You have ${cards(me(g).deck.length)} left. When you must draw and can’t, the day ends where you stand. It is better to stop in time, and make camp.`,
		target: () => '[data-anchor="deck-0"]',
		next: true,
	},
	{
		key: 'camp-how',
		keepResult: false,
		title: 'How to camp',
		body: (g) => `You make camp when you travel, at the place you are going to. So clear the way once more: ${here(g)} needs ${threshold(g, g.location, 'prog')} progress.`,
		target: (g) => `[data-uid="${g.location}"]`,
		next: true,
	},
	{
		key: 'again',
		title: 'Your turn',
		body: (g) =>
			g.queue.length ? 'Finish this first.' : `${missing(g)}. Traverse ${me(g).energy.FIT ? 'with all your FIT' : 'needs FIT: rest to get it back'}. Clear any obstacle first.`,
		target: promptOrPlace,
		done: (g) => settled(g) || !noTest(g),
		todo: 'Clear the way',
	},
	...anyTest('again'),
	{
		key: 'why-camp',
		title: 'Go on, or camp?',
		body: 'With plenty of cards in your deck, going on is fine. Camping has its own prize: in a campaign, you may put reward cards into your deck only after a day that ended at a camp.',
		target: () => '[data-anchor="deck-0"]',
		next: true,
		skip: leaving,
		back: toRest('again'),
	},
	{
		key: 'rest-again',
		keepResult: false,
		title: 'End your round',
		body: 'Enough for today.',
		target: () => '[data-act="rest"]',
		done: leaving,
		back: toRest('again'),
		todo: 'Tap Rest',
	},
	{
		key: 'camp',
		keepResult: false,
		title: 'Make camp',
		body: 'Any place will do.',
		target: () => '.tray .choices',
		done: (g) => !!g.ended,
		back: toWork('again'),
		todo: 'Tap a place, then the tent ⛺',
	},
]

/** Once the day is over. */
const LAST: LessonStep[] = [
	{
		key: 'day-over', // ('over' is how a finished chapter is saved)
		keepResult: false,
		title: 'The day is over',
		body: (g) => `You made camp at ${here(g)}. In a campaign, tomorrow starts right there, with the path cards of the way you came.`,
		next: true,
		skip: (g) => !g.ended?.camp,
	},
	{
		key: 'tomorrow',
		keepResult: false,
		title: 'A fresh start',
		body: 'A new day means a full, shuffled deck and a new hand. Your fatigue and injuries are gone, and your gear is back in your deck.',
		next: true,
		skip: (g) => !g.ended,
	},
	{
		key: 'other-ends',
		keepResult: false,
		title: 'Other ways a day ends',
		body: 'The day also ends when a Ranger’s deck runs out, when someone suffers a third injury, or when the campaign guide says so. Then you start tomorrow where you stopped, but you haven’t camped.',
		next: true,
		skip: (g) => !g.ended,
	},
	{
		key: 'free',
		keepResult: false,
		title: 'Well done',
		body: 'You can cross the Valley now: clear the way, rest, travel, and camp before your deck runs out.',
		next: true,
	},
]

const until = (gone: (g: Game) => boolean, steps: LessonStep[]) => steps.map((s) => ({ ...s, skip: (g: Game) => gone(g) || !!s.skip?.(g) }))
export const TRAVEL: LessonStep[] = [...until((g) => moved(g) || !!g.ended, FIRST), ...until((g) => !!g.ended, SECOND), ...LAST]
