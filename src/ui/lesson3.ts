// The tutorial's third chapter, "Your Ranger's cards" (chapters.ts lists them all): the role, and each kind of card in hand, played once.
// It starts on the first turn with a Sitka Doe and a Sunberry Bramble within reach. 3 FIT pays for the sensor, the markers and the Traverse.
import { card } from '../data/data'
import { equipLimit, equipUsed, nameOf, tryApply } from '../engine/engine'
import type { Game, Intent } from '../engine/types'
import { aiming, asks, during, head, testing, tileOf, uidOf, type LessonStep } from './lesson'
import { idOf, over, take } from './lesson2'

const DOE = 'Sitka Doe'
const SENSOR = '01042'
const MARKERS = '01056'
const METICULOUS = '01101'
const WALK = '01048'
const EYE = '01001'
const BOOTS = '01008'
/** The doe arrives, the bramble is round 1's card; Eagle Eye then looks at the next three. */
const PATH = [DOE, 'Sunberry Bramble', 'Sitka Buck', 'Overgrown Thicket', 'Sunberry Bramble']
/** Traverse +0 FIT (sun: nothing on the table answers it). */
const CHALLENGE = 20

/** Stacks the decks and plays up to the first turn. */
export function rangerCardsSetup(g0: Game): Game {
	let g = g0
	const act = (it: Intent) => {
		const r = tryApply(g, it)
		if (r.err) throw new Error(r.err)
		g = r.g
	}
	const R = g.rangers[0]
	const all = [...R.hand, ...R.deck]
	R.hand = take(all, [SENSOR, MARKERS, METICULOUS, WALK, EYE, BOOTS])
	R.deck = all
	// no predators (the station's arrival would shuffle the deck), and the cards that open the guide wait at the bottom
	const calm = g.pathDeck.filter((id) => !/predator/i.test(card(id).traits ?? ''))
	const top = take(calm, PATH.map(idOf))
	const reads = (id: string) => /\[guide\]/.test(card(id).text ?? '')
	g.pathDeck = [...top, ...calm.filter((id) => !reads(id)), ...calm.filter(reads)]
	g.challenge = [CHALLENGE, ...g.challenge.filter((c) => c !== CHALLENGE)]
	act({ t: 'keep', ranger: 0 })
	while (g.queue[0]?.kind === 'guide') act({ t: 'guideRead' })
	g.log = ['A Sitka Doe and a Sunberry Bramble are within reach.']
	return g
}

const inst = (g: Game, id: string) => Object.values(g.inst).find((i) => i.id === id)
const held = (g: Game, id: string) => g.rangers[0].hand.includes(id)
const inHand = (id: string) => () => `.hand.fan [data-card="${id}"]`
const role = (g: Game) => g.inst[g.rangers[0].roleUid]
/** It can't be played any more this round (used for a test, or its energy is spent). */
const cant = (g: Game, id: string) => !held(g, id) || g.rangers[0].energy[card(id).aspect!] < 1
const TRAVERSED = over('Traverse')
/** Where the markers went: the station, unless the player chose the bramble. */
const marked = (g: Game) => g.inst[inst(g, MARKERS)?.attachedTo ?? -1]

