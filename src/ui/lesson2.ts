// The tutorial's second chapter, "Avoid and Remember" (chapters.ts lists them all). It starts on the first turn, with the hand kept and the
// arrival done: a Prowling Wolhund and a Sitka Doe within reach. The challenge cards make every test work, whatever is committed.
import { card, CARDS } from '../data/data'
import { nameOf, presence, tryApply } from '../engine/engine'
import type { Game, Intent } from '../engine/types'
import { aiming, asks, during, head, testing, tileOf, uidOf, type LessonStep } from './lesson'

const WOLHUND = 'Prowling Wolhund'
const DOE = 'Sitka Doe'
export const idOf = (n: string) => Object.values(CARDS).find((c) => c.name === n && c.pack === 'Core')!.id
/** Persuasive and Eagle Eye go with Avoid, Insightful goes with Remember. */
const HAND = ['01105', '01001', '01093', '01042', '01048', '01056']
/** On top of the deck: one for the fatigue, then what Remember finds (Hiking Stave, Meticulous, Ironwool Boots). */
const DECK = ['01099', '01043', '01101', '01008', '01039', '01003']
/** Avoid gets +1 AWA (sun), Traverse +0 FIT (sun), Remember +1 FOC (crest). */
const CHALLENGE_ORDER = [22, 20, 10]

/** Takes these cards (one of each) out of a pile. */
export const take = (from: string[], ids: string[]) =>
	ids.flatMap((id) => {
		const k = from.indexOf(id)
		return k < 0 ? [] : from.splice(k, 1)
	})

/** Stacks the decks and plays up to the first turn. */
export function avoidRememberSetup(g0: Game): Game {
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
	// arriving at the station shuffles the deck if there is a predator in it, so the wolhund only comes in afterwards
	const bramble = idOf('Sunberry Bramble')
	const calm = g.pathDeck.filter((id) => !/predator/i.test(card(id).traits ?? ''))
	g.pathDeck = [...take(calm, [idOf(DOE), bramble]), ...calm]
	g.pathDiscard.push(idOf(WOLHUND))
	g.challenge = [...CHALLENGE_ORDER, ...g.challenge.filter((c) => !CHALLENGE_ORDER.includes(c))]
	act({ t: 'keep', ranger: 0 })
	while (g.queue[0]?.kind === 'guide') act({ t: 'guideRead' })
	// round 1's path card becomes the wolhund; the bramble comes in round 2
	const b = Object.values(g.inst).find((i) => i.id === bramble)!.uid
	act({ t: 'manual', op: { op: 'discard', uid: b } })
	act({ t: 'manual', op: { op: 'search', from: 'pathDiscard', id: idOf(WOLHUND), ranger: 0, place: 'reach' } })
	g.pathDiscard = g.pathDiscard.filter((id) => id !== bramble)
	g.pathDeck.unshift(bramble)
	g.log = ['A Prowling Wolhund and a Sitka Doe are within reach.']
	return g
}

/** The animal the Avoid test exhausted (the wolhund, unless the player insisted on the doe). */
const dozing = (g: Game) => [WOLHUND, DOE].find((n) => g.inst[uidOf(g, n) ?? -1]?.exhausted) ?? WOLHUND
const awake = (g: Game) => (dozing(g) === WOLHUND ? DOE : WOLHUND)
const offTarget = (g: Game) => {
	const h = g.queue[0]
	return h?.kind === 'test' && h.name === 'Avoid' && h.target !== uidOf(g, WOLHUND)
}
/** The test was made already (the button is there to tap before the explanation is read). */
export const over = (name: string) => (g: Game) => g.lastTest?.name === name && !testing(g, name)
const TAKE_BACK = `Its own text now offers it back: take 1 fatigue and it returns to your hand, or leave it in the discard pile. Either is fine.`

