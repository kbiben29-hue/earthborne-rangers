// The tutorial's seventh chapter, "Between days" (chapters.ts lists them all). It starts on the campaign page the morning after a camp (`BETWEEN_CAMP`:
// the days, missions, notable events, rewards, a deck change, reading a guide entry), then on the table (`BETWEEN`), where the new card is played.
import { readAtCamp, type Campaign } from '../campaign/campaign'
import { card } from '../data/data'
import { missionTitle } from '../engine/missions'
import { nameOf, threshold, tryApply } from '../engine/engine'
import type { Game, Intent } from '../engine/types'
import { head, type LessonStep } from './lesson'
import { idOf, take } from './lesson2'

const GROVE = '01384'
/** Tala's Perseverance: 3 progress on a trail, and Ancestor's Grove is one. */
export const REWARD = '01216'
/** Suggested to take out: Afforded by Nature costs all 3 FIT. (Any card may go.) */
export const OUT = '01044'
export const MISSION = '01417'
const HAND = [REWARD, '01042', '01101', '01093', '01008', '01048']

/** The practice campaign on the morning of day 2: entry 1 is done, one reward is unlocked. */
export function betweenCampaign(c0: Campaign): Campaign {
	const c = readAtCamp(c0, '1', 1)
	return {
		...c,
		day: 2,
		location: GROVE,
		terrain: 'old_growth',
		camped: true,
		entries: ['1'],
		rewards: [REWARD],
		history: [{ day: 1, summary: `You make camp at ${card(GROVE).name}. (${card(GROVE).name})` }],
	}
}

/** What the campaign page shows just now. */
export interface CampUI {
	/** The parts of the page that are open. */
	open: string[]
	/** The Ranger's deck is open. */
	deck: boolean
	/** A card to take out is chosen. */
	out: boolean
	/** The guide window is open, and has been. */
	reading: boolean
	read: boolean
}
export type CampStep = LessonStep<Campaign, CampUI>

const part = (key: string) => `[data-guide="${key}"]`
const isOpen = (key: string) => (_: Campaign, ui: CampUI) => ui.open.includes(key)
const reopen = (key: string) => (_: Campaign, ui: CampUI) => (ui.open.includes(key) ? null : `${key}-open`)
const swapped = (c: Campaign) => c.rangers[0].deck.includes(REWARD)

