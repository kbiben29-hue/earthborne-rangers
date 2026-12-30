// The tutorial's fourth chapter, "Getting hurt and recovering" (chapters.ts lists them all): soothing at a Sunberry Bramble, a Traverse that is
// meant to fail, what the injury takes, and Hanging Gardens to heal it. It starts on the first turn, already 3 fatigue into the day.
import { card } from '../data/data'
import { tryApply } from '../engine/engine'
import type { Game, Intent } from '../engine/types'
import { aiming, during, head, testing, tileOf, uidOf, type LessonStep } from './lesson'
import { idOf, over, take } from './lesson2'

const BRAMBLE = 'Sunberry Bramble'
const GARDENS = 'Hanging Gardens'
/** Mostly cards that can't help a Traverse: failing it should be easy. */
const HAND = ['01001', '01105', '01048', '01043', '01044', '01099']
/** The first three are the fatigue it starts with; the bramble gives the last two of them back. */
const DECK = ['01093', '01056', '01008', '01101', '01039', '01005', '01042']
const PATH = ['Sitka Doe', BRAMBLE, GARDENS]
/** Pluck +1 AWA, Traverse −1 FIT, Eat +0 AWA (suns: nothing on the table answers them). */
const CHALLENGE = [22, 18, 16]

/** Stacks the decks and plays up to the first turn. */
export function hurtSetup(g0: Game): Game {
	let g = g0
	const act = (it: Intent) => {
		const r = tryApply(g, it)
		if (r.err) throw new Error(r.err)
		g = r.g
	}
	const R = g.rangers[0]
	const all = [...R.hand, ...R.deck]
	R.hand = take(all, HAND)
	R.deck = [...take(all, DECK), ...all]
	// no predators (the station's arrival would shuffle the deck), and the other cards that open the guide wait at the bottom
	const calm = g.pathDeck.filter((id) => !/predator/i.test(card(id).traits ?? ''))
	const top = take(calm, PATH.map(idOf))
	const reads = (id: string) => /\[guide\]/.test(card(id).text ?? '')
	g.pathDeck = [...top, ...calm.filter((id) => !reads(id)), ...calm.filter(reads)]
	g.challenge = [...CHALLENGE, ...g.challenge.filter((c) => !CHALLENGE.includes(c))]
	act({ t: 'keep', ranger: 0 })
	while (g.queue[0]?.kind === 'guide') act({ t: 'guideRead' })
	act({ t: 'manual', op: { op: 'fatigue', ranger: 0, n: 3 } })
	g.log = ['A Sitka Doe and a Sunberry Bramble are within reach. You are already a little tired.']
	return g
}

const me = (g: Game) => g.rangers[0]
const cards = (n: number) => `${n} card${n === 1 ? '' : 's'}`
const PLUCKED = over('Pluck')
const TRAVERSED = over('Traverse')
const EATEN = over('Eat')
/** The card, and once it is tapped its buttons too, so they are never left in the dark. */
const withButtons = (g: Game, name: string) => {
	const t = tileOf(g, name)
	return t && `${t}, .bubble:not(.hand-tip)`
}
const unhurt = (g: Game) => me(g).injuries === 0
/** Too little energy left for the test this step is about: go on without it. */
const spent = (g: Game, a: 'AWA' | 'FIT', name: string) => me(g).energy[a] < 1 && !testing(g, name)
// shared by all the steps of one test, so `back` never sends the player to a step that is skipped
const noPluck = (g: Game) => PLUCKED(g) || TRAVERSED(g) || uidOf(g, BRAMBLE) == null || spent(g, 'AWA', 'Pluck')
const noTraverse = (g: Game) => TRAVERSED(g) || spent(g, 'FIT', 'Traverse')
const noEat = (g: Game) => EATEN(g) || uidOf(g, GARDENS) == null || spent(g, 'AWA', 'Eat')