export const RANGER_CARDS: LessonStep[] = [
	{
		key: 'hello',
		title: 'Your Ranger’s cards',
		body: 'Every Ranger has a role card and a deck of their own. This chapter plays each kind of card once, then puts them together in one strong Traverse.',
		next: true,
	},
	{
		key: 'role',
		title: 'Your role',
		body: 'This is your role card, on your mat all day. Yours is Undaunted Seeker. “Exhaust” means tilt the card to use it: when you make a test, it lets you dodge 1 card in your way.',
		target: (g) => `[data-uid="${g.rangers[0].roleUid}"]`,
		next: true,
	},
	{
		key: 'kinds',
		title: 'What is in your hand',
		body: 'Under a card’s name you see its kind. Gear and attachments stay on the table. Moments happen once and are discarded. Attributes are only ever added to tests. Hold a card to read it.',
		target: () => '.hand.fan',
		next: true,
	},
	{
		key: 'gear',
		title: 'Gear',
		body: 'Start with gear, so it helps you all day. Drag Boundary Sensor onto the table. It costs 1 FIT, and playing a card is your turn, just like a test.',
		target: inHand(SENSOR),
		done: (g) => !!inst(g, SENSOR),
		skip: (g) => cant(g, SENSOR) || TRAVERSED(g),
		todo: 'Drag Boundary Sensor onto the table',
	},
	{
		key: 'squares',
		title: 'How much you can carry',
		body: (g) => `The small filled squares at the top right of a gear card show how big it is. You can carry ${equipLimit(g, 0)} squares in all, and you are using ${equipUsed(g, 0)}. If you go over, you choose gear to discard until it fits.`,
		target: () => '.mat.me .gear',
		next: true,
		skip: (g) => !inst(g, SENSOR),
	},
	{
		key: 'attach',
		title: 'Attachments',
		body: 'An attachment goes on another card. Drag Trail Markers onto Lone Tree Station (1 FIT): the station becomes a trail, and gets 1 more progress whenever progress is added to it.',
		target: inHand(MARKERS),
		done: (g) => !!inst(g, MARKERS),
		skip: (g) => cant(g, MARKERS) || TRAVERSED(g),
		todo: 'Drag Trail Markers onto the station',
	},
	{
		key: 'traverse',
		title: 'Now use them together',
		body: (g) => `You have only ${g.rangers[0].energy.FIT} FIT left, but your cards will do the rest. Tap Traverse.`,
		target: () => '[data-act="traverse"]',
		done: (g, ui) => ui.picking === 'traverse' || testing(g, 'Traverse'),
		skip: TRAVERSED,
		todo: 'Tap Traverse',
	},
	{
		key: 'traverse-pick',
		title: 'Choose the station',
		body: 'Tap Lone Tree Station.',
		target: (g) => `[data-uid="${g.location}"]`,
		done: (g) => testing(g, 'Traverse'),
		skip: TRAVERSED,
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
		key: 'dodge',
		title: 'Use your role',
		body: 'The doe and the bramble are both in your way: 2 fatigue. Tap your role card here to dodge one of them, and it is only 1.',
		target: () => '[data-tut="dodge"]',
		next: true,
		back: during('Traverse'),
		skip: TRAVERSED,
	},
	{
		key: 'attribute',
		title: 'Attributes',
		body: 'Meticulous is an attribute: you can’t drag it to the table. You discard it here for its symbol. Tap it for 1 more effort.',
		target: () => '[data-tut="commit-hand"]',
		next: true,
		back: during('Traverse'),
		skip: (g) => TRAVERSED(g) || !held(g, METICULOUS),
	},
	{
		key: 'boost',
		title: 'Use your gear',
		body: 'Gear that can help this test is shown here. Tap Boundary Sensor: it uses up 1 of its 4 sensors and adds 1 effort.',
		target: () => '[data-tut="boosts"]',
		next: true,
		back: during('Traverse'),
		skip: (g) => TRAVERSED(g) || !inst(g, SENSOR),
	},
	{
		key: 'response',
		title: 'A moment that waits',
		body: 'Walk With Me says “Response”: you can’t play it whenever you like, the game offers it when its time comes. Tap it (1 SPI): if you succeed, a being gets progress equal to your effort too.',
		target: () => '[data-tut="responses"]',
		next: true,
		back: during('Traverse'),
		skip: (g) => TRAVERSED(g) || cant(g, WALK),
	},
	{
		key: 'traverse-draw',
		keepResult: true,
		title: 'Flip the challenge card',
		body: 'Tap “Draw a challenge card”.',
		target: () => '.commit-btn',
		done: TRAVERSED,
		back: during('Traverse'),
		todo: 'Tap “Draw a challenge card”',
	},
	{
		key: 'meticulous',
		keepResult: true,
		title: 'Take it back?',
		body: 'Some attributes, like Meticulous, can come back after a success: take 1 fatigue and it returns to your hand, or leave it in the discard pile. Either is fine.',
		target: () => '.tray .prompt',
		done: (g) => !asks(g, /^Meticulous$/),
		skip: (g) => !asks(g, /^Meticulous$/),
		todo: 'Choose one',
	},
	{
		key: 'station',
		keepResult: false,
		title: 'What it did',
		body: (g) => {
			const n = g.inst[g.location].progress
			return `Your effort was ${g.lastTest?.effort ?? 0}, so the test worked. The station has ${n} progress${marked(g)?.uid === g.location ? ', 1 of it from Trail Markers' : ''}. ${n >= 3 ? 'That is all it needs, for very little energy.' : 'Every card you add to a test makes it go further.'}`
		},
		target: (g) => `[data-uid="${g.location}"]`,
		next: true,
	},
	{
		key: 'walk',
		keepResult: false,
		title: 'And the moment',
		body: (g) => `Walk With Me gave the ${DOE} ${g.inst[uidOf(g, DOE)!].progress} progress as well. The moment is done, so it is in your discard pile.`,
		target: (g) => tileOf(g, DOE),
		next: true,
		skip: (g) => !g.inst[uidOf(g, DOE) ?? -1]?.progress,
	},
	{
		key: 'used',
		keepResult: false,
		title: 'Used for this round',
		body: (g) => {
			const s = inst(g, SENSOR)
			const l = [...(role(g).exhausted ? ['your role'] : []), ...(s?.exhausted ? [nameOf(g, s.uid)] : [])]
			const list = l.join(' and ')
			return `${list[0].toUpperCase()}${list.slice(1)} ${l.length > 1 ? 'are' : 'is'} tilted: exhausted, so you can’t use ${l.length > 1 ? 'them' : 'it'} again until the next round.${s?.exhausted ? ` The sensor has ${s.tokens} sensors left. Those don’t come back by resting, so spend them well.` : ''}`
		},
		target: () => '.mat.me .gear',
		next: true,
		skip: (g) => !role(g).exhausted && !inst(g, SENSOR)?.exhausted,
	},
	{
		key: 'moment',
		title: 'A moment on your turn',
		body: 'Eagle Eye doesn’t say “Response”, so you play it on your own turn, like gear. It looks at the next 3 path cards and brings 1 out. Drag it onto the table (1 AWA).',
		target: inHand(EYE),
		done: (g) => head(g) === 'scout' || g.rangers[0].discard.includes(EYE),
		skip: (g) => cant(g, EYE),
		todo: 'Drag Eagle Eye onto the table',
	},
	{
		key: 'scout',
		title: 'Choose who you meet',
		body: 'The first card marked Top comes out now, and the next one next round. Move them with the arrows, or tap Top to send one to the Bottom. Overgrown Thicket is an obstacle: a good one to send away.',
		target: () => '.tray .prompt',
		done: (g) => head(g) !== 'scout',
		skip: (g) => head(g) !== 'scout',
		todo: 'Put them in order, then “Done”',
	},
	{
		key: 'beings',
		title: 'Companions',
		body: 'There is one more kind, not in this deck: beings. Some Rangers have an animal companion. You play it once, like gear, and it stays within reach and follows you when you travel. It is Friendly, so it is never in your way.',
		next: true,
	},
	{
		key: 'rest',
		title: 'Rest',
		body: 'Tap Rest to see your cards get ready again.',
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
		key: 'ready',
		title: 'Ready again',
		body: 'Your role and your gear stand upright: you can use them again. Try to use your role once every round. A dodge you don’t use is not saved for later.',
		target: () => '.mat.me .gear',
		next: true,
	},
	{
		key: 'free',
		title: 'Well done',
		body: 'A good habit: play gear and attachments early, keep “Response” moments and the energy to pay for them, and use attributes to make tests safe. Go on to another chapter, or keep playing this day with the coach.',
		next: true,
	},
]