export const BETWEEN_CAMP: CampStep[] = [
	{
		key: 'morning',
		title: 'Between days',
		body: 'A campaign is many days, played one at a time. This is your campaign page: what happened so far, and where you set up the next day. This one is only for practice.',
		next: true,
	},
	{
		key: 'days',
		title: 'The days',
		body: 'Yesterday was day 1; today is day 2. The small sign under a day is its weather. A 📖 means there is an entry to read that morning: the game opens it for you.',
		target: () => part('days'),
		next: true,
	},
	{
		key: 'place',
		title: 'Where you wake up',
		body: 'You camped at Ancestor’s Grove, so you start there. The path you came by decides which cards you meet. The game fills this in every morning.',
		target: () => `${part('location')}, ${part('terrain')}`,
		next: true,
	},
	{
		key: 'missions-open',
		title: 'Your missions',
		body: 'Missions are your goals. Tap Missions to open the list.',
		target: () => `${part('missions')} > summary`,
		done: isOpen('missions'),
		todo: 'Tap Missions',
	},
	{
		key: 'mission',
		title: 'A mission lasts',
		body: 'You still have your first mission: get the biscuits from Hy Pimpot at Lone Tree Station. Yesterday you left without them. That is fine: a mission on this list stays, day after day, until you finish it.',
		target: () => `${part('missions')} .missions li:first-child img`,
		next: true,
		skip: (c) => !c.missions.length,
		back: reopen('missions'),
	},
	{
		key: 'events-open',
		title: 'Notable events',
		body: 'The story remembers what you did. Tap Notable events.',
		target: () => `${part('events')} > summary`,
		done: isOpen('events'),
		todo: 'Tap Notable events',
	},
	{
		key: 'event',
		title: 'What the story remembers',
		body: 'The guide has you write down short phrases like this one. Later, an entry may ask if you have it, and the story goes another way. The game writes them down for you.',
		target: () => `${part('events')} .events`,
		next: true,
		skip: (c) => !c.events.length,
		back: reopen('events'),
	},
	{
		key: 'rewards-open',
		title: 'Rewards',
		body: 'Finishing missions and helping people can earn you new cards. Tap Rewards unlocked.',
		target: () => `${part('rewards')} > summary`,
		done: isOpen('rewards'),
		todo: 'Tap Rewards unlocked',
	},
	{
		key: 'reward',
		title: 'A new card',
		body: 'For practice, you have one: Tala’s Perseverance. An unlocked reward isn’t in your deck yet. You have to make room for it.',
		target: () => `${part('rewards')} .hand-card`,
		next: true,
		skip: (c) => !c.rewards.includes(REWARD),
		back: reopen('rewards'),
	},
	{
		key: 'rangers-open',
		title: 'Change your deck',
		body: 'You may put rewards in only on a morning after you camped, and you did. Tap Rangers.',
		target: () => `${part('rangers')} > summary`,
		done: isOpen('rangers'),
		todo: 'Tap Rangers',
	},
	{
		key: 'deck',
		title: 'Open your deck',
		body: 'Tap “Deck & rewards”.',
		target: () => `${part('rangers')} .deck-open`,
		done: (_, ui) => ui.deck,
		skip: swapped,
		back: reopen('rangers'),
		todo: 'Tap “Deck & rewards”',
	},
	{
		key: 'out',
		title: 'One card out…',
		body: (c) =>
			c.rangers[0].deck.includes(OUT)
				? 'Your deck always has 30 cards, so one must leave. Any card may go. Afforded by Nature costs all your 3 FIT, so it is hard to play: tap it.'
				: 'Your deck always has 30 cards, so one must leave. Any card may go: tap one.',
		// (only the first of the two copies)
		target: (c) => (c.rangers[0].deck.includes(OUT) ? `.deck-editor [data-look="${OUT}"]:not([data-look="${OUT}"] ~ *)` : '.deck-editor .hand-card:first-child'),
		done: (_, ui) => ui.out,
		skip: swapped,
		back: (_, ui) => (ui.deck ? null : 'deck'),
		todo: 'Tap a card to take out',
	},
	{
		key: 'in',
		title: '…one card in',
		body: 'Now tap Tala’s Perseverance. You are only offered cards your aspects allow, and never more than two of the same.',
		target: () => `.deck-editor .swap-in [data-look="${REWARD}"]`,
		done: swapped,
		back: (_, ui) => (ui.out ? null : 'out'),
		todo: 'Tap Tala’s Perseverance',
	},
	{
		key: 'swapped',
		title: 'It is yours',
		body: 'Still 30 cards. The new one stays in your deck from day to day. The card you took out is set aside, and can come back later the same way.',
		target: () => `${part('rangers')} .ranger-name`,
		next: true,
		skip: (c) => !swapped(c),
		back: reopen('rangers'),
	},
	{
		key: 'guide-open',
		title: 'The campaign guide',
		body: 'The story itself is in the campaign guide, in numbered entries. Tap Guide entries & history.',
		target: () => `${part('guide')} > summary`,
		done: isOpen('guide'),
		todo: 'Tap Guide entries & history',
	},
	{
		key: 'entry',
		title: 'Read an entry',
		body: 'Every campaign begins with entry 1. Tap the 1 to open it, have a look, then close it.',
		target: () => `${part('guide')} .entries-noted`,
		done: (_, ui) => ui.read && !ui.reading,
		back: reopen('guide'),
		todo: 'Tap 1, then close the entry',
	},
	{
		key: 'entry-rule',
		title: 'Only what you are sent to',
		body: 'Read only the entry you are sent to, and in it only the part that fits you: some parts begin with IF. The rest would spoil the story. This list keeps your days so far.',
		target: () => `${part('guide')} .history`,
		next: true,
		back: reopen('guide'),
	},
	{
		key: 'start',
		title: 'Ready for day 2',
		body: 'You start with a full, shuffled deck and a new hand. Tap “Start day 2”.',
		target: () => part('start'),
		todo: 'Tap “Start day 2”',
	},
]