export const AVOID_REMEMBER: LessonStep[] = [
	{
		key: 'hello',
		title: 'Avoid and Remember',
		body: 'You know Traverse and Connect. This chapter shows the other two tests: one keeps trouble away, the other finds you the right card. It is a new morning at Lone Tree Station and your hand is already kept.',
		next: true,
	},
	{
		key: 'wolhund',
		title: 'A predator',
		body: 'A Prowling Wolhund is within reach of you. It says Predator on the card, and it can bite: if you are tired (3 or more fatigue), it may give you an injury.',
		target: (g) => tileOf(g, WOLHUND),
		next: true,
	},
	{
		key: 'cost',
		title: 'And it is in your way',
		body: 'Its presence is 2 and the Sitka Doe’s is 1. Reach past both to the station and you suffer 3 fatigue: just enough to be bitten. So deal with the wolhund first.',
		target: (g) => tileOf(g, WOLHUND),
		next: true,
	},
	{
		key: 'avoid',
		title: 'Avoid',
		body: 'Avoid uses Awareness (AWA) to slip away from a being. Tap the Avoid button.',
		target: () => '[data-act="avoid"]',
		done: (g, ui) => ui.picking === 'avoid' || testing(g, 'Avoid'),
		todo: 'Tap Avoid',
	},
	{
		key: 'avoid-pick',
		title: 'Choose the wolhund',
		body: 'Now tap the Prowling Wolhund: that is who you are avoiding.',
		target: (g) => tileOf(g, WOLHUND),
		done: (g) => testing(g, 'Avoid'),
		back: aiming('Avoid'),
		todo: 'Tap the wolhund',
	},
	{
		key: 'avoid-other',
		title: 'That is the doe',
		body: 'You are about to avoid the Sitka Doe, but the wolhund is the dangerous one. Tap Cancel at the bottom of the test and choose again: it costs nothing.',
		target: () => '.tray .prompt',
		skip: (g) => !offTarget(g),
		todo: 'Tap Cancel',
	},
	{
		key: 'avoid-energy',
		title: 'As hard as its presence',
		body: 'The difficulty is the wolhund’s presence: 2. You have 2 AWA, and both are already set. That is only just enough: a −1 on the challenge card would spoil it.',
		target: () => '[data-tut="energy"]',
		next: true,
		back: during('Avoid'),
		skip: over('Avoid'),
	},
	{
		key: 'avoid-cards',
		title: 'Make it safer',
		body: 'Persuasive and Eagle Eye show the symbol Avoid needs (+1). Tap one to discard it for 1 more effort, or keep both and take your chance.',
		target: () => '[data-tut="commit-hand"]',
		next: true,
		back: during('Avoid'),
		skip: over('Avoid'),
	},
	{
		key: 'avoid-draw',
		keepResult: true,
		title: 'Flip the challenge card',
		body: 'Now tap “Draw a challenge card”.',
		target: () => '.commit-btn',
		done: (g) => g.lastTest?.name === 'Avoid' && !testing(g, 'Avoid'),
		back: during('Avoid'),
		todo: 'Tap “Draw a challenge card”',
	},
	{
		key: 'persuasive',
		title: 'Take it back?',
		body: `You discarded Persuasive, and the test worked. ${TAKE_BACK}`,
		target: () => '.tray .prompt',
		done: (g) => !asks(g, /^Persuasive$/),
		skip: (g) => !asks(g, /^Persuasive$/),
		todo: 'Choose one',
	},
	{
		key: 'exhausted',
		title: 'Exhausted',
		body: (g) => `See how the ${nameOf(g, uidOf(g, dozing(g))!)} is tilted and grey? It is exhausted: it is no longer in your way, and the symbols on challenge cards don’t set it off.`,
		target: (g) => tileOf(g, dozing(g)),
		next: true,
	},
	{
		key: 'traverse',
		title: 'Now go past it',
		body: 'Let’s see the difference. Tap Traverse.',
		target: () => '[data-act="traverse"]',
		done: (g, ui) => ui.picking === 'traverse' || testing(g, 'Traverse'),
		todo: 'Tap Traverse',
	},
	{
		key: 'traverse-pick',
		title: 'Choose the station',
		body: 'Tap Lone Tree Station.',
		target: (g) => `[data-uid="${g.location}"]`,
		done: (g) => testing(g, 'Traverse'),
		back: aiming('Traverse'),
		todo: 'Tap Lone Tree Station',
	},
	{
		key: 'in-way',
		title: 'Only one left in the way',
		body: (g) => `Without Avoid this would say 3 fatigue. Now only the ${awake(g)} (${presence(g, uidOf(g, awake(g))!)}) counts, because the other one is exhausted.`,
		target: () => '[data-tut="in-way"]',
		next: true,
		back: during('Traverse'),
		skip: over('Traverse'),
	},
	{
		key: 'traverse-energy',
		title: 'How much to spend',
		body: 'The station’s difficulty is 1. Tap + to spend 2 or 3 FIT: more effort is safer, and every effort is 1 progress if you succeed.',
		target: () => '[data-tut="energy"]',
		next: true,
		back: during('Traverse'),
		skip: over('Traverse'),
	},
	{
		key: 'traverse-draw',
		keepResult: true,
		title: 'Flip the challenge card',
		body: 'Tap “Draw a challenge card”.',
		target: () => '.commit-btn',
		done: (g) => g.lastTest?.name === 'Traverse' && !testing(g, 'Traverse'),
		back: during('Traverse'),
		todo: 'Tap “Draw a challenge card”',
	},
	{
		key: 'remember',
		title: 'Remember',
		body: 'Your Focus (FOC) is still unspent. Remember uses it to look at the top cards of your own deck and draw one. It has no target, so nothing can be in your way. Tap Remember.',
		target: () => '[data-act="remember"]',
		done: (g) => testing(g, 'Remember'),
		todo: 'Tap Remember',
	},
	{
		key: 'remember-cards',
		title: 'More effort, more cards',
		body: 'The difficulty is always 1, and you look at 1 card for each effort. You have only 1 FOC, so a card helps: tap Insightful (+1) to look at one more.',
		target: () => '[data-tut="commit-hand"]',
		next: true,
		back: during('Remember'),
		skip: over('Remember'),
	},
	{
		key: 'remember-draw',
		title: 'Flip the challenge card',
		body: 'Tap “Draw a challenge card”.',
		target: () => '.commit-btn',
		done: (g) => g.lastTest?.name === 'Remember' && !testing(g, 'Remember'),
		back: during('Remember'),
		todo: 'Tap “Draw a challenge card”',
	},
	{
		key: 'insightful',
		title: 'Take it back?',
		body: `You discarded Insightful, and the test worked. ${TAKE_BACK}`,
		target: () => '.tray .prompt',
		done: (g) => !asks(g, /^Insightful$/),
		skip: (g) => !asks(g, /^Insightful$/),
		todo: 'Choose one',
	},
	{
		key: 'scout',
		title: 'Choose what you draw',
		body: 'Looking at cards like this is called scouting. The first card marked Top is the one you draw. Move cards with the arrows, and tap Top to send one you don’t want to the Bottom of your deck.',
		target: () => '.tray .prompt',
		done: (g) => head(g) !== 'scout',
		skip: (g) => head(g) !== 'scout',
		todo: 'Put them in order, then “Done and draw”',
	},
	{
		key: 'insightful-after',
		title: 'Take it back?',
		body: `You discarded Insightful, and the test worked. ${TAKE_BACK}`,
		target: () => '.tray .prompt',
		done: (g) => !asks(g, /^Insightful$/),
		skip: (g) => !asks(g, /^Insightful$/),
		todo: 'Choose one',
	},
	{
		key: 'drawn',
		title: 'In your hand',
		body: 'The card you chose is in your hand now. The others you left on top come next, in that order. Remember is a good way to use Focus when you need gear or a better hand.',
		target: () => '.hand.fan',
		next: true,
	},
	{
		key: 'four',
		title: 'The four tests',
		body: 'Traverse (FIT): progress on a place or feature. Connect (SPI): progress on a being. Avoid (AWA): exhaust a being. Remember (FOC): look at your cards and draw one. Each uses its own energy, so you can often do all four in a round.',
		target: () => '.acts',
		next: true,
	},
	{
		key: 'risk',
		title: 'If a test fails',
		body: 'You always lose the energy and cards you put in. Only Traverse hurts as well: fail it and you suffer an injury. So spend most on Traverse, and take your chances with the others.',
		target: () => '[data-act="traverse"]',
		next: true,
	},
	{
		key: 'rest',
		title: 'Rest',
		body: 'Now see what a new round does. You still have Spirit left, but this time just tap Rest.',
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
		key: 'awake',
		title: 'Awake again',
		body: 'Every exhausted card readied for the new round, the wolhund too. Avoid only lasts until the round ends. Your energy is back as well, so you can avoid it again.',
		target: (g) => tileOf(g, WOLHUND),
		next: true,
	},
	{
		key: 'free',
		title: 'Well done',
		body: 'Now you know all four tests. A good habit: avoid what is dangerous or has a high presence first, then do the rest of your round. Go on to another chapter, or keep playing this day with the coach.',
		next: true,
	},
]