export const HURT: LessonStep[] = [
	{
		key: 'hello',
		title: 'Getting hurt and recovering',
		body: 'The valley will wear you down: that is normal. This chapter shows what fatigue and injuries do, and how to get over them. You will even fail a test on purpose.',
		next: true,
	},
	{
		key: 'deck',
		title: 'Your stamina',
		body: (g) => `Your deck is your stamina for the day. You have ${cards(me(g).deck.length)} left. You draw 1 every new round, and fatigue takes more.`,
		target: () => '[data-anchor="deck-0"]',
		next: true,
	},
	{
		key: 'fatigue',
		title: 'Already tired',
		body: 'It was a long walk this morning, so you start with 3 fatigue: 3 cards from the top of your deck lie here. You can’t use them now, but you can still get them back.',
		target: () => '[data-anchor="fatigue-0"]',
		next: true,
	},
	{
		key: 'pluck',
		title: 'Soothe your fatigue',
		body: 'Some cards help you recover. The Sunberry Bramble has its own test, Pluck: eat a few berries and soothe 2 fatigue. Tap the bramble, then tap Pluck.',
		target: (g) => withButtons(g, BRAMBLE),
		done: (g) => testing(g, 'Pluck'),
		skip: noPluck,
		todo: 'Tap the bramble, then Pluck',
	},
	{
		key: 'pluck-energy',
		title: 'Look before you try',
		body: 'Pluck uses Awareness and its difficulty is 2. Both your AWA are already set. The card also says what happens if you fail: the thorns fatigue you.',
		target: () => '[data-tut="energy"]',
		next: true,
		back: during('Pluck'),
		skip: noPluck,
	},
	{
		key: 'pluck-draw',
		keepResult: true,
		title: 'Flip the challenge card',
		body: 'Tap “Draw a challenge card”.',
		target: () => '.commit-btn',
		done: PLUCKED,
		back: during('Pluck'),
		skip: noPluck,
		todo: 'Tap “Draw a challenge card”',
	},
	{
		key: 'soothed',
		keepResult: false,
		title: 'Back in your hand',
		body: 'You soothed 2 fatigue. Those cards don’t go back to your deck: they come to your hand, the last one lost first. So soothing also gives you new cards to play.',
		target: () => '.hand.fan',
		next: true,
		skip: (g) => !PLUCKED(g) || !g.lastTest?.success,
	},
	{
		key: 'traverse',
		title: 'Now fail a test',
		body: 'Most tests that fail only cost you the energy and cards you put in. Traverse is the dangerous one. Let’s see why, while it is only practice. Tap Traverse.',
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
		key: 'elsewhere',
		title: 'That is the bramble',
		body: 'You are about to Traverse the Sunberry Bramble. For this chapter choose the station: tap Cancel at the bottom of the test and pick again. It costs nothing.',
		target: () => '.tray .prompt',
		skip: (g) => !(g.queue[0]?.kind === 'test' && testing(g, 'Traverse') && g.queue[0].target !== g.location),
		todo: 'Tap Cancel',
	},
	{
		key: 'in-way',
		title: 'Fatigue comes first',
		body: 'The doe and the bramble are in your way, so you suffer 2 fatigue before the challenge card is even flipped. You pay that whether the test works or not.',
		target: () => '[data-tut="in-way"]',
		next: true,
		back: during('Traverse'),
		skip: noTraverse,
	},
	{
		key: 'too-little',
		title: 'Too little, on purpose',
		body: 'The difficulty is 1. Leave it at 1 FIT and add no cards. Any −1 on the challenge card now makes you fail. In a real day, spend more than this.',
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
		done: TRAVERSED,
		back: during('Traverse'),
		skip: noTraverse,
		todo: 'Tap “Draw a challenge card”',
	},
	{
		key: 'failed',
		keepResult: false,
		title: 'It failed',
		body: 'The challenge card said −1, so your effort was 0 and you needed 1. The station gets no progress, and the energy you spent is gone.',
		target: (g) => `[data-uid="${g.location}"]`,
		next: true,
		skip: (g) => !TRAVERSED(g) || !!g.lastTest?.success,
	},
	{
		key: 'lucky',
		keepResult: false,
		title: 'You made it',
		body: 'You put in enough to succeed, so nothing happened to you. That is the lesson too: a little extra keeps you safe. If a Traverse fails, you suffer an injury, and your whole fatigue pile goes to the discard pile.',
		target: (g) => `[data-uid="${g.location}"]`,
		next: true,
		skip: (g) => !TRAVERSED(g) || !unhurt(g),
	},
	{
		key: 'injury',
		keepResult: false,
		title: 'An injury',
		body: 'Failing a Traverse gives you an injury. The red ✚ on your mat counts them. Some animals and other dangers can injure you too.',
		target: () => '.mat.me .hurt',
		next: true,
		skip: unhurt,
	},
	{
		key: 'lost',
		keepResult: false,
		title: 'What it takes from you',
		body: 'An injury sends your whole fatigue pile here, to the discard pile. Soothing can’t bring those cards back today. So if you are tired and in danger, soothe first.',
		target: () => '[data-anchor="discard-0"]',
		next: true,
		skip: unhurt,
	},
	{
		key: 'third',
		keepResult: false,
		title: 'Never take a third',
		body: 'A third injury ends your day after that turn. It also adds a Lingering Injury card to your deck, and that stays with you on later days. With two injuries, play it very safe.',
		target: (g) => (unhurt(g) ? '.mat.me .mat-head' : '.mat.me .hurt'),
		next: true,
	},
	{
		key: 'empty',
		keepResult: false,
		title: 'Running out of cards',
		body: (g) => `Your deck can end the day as well. If you must draw or suffer fatigue and there aren’t enough cards, the day is over at once. You have ${cards(me(g).deck.length)} left, so keep an eye on it.`,
		target: () => '[data-anchor="deck-0"]',
		next: true,
	},
	{
		key: 'rest',
		title: 'Rest',
		body: 'Resting ends your round. It doesn’t heal you or soothe anything, but your energy comes back. Tap Rest.',
		target: () => '[data-act="rest"]',
		done: (g) => g.round >= 2 || head(g) === 'travel',
		todo: 'Tap Rest',
	},
	{
		key: 'travel',
		title: 'Stay a little longer',
		body: 'You could travel now, but tap “Stay here” to see the new round.',
		target: () => '.stay-btn',
		done: (g) => head(g) !== 'travel',
		skip: (g) => head(g) !== 'travel',
		todo: 'Tap “Stay here”',
	},
	{
		key: 'gardens-guide',
		title: 'Something new',
		body: 'Hanging Gardens has a number in its title bar, so it sends you to the campaign guide. Read its entry if you like, then tap “Done reading”.',
		target: () => '.tray .prompt',
		done: (g) => head(g) !== 'guide',
		skip: (g) => head(g) !== 'guide',
		todo: 'Tap “Done reading”',
	},
	{
		key: 'toll',
		title: 'Injuries keep hurting',
		body: 'Look: 1 new fatigue. At the end of every round you suffer 1 fatigue for each injury you have, before you draw your card. An injury wears you down until it is healed.',
		target: () => '[data-anchor="fatigue-0"]',
		next: true,
		skip: unhurt,
	},
	{
		key: 'eat',
		title: 'A place to heal',
		body: 'Healing is rare, so use it when you find it. Hanging Gardens has a test called Eat: it soothes 3 fatigue and heals 1 injury. Tap the gardens, then tap Eat.',
		target: (g) => withButtons(g, GARDENS),
		done: (g) => testing(g, 'Eat'),
		skip: noEat,
		todo: 'Tap the gardens, then Eat',
	},
	{
		key: 'eat-energy',
		title: 'Make it safe',
		body: 'The difficulty is only 1, but you have just seen what a −1 can do. Tap + to spend both AWA.',
		target: () => '[data-tut="energy"]',
		next: true,
		back: during('Eat'),
		skip: noEat,
	},
	{
		key: 'eat-draw',
		keepResult: true,
		title: 'Flip the challenge card',
		body: 'Tap “Draw a challenge card”.',
		target: () => '.commit-btn',
		done: EATEN,
		back: during('Eat'),
		skip: noEat,
		todo: 'Tap “Draw a challenge card”',
	},
	{
		key: 'healed',
		keepResult: false,
		title: 'Much better',
		body: 'Your injury is healed: the red ✚ is gone, and so is its fatigue every round. Your fatigue is soothed as well. The cards the injury took stay in the discard pile.',
		target: () => '.mat.me .mat-head',
		next: true,
		skip: (g) => !EATEN(g) || !g.lastTest?.success || !unhurt(g) || !g.log.some((l) => /heals 1 injury/.test(l)),
	},
	{
		key: 'tomorrow',
		title: 'A new day helps too',
		body: 'If you can’t recover, it isn’t the end. Tomorrow you start with all your cards shuffled into a full deck and no injuries. Ending a day early costs you time, not the campaign.',
		next: true,
	},
	{
		key: 'free',
		title: 'Well done',
		body: 'A good habit: soothe before you risk a Traverse, spend extra on it, and stop to heal when you can. Go on to another chapter, or keep playing this day with the coach.',
		next: true,
	},
]