/** Puts the new card in the opening hand and plays up to the first turn, with nothing in the way. */
export function betweenSetup(g0: Game): Game {
	let g = g0
	const act = (it: Intent) => {
		const r = tryApply(g, it)
		if (r.err) throw new Error(r.err)
		g = r.g
	}
	const R = g.rangers[0]
	const all = [...R.hand, ...R.deck]
	const hand = take(all, HAND)
	R.hand = [...hand, ...all.splice(0, HAND.length - hand.length)]
	R.deck = all
	const calm = g.pathDeck.filter((id) => !/predator/i.test(card(id).traits ?? '') && !/Obstacle/.test(card(id).traits ?? ''))
	g.pathDeck = [...take(calm, [idOf('Sitka Doe')]), ...calm]
	act({ t: 'keep', ranger: 0 })
	while (g.queue[0]?.kind === 'guide') act({ t: 'guideRead' })
	g.log = ['Day 2 begins at Ancestor’s Grove.']
	return g
}

const missionOn = (g: Game) => g.missions.find((u) => g.inst[u]?.id === MISSION)
const held = (g: Game) => g.rangers[0].hand.includes(REWARD)
const played = (g: Game) => g.rangers[0].discard.includes(REWARD)

export const BETWEEN: LessonStep[] = [
	{
		key: 'table',
		title: 'Day 2',
		body: 'Everything came from your campaign page: the place, the weather, your deck and your mission.',
		next: true,
	},
	{
		key: 'mission-here',
		title: 'Your mission is here',
		body: `${missionTitle(MISSION, 'A')} lies beside the location. Hold it to read it: a mission tells you what must happen. When it does, the game opens the entry that comes next, and writes down what you gain.`,
		target: (g) => {
			const u = missionOn(g)
			return u == null ? null : `[data-uid="${u}"]`
		},
		next: true,
	},
	{
		key: 'play-reward',
		title: 'Your new card',
		body: (g) => `And here is Tala’s Perseverance. It puts 3 progress on a trail, and ${nameOf(g, g.location)} is a trail. Drag it onto the table (1 FIT).`,
		target: () => `.hand.fan [data-card="${REWARD}"]`,
		done: (g) => !!g.queue.length || played(g),
		skip: (g) => !held(g) || g.rangers[0].energy.FIT < 1,
		todo: 'Drag it onto the table',
	},
	{
		key: 'choose-trail',
		title: 'Choose the trail',
		body: 'Tap Ancestor’s Grove.',
		target: (g) => `[data-uid="${g.location}"]`,
		done: (g) => !g.queue.length,
		skip: (g) => head(g) !== 'choose',
		todo: 'Tap Ancestor’s Grove',
	},
	{
		key: 'worth-it',
		title: 'Worth the swap',
		body: (g) => `${nameOf(g, g.location)} has ${g.inst[g.location].progress} of the ${threshold(g, g.location, 'prog')} progress it needs, for 1 energy and no test. Good rewards make each day a little easier.`,
		target: (g) => `[data-uid="${g.location}"]`,
		next: true,
		skip: (g) => !played(g) || !g.inst[g.location].progress,
	},
	{
		key: 'tonight',
		title: 'When the day ends',
		body: 'In a campaign, tap “Record the day in the campaign”. Your place, missions, events and rewards are written on the campaign page, and the next day is ready to set up. You can stop there and come back any time.',
		next: true,
	},
	{
		key: 'free',
		title: 'Well done',
		body: 'You know how one day leads to the next. That is a whole campaign: play a day, camp, change a card or two, and see where the story goes.',
		next: true,
	},
]
