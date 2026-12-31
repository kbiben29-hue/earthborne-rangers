// What campaign guide entries do, carried out after "Done reading" (guideStep() in engine.ts) or on the campaign
// page (readAtCamp() in campaign.ts). Never the guide's text: only effects, in the order the entry gives them.
// Choice labels are our own words. An entry that isn't here is still followed by hand.
import { card } from '../data/data'
import type { Step, StepWhen } from './dsl'
import type { Prompt } from './types'
import { missionTitle, shortName, type MissionPick } from './missions'
import { BACKALLEY, CROSSING, DEADFALL, GROUNDS, LETTER_FOUND, OLYV, RAEMON, SCULPTURE, SEAL_BROKEN, WILD_GROWTH } from './spire'

export type When =
	/** Written on the tracker ("If you've …"). */
	| { event: string }
	/** Gained or completed, either side of the card unless one is named. */
	| { met: { id: string; side?: 'A' | 'B'; subject?: string } }
	/** A mission card in play (that side up, if it matters). */
	| { on: { id: string; side?: 'A' | 'B'; subject?: string } }
	/** One of these days. */
	| { day: number[] }
	/** A mission completed, that side of the card. */
	| { done: { id: string; side: 'A' | 'B'; subject?: string } }
	/** A mission in play with at least this many bubbles checked off / interview tokens / days since it was received. */
	| { has: { id: string; side: 'A' | 'B'; what: 'boxes' | 'answers' | 'days'; min: number } }
	/** Its bubble for the current location is checked off. */
	| { checkedHere: string }
	/** More tokens of one kind than of the other on Deeper Motives. */
	| { more: 'inquiry' | 'interrogation' }
	/** Written above the next day on the tracker. */
	| { tomorrow: string }
	/** The Rangers' location. */
	| { at: string }
	| { inPlay: string }
	/** This card is being cleared right now (that way, if it matters); otherwise it has just entered play. */
	| { cleared: string; by?: 'progress' | 'harm' | 'ranger' }
	/** Helping Hand is attached to this person. */
	| { helping: string }
	/** Both copies of Helping Hand are with someone. */
	| { busy: true }
	/** This card or mission is in play with at least this many tokens of its own (supplies, a seal). */
	| { holds: { id: string; min: number } }
	/** A feature in play has at least one of these on it (a box of supplies). */
	| { marked: 'supply' }
	/** A Ranger has the Biscuit Basket equipped. */
	| { basket: true }
	| { not: When }
	| { all: When[] }
	/** The card that sent you to the entry (older saves: it's in play). */
	| { of: string }
	/** Who sent you to the entry is being cleared (anyone at all, if that isn't known). */
	| { clearing: true; by?: 'progress' | 'harm' }
	/** At least this many Rangers. */
	| { rangers: number }
	/** The path terrain set in use. */
	| { terrain: string }
	/** The Rangers' location has this trait. */
	| { place: string }
	/** A card of this name is in the path discard. */
	| { discarded: string }
	/** At least this many humans in the path discard. */
	| { crowd: number }
	/** More fatigue between all Rangers than this many for each. */
	| { tired: number }

export type Do =
	| ({ do: 'gain' } & MissionPick)
	/** `{place}` in the text: the current location's name. */
	| { do: 'event'; text: string }
	/** Cross a mission off (nothing if it isn't in play). */
	| { do: 'complete'; id: string; side: 'A' | 'B'; subject?: string }
	/** Check off this mission's bubble for the current location. */
	| { do: 'bubble'; id: string }
	/** An inquiry or interrogation token on Deeper Motives. */
	| { do: 'answer'; mark: 'inquiry' | 'interrogation' }
	/** "Go to" another entry: it's read next. */
	| { do: 'go'; entry: string; /** Which box's guide, if not the core one. */ pack?: string }
	/** Once the path cards of the new round are drawn. */
	| { do: 'afterDraw'; then: Do[] }
	/** Once arrival setup is done, before the path cards. */
	| { do: 'afterArrival'; then: Do[] }
	/** Copies shuffled into the path deck, or the deck of this name beside it. */
	| { do: 'shuffleIn'; id: string; n: number; deck?: string }
	/** Enters play within reach of a Ranger the players choose; its own entry isn't read. */
	| { do: 'bring'; id: string }
	/** Every Story and Interlude mission is completed. */
	| { do: 'endStory' }
	/** Reclaimers in play and all Floods go back to the General set. */
	| { do: 'reclaimersGone' }
	/** Straight to another location, past any obstacle (as the day ends: tomorrow starts there). */
	| { do: 'travel'; to: string; terrain: string }
	| { do: 'fatigue'; n: number }
	/** A card enters play and does what it says it does then. `next`: the Ranger after the lead puts it there. */
	| { do: 'enter'; id: string; next?: boolean }
	/** The path discard goes back into the path deck. */
	| { do: 'reshuffle' }
	/** Every Ranger token on this card returns to its role. */
	| { do: 'comeOff'; id: string }
	/** On to the refresh phase, in the middle of a test too. */
	| { do: 'refresh' }
	/** Fun and Games: no more progress on this person (or the one being cleared), but 1 mirth, and the mission readies. */
	| { do: 'mirth'; id?: string }
	/** Buzzkill: 1 harm on the human who has just entered play (`of`, filled in as the entry is read). */
	| { do: 'sting'; of?: string }
	/** Buzzkill: the mirth of the one being cleared goes on the mission. */
	| { do: 'mirthOn' }
	/** Every copy in play, in the path deck and in the path discard goes back to the collection. */
	| { do: 'packUp'; ids: string[] }
	/** Back to its set, not the path discard. */
	| { do: 'putBack'; id: string }
	/** `camp`: as if you had camped there, with that path terrain; 'here' = where you are, and nothing you were just given counts as failed. */
	| { do: 'endDay'; camp?: 'here' | { at: string; terrain: string }; /** With 'here': the evening counts as any other, missions with an end of the day included. */ evening?: boolean }
	| { do: 'reward'; id: string }
	/** Turn this mission to its other side (Lure → Confront, Search → Rescue): its subject joins a Ranger the players choose. */
	| { do: 'turn'; id: string; /** To its first side again. */ back?: boolean }
	/** More tokens of its own on this card (Raemon's supplies). */
	| { do: 'stock'; id: string; n: number }
	/** Up to this many boxes of supplies, from features the players choose, back on Raemon. */
	| { do: 'restock'; n: number }
	/** Each Ranger in turn may resolve this challenge effect of the card. */
	| { do: 'resolve'; id: string; sym: 'sun' | 'mountain' | 'crest' }
	/** Each Ranger may equip a gear from their hand for free, or else soothes. */
	| { do: 'wares'; or: number }
	/** Each Ranger may trade energy of one aspect for another, or else soothes. */
	| { do: 'treats'; or: number }
	/** This mission takes the place of that one, which is neither completed nor failed. */
	| { do: 'swap'; from: string; to: string }
	/** Once what this entry puts into play is there. */
	| { do: 'afterwards'; then: Do[] }
	/** Progress per Ranger on the predator of Confront. */
	| { do: 'calm'; n: number }
	/** The next predator of the path deck, within reach of a Ranger the players choose. */
	| { do: 'bringNext' }
	/** 1 energy of a type each Ranger chooses. */
	| { do: 'energy' }
	/** Rising Waters is over: every location it hasn't checked off is written down as flooded. */
	| { do: 'flooded' }
	/** This location's FLOODED comes off the tracker. */
	| { do: 'dry' }
	/** Completed, in play or not ("if you don't have it, gain it and immediately complete it"). */
	| { do: 'settle'; id: string; side: 'A' | 'B'; subject?: string }
	/** Today's path deck is put together again, after a mission that changes it. */
	| { do: 'newPath' }
	/** Back to its set once it has finished clearing, not the path discard. */
	| { do: 'home'; id: string }
	/** This card moves between along the way and within reach. */
	| { do: 'shift'; id: string }
	/** A Flood goes on a card the players choose, if they like. */
	| { do: 'floodOn' }
	/** Another weather card, chosen by the players, with as many tokens as the last. */
	| { do: 'newWeather' }
	/** The players may shuffle 1 card of the challenge discard back into the deck. */
	| { do: 'returnBeat' }
	/** Each Ranger refills a tech, or takes a tech gear from their deck into play. */
	| { do: 'tech' }
	| { do: 'dropFatigue' }
	/** Card steps (dsl.ts), with how the prompt words them. */
	| { do: 'steps'; steps: Step[]; says: string }
	/** Out of its set for the rest of the campaign (`goneForGood()` reads it off the tracker). */
	| { do: 'forGood'; id: string }
	/** A being of a finished mission, chosen by the players, becomes an effigy at Terra Lodge for good. */
	| { do: 'effigy' }
	/** The Helping Hand on this card goes back to the collection. */
	| { do: 'helped'; id: string }
	/** Helping Hand is attached to this person. */
	| { do: 'help'; id: string }
	/** All progress comes off the one being cleared, so they stay in play. */
	| { do: 'keep'; id: string }
	/** Progress on this card (the last of them to enter play). */
	| { do: 'progress'; id: string; n: number }
	/** From the path deck into play in the same area as someone else; their own entry isn't read. */
	| { do: 'beside'; id: string; who: string; /** From the box if need be. */ any?: boolean }
	/** Everything attached to this card but its mission is discarded. */
	| { do: 'strip'; id: string }
	/** Each Ranger may trade a gear from their hand for a starting gear (`search`: after searching their deck for one). */
	| { do: 'trade'; search?: boolean; who: string; /** Fatigue soothed by a Ranger who doesn't. */ or?: number }
	/** Travel at once, past any obstacle, or stay: Lakeshore = across White Sky Lake, River = anywhere on a river, Swift = up to 3 paths, Ben = up to 2, alley = by thoroughfare, or from anywhere in the village. */
	| { do: 'ride'; on: 'lake' | 'river' | 'swift' | 'ben' | 'alley' }
	/** Parental Bond goes on this terrain's parent and its young enters play; elsewhere another path card is drawn instead. */
	| { do: 'bond'; by?: number }
	/** The Ranger the players choose rides this stilt-horse: on their role, without its progress. */
	| { do: 'mount'; id: string }
	/** The dancing partner's own notable event and reward, or else the Harvest Crown. */
	| { do: 'danced' }
	| { do: 'exhaustBeings' }
	/** Up to this many humans of the Valley set, chosen by the players, shuffled into the path deck. */
	| { do: 'guests'; n: number }
	/** Meadow's festival: no arrival setup and no path card in the first round. */
	| { do: 'noSetup' }
	/** Each Ranger's dancing partner: any human, within their reach, with their Ranger token. */
	| { do: 'partners' }
	/** Draw a challenge card; without one of these icons, … */
	| { do: 'draw'; safe: ('sun' | 'mountain' | 'crest')[]; else: Do[] }
	| { do: 'injury'; n: number }
	/** The night on Greenbriar Knoll (24.1). `at`: how it stands, by Ranger. */
	| { do: 'night'; at?: Night }
	/** Write an entry above the day this many days from now (once: a copy still ahead stays where it is). */
	| { do: 'above'; entry: string; days: number }
	/** Search the box or the path deck (`deck`: only there) for a path card and put it into play. */
	| { do: 'find'; id: string; deck?: boolean; /** Its own entry isn't read. */ quiet?: boolean }
	/** This path card isn't in the path deck here. */
	| { do: 'leaveOut'; id: string }
	| { do: 'discard'; id: string }
	/** Each Ranger soothes. */
	| { do: 'soothe'; n: number }
	/** The lead Ranger scouts path cards. */
	| { do: 'scout'; n: number }
	| { do: 'weather'; id: string }
	/** This weather is written on the tracker for today and the days after it (0 = today, when it also replaces the one in play). */
	| { do: 'forecast'; id: string; days: number[] }
	| { do: 'if'; when: When; then: Do[]; else?: Do[] }
	/** `not`: can't be chosen then. With one option left, it's taken. */
	| { do: 'choose'; options: GuideOption[] }
export interface Night {
	turn: number
	/** Challenge cards in front of each Ranger. */
	front: number[][]
	out: boolean[]
	/** Pairs already dealt with. */
	got: string[][]
}
export interface GuideOption {
	label: string
	/** The card shown for it ('here' = the location). */
	card: string
	not?: When
	then: Do[]
}

const BISCUITS = '01417'
const DESCENT = '03357'
const DEEP_WOODS = '01340'
const LUNN = '01338'
const SEARCH = '01429'
const RISING = '01419' // A; B = Watcher in the Brush
const SENSORS = '01420' // A; B = Secret Invasion
const VINES = '01421' // A; B = Deeper Motives
const NEST = '01422' // Find the Nest; B = Into the Nest
const INVASION = '01426'
const WASHED_AWAY = { id: '01424', side: 'B' } as const
const JOURNEY = '01414'
const SPIRE = '01385'
const BIO = '01393'
const MEADOW = '01397'
const VERDESSIAN = '01330'
const NAL = '01344'
const BEN = '01325'
const ORLIN = '01362'
const SEEKER = '01332'
const POLYP = '01333'
const FLOOD = '01335'
const BIOSIGN = '01222'
const TOUCH = '01215'
const MUCUS = '01207'
const REMOVE = '01423' // Remove the Reclaimers; B = The Valley’s Secrets
const BROTHER = '01424' // Lost Brother; B = Washed Away
const WORMS = '01425' // Worm Food; B = Gruesome Feast
const FALL = '01427' // Spire Under Attack!; B = The Fall of Spire
const RUINS = '01410'
const MARSH = '01408'
const LONE_TREE = '01378'
const TUMBLEDOWN = '01413'
const AELL = '01368'
const KASENDE = '01371'
const GRUB = '01334'
const DOWNPOUR = '01374'
const CONNECTED = '01230'
const LURED = '01428' // Lure; B = Confront
const VIRA = '01348'
const QUIET = '01327'
const UMBRA = '01326'
const CLICKER = '01328'
const SILARO = '01350'
const TALA = '01322'
const AR_TEL = '01347'
const SEILO = '01355'
const LYN = '01354'
const DACE = '01361'
const JARIS = '01365'
const DAMAGE = '01336'
const BEFRIENDED = 'BEFRIENDED THE VERDESSIAN'
const FIXED = 'FIXED UP NORTHERN OUTPOST'

const journey = (subject: string): Do => ({ do: 'gain', id: JOURNEY, side: 'A', subject })
const arrived = (subject: string): Do => ({ do: 'complete', id: JOURNEY, side: 'A', subject })
/** Off to report to Elder Thrush (at once if the Rangers have just travelled there). */
const REPORT: Do[] = [journey(LONE_TREE), { do: 'if', when: { at: LONE_TREE }, then: [{ do: 'go', entry: '1.32' }] }]
/** Aell calls the flood at the Alluvial Ruins (1.20 and 1.21). */
const DELUGE: Do[] = [
	{ do: 'weather', id: DOWNPOUR },
	{ do: 'bring', id: AELL },
	{ do: 'shuffleIn', id: SEEKER, n: 5 },
	{ do: 'shuffleIn', id: GRUB, n: 2 },
	{ do: 'shuffleIn', id: POLYP, n: 1 },
	{ do: 'afterArrival', then: [{ do: 'enter', id: FLOOD }] },
]
/** Kasende's lure in the Marsh of Rebirth (1.25 and 1.26). */
const LURE: Do[] = [
	{ do: 'bring', id: KASENDE },
	{ do: 'shuffleIn', id: SEEKER, n: 5 },
]
/** 1.29b: into Spire. */
const EVACUATE: Do[] = [
	{ do: 'complete', id: FALL, side: 'A' },
	{ do: 'gain', id: FALL, side: 'B' },
	{ do: 'soothe', n: 2 },
	{ do: 'shuffleIn', id: SEEKER, n: 5, deck: 'Spire' },
	{ do: 'find', id: POLYP },
]
/** Three bubbles: what the entry has you do then. */
const full = (id: string, side: 'A' | 'B', then: Do[]): Do => ({ do: 'if', when: { has: { id, side, what: 'boxes', min: 3 } }, then })
/** One question to the Verdessian. */
const question = (hard: string, soft: string): Do => ({
	do: 'choose',
	options: [
		{ label: `${hard} (interrogation)`, card: SEEKER, then: [{ do: 'answer', mark: 'interrogation' }] },
		{ label: `${soft} (inquiry)`, card: VERDESSIAN, then: [{ do: 'answer', mark: 'inquiry' }] },
	],
})
const answers = (min: number, then: Do[], other?: Do[]): Do => ({ do: 'if', when: { has: { id: VINES, side: 'B', what: 'answers', min } }, then, else: other })
const talkOver = (event: string | null, soothe: boolean): Do[] => [
	{ do: 'reward', id: TOUCH },
	{ do: 'complete', id: VINES, side: 'B' },
	...(event ? [{ do: 'event', text: event } as const] : []),
	{ do: 'discard', id: VERDESSIAN },
	{ do: 'discard', id: NAL },
	...(soothe ? [{ do: 'soothe', n: 2 } as const] : []),
]
/** 1.13b: what the biologists know depends on how you found the reclaimers. */
const BIOLOGISTS: Do[] = [
	{ do: 'if', when: { event: 'SURPRISED BY THE INVASION' }, then: [], else: [{ do: 'if', when: { done: { id: SENSORS, side: 'A' } }, then: [], else: [{ do: 'if', when: { done: { id: SENSORS, side: 'B' } }, then: [{ do: 'reward', id: BIOSIGN }] }] }] },
	{ do: 'go', entry: '1.14' },
]
const VERDESSIAN_TRAIL: { id: string; side: 'A' | 'B' }[] = [
	{ id: RISING, side: 'B' },
	{ id: VINES, side: 'A' },
	{ id: VINES, side: 'B' },
]

/** Confront: this predator is dealt with, one way or the other (1.43 and 1.44). */
const predators = (rewards: Record<string, string>): Do[] =>
	Object.entries(rewards).map(
		([subject, reward]): Do => ({
			do: 'if',
			when: { on: { id: LURED, side: 'B', subject } },
			then: [{ do: 'complete', id: LURED, side: 'B', subject }, { do: 'forGood', id: subject }, { do: 'reward', id: reward }, { do: 'soothe', n: 2 }],
		}),
	)
/** Someone brought to a Ranger Station (1.46). */
const saved = (subject: string, name: string, ...more: Do[]): Do => ({
	do: 'if',
	when: { on: { id: SEARCH, side: 'B', subject } },
	then: [{ do: 'putBack', id: subject }, { do: 'complete', id: SEARCH, side: 'B', subject }, { do: 'event', text: `SAVED ${name}` }, { do: 'soothe', n: 2 }, ...more],
})
/** "If … is in play, go to …" at the top of a location's entry; the rest of it is read afterwards. */
const visit = (id: string, entry: string): Do => ({ do: 'if', when: { inPlay: id }, then: [{ do: 'go', entry }] })
/** A Helping Hand done at the place it was about. */
const favour = (id: string, reward: string, event: string): Do[] => [{ do: 'reward', id: reward }, { do: 'helped', id }, { do: 'discard', id }, { do: 'event', text: event }]

const HAND = '01415'
const KORDO = '01342'
const HY = '01345'
const TRICK = '01339' // A Trick of the Light
const MAST = '01343'
const BUBBLE = '01346'
const THRESHOLD = '01360'
const HORSE = '01366'
const TOLLIN = '01363'
const MULCH = '01418' // Accommodation; B = Intervention
const ARCOLOGY = '01430'
const QUISI = '01316'
const REN = '01317'
const SIL = '01318'
const SINKHOLE = '01320'
const OURA = '01321'
const CALYPSA = '01323'
const TYKOR = '01324'
const ROUND = '01331'
const ROILING = '01369'
const WELLERS = '01372'
const MULCHER = '01265'
const ACCEPTED = 'ACCEPTED SNACKS'
const HOUSED = 'FOUND TALA A HOME'
const [MURTOK, HALE, ABEL] = ['01349', '01353', '01364']
const KORDO_FOUND = "FOUND KORDO'S QUARRY"
/** Dancer's Round (67): what each partner is remembered for, and their reward. */
export const PARTNERS: Record<string, [event: string, reward: string]> = {
	[KORDO]: [KORDO_FOUND, '01203'],
	[NAL]: ['SPOKE WITH A SPIRIT', '01225'],
	[AR_TEL]: ['FOUND THE PERFECT FISHING SPOT', '01211'],
	[SILARO]: ["PROVED SILARO'S HYPOTHESIS", '01220'],
	[LYN]: ['CARVED A DOLEWOOD CANOE', '01213'],
	[SEILO]: ["DISCOVERED THE PHILOSOPHER'S HONEY", '01227'],
	[DACE]: ['SEEN A PERSON FLY', '01205'],
	[TOLLIN]: ['ERECTED A MIGHTY STATUE', '01206'],
	[JARIS]: ['FACED YOUR DEEPEST FEARS', '01221'],
	[KASENDE]: ['PRUNED THE HYDRAWORM', '01214'],
	'01318': ['WITNESSED A MASTERPIECE', '01204'],
}
export const CROWN = '01229'

/** The first of these that holds sends you on (null = in every other case). */
type Way = [when: When | null, entry: string]
const ways = (list: Way[]): Do[] => {
	const [first, ...rest] = list
	if (!first) return []
	const go: Do = { do: 'go', entry: first[1] }
	return first[0] ? [{ do: 'if', when: first[0], then: [go], else: ways(rest) }] : [go]
}
/** Someone's (or something's) own entry: which part to read as it enters play, is cleared by progress (or Ranger tokens), or by harm. */
const signpost = (id: string, enters: Way[], cleared: Way[], harm?: string | Way[], by: 'progress' | 'ranger' = 'progress'): Do[] =>
	(typeof harm === 'string' ? ways([[{ cleared: id, by: 'harm' }, harm]]) : harm ? [{ do: 'if', when: { cleared: id, by: 'harm' }, then: ways(harm) } as Do] : []).concat({ do: 'if', when: { cleared: id, by: harm ? by : undefined }, then: ways(cleared), else: harm ? [{ do: 'if', when: { cleared: id }, then: [], else: ways(enters) }] : ways(enters) })
/** One entry for several people (91–93): which part, by whose card sent you there and how it was cleared. */
const crowd = (list: { id: string; enters?: string; cleared?: string; harm?: string }[], other: Way[] = []): Do[] =>
	ways([
		...list.flatMap(({ id, enters, cleared, harm }): Way[] => [
			...(harm ? [[{ all: [{ of: id }, { cleared: id, by: 'harm' }] }, harm] as Way] : []),
			...(cleared ? [[{ all: [{ of: id }, { cleared: id }] }, cleared] as Way] : []),
			...(enters ? [[{ of: id }, enters] as Way] : []),
		]),
		...other,
	])
const DAY_ENDS: Do[] = [{ do: 'endDay' }]
const rest = (n: number): Do[] => (n ? [{ do: 'soothe', n }] : [])
/** They have cleared: without their progress they stay, otherwise they go home once this is done. */
const keepOn = (id: string, n: number): Do[] => [
	{
		do: 'choose',
		options: [
			{ label: 'Keep helping', card: HAND, then: [{ do: 'keep', id }] },
			{ label: 'Part ways', card: id, then: [{ do: 'helped', id }, ...rest(n)] },
		],
	},
]
const offer = (id: string, label: string, n: number, yes: Do[] = [], no: Do[] = []): Do[] => [
	{
		do: 'choose',
		options: [
			{ label, card: HAND, not: { busy: true }, then: [{ do: 'keep', id }, { do: 'help', id }, ...yes] },
			{ label: 'Another time', card: id, then: [...no, ...rest(n)] },
		],
	},
]
/** An elder's worry: a mission you can take on if you aren't on one like it. */
const worry = (elder: string, label: string, mission: string, subject: string, n: number, either: Do[] = []): Do[] => [
	{
		do: 'choose',
		options: [
			{ label, card: subject, not: { on: { id: mission } }, then: [{ do: 'gain', id: mission, side: 'A', subject }, ...either] },
			{ label: 'Not today', card: elder, then: [...either, ...rest(n)] },
		],
	},
]
/** What they needed is done, as they're cleared. */
const thanks = (id: string): Do[] => [{ do: 'reward', id: PARTNERS[id][1] }, { do: 'helped', id }, { do: 'event', text: PARTNERS[id][0] }]
/** 94.7–94.9: rescued by you, carried off just in time, or found by Kal. */
const rescueDue = (subject: string, name: string): Do[] => [
	{
		do: 'if',
		when: { done: { id: SEARCH, side: 'B', subject } },
		then: [{ do: 'energy' }],
		else: [
			{
				do: 'if',
				when: { on: { id: SEARCH, side: 'B', subject } },
				then: [{ do: 'complete', id: SEARCH, side: 'B', subject }, { do: 'event', text: `HELPED RESCUE ${name}` }],
				else: [{ do: 'settle', id: SEARCH, side: 'A', subject }, { do: 'event', text: `KAL RESCUED ${name}` }],
			},
		],
	},
]
/** Basket back in the box, whichever side is up; it's written down as Biscuit Delivery. */
const DELIVERED: Do[] = [{ do: 'complete', id: BISCUITS, side: 'B' }, { do: 'complete', id: BISCUITS, side: 'A' }]
/** Added in The Fall of Spire for someone you'd got on with. */
const known = (event: string, id: string): Do[] => [{ do: 'if', when: { event }, then: [{ do: 'progress', id, n: 2 }] }]
const group = (id: string, name: string): Do[] => [{ do: 'event', text: `${name}'S GROUP SAVED` }, { do: 'home', id }]
const stay = (id: string): Do[] => [
	{
		do: 'choose',
		options: [
			{ label: 'Ask him to stay', card: id, then: [{ do: 'keep', id }, { do: 'shift', id }] },
			{ label: 'Say goodbye', card: 'here', then: rest(2) },
		],
	},
]
const allFound: When = { has: { id: ARCOLOGY, side: 'A', what: 'boxes', min: 3 } }

/** By guide (pack of the box), then entry. */
// Spire in Bloom
const [FLOWERS, SUPPLY, LETTER, TRACKING] = ['04033', '04034', '04032', '04035']
const ETRA = '04013'
const SUPPLIED = 'FESTIVAL SUPPLIES GATHERED'
const TIELLA: Do = { do: 'go', entry: '1.206', pack: 'SiB' }
const [CAUSE, FESTIVITIES] = ['04030', '04031'] // B = Buzzkill; B = Fun and Games
const PREPARED = 'GROUNDS PREPARED'
const INFESTED = 'BROOKSIDE INFESTED'
export const [HIVE, SWARM] = ['01283', '01284']
/** "Complete each Festival mission." */
const festivalOver: Do[] = [CAUSE, FESTIVITIES, FLOWERS, SUPPLY].flatMap((id) => (['A', 'B'] as const).map((side): Do => ({ do: 'complete', id, side })))
/** The places around Spire: under attack, 1.224 is read instead. */
const village = (list: Do[]): Do[] => [{ do: 'if', when: { on: { id: FALL, side: 'A' } }, then: [{ do: 'go', entry: '1.224', pack: 'SiB' }], else: list }]
const CONSENSUS = 'SPREAD THE WORD'
const PICKED: When = { has: { id: FLOWERS, side: 'A', what: 'boxes', min: 3 } }
/** On Supply Run or Flower Collection. */
const PREPARING: When = { not: { all: [{ not: { on: { id: SUPPLY, side: 'A' } } }, { not: { on: { id: FLOWERS, side: 'A' } } }] } }
const TO_GROUNDS: StepWhen[] = [
	{ k: 'chooseSome', f: { words: ['festival grounds'] }, amt: { n: 1 }, text: 'You may move your Ranger token to Festival Grounds.', when: { c: 'not', x: { c: 'tokenOn', f: { words: ['festival grounds'] } } } },
	{ k: 'rangerToken', to: { r: 'that' }, when: { c: 'not', x: { c: 'tokenOn', f: { words: ['festival grounds'] } } } },
]
/** Raemon is on the road, not in the path deck. */
const noRaemon: Do = { do: 'if', when: { on: { id: SUPPLY } }, then: [{ do: 'leaveOut', id: RAEMON }] }
const supplied = (enough: boolean, n: number): Do[] => [
	{ do: 'complete', id: SUPPLY, side: 'B' },
	{ do: 'home', id: RAEMON },
	...(enough ? [{ do: 'event', text: SUPPLIED } as const] : []),
	{ do: 'soothe', n },
	TIELLA,
]
const RAMPAGE_OVER: Do[] = [{ do: 'complete', id: TRACKING, side: 'B' }, { do: 'home', id: DEADFALL }, { do: 'forGood', id: DEADFALL }, { do: 'soothe', n: 2 }, { do: 'reward', id: '04201' }]

// Fun and Games: who you meet at the festival (213)
const BO = '04017'
const RECONCILED: When = { event: 'FRIENDS RECONCILED' }
const guest = (id: string, enters: string, cleared: string): Way[] => [
	[{ all: [{ of: id }, { clearing: true }] }, cleared],
	[{ of: id }, enters],
]
const fun = (n: number, ...who: string[]): Do[] => [...(who.length ? who.map((id): Do => ({ do: 'mirth', id })) : [{ do: 'mirth' } as const]), { do: 'soothe', n }]
/** The friends from Spire join in. */
const friends: Do[] = [DACE, ORLIN, TOLLIN, BO, RAEMON].map((id) => ({ do: 'shuffleIn', id, n: 1 }))
/** The bees are gone, whichever way. */
const beesGone: Do[] = [{ do: 'packUp', ids: [HIVE, SWARM] }, { do: 'event', text: 'SAVED THE FESTIVAL' }, { do: 'go', entry: '1.213', pack: 'SiB' }]
/** Olyv joins Bo, with what she learned if she's a Ranger by now. */
const EARNED = 'OLYV EARNED HER CLOAK'
const olyvToo: Do = { do: 'if', when: { inPlay: OLYV }, then: [], else: [{ do: 'beside', id: OLYV, who: BO, any: true }, { do: 'if', when: { event: EARNED }, then: [{ do: 'stock', id: OLYV, n: 4 }] }] }
const DRINK = 'SHARED A DRINK'
const BREW = '01359'
/** No tasks on Festival Grounds. */
const ready: Do = { do: 'steps', steps: [{ k: 'remTok', what: 'tokens', amt: { n: 9 }, to: { r: 'named', name: 'Festival Grounds' } }], says: 'takes the tasks off Festival Grounds' }

export const ENTRIES: Record<string, Record<string, Do[]>> = {
	Core: {
		'1': [
			{
				do: 'choose',
				options: [
					{ label: 'Stand up to Kal', card: '03330', then: [{ do: 'event', text: 'STOOD UP TO KAL' }] },
					{ label: 'Let it go', card: '01323', then: [{ do: 'event', text: 'IMPRESSED CALYPSA' }] },
				],
			},
			{ do: 'gain', id: BISCUITS, side: 'A' },
		],
		// Northern Outpost
		'4': [
			{ do: 'if', when: { event: FIXED }, then: [{ do: 'scout', n: 2 }], else: [{ do: 'find', id: DEEP_WOODS }] },
			{
				do: 'if',
				when: { met: { id: SEARCH, subject: LUNN } },
				then: [],
				else: [
					{
						do: 'choose',
						options: [
							{ label: 'Look for Lunn', card: SEARCH, not: { on: { id: SEARCH } }, then: [{ do: 'gain', id: SEARCH, side: 'A', subject: LUNN }, { do: 'above', entry: '94.7', days: 3 }] },
							{ label: 'Another time', card: LUNN, then: [{ do: 'leaveOut', id: LUNN }, { do: 'above', entry: '94.7', days: 3 }] },
						],
					},
				],
			},
		],
		// Northern Outpost with no neglect left
		'4.1': [{ do: 'soothe', n: 3 }, { do: 'if', when: { event: FIXED }, then: [], else: [{ do: 'discard', id: DEEP_WOODS }, { do: 'event', text: FIXED }] }],
		// Rising Waters
		'1.04': [{ do: 'gain', id: RISING, side: 'A' }, { do: 'above', entry: '94.2', days: 2 }],
		// … at White Sky, Kobo's Market and Golden Shore (our reading: a location already checked off doesn't flood again)
		'1.05': [
			{
				do: 'if',
				when: { checkedHere: RISING },
				then: [],
				else: [
					{
						do: 'afterDraw',
						then: [{ do: 'if', when: { has: { id: RISING, side: 'A', what: 'days', min: 1 } }, then: [{ do: 'shuffleIn', id: FLOOD, n: 1 }, { do: 'enter', id: FLOOD }], else: [{ do: 'shuffleIn', id: FLOOD, n: 2 }] }],
					},
				],
			},
		],
		'1.06': [{ do: 'if', when: { on: WASHED_AWAY }, then: [{ do: 'go', entry: '1.22' }], else: [{ do: 'bubble', id: RISING }, { do: 'event', text: '{place} FLOODED' }, { do: 'endDay' }] }],
		'1.07': [{ do: 'soothe', n: 2 }, full(RISING, 'A', [{ do: 'complete', id: RISING, side: 'A' }, journey(SPIRE), { do: 'above', entry: '94.3', days: 4 }])],
		// Spire
		'1.08': [
			{ do: 'gain', id: RISING, side: 'B' },
			arrived(SPIRE),
			{
				do: 'choose',
				options: [
					{ label: 'Set up Ben’s scanners', card: BEN, then: [{ do: 'gain', id: SENSORS, side: 'A' }] },
					{ label: 'Trust your senses, like Elder Orlin', card: ORLIN, then: [{ do: 'event', text: 'IMPRESSED ELDER ORLIN' }, { do: 'gain', id: SENSORS, side: 'B' }] },
				],
			},
		],
		'1.09': [full(SENSORS, 'A', [{ do: 'reward', id: BIOSIGN }, { do: 'complete', id: SENSORS, side: 'A' }, { do: 'soothe', n: 2 }, { do: 'gain', id: INVASION, side: 'A' }, { do: 'above', entry: '94.4', days: 7 }, journey(BIO)])],
		'1.10': [full(SENSORS, 'B', [{ do: 'gain', id: INVASION, side: 'A' }, { do: 'above', entry: '94.4', days: 7 }, { do: 'complete', id: SENSORS, side: 'B' }, { do: 'soothe', n: 2 }, journey(BIO)])],
		'1.11': [{ do: 'discard', id: NAL }, full(VINES, 'A', [{ do: 'complete', id: VINES, side: 'A' }, { do: 'soothe', n: 2 }, { do: 'gain', id: VINES, side: 'B' }, { do: 'above', entry: '94.10', days: 5 }])],
		// Deeper Motives: one question at a time, by how many tokens it has; the fourth ends the talk
		'1.12': [
			answers(3, [question('Ask why they attack Spire', 'Ask if they’ll leave after Spire')], [
				answers(2, [question('Ask if it controls the reclaimers', 'Ask for its help')], [
					answers(1, [question('Ask about the danger to the Valley', 'Ask about the danger to its own people')], [question('Ask how it’s tied to the reclaimers', 'Ask its name')]),
				]),
			]),
			answers(4, [
				{ do: 'if', when: { more: 'inquiry' }, then: talkOver(BEFRIENDED, true), else: [{ do: 'if', when: { more: 'interrogation' }, then: talkOver('ANGERED THE VERDESSIAN', false), else: talkOver(null, true) }] },
			]),
		],
		// Biological Outpost
		'1.13': [
			...VERDESSIAN_TRAIL.reduceRight<Do[]>(
				(other, on) => [
					{
						do: 'if',
						when: { on },
						then: [
							{
								do: 'choose',
								options: [
									{ label: 'Talk to the Verdessian first, then come back', card: VERDESSIAN, then: [] },
									{ label: 'Only the reclaimers matter', card: SEEKER, then: BIOLOGISTS },
								],
							},
						],
						else: other,
					},
				],
				BIOLOGISTS,
			),
		],
		'1.14': [
			...VERDESSIAN_TRAIL.map((m): Do => ({ do: 'complete', ...m })),
			arrived(BIO),
			{ do: 'if', when: { event: BEFRIENDED }, then: [{ do: 'gain', id: NEST, side: 'B' }], else: [{ do: 'gain', id: NEST, side: 'A' }] },
		],
		'1.15': [
			{
				do: 'choose',
				options: [
					{ label: 'Let it go', card: SEEKER, then: [] },
					{ label: 'Follow it: the day ends at The Rings of the Moon', card: '01400', then: [{ do: 'complete', id: NEST, side: 'A' }, { do: 'gain', id: NEST, side: 'B' }, { do: 'endDay', camp: { at: '01400', terrain: 'ravine' } }] },
				],
			},
		],
		// Into the Nest at the Alluvial Ruins (buildPathDeck() leaves Invasion out there)
		'1.16': [{ do: 'shuffleIn', id: SEEKER, n: 3 }, { do: 'find', id: POLYP }],
		'1.17': [{ do: 'reward', id: MUCUS }, { do: 'complete', id: NEST, side: 'B' }, journey(MEADOW), { do: 'soothe', n: 2 }, { do: 'putBack', id: BEN }],
		// Meadow
		'1.18': [arrived(MEADOW), { do: 'gain', id: REMOVE, side: 'A' }, { do: 'soothe', n: 2 }],
		// Lost Brother: Aell
		'1.19': [
			{
				do: 'choose',
				options: [
					{ label: 'Snap at Aell', card: BROTHER, then: [{ do: 'event', text: 'BROWBEAT AELL' }] },
					{ label: 'Inspire Aell', card: AELL, then: [{ do: 'event', text: 'INSPIRED AELL' }] },
				],
			},
			{ do: 'complete', id: BROTHER, side: 'A' },
			journey(RUINS),
			{ do: 'soothe', n: 2 },
			{ do: 'complete', id: WORMS, side: 'A' },
		],
		// Alluvial Ruins with Aell: at once, or in the morning
		'1.20': [
			{
				do: 'choose',
				options: [
					{ label: 'Rest first: the day ends here', card: RUINS, then: [arrived(RUINS), { do: 'gain', id: BROTHER, side: 'B' }, { do: 'above', entry: '1.21', days: 1 }, { do: 'endDay', camp: 'here' }] },
					{ label: 'Call the flood now', card: DOWNPOUR, then: [arrived(RUINS), { do: 'gain', id: BROTHER, side: 'B' }, ...DELUGE] },
				],
			},
		],
		'1.21': DELUGE,
		// Washed Away, lost and won
		'1.22': [{ do: 'endStory' }, { do: 'event', text: 'RECLAIMERS WASHED AWAY' }, { do: 'event', text: 'AELL LOST' }, journey(LONE_TREE), { do: 'reclaimersGone' }, { do: 'travel', to: TUMBLEDOWN, terrain: 'mountain_pass' }],
		'1.23': [{ do: 'endStory' }, { do: 'event', text: 'RECLAIMERS WASHED AWAY' }, { do: 'event', text: 'AELL REDEEMED' }, { do: 'soothe', n: 2 }, { do: 'putBack', id: AELL }, journey(LONE_TREE), { do: 'reclaimersGone' }],
		// Worm Food: both lure amplifiers set (the bubble is checked off by the game)
		'1.24': [{ do: 'if', when: { has: { id: WORMS, side: 'A', what: 'boxes', min: 2 } }, then: [{ do: 'complete', id: WORMS, side: 'A' }, journey(MARSH), { do: 'complete', id: BROTHER, side: 'A' }] }],
		// Marsh of Rebirth with Kasende: at once, or in the morning
		'1.25': [
			{
				do: 'choose',
				options: [
					{ label: 'Camp first: the day ends here', card: MARSH, then: [arrived(MARSH), { do: 'gain', id: WORMS, side: 'B' }, { do: 'above', entry: '1.26', days: 1 }, { do: 'endDay', camp: 'here' }] },
					{ label: 'Start the lure now', card: KASENDE, then: [arrived(MARSH), { do: 'gain', id: WORMS, side: 'B' }, ...LURE] },
				],
			},
		],
		'1.26': LURE,
		// Gruesome Feast, won and lost
		'1.27': [{ do: 'endStory' }, { do: 'soothe', n: 2 }, { do: 'event', text: 'RECLAIMERS CONSUMED' }, { do: 'event', text: 'KASENDE ALMOST SMILED' }, ...REPORT],
		'1.28': [{ do: 'event', text: 'KASENDE LOST' }, { do: 'endStory' }, { do: 'event', text: 'RECLAIMERS CONSUMED' }, journey(LONE_TREE)],
		// Spire Under Attack!: at once, or in the morning (not if 94.6 comes tomorrow)
		'1.29': [
			{ do: 'if', when: { has: { id: FALL, side: 'A', what: 'boxes', min: 3 } }, then: [{ do: 'fatigue', n: 2 }] },
			{
				do: 'choose',
				options: [
					{ label: 'Rest first: the day ends here', card: SPIRE, not: { tomorrow: '94.6' }, then: [{ do: 'complete', id: FALL, side: 'A' }, { do: 'gain', id: FALL, side: 'B' }, { do: 'above', entry: '1.29a', days: 1 }, { do: 'endDay', camp: 'here' }] },
					{ label: 'Into Spire now', card: FALL, then: EVACUATE },
				],
			},
		],
		'1.29a': EVACUATE,
		'1.29b': EVACUATE,
		// The Fall of Spire: everyone out, or the day ends first
		'1.30': [{ do: 'complete', id: FALL, side: 'B' }, { do: 'soothe', n: 4 }, { do: 'event', text: 'SPIRE FALLEN' }, ...REPORT],
		'1.31': [{ do: 'complete', id: FALL, side: 'B' }, { do: 'event', text: 'SPIRE FALLEN' }, journey(LONE_TREE)],
		// Back at Lone Tree Station
		'1.32': [arrived(LONE_TREE), { do: 'gain', id: REMOVE, side: 'B' }, { do: 'endDay', camp: 'here' }],
		// The Valley’s Secrets: all thirteen written (SECRETS in missions.ts)
		'1.33': [{ do: 'complete', id: REMOVE, side: 'B' }, { do: 'reward', id: CONNECTED }],
		// Lure: the predator comes (the sub-entries A–D are all here)
		'1.42': [
			{ do: 'turn', id: LURED },
			{ do: 'if', when: { event: 'UNDERSTOOD THE MULCHER' }, then: [{ do: 'afterwards', then: [{ do: 'calm', n: 2 }, { do: 'soothe', n: 1 }] }] },
		],
		// Confront, by progress and by harm
		'1.43': predators({ [QUIET]: '01209', [UMBRA]: '01217', [CLICKER]: '01202' }),
		'1.44': predators({ [QUIET]: '01201', [UMBRA]: '01210', [CLICKER]: '01202' }),
		// Search: found, with a predator about if it took 2 days or more
		'1.45': [{ do: 'if', when: { has: { id: SEARCH, side: 'A', what: 'days', min: 2 } }, then: [{ do: 'bringNext' }] }, { do: 'turn', id: SEARCH }],
		'1.46': [saved(LUNN, 'LUNN'), saved(VIRA, 'VIRA'), saved(KASENDE, 'KASENDE', { do: 'if', when: { on: { id: REMOVE, side: 'A' } }, then: [{ do: 'go', entry: '76.1' }] })],
		// Rescue in the morning: morning() in engine.ts puts them into play
		'1.47': [],
		// Journey: the entry of the place you've reached
		'1.50': (
			[
				[SPIRE, '1.08'],
				[BIO, '1.13'],
				[MEADOW, '1.18'],
				[RUINS, '1.20'],
				[MARSH, '1.25'],
				[LONE_TREE, '1.32'],
			] as const
		).map(([at, entry]): Do => ({ do: 'if', when: { at }, then: [{ do: 'go', entry }] })),
		// ---- Locations. White Sky
		'3': [
			visit(SILARO, '53.6'),
			visit(TALA, '84.7'),
			{ do: 'if', when: { event: 'WHITE SKY FLOODED' }, then: [{ do: 'go', entry: '3.1' }], else: [{ do: 'if', when: { day: [15, 16, 17, 18, 19, 20] }, then: [{ do: 'go', entry: '3.2' }] }] },
		],
		'3.1': [{ do: 'find', id: DAMAGE }],
		'3.2': [{ do: 'guests', n: 3 }],
		// Spire, Branch, The Fractured Wall
		'5': [visit(SILARO, '53.6'), visit(TALA, '84.8')],
		'6': [visit(SILARO, '53.6'), visit(TALA, '84.9')],
		'7': [],
		// Meadow, and its festival
		'8': [
			visit(TALA, '84.10'),
			{ do: 'if', when: { event: 'CELEBRATED THE HARVEST FESTIVAL' }, then: [{ do: 'go', entry: '8.1' }], else: [{ do: 'if', when: { day: [6, 12, 18, 24, 30] }, then: [{ do: 'go', entry: '8.2' }] }] },
		],
		'8.1': [],
		'8.2': [{ do: 'noSetup' }, { do: 'find', id: '01331' }, { do: 'shuffleIn', id: CLICKER, n: 1 }, { do: 'partners' }],
		// Marsh of Rebirth; Heart of the Swamp; the Overgrown Ruins
		'9': [],
		'9.1': [],
		'9.2': [{ do: 'if', when: { at: MARSH }, then: [{ do: 'go', entry: '9.3' }], else: [{ do: 'exhaustBeings' }] }],
		'9.3': [{ do: 'reward', id: '01208' }],
		// Tumbledown
		'10': [visit(TALA, '84.11'), { do: 'if', when: { met: { id: SEARCH, subject: KASENDE } }, then: [], else: [{ do: 'leaveOut', id: KASENDE }] }],
		'11': [],
		// Golden Shore
		'12': [{ do: 'if', when: { inPlay: AR_TEL }, then: [{ do: 'go', entry: '12.1' }], else: [{ do: 'if', when: { event: 'GOLDEN SHORE FLOODED' }, then: [{ do: 'go', entry: '12.2' }] }] }],
		'12.1': favour(AR_TEL, '01211', 'FOUND THE PERFECT FISHING SPOT'),
		'12.2': [{ do: 'find', id: DAMAGE }],
		'13': [],
		'14': [],
		'15': [],
		// Kobo's Market
		'16': [{ do: 'if', when: { inPlay: NAL }, then: [{ do: 'go', entry: '16.1' }], else: [{ do: 'if', when: { event: "KOBO'S MARKET FLOODED" }, then: [{ do: 'go', entry: '16.2' }] }] }],
		'16.1': favour(NAL, '01225', 'SPOKE WITH A SPIRIT'),
		'16.2': [{ do: 'find', id: DAMAGE }],
		// The Philosopher's Garden and The High Basin: what clearing Seilo or Lyn there does is in their own entries
		'17': [visit(SEILO, '17.1')],
		'17.1': [],
		'18': [visit(LYN, '18.1')],
		'18.1': [{ do: 'find', id: '01287', deck: true }],
		// The Plummet
		'19': [visit(DACE, '19.1')],
		'19.1': favour(DACE, '01205', 'SEEN A PERSON FLY'),
		'20': [],
		'21': [],
		'22': [],
		// Headwaters Station: the dive
		'23': [],
		'23.1': [{ do: 'reward', id: '01224' }],
		// Greenbriar Knoll
		'24': [visit(JARIS, '24.1')],
		'24.1': [{ do: 'night' }, { do: 'helped', id: JARIS }, { do: 'discard', id: JARIS }, { do: 'event', text: 'FACED YOUR DEEPEST FEARS' }],
		'25': [],
		'26': [],
		'27': [],
		// Terravore
		'28': [],
		'28.1': [
			{
				do: 'choose',
				options: [
					{ label: 'Take the path along the side: a sun is safe, or 3 fatigue each', card: '01403', then: [{ do: 'draw', safe: ['sun'], else: [{ do: 'fatigue', n: 3 }] }] },
					{ label: 'Take the log through the pool: a sun or a mountain is safe, or 1 injury each', card: '01287', then: [{ do: 'draw', safe: ['sun', 'mountain'], else: [{ do: 'injury', n: 1 }] }] },
				],
			},
			{ do: 'reward', id: '01223' },
		],
		// ---- People and features of the location sets. A Trick of the Light
		'39': signpost(TRICK, [[{ event: 'MET AN INTERLOPER' }, '39.1'], [null, '39.2']], [[{ event: 'MET AN INTERLOPER' }, '39.4'], [null, '39.5']]),
		'39.1': [{ do: 'go', entry: '39.3' }],
		'39.2': [{ do: 'go', entry: '39.3' }],
		'39.3': [{ do: 'if', when: { inPlay: KORDO }, then: [{ do: 'progress', id: TRICK, n: 5 }] }],
		'39.4': [{ do: 'if', when: { inPlay: KORDO }, then: [{ do: 'go', entry: '39.6' }], else: rest(2) }],
		'39.5': [{ do: 'reward', id: '01219' }, { do: 'event', text: 'MET AN INTERLOPER' }, visit(KORDO, '39.6')],
		'39.6': [{ do: 'helped', id: KORDO }, { do: 'discard', id: KORDO }, { do: 'reward', id: PARTNERS[KORDO][1] }, { do: 'event', text: KORDO_FOUND }],
		'40': [],
		// Lunn
		'41': signpost(LUNN, [[{ event: 'SAVED LUNN' }, '41.1'], [null, '41.2']], [[{ event: 'SAVED LUNN' }, '41.3'], [null, '41.4']], '41.5'),
		'41.1': [],
		'41.2': [],
		'41.3': [{ do: 'trade', search: true, who: LUNN }],
		'41.4': [{ do: 'trade', who: LUNN }],
		'41.5': DAY_ENDS,
		// Topside Mast: a flight in the Swift
		'42': signpost(MAST, [[null, '42.1']], [[null, '42.2']]),
		'42.1': [],
		'42.2': [{ do: 'ride', on: 'swift' }],
		'43': [],
		// Kordo and Nal
		'44': signpost(KORDO, [[{ not: { met: { id: MULCH } } }, '44.1'], [{ event: KORDO_FOUND }, '44.2'], [null, '44.3']], [[{ helping: KORDO }, '44.4'], [{ event: KORDO_FOUND }, '44.5'], [null, '44.6']], '44.7'),
		'44.1': [{ do: 'beside', id: NAL, who: KORDO }, { do: 'go', entry: '45.4' }],
		'44.2': [],
		'44.3': [],
		'44.4': keepOn(KORDO, 2),
		'44.5': rest(2),
		'44.6': offer(KORDO, 'Go with Kordo to the Northern Outpost', 2),
		'44.7': DAY_ENDS,
		'45': signpost(NAL, [[{ not: { met: { id: MULCH } } }, '45.1'], [{ event: PARTNERS[NAL][0] }, '45.2'], [null, '45.3']], [[{ helping: NAL }, '45.5'], [{ event: PARTNERS[NAL][0] }, '45.6'], [null, '45.7']], '45.8'),
		'45.1': [{ do: 'beside', id: KORDO, who: NAL }, { do: 'go', entry: '45.4' }],
		'45.2': [],
		'45.3': [],
		'45.4': [
			{ do: 'reward', id: '01212' },
			{
				do: 'choose',
				options: [
					{ label: 'Kordo is right: the mulcher must go', card: KORDO, then: [{ do: 'gain', id: MULCH, side: 'B' }] },
					{ label: 'Nal is right: it’s misunderstood', card: NAL, then: [{ do: 'gain', id: MULCH, side: 'A' }] },
				],
			},
		],
		'45.5': keepOn(NAL, 2),
		'45.6': offer(NAL, 'Go with Nal to Kobo’s Market', 2),
		'45.7': offer(NAL, 'Go with Nal to Kobo’s Market', 2),
		'45.8': DAY_ENDS,
		'46': [],
		// Hy Pimpot; 47.4 = three flora for the stew
		'47': signpost(HY, [[null, '47.1']], [[{ helping: HY }, '47.2'], [null, '47.3']], '47.6'),
		'47.1': [],
		'47.2': keepOn(HY, 1),
		'47.3': offer(HY, 'Gather ingredients with Hy', 1),
		'47.4': [{ do: 'if', when: { at: LONE_TREE }, then: [{ do: 'strip', id: HY }, ...rest(4)], else: [{ do: 'go', entry: '47.5' }] }],
		'47.5': [{ do: 'strip', id: HY }, ...rest(4), { do: 'reward', id: '01226' }, { do: 'helped', id: HY }, { do: 'discard', id: HY }],
		'47.6': DAY_ENDS,
		// Ar Tel
		'48': signpost(AR_TEL, [[{ basket: true }, '48.1'], [{ event: PARTNERS[AR_TEL][0] }, '48.2'], [null, '48.3']], [[{ helping: AR_TEL }, '48.4'], [{ event: PARTNERS[AR_TEL][0] }, '48.5'], [null, '48.6']], '48.7'),
		'48.1': [],
		'48.2': [],
		'48.3': [],
		'48.4': keepOn(AR_TEL, 1),
		'48.5': offer(AR_TEL, 'Take Ar Tel to Golden Shore', 1),
		'48.6': offer(AR_TEL, 'Take Ar Tel to Golden Shore', 1),
		'48.7': DAY_ENDS,
		// Vira and her boat
		'49': signpost(VIRA, [[{ basket: true }, '49.1'], [{ event: 'SAVED VIRA' }, '49.2'], [null, '49.3']], [[{ event: 'SAVED VIRA' }, '49.4'], [null, '49.5']], '49.6'),
		'49.1': [],
		'49.2': [],
		'49.3': [],
		'49.4': [{ do: 'ride', on: 'river' }],
		'49.5': [{ do: 'ride', on: 'lake' }],
		'49.6': DAY_ENDS,
		// The Bubble
		'50': signpost(BUBBLE, [[null, '50.1']], [[allFound, '50.3'], [{ met: { id: ARCOLOGY } }, '50.4'], [null, '50.2']]),
		'50.1': [],
		'50.2': [{ do: 'gain', id: ARCOLOGY, side: 'A' }],
		'50.3': [{ do: 'reward', id: '01218' }, { do: 'complete', id: ARCOLOGY, side: 'A' }],
		'50.4': rest(2),
		// Elder Murtok Gral
		'51': signpost(MURTOK, [[{ basket: true }, '51.1'], [{ done: { id: LURED, side: 'B', subject: QUIET } }, '51.2'], [null, '51.3']], [[{ met: { id: LURED, subject: QUIET } }, '51.4'], [null, '51.5']], '51.6'),
		'51.1': [],
		'51.2': [],
		'51.3': [],
		'51.4': [],
		'51.5': worry(MURTOK, 'Lure Quiet away', LURED, QUIET, 2),
		'51.6': DAY_ENDS,
		'52': [],
		// Silaro Mako (53.6: where his samples can be tested)
		'53': signpost(SILARO, [[allFound, '50.3'], [{ event: PARTNERS[SILARO][0] }, '53.1'], [null, '53.2']], [[{ helping: SILARO }, '53.3'], [{ event: PARTNERS[SILARO][0] }, '53.4'], [null, '53.5']], '53.7'),
		'53.1': [],
		'53.2': [],
		'53.3': keepOn(SILARO, 2),
		'53.4': offer(SILARO, 'Take Silaro to White Sky, Branch or Spire', 2),
		'53.5': offer(SILARO, 'Take Silaro to White Sky, Branch or Spire', 2),
		'53.6': [...thanks(SILARO), { do: 'discard', id: SILARO }],
		'53.7': DAY_ENDS,
		'54': [],
		'55': [],
		'56': [],
		'57': [],
		// Arcology Threshold
		'58': signpost(THRESHOLD, [[null, '58.1']], [[allFound, '50.3'], [{ met: { id: ARCOLOGY } }, '58.3'], [null, '58.2']]),
		'58.1': [],
		'58.2': [{ do: 'gain', id: ARCOLOGY, side: 'A' }],
		'58.3': rest(2),
		// Dace
		'59': signpost(DACE, [[{ on: { id: REMOVE, side: 'A' } }, '59.1'], [{ event: PARTNERS[DACE][0] }, '59.2'], [null, '59.3']], [[{ helping: DACE }, '59.4'], [{ event: PARTNERS[DACE][0] }, '59.5'], [null, '59.6']], '59.7'),
		// (our reading: Lost Brother is only given once)
		'59.1': [{ do: 'if', when: { met: { id: BROTHER } }, then: [], else: [{ do: 'gain', id: BROTHER, side: 'A' }] }],
		'59.2': [],
		'59.3': [],
		'59.4': keepOn(DACE, 2),
		'59.5': offer(DACE, 'Take Dace to The Plummet', 2),
		'59.6': offer(DACE, 'Take Dace to The Plummet', 0, [], [{ do: 'event', text: 'KIND WORDS WITH DACE' }]),
		'59.7': DAY_ENDS,
		// Elder Mora Orlin
		'60': signpost(ORLIN, [[{ done: { id: LURED, side: 'B', subject: UMBRA } }, '60.1'], [null, '60.2']], [[{ met: { id: LURED, subject: UMBRA } }, '60.3'], [null, '60.4']], '60.5'),
		'60.1': [],
		'60.2': [],
		'60.3': [],
		'60.4': worry(ORLIN, 'Lure Umbra away', LURED, UMBRA, 2),
		'60.5': DAY_ENDS,
		// Tollin Lang
		'61': signpost(TOLLIN, [[{ event: PARTNERS[TOLLIN][0] }, '61.1'], [null, '61.2']], [[{ at: '01387' }, '61.3'], [{ helping: TOLLIN }, '61.4'], [{ event: PARTNERS[TOLLIN][0] }, '61.5'], [null, '61.6']], '61.7'),
		'61.1': [],
		'61.2': [],
		'61.3': thanks(TOLLIN),
		'61.4': keepOn(TOLLIN, 2),
		'61.5': offer(TOLLIN, 'Take Tollin to Stoneweaver Bridge', 2, [{ do: 'event', text: "APPRECIATED TOLLIN'S ART" }]),
		'61.6': offer(TOLLIN, 'Take Tollin to Stoneweaver Bridge', 2),
		'61.7': DAY_ENDS,
		'62': [],
		'63': [],
		// Seilo Griss
		'64': signpost(SEILO, [[{ event: PARTNERS[SEILO][0] }, '64.1'], [null, '64.2']], [[{ at: '01389' }, '64.3'], [{ helping: SEILO }, '64.4'], [{ event: PARTNERS[SEILO][0] }, '64.5'], [null, '64.6']], '64.7'),
		'64.1': [],
		'64.2': [],
		'64.3': thanks(SEILO),
		'64.4': keepOn(SEILO, 2),
		'64.5': offer(SEILO, 'Take Seilo to The Philosopher’s Garden', 2),
		'64.6': offer(SEILO, 'Take Seilo to The Philosopher’s Garden', 2),
		'64.7': DAY_ENDS,
		// Lyn Mira
		'65': signpost(LYN, [[{ event: PARTNERS[LYN][0] }, '65.1'], [null, '65.2']], [[{ at: '01390' }, '65.3'], [{ helping: LYN }, '65.4'], [{ event: PARTNERS[LYN][0] }, '65.5'], [null, '65.6']], '65.7'),
		'65.1': [],
		'65.2': [],
		'65.3': thanks(LYN),
		'65.4': keepOn(LYN, 2),
		'65.5': offer(LYN, 'Take Lyn to The High Basin', 2),
		'65.6': offer(LYN, 'Take Lyn to The High Basin', 2),
		'65.7': DAY_ENDS,
		// Elder Tesoral Hale
		'66': signpost(HALE, [[{ done: { id: SEARCH, side: 'B', subject: VIRA } }, '66.1'], [null, '66.2']], [[{ met: { id: SEARCH, subject: VIRA } }, '66.3'], [null, '66.4']], '66.5'),
		'66.1': [],
		'66.2': [],
		'66.3': [],
		'66.4': worry(HALE, 'Look for Vira', SEARCH, VIRA, 0, [{ do: 'above', entry: '94.8', days: 3 }]),
		'66.5': DAY_ENDS,
		// Dancer’s Round
		'67': [{ do: 'danced' }],
		'67.1': [{ do: 'event', text: 'CELEBRATED THE HARVEST FESTIVAL' }],
		// Trained Stilt-Horse
		'68': signpost(HORSE, [[{ event: 'ACCEPTED AS A RIDER' }, '68.1'], [null, '68.2']], [[null, '68.3']]),
		'68.1': [{ do: 'progress', id: HORSE, n: 2 }],
		'68.2': [],
		'68.3': [{ do: 'mount', id: HORSE }, { do: 'event', text: 'ACCEPTED AS A RIDER' }],
		// Elder Jular Abel
		'69': signpost(ABEL, [[{ done: { id: LURED, side: 'B', subject: CLICKER } }, '69.1'], [null, '69.2']], [[{ met: { id: LURED, subject: CLICKER } }, '69.3'], [null, '69.4']], '69.5'),
		'69.1': [],
		'69.2': [],
		'69.3': [],
		'69.4': worry(ABEL, 'Lure Ol’ Bloody Clicker away', LURED, CLICKER, 2),
		'69.5': DAY_ENDS,
		// ---- Biscuit Delivery: the basket (missionsOnLeave() in engine.ts flips the mission), White Sky fed, and out on your own
		'1.01': [],
		'1.02': [...DELIVERED, { do: 'soothe', n: 2 }, { do: 'go', entry: '1.03' }],
		'1.02a': [...DELIVERED, { do: 'soothe', n: 2 }, { do: 'go', entry: '1.03' }],
		'1.03': [
			{
				do: 'choose',
				options: [
					{ label: 'Carry on exploring', card: CALYPSA, then: [] },
					{ label: 'End the day here and make camp', card: 'here', then: [{ do: 'endDay', camp: 'here' }] },
				],
			},
		],
		'1.07a': [journey(SPIRE), { do: 'above', entry: '94.3', days: 4 }],
		// The mulcher, understood or beaten
		'1.40': [{ do: 'complete', id: MULCH, side: 'A' }, { do: 'event', text: 'UNDERSTOOD THE MULCHER' }, { do: 'soothe', n: 2 }],
		'1.41': [{ do: 'complete', id: MULCH, side: 'B' }, { do: 'forGood', id: MULCHER }, { do: 'soothe', n: 2 }],
		// Rescue, cleared by harm: the mission's own step asks who carries them
		'1.48': ways([[{ on: { id: SEARCH, side: 'B', subject: LUNN } }, '1.48a'], [{ on: { id: SEARCH, side: 'B', subject: VIRA } }, '1.48b'], [null, '1.48c']]),
		'1.48a': [],
		'1.48b': [],
		'1.48c': [],
		// Arcology Archaeology (its bubble is checked off by the game)
		'1.49': [],
		// ---- More locations
		'2': [],
		'29': [],
		'30': [visit(KASENDE, '30.1')],
		'30.1': [],
		'31': [],
		'32': [],
		'33': [],
		'34': [],
		'34.1': [], // DRAWS
		'35': [],
		'36': [],
		'37': [],
		'38': [],
		// ---- People and features, on from 69. Jaris
		'70': signpost(JARIS, [[{ event: PARTNERS[JARIS][0] }, '70.1'], [null, '70.2']], [[{ helping: JARIS }, '70.3'], [{ event: PARTNERS[JARIS][0] }, '70.4'], [null, '70.5']], '70.6'),
		'70.1': [],
		'70.2': [],
		'70.3': keepOn(JARIS, 2),
		'70.4': offer(JARIS, 'Go up Greenbriar Knoll with Jaris', 2),
		'70.5': offer(JARIS, 'Go up Greenbriar Knoll with Jaris', 2),
		'70.6': DAY_ENDS,
		// Ol’ Bloody Clicker, The Roiling
		'71': signpost(CLICKER, [[{ inPlay: ROUND }, '71.1'], [null, '71.2']], []),
		'71.1': [{ do: 'discard', id: ROUND }],
		'71.2': [],
		'72': signpost(ROILING, [[null, '72.1']], [[null, '72.2']]),
		'72.1': [],
		'72.2': [],
		// Read without being sent there: only the first time (the event is our own wording, to remember it)
		'73': [{ do: 'if', when: { event: 'STRAYED INTO THE FOG' }, then: [], else: [{ do: 'weather', id: '01376' }, { do: 'event', text: 'STRAYED INTO THE FOG' }] }],
		// Aell
		'74': signpost(
			AELL,
			[[{ on: { id: WORMS, side: 'B' } }, '74.1'], [{ on: { id: REMOVE, side: 'A' } }, '1.19'], [null, '74.3']],
			[[{ on: WASHED_AWAY }, '74.4'], [null, '74.5']],
			[[{ on: WASHED_AWAY }, '1.22'], [{ on: { id: WORMS, side: 'B' } }, '74.6'], [null, '74.7']],
		),
		'74.1': [],
		'74.3': [],
		'74.4': [{ do: 'floodOn' }, { do: 'keep', id: AELL }],
		'74.5': [{ do: 'newWeather' }],
		'74.6': [{ do: 'event', text: 'AELL LOST' }, { do: 'forGood', id: AELL }],
		'74.7': DAY_ENDS,
		'75': [],
		// Kasende (our reading of 76.1: Worm Food is only given once)
		'76': signpost(
			KASENDE,
			[[{ on: { id: REMOVE, side: 'A' } }, '76.1'], [{ event: PARTNERS[KASENDE][0] }, '76.2'], [null, '76.3']],
			[[{ on: { id: WORMS, side: 'B' } }, '76.4'], [{ discarded: 'Hydraworm' }, '76.5'], [{ helping: KASENDE }, '76.6'], [{ event: PARTNERS[KASENDE][0] }, '76.7'], [null, '76.8']],
			[[{ on: { id: WORMS, side: 'B' } }, '1.28'], [null, '76.9']],
		),
		'76.1': [{ do: 'if', when: { met: { id: WORMS } }, then: [], else: [{ do: 'gain', id: WORMS, side: 'A' }] }],
		'76.2': [],
		'76.3': [],
		'76.4': [
			{ do: 'steps', steps: [{ k: 'chooseSome', f: { words: ['being'], ready: true }, amt: { n: 3 }, text: 'Exhaust up to 3 beings.' }, { k: 'exhaust', to: { r: 'that' } }], says: 'lets you exhaust up to 3 beings' },
			{ do: 'keep', id: KASENDE },
		],
		'76.5': [{ do: 'steps', steps: [{ k: 'discard', to: { r: 'choose', f: { words: ['hydraworm'] } } }], says: 'discards a Hydraworm in play' }, ...thanks(KASENDE)],
		'76.6': keepOn(KASENDE, 2),
		'76.7': offer(KASENDE, 'Hunt hydraworms with Kasende at Michael’s Bog', 2),
		'76.8': offer(KASENDE, 'Hunt hydraworms with Kasende at Michael’s Bog', 2),
		'76.9': DAY_ENDS,
		// Elder Cormak Wellers
		'77': signpost(WELLERS, [[{ done: { id: SEARCH, side: 'B', subject: KASENDE } }, '77.1'], [null, '77.2']], [[{ met: { id: SEARCH, subject: KASENDE } }, '77.3'], [null, '77.4']], '77.5'),
		'77.1': [],
		'77.2': [],
		'77.3': [],
		'77.4': worry(WELLERS, 'Look for Kasende', SEARCH, KASENDE, 0, [{ do: 'above', entry: '94.9', days: 3 }]),
		'77.5': DAY_ENDS,
		// Arcology Sinkhole
		'78': signpost(SINKHOLE, [[null, '78.1']], [[{ on: { id: ARCOLOGY } }, '78.2'], [null, '78.3']]),
		'78.1': [],
		'78.2': [{ do: 'steps', steps: [{ k: 'eachRanger', steps: [{ k: 'recycle', n: 2, upTo: true }] }], says: 'lets each Ranger shuffle up to 2 cards from their discard into their deck' }],
		'78.3': [{ do: 'tech' }],
		'79': [],
		// Quisi and Oura Vos (our reading of 80.2: a Helping Hand on Oura goes back too)
		'80': signpost(QUISI, [[{ basket: true }, '80.1'], [{ inPlay: OURA }, '80.2'], [null, '80.3']], [[null, '80.5']], '80.6'),
		'80.1': [],
		'80.2': [{ do: 'reward', id: '01228' }, { do: 'event', text: ACCEPTED }, { do: 'if', when: { helping: OURA }, then: [{ do: 'helped', id: OURA }] }, { do: 'discard', id: OURA }, { do: 'discard', id: QUISI }, { do: 'soothe', n: 2 }],
		'80.3': [],
		'80.4': [], // DRAWS
		'80.5': rest(2),
		'80.6': DAY_ENDS,
		'81': signpost(OURA, [[{ inPlay: QUISI }, '80.2'], [{ event: ACCEPTED }, '81.1'], [null, '81.2']], [[{ helping: OURA }, '81.3'], [{ event: ACCEPTED }, '81.4'], [null, '81.5']], '81.6'),
		'81.1': [],
		'81.2': [],
		'81.3': keepOn(OURA, 2),
		'81.4': offer(OURA, 'Help Oura find Quisi', 2),
		'81.5': offer(OURA, 'Help Oura find Quisi', 2),
		'81.6': DAY_ENDS,
		// Sil Belai
		'82': signpost(
			SIL,
			[[{ event: PARTNERS[SIL][0] }, '82.1'], [null, '82.2']],
			[[{ all: [{ helping: SIL }, { place: 'mountain' }] }, '82.3'], [{ helping: SIL }, '82.4'], [{ event: PARTNERS[SIL][0] }, '82.5'], [null, '82.6']],
			'82.7',
		),
		'82.1': [],
		'82.2': [],
		'82.3': thanks(SIL),
		'82.4': keepOn(SIL, 2),
		'82.5': offer(SIL, 'Take Sil to a mountain', 2),
		'82.6': offer(SIL, 'Take Sil to a mountain', 2),
		'82.7': DAY_ENDS,
		// Ren Kobo
		'83': signpost(REN, [[null, '83.1']], [[null, '83.2']], '83.3'),
		'83.1': [],
		'83.2': [{ do: 'trade', who: REN, or: 2 }],
		'83.3': DAY_ENDS,
		// Tala: 84.7–84.10 are places that don't suit her, 84.11 is Tumbledown (setAll() moves her there)
		'84': signpost(TALA, [[{ event: HOUSED }, '84.1'], [null, '84.2']], [[{ helping: TALA }, '84.3'], [{ event: HOUSED }, '84.4'], [null, '84.5']], '84.6'),
		'84.1': [],
		'84.2': [],
		'84.3': keepOn(TALA, 2),
		'84.4': rest(2),
		'84.5': offer(TALA, 'Help Tala find a home', 2),
		'84.6': DAY_ENDS,
		'84.7': [],
		'84.8': [],
		'84.9': [],
		'84.10': [],
		'84.11': favour(TALA, '01216', HOUSED),
		// Calypsa's contest: how tired are you?
		'85': signpost(CALYPSA, [[null, '85.1']], [[{ helping: CALYPSA }, '85.2'], [null, '85.3']], '85.4'),
		'85.1': [],
		'85.2': [{ do: 'if', when: { tired: 4 }, then: [{ do: 'reward', id: '01231' }] }, { do: 'helped', id: CALYPSA }],
		'85.3': [
			{ do: 'steps', steps: [{ k: 'exhaust', to: { r: 'choose', f: { words: ['being'], not: 'human', ready: true } } }], says: 'exhausts a non-human being you choose' },
			...offer(CALYPSA, 'Take on the challenge: your fatigue is discarded first', 2, [{ do: 'dropFatigue' }]),
		],
		'85.4': DAY_ENDS,
		// The Fundamentalist
		'86': signpost(TYKOR, [[{ at: '01411' }, '86.1'], [null, '86.2']], [[{ on: { id: INVASION } }, '86.3'], [null, '86.4']], '86.5'),
		'86.1': [],
		'86.2': [],
		'86.3': stay(TYKOR),
		'86.4': stay(TYKOR),
		'86.5': DAY_ENDS,
		// Ben Amon and the Swift
		'87': signpost(BEN, [[null, '87.1']], [[null, '87.2']], '87.3', 'ranger'),
		'87.1': [],
		'87.2': [{ do: 'ride', on: 'ben' }],
		'87.3': DAY_ENDS,
		'88': [],
		'89': [],
		// Mysterious Verdessian
		'90': signpost(VERDESSIAN, [[null, '90.1']], [[null, '90.2']], '90.3'),
		'90.1': [],
		'90.2': [{ do: 'if', when: { on: { id: RISING, side: 'B' } }, then: [{ do: 'complete', id: RISING, side: 'B' }, { do: 'gain', id: VINES, side: 'A' }] }, { do: 'home', id: VERDESSIAN }],
		'90.3': [{ do: 'event', text: 'VERDESSIAN KILLED?' }, { do: 'complete', id: RISING, side: 'B' }, { do: 'complete', id: VINES, side: 'B' }, { do: 'home', id: VERDESSIAN }],
		// ---- Entries a mission has you read instead. Biscuit Delivery
		'91': crowd(
			[
				{ id: KORDO, enters: '91.1', cleared: '91.5', harm: '44.7' },
				{ id: NAL, enters: '91.2', cleared: '91.6', harm: '45.8' },
				{ id: HY, enters: '91.3', cleared: '91.7', harm: '47.6' },
				{ id: QUISI, enters: '91.4', cleared: '91.8', harm: '80.6' },
			],
		),
		'91.1': [],
		'91.2': [],
		'91.3': [],
		'91.4': [],
		'91.5': rest(2),
		'91.6': rest(2),
		'91.7': [{ do: 'keep', id: HY }],
		'91.8': rest(2),
		// Deeper Motives, at Tumbledown
		'92': crowd(
			[
				{ id: NAL, cleared: '92.2', harm: '45.8' },
				{ id: VERDESSIAN, cleared: '92.3', harm: '90.3' },
			],
			[[{ of: TUMBLEDOWN }, '92.1']],
		),
		'92.1': [{ do: 'bring', id: NAL }, { do: 'beside', id: VERDESSIAN, who: NAL, any: true }, { do: 'if', when: { met: { id: SEARCH, subject: KASENDE } }, then: [], else: [{ do: 'leaveOut', id: KASENDE }] }],
		'92.2': [{ do: 'returnBeat' }, { do: 'keep', id: NAL }],
		'92.3': [{ do: 'steps', steps: [{ k: 'exhaustAll', f: { words: ['flora'], ready: true, notNamed: 'Mysterious Verdessian' } }], says: 'exhausts every other flora' }, { do: 'keep', id: VERDESSIAN }],
		// The Fall of Spire
		'93': crowd(
			[
				{ id: DACE, enters: '93.1', cleared: '93.5', harm: '93.9' },
				{ id: ORLIN, enters: '93.2', cleared: '93.6', harm: '93.9' },
				{ id: TOLLIN, enters: '93.3', cleared: '93.7', harm: '93.9' },
				{ id: THRESHOLD, cleared: '93.8' },
			],
			[[null, '93.4']],
		),
		'93.1': known('KIND WORDS WITH DACE', DACE),
		'93.2': known('IMPRESSED ELDER ORLIN', ORLIN),
		'93.3': known("APPRECIATED TOLLIN'S ART", TOLLIN),
		'93.4': [],
		'93.5': group(DACE, 'DACE'),
		'93.6': group(ORLIN, 'ELDER ORLIN'),
		'93.7': group(TOLLIN, 'TOLLIN'),
		'93.8': [],
		'93.9': [DACE, ORLIN, TOLLIN].map((id): Do => ({ do: 'if', when: { cleared: id, by: 'harm' }, then: [{ do: 'putBack', id }, { do: 'shuffleIn', id, n: 1, deck: 'Spire' }] })),
		// ---- Written above a day. Biscuit Delivery, Rising Waters
		'94.1': [
			{
				do: 'if',
				when: { done: { id: BISCUITS, side: 'A' } },
				then: [{ do: 'energy' }],
				else: [{ do: 'if', when: { done: { id: BISCUITS, side: 'B' } }, then: [{ do: 'energy' }], else: [...DELIVERED, { do: 'go', entry: '1.03' }] }],
			},
		],
		'94.2': [{ do: 'if', when: { done: { id: RISING, side: 'A' } }, then: [{ do: 'energy' }], else: [{ do: 'flooded' }, { do: 'complete', id: RISING, side: 'A' }, { do: 'go', entry: '1.07a' }] }],
		// The invasion, in three steps
		'94.3': [
			{
				do: 'if',
				when: { done: { id: SENSORS, side: 'A' } },
				then: [],
				else: [
					{
						do: 'if',
						when: { done: { id: SENSORS, side: 'B' } },
						then: [],
						else: [
							arrived(SPIRE),
							{ do: 'complete', id: SENSORS, side: 'A' },
							{ do: 'complete', id: SENSORS, side: 'B' },
							{ do: 'event', text: 'SURPRISED BY THE INVASION' },
							{ do: 'gain', id: INVASION, side: 'A' },
							journey(BIO),
							{ do: 'above', entry: '94.4', days: 7 },
							{ do: 'newPath' },
						],
					},
				],
			},
		],
		'94.4': [{ do: 'if', when: { on: { id: INVASION, side: 'A' } }, then: [{ do: 'complete', id: INVASION, side: 'A' }, { do: 'gain', id: INVASION, side: 'B' }, { do: 'above', entry: '94.5', days: 7 }, { do: 'newPath' }] }],
		'94.5': [WASHED_AWAY, { id: WORMS, side: 'B' } as const].reduceRight<Do[]>(
			(other, m) => [{ do: 'if', when: { on: m }, then: [], else: [{ do: 'if', when: { done: m }, then: [], else: other }] }],
			[{ do: 'endStory' }, { do: 'gain', id: FALL, side: 'A' }, { do: 'above', entry: '94.6', days: 3 }, { do: 'newPath' }],
		),
		'94.6': [
			{
				do: 'if',
				when: { done: { id: FALL, side: 'B' } },
				then: [{ do: 'energy' }],
				else: [{ do: 'complete', id: FALL, side: 'A' }, journey(LONE_TREE), { do: 'event', text: 'SPIRE FALLEN' }, { do: 'event', text: 'MISSED IT' }],
			},
		],
		'94.7': rescueDue(LUNN, 'LUNN'),
		'94.8': rescueDue(VIRA, 'VIRA'),
		'94.9': rescueDue(KASENDE, 'KASENDE'),
		'94.10': [
			{
				do: 'if',
				when: { on: { id: VINES, side: 'B' } },
				then: [{ do: 'complete', id: VINES, side: 'B' }, { do: 'event', text: 'ANGERED THE VERDESSIAN' }],
				else: [{ do: 'if', when: { done: { id: VINES, side: 'B' } }, then: [{ do: 'energy' }] }],
			},
		],
		// Flood Damage repaired
		'95': [{ do: 'discard', id: DAMAGE }, { do: 'dry' }, { do: 'soothe', n: 4 }],
	},
	// Spire in Bloom (steps 17a to 17c3: all of them)
	SiB: {
		// Flower Collection done (from Etra's own entry), then Tiella
		'1.201': [
			{ do: 'complete', id: FLOWERS, side: 'A' },
			{ do: 'if', when: { not: { cleared: ETRA } }, then: [{ do: 'discard', id: ETRA }] },
			{ do: 'event', text: SUPPLIED },
			{ do: 'soothe', n: 2 },
			TIELLA,
		],
		// Supply Run: Raemon at White Sky, lost on the way, or safe at Brookside
		'1.203': [{ do: 'find', id: RAEMON, quiet: true }, { do: 'stock', id: RAEMON, n: 4 }, { do: 'turn', id: SUPPLY }],
		'1.204': [{ do: 'turn', id: SUPPLY, back: true }, { do: 'home', id: RAEMON }, { do: 'fatigue', n: 3 }],
		'1.205': [{ do: 'if', when: { holds: { id: RAEMON, min: 6 } }, then: supplied(true, 4), else: [{ do: 'if', when: { holds: { id: RAEMON, min: 3 } }, then: supplied(true, 2), else: supplied(false, 2) }] }],
		// Pollen Collection (once only: both festival errands lead here)
		'1.206': [
			{
				do: 'choose',
				options: [
					{ label: 'Collect pollen for Tiella', card: WILD_GROWTH, not: { met: { id: FLOWERS, side: 'B' } }, then: [{ do: 'gain', id: FLOWERS, side: 'B' }] },
					{ label: 'Leave it to her', card: 'here', then: [] },
				],
			},
		],
		'1.207': [{ do: 'complete', id: FLOWERS, side: 'B' }, { do: 'reward', id: '04204' }],
		// Lost Letter: a search finds nothing, except in 1.215
		...Object.fromEntries(['1.202', '1.208', '1.212', '1.217', '1.221', '1.223'].map((e) => [e, []])),
		'1.214': [
			{ do: 'if', when: { holds: { id: LETTER, min: 1 } }, then: [{ do: 'soothe', n: 2 }] },
			{ do: 'complete', id: LETTER, side: 'B' },
			{ do: 'keep', id: '04018' },
		],
		'1.215': [{ do: 'turn', id: LETTER }, { do: 'event', text: LETTER_FOUND }],
		'1.216': [{ do: 'event', text: SEAL_BROKEN }],
		'1.216A': [{ do: 'event', text: SEAL_BROKEN }],
		// Tracking Destruction: found, then beaten or helped
		'210': [],
		'1.218': [{ do: 'turn', id: TRACKING }, { do: 'find', id: DEADFALL, quiet: true }],
		'1.219': RAMPAGE_OVER,
		'1.220': RAMPAGE_OVER,
		// The season of growth, the festival's day, and how it ended
		'216.1': [
			{ do: 'forecast', id: WILD_GROWTH, days: [0, 3, 6, 9] },
			{ do: 'if', when: { done: { id: REMOVE, side: 'A' } }, then: [{ do: 'above', entry: '216.2', days: 6 }], else: [{ do: 'above', entry: '216.2', days: 10 }] },
			{ do: 'gain', id: CAUSE, side: 'A' },
		],
		'216.2': [
			{
				do: 'if',
				when: { not: { all: [{ not: { on: { id: INVASION, side: 'B' } } }, { not: { on: { id: FALL } } }] } },
				then: [{ do: 'above', entry: '216.2', days: 1 }],
				else: [...festivalOver, { do: 'gain', id: FESTIVITIES, side: 'A' }, { do: 'above', entry: '216.3', days: 4 }, { do: 'forecast', id: WILD_GROWTH, days: [0, 1, 2, 3] }],
			},
		],
		'216.3': [
			{
				do: 'if',
				when: { event: 'SAVED THE FESTIVAL' },
				then: [{ do: 'energy' }],
				else: [{ do: 'if', when: { event: INFESTED }, then: [], else: [...festivalOver, { do: 'event', text: INFESTED }] }],
			},
		],
		// Brookside gets ready: Etra's two errands
		'1.222': [
			{ do: 'complete', id: CAUSE, side: 'A' },
			{ do: 'soothe', n: 2 },
			{ do: 'find', id: GROUNDS, quiet: true },
			{
				do: 'choose',
				options: [
					{ label: 'Check in on Raemon', card: RAEMON, then: [{ do: 'gain', id: SUPPLY, side: 'A' }] },
					{ label: 'Gather flowers for the tables', card: FLOWERS, then: [{ do: 'gain', id: FLOWERS, side: 'A' }] },
				],
			},
		],
		// The festival: today or in the morning, then the bees
		'1.209': [
			{
				do: 'choose',
				options: [
					{ label: 'It’s late: camp here and start in the morning', card: 'here', not: { tomorrow: '216.3' }, then: [{ do: 'above', entry: '1.210', days: 1 }, { do: 'endDay', camp: 'here' }] },
					{ label: 'Enjoy the festival now', card: GROUNDS, then: [{ do: 'comeOff', id: GROUNDS }, { do: 'turn', id: FESTIVITIES }, { do: 'reshuffle' }, ...friends, { do: 'refresh' }] },
				],
			},
		],
		'1.210': [{ do: 'find', id: GROUNDS, quiet: true }, { do: 'if', when: { event: PREPARED }, then: [ready] }, { do: 'turn', id: FESTIVITIES }, ...friends],
		'1.211': [
			{ do: 'complete', id: FESTIVITIES, side: 'B' },
			{ do: 'gain', id: CAUSE, side: 'B' },
			{ do: 'find', id: HIVE },
			{ do: 'enter', id: SWARM },
			{ do: 'if', when: { rangers: 2 }, then: [{ do: 'enter', id: SWARM, next: true }], else: [{ do: 'shuffleIn', id: SWARM, n: 1 }] },
		],
		'1.211A': [{ do: 'complete', id: CAUSE, side: 'B' }, { do: 'event', text: INFESTED }],
		'1.211B': beesGone,
		'1.211C': beesGone,
		'1.213': [
			{ do: 'complete', id: CAUSE, side: 'B' },
			{ do: 'reward', id: '04203' },
			{
				do: 'choose',
				options: [
					{ label: 'End the day: camp here', card: 'here', then: [{ do: 'endDay', camp: 'here', evening: true }] },
					{ label: 'Carry on: your friends from the festival go home', card: GROUNDS, then: [{ do: 'packUp', ids: [DACE, ORLIN, TOLLIN, BO, RAEMON, OLYV] }] },
				],
			},
		],
		// Buzzkill: humans among the bees
		'215': ways([[{ clearing: true, by: 'harm' }, '215.3'], [{ clearing: true }, '215.2'], [null, '215.1']]),
		'215.1': [{ do: 'sting' }],
		'215.2': [{ do: 'mirthOn' }],
		'215.3': [{ do: 'fatigue', n: 5 }],
		'213': ways([
			...guest(ORLIN, '213.1', '213.8'),
			...guest(DACE, '213.2', '213.9'),
			...guest(TOLLIN, '213.3', '213.10'),
			...guest(ETRA, '213.4', '213.11'),
			[{ all: [{ of: BO }, { not: { clearing: true } }, RECONCILED] }, '213.5a'],
			[{ all: [{ of: BO }, { clearing: true }, RECONCILED] }, '213.12a'],
			...guest(BO, '213.5', '213.12'),
			...guest(RAEMON, '213.6', '213.13'),
			[{ all: [{ of: OLYV }, { clearing: true }, { inPlay: BO }, RECONCILED] }, '213.12a'],
			[{ clearing: true }, '213.14'],
			[null, '213.7'],
		]),
		...Object.fromEntries(['213.1', '213.2', '213.3', '213.4', '213.5', '213.7'].map((e) => [e, []])),
		'213.5a': [olyvToo],
		'213.6': [{ do: 'if', when: { event: DRINK }, then: [{ do: 'stock', id: RAEMON, n: 4 }] }],
		...Object.fromEntries(['213.8', '213.9', '213.10', '213.11', '213.12', '213.13', '213.14'].map((e) => [e, fun(1)])),
		'213.12a': fun(2, BO, OLYV),
		// Etra, Master of Revels: the preparations, the way to the festival, a basket of treats, or a consensus
		'204': signpost(
			ETRA,
			[[PICKED, '1.201'], [PREPARING, '204.1'], [{ on: { id: FESTIVITIES, side: 'A' } }, '204.2'], [{ event: CONSENSUS }, '204.3'], [null, '204.4']],
			[[PICKED, '1.201'], [PREPARING, '204.5'], [{ on: { id: FESTIVITIES, side: 'A' } }, '204.6'], [{ event: CONSENSUS }, '204.7'], [{ all: [{ helping: ETRA }, { crowd: 4 }] }, '204.9'], [{ helping: ETRA }, '204.8'], [null, '204.10']],
			'204.11',
		),
		...Object.fromEntries(['204.1', '204.2', '204.3', '204.4'].map((e) => [e, []])),
		'204.5': [
			{
				do: 'choose',
				options: [
					{ label: 'Switch to Flower Collection', card: FLOWERS, not: { not: { on: { id: SUPPLY, side: 'A' } } }, then: [{ do: 'swap', from: SUPPLY, to: FLOWERS }] },
					{ label: 'Switch to Supply Run', card: SUPPLY, not: { not: { on: { id: FLOWERS, side: 'A' } } }, then: [{ do: 'swap', from: FLOWERS, to: SUPPLY }] },
					{ label: 'Carry on as you are', card: ETRA, then: [] },
				],
			},
			...rest(2),
		],
		'204.6': [
			...rest(2),
			{
				do: 'if',
				when: { inPlay: GROUNDS },
				then: [{ do: 'if', when: { not: { holds: { id: GROUNDS, min: 1 } } }, then: [{ do: 'steps', steps: [{ k: 'eachRanger', steps: TO_GROUNDS }], says: 'lets each Ranger move their token to Festival Grounds' }] }],
				else: [{ do: 'if', when: { discarded: 'Festival Grounds' }, then: [{ do: 'find', id: GROUNDS }], else: [{ do: 'find', id: GROUNDS, deck: true }] }],
			},
		],
		'204.7': [{ do: 'treats', or: 2 }],
		'204.8': keepOn(ETRA, 2),
		'204.9': [{ do: 'helped', id: ETRA }, { do: 'event', text: CONSENSUS }, { do: 'reward', id: '04205' }, { do: 'treats', or: 2 }],
		'204.10': offer(ETRA, 'Gather people for the Forge', 2),
		'204.11': DAY_ENDS,
		// Raemon, Caravaneer: worn out, on Return Trip, or taken for a drink
		'206': signpost(
			RAEMON,
			[[{ event: DRINK }, '206.1'], [null, '206.2']],
			[[{ on: { id: SUPPLY, side: 'B' } }, '206.3'], [{ event: DRINK }, '206.4'], [{ inPlay: BREW }, '206.5'], [{ helping: RAEMON }, '206.6'], [null, '206.7']],
			'206.8',
		),
		'206.1': [{ do: 'stock', id: RAEMON, n: 4 }],
		'206.2': [],
		'206.3': [
			{ do: 'keep', id: RAEMON },
			{
				do: 'choose',
				options: [
					{ label: 'Pick up fallen supplies', card: RAEMON, not: { not: { marked: 'supply' } }, then: [{ do: 'restock', n: 2 }] },
					{ label: 'Take a breather', card: 'here', then: rest(2) },
				],
			},
		],
		'206.4': [
			{
				do: 'choose',
				options: [
					{ label: 'Look through his wares (he stays)', card: RAEMON, then: [{ do: 'keep', id: RAEMON }, { do: 'stock', id: RAEMON, n: 4 }, { do: 'resolve', id: RAEMON, sym: 'mountain' }] },
					{ label: 'Say goodbye', card: 'here', then: rest(2) },
				],
			},
		],
		'206.5': [{ do: 'helped', id: RAEMON }, ...rest(2), { do: 'event', text: DRINK }],
		'206.6': keepOn(RAEMON, 2),
		'206.7': offer(RAEMON, 'Take him somewhere to rest: The Hearty Brew', 2),
		'206.8': DAY_ENDS,
		// Broken Sculpture: the way to Deadfall
		'207': signpost(SCULPTURE, [[null, '207.1']], [[{ met: { id: TRACKING } }, '207.3'], [null, '207.2']]),
		'207.1': [],
		'207.2': [
			{
				do: 'choose',
				options: [
					{ label: 'Track down Deadfall', card: TRACKING, then: [{ do: 'gain', id: TRACKING, side: 'A' }] },
					{ label: 'Another time', card: SCULPTURE, then: rest(2) },
				],
			},
		],
		'207.3': rest(2),
		// Bo Talos: his letter, and his old friend
		'208': signpost(
			BO,
			[[RECONCILED, '208.1'], [{ on: { id: LETTER } }, '208.2'], [{ done: { id: LETTER, side: 'A' } }, '208.3'], [null, '208.4']],
			[[RECONCILED, '208.5'], [{ on: { id: LETTER } }, '208.6'], [{ all: [{ done: { id: LETTER, side: 'A' } }, { inPlay: OLYV }] }, '208.7'], [null, '208.8']],
			'208.9',
		),
		'208.1': [],
		'208.2': [],
		'208.3': [olyvToo],
		'208.4': [],
		'208.5': [{ do: 'wares', or: 2 }],
		'208.6': rest(2),
		'208.7': [{ do: 'discard', id: OLYV }, ...rest(4), { do: 'reward', id: '04202' }, { do: 'event', text: 'FRIENDS RECONCILED' }],
		'208.8': [
			{
				do: 'choose',
				options: [
					{ label: 'Look for his letter', card: LETTER, not: { met: { id: LETTER } }, then: [{ do: 'gain', id: LETTER, side: 'A' }] },
					{ label: 'Sorry, no time', card: BO, then: rest(2) },
				],
			},
		],
		'208.9': DAY_ENDS,
		// Olyv: on the trail with you until she has learned enough
		'209': signpost(OLYV, [[{ event: EARNED }, '209.1'], [null, '209.2']], [[{ event: EARNED }, '209.3'], [{ helping: OLYV }, '209.4'], [null, '209.5']], '209.6'),
		'209.1': [{ do: 'stock', id: OLYV, n: 4 }],
		'209.2': [],
		'209.3': [
			{
				do: 'choose',
				options: [
					{ label: 'Let her tag along', card: OLYV, then: [{ do: 'keep', id: OLYV }, { do: 'stock', id: OLYV, n: 2 }] },
					{ label: 'Say goodbye', card: 'here', then: rest(2) },
				],
			},
		],
		'209.4': [{ do: 'if', when: { holds: { id: OLYV, min: 4 } }, then: [{ do: 'helped', id: OLYV }, { do: 'event', text: EARNED }, ...rest(2)], else: [{ do: 'keep', id: OLYV }] }],
		'209.5': offer(OLYV, 'Train her on the trail', 2),
		'209.6': DAY_ENDS,
		// A parent and its young; the Backalley Shortcut
		'211': [{ do: 'bond' }],
		'212': signpost(BACKALLEY, [[null, '212.1']], [[null, '212.2']]),
		'212.1': [],
		'212.2': [{ do: 'ride', on: 'alley' }],
		// The new Spire reads the core box's entry; 1 (setting up) and 216 are headings
		'5': [visit(SILARO, '53.6'), visit(TALA, '84.8')],
		'1': [],
		'216': [],
		// The villagers, hurt
		'214': [{ do: 'fatigue', n: 5 }],
		// Around Spire while it's under attack
		'1.224': [{ do: 'shuffleIn', id: POLYP, n: 1 }, { do: 'shuffleIn', id: SEEKER, n: 3 }, { do: 'if', when: { at: CROSSING }, then: [noRaemon] }],
		'201': village([]),
		'202': village([noRaemon]),
		'203': village([
			{
				do: 'if',
				when: { event: INFESTED },
				then: [{ do: 'go', entry: '203.1', pack: 'SiB' }],
				else: [{ do: 'if', when: { on: { id: FESTIVITIES, side: 'A' } }, then: [{ do: 'go', entry: '203.2', pack: 'SiB' }] }],
			},
		]),
		'203.1': [{ do: 'find', id: HIVE }, { do: 'if', when: { terrain: 'old_growth' }, then: [{ do: 'enter', id: SWARM }, { do: 'enter', id: SWARM }], else: [{ do: 'shuffleIn', id: SWARM, n: 2 }] }],
		'203.2': [{ do: 'find', id: GROUNDS }, { do: 'steps', steps: [{ k: 'rangerToken', to: { r: 'named', name: 'Festival Grounds' }, each: true }], says: 'moves each Ranger token to Festival Grounds' }],
		// Festival Grounds: ready already, or made ready
		'205': [{ do: 'if', when: { event: PREPARED }, then: [{ do: 'go', entry: '205.1', pack: 'SiB' }] }],
		'205.1': [ready],
		'205.2': [{ do: 'if', when: { not: { event: PREPARED } }, then: [{ do: 'event', text: PREPARED }, { do: 'soothe', n: 2 }] }],
	},
	// Shadow of the Storm (step 18b: the Glade of Effigies; the rest is still to come)
	SoS: {
		'235': [],
		'235.1': [{ do: 'effigy' }],
	},
	LoA: {
		'1': [{ do: 'weather', id: '01374' }, { do: 'gain', id: DESCENT, side: 'A' }],
	},
}
/** Entries of the core guide that the Legacy guide has its own version of (it comes first in that campaign). */
const LOA_OWN = ['1', '2', '5', '14', '15', '16', '19', '19.1', '23', '23.1', '24', '24.1', '25']
/** … the same from 42 on, with every part of theirs. */
const LOA_PEOPLE = ['42', '43', '44', '45', '47', '52', '56', '57', '58', '59', '60', '61', '71', '78', '79', '81', '83', '85', '86', '88', '89']

/** What an entry does, or null when it's still followed by hand. */
export function entryDoes(entry: string, pack = 'Core', story?: string): Do[] | null {
	if (story === 'LoA' && pack === 'Core') return ENTRIES.LoA[entry] ?? (LOA_OWN.includes(entry) || LOA_PEOPLE.includes(entry.split('.')[0]) ? null : (ENTRIES.Core[entry] ?? null))
	return ENTRIES[pack]?.[entry] ?? null
}
/** Entries that only send you to one of their parts, with nothing to read: the game opens that part straight away. */
const SIGNPOSTS = ['39', '41', '42', '44', '45', '47', '48', '49', '50', '51', '53', '58', '59', '60', '61', '64', '65', '66', '68', '69', '1.48', '70', '71', '72', '74', '76', '77', '78', '80', '81', '82', '83', '84', '85', '86', '87', '90', '91', '92', '93']
const SPIRE_SIGNPOSTS = ['201', '202', '203', '204', '205', '206', '207', '208', '209', '212', '213', '215']
/** Whose guide an entry written on the tracker is in, when its number is only in a box's own. */
export const guideOf = (entry: string): string | undefined => (!ENTRIES.Core[entry] && ENTRIES.SiB[entry] ? 'SiB' : undefined)
/** Entries where challenge cards say which line to read: how many the game draws as the entry comes up. */
export const DRAWS: Record<string, number> = { '34.1': 2, '80.4': 1 }
export function partOf(entry: string, pack: string | undefined, story: string | undefined, test: (w: When) => boolean): string {
	const find = (list: Do[]): string | undefined => list.reduce<string | undefined>((got, d) => got ?? (d.do === 'go' ? d.entry : d.do === 'if' ? find(test(d.when) ? d.then : (d.else ?? [])) : undefined), undefined)
	const known = pack === 'SiB' ? SPIRE_SIGNPOSTS : (pack ?? 'Core') === 'Core' ? SIGNPOSTS : []
	return (known.includes(entry) && find(entryDoes(entry, pack, story) ?? [])) || entry
}
export const promptDoes = (p: Extract<Prompt, { kind: 'guide' }>, story?: string) => entryDoes(p.entry, p.pack, story)

/** The game's part in a few words each, for the prompt. `test` answers the entry's conditions right now. */
export function guideSays(list: Do[], test: (w: When) => boolean, day: number): string[] {
	return list.flatMap((d): string[] => {
		switch (d.do) {
			case 'gain':
				return [`adds the mission ${missionTitle(d.id, d.side, d.subject)}`]
			case 'event':
				return [`writes “${d.text.replace('{place}', 'this location')}” on the campaign tracker`]
			case 'complete':
				return test({ on: d }) ? [`completes the mission ${missionTitle(d.id, d.side, d.subject)}`] : []
			case 'bubble':
				return test({ checkedHere: d.id }) ? [] : [`checks off this location next to ${missionTitle(d.id)}`]
			case 'answer':
				return [`puts 1 ${d.mark} token on the mission`]
			case 'go':
				return [`sends you to entry ${d.entry}`]
			case 'afterDraw':
				return guideSays(d.then, test, day).map((s) => `${s} (after the path cards are drawn)`)
			case 'shuffleIn':
				return [`shuffles ${d.n} ${card(d.id).name}${d.n > 1 ? 's' : ''} into the ${d.deck ?? 'path'} deck`]
			case 'afterArrival':
				return guideSays(d.then, test, day).map((s) => `${s} (after arrival setup)`)
			case 'bring':
				return test({ inPlay: d.id }) ? [] : [`puts ${card(d.id).name} into play within reach of a Ranger you choose`]
			case 'endStory':
				return ['completes your Story and Interlude missions']
			case 'reclaimersGone':
				return ['returns the Reclaimers in play and the Floods to their set']
			case 'travel':
				return [`takes you to ${card(d.to).name}`]
			case 'fatigue':
				return [`has each Ranger suffer ${d.n} fatigue`]
			case 'enter':
				return [d.id === FLOOD ? `puts a ${card(d.id).name} on the card with the highest presence` : `puts a ${card(d.id).name} into play`]
			case 'reshuffle':
				return ['shuffles the path discard into the path deck']
			case 'comeOff':
				return [`takes the Ranger tokens off ${card(d.id).name}`]
			case 'refresh':
				return ['goes on to the refresh phase']
			case 'mirth':
				return [`swaps the progress on ${d.id ? card(d.id).name : 'this human'} for 1 mirth, and readies ${missionTitle(FESTIVITIES, 'B')}`]
			case 'sting':
				return ['adds 1 harm to this human']
			case 'mirthOn':
				return [`moves any mirth on this human to ${missionTitle(CAUSE, 'B')}`]
			case 'packUp':
				return [`returns ${d.ids.map((id) => shortName(id)).join(', ')} to the collection`]
			case 'putBack':
				return test({ inPlay: d.id }) ? [`returns ${card(d.id).name} to the ${card(d.id).set} set`] : []
			case 'endDay':
				return ['ends the day']
			case 'reward':
				return [`unlocks the reward ${card(d.id).name}`]
			case 'above':
				return [`writes entry ${d.entry} above day ${day + d.days}`]
			case 'find':
				return test({ inPlay: d.id }) ? [] : [d.deck ? `puts ${card(d.id).name} into play, if there’s one in the path deck` : `puts ${card(d.id).name} into play`]
			case 'turn':
				if (card(d.id).pack === 'SiB') return test({ on: { id: d.id, side: d.back ? 'B' : 'A' } }) ? [`turns ${missionTitle(d.id, d.back ? 'B' : 'A')} over to ${missionTitle(d.id, d.back ? 'A' : 'B')}`] : []
				return test({ on: { id: d.id, side: 'A' } }) ? [`turns ${missionTitle(d.id)} over to ${missionTitle(d.id, 'B')} and puts the one it’s about into play within reach of a Ranger you choose`] : []
			case 'stock':
				return [`adds ${d.n} ${(card(d.id).tokens?.name ?? 'tokens').toLowerCase()} to ${card(d.id).name}`]
			case 'restock':
				return [`moves ${d.n} supplies from features you choose to ${card(RAEMON).name}`]
			case 'resolve':
				return [`lets each Ranger resolve ${card(d.id).name}’s ${d.sym} effect`]
			case 'wares':
				return [`lets each Ranger equip a gear from their hand for free, or soothe ${d.or} fatigue`]
			case 'treats':
				return [`lets each Ranger soothe ${d.or} fatigue, or trade energy of one aspect for another`]
			case 'swap':
				return [`replaces ${missionTitle(d.from, 'A')} with ${missionTitle(d.to, 'A')}`]
			case 'afterwards':
				return guideSays(d.then, test, day)
			case 'calm':
				return [`adds ${d.n} progress per Ranger to the predator`]
			case 'bringNext':
				return ['puts the next predator from the path deck within reach of a Ranger you choose']
			case 'energy':
				return ['gives each Ranger 1 energy of a type they choose']
			case 'flooded':
				return ['writes FLOODED on the campaign tracker for each location not checked off']
			case 'dry':
				return ['crosses this location’s FLOODED off the campaign tracker']
			case 'settle':
				return [`completes the mission ${missionTitle(d.id, d.side, d.subject)}`]
			case 'newPath':
				return ['puts today’s path deck together with that in mind']
			case 'home':
				return [`returns ${card(d.id).name} to the ${card(d.id).set} set`]
			case 'shift':
				return [`moves ${card(d.id).name}`]
			case 'floodOn':
				return ['lets you attach a Flood to a card you choose']
			case 'newWeather':
				return ['lets you pick another weather card']
			case 'returnBeat':
				return ['lets you shuffle 1 card from the challenge discard back into the deck']
			case 'tech':
				return ['lets each Ranger refill a tech, or put a tech gear from their deck into play']
			case 'dropFatigue':
				return ['discards each Ranger’s fatigue']
			case 'steps':
				return [d.says]
			case 'forGood':
				return [`takes ${card(d.id).name} out of the ${card(d.id).set.replace(/^The /, '')} set for good`]
			case 'effigy':
				return ['lets you choose a being from your completed missions, attaches it to Terra Lodge as an effigy and writes it on the campaign tracker']
			case 'helped':
				return ['takes back Helping Hand']
			case 'help':
				return [`attaches Helping Hand to ${card(d.id).name}`]
			case 'keep':
				return [`discards the progress on ${card(d.id).name}`]
			case 'progress':
				return [`adds ${d.n} progress to ${card(d.id).name}`]
			case 'beside':
				return test({ inPlay: d.id }) ? [] : [d.any ? `puts ${card(d.id).name} beside them` : `brings ${card(d.id).name} from the path deck, if they’re in it`]
			case 'strip':
				return [`discards the flora attached to ${card(d.id).name}`]
			case 'trade':
				return [`lets each Ranger ${d.search ? 'search their deck for a gear, then ' : ''}trade a gear from their hand for a starting gear${d.or ? `, or soothe ${d.or} fatigue` : ''}`]
			case 'ride':
				return ['lets you travel at once, or stay here']
			case 'bond':
				return ['attaches Parental Bond to the parent that lives on this terrain and puts its young into play, or draws another path card if none does']
			case 'mount':
				return [`attaches ${card(d.id).name} to the role of a Ranger you choose`]
			case 'danced':
				return ['gives you what this partner is remembered for, or the Harvest Crown']
			case 'exhaustBeings':
				return ['exhausts each being']
			case 'guests':
				return [`lets you pick up to ${d.n} humans from the Valley set to shuffle into the path deck`]
			case 'noSetup':
				return ['skips arrival setup and the first round’s path cards']
			case 'partners':
				return ['lets each Ranger pick a dancing partner']
			case 'draw':
				return ['draws a challenge card']
			case 'injury':
				return [`has each Ranger suffer ${d.n} ${d.n > 1 ? 'injuries' : 'injury'}`]
			case 'night':
				return ['deals the challenge cards, asking each Ranger in turn to draw or pass']
			case 'leaveOut':
				return [`leaves ${card(d.id).name} out of the path deck`]
			case 'discard':
				return test({ inPlay: d.id }) ? [`discards ${card(d.id).name}`] : []
			case 'soothe':
				return [`soothes ${d.n} fatigue for each Ranger`]
			case 'scout':
				return [`lets the lead Ranger scout ${d.n} path cards`]
			case 'weather':
				return [`sets the weather to ${card(d.id).name}`]
			case 'forecast':
				return [`writes ${card(d.id).name} as the weather for ${new Intl.ListFormat('en').format(d.days.map((n) => (n ? `day ${day + n}` : 'today')))}`]
			case 'if':
				return guideSays(test(d.when) ? d.then : (d.else ?? []), test, day)
			case 'choose': {
				const open = optionsOf(d, test)
				return open.length === 1 ? guideSays(open[0].then, test, day) : [`asks you to choose: ${open.map((o) => o.label).join(' / ')}`]
			}
		}
	})
}
/** An event on the tracker (with its day behind it) that says this. */
export const sameEvent = (written: string, text: string) => written.toUpperCase().replace(/’/g, "'").startsWith(text.toUpperCase().replace(/’/g, "'"))
export const optionsOf = (d: Extract<Do, { do: 'choose' }>, test: (w: When) => boolean) => d.options.filter((o) => !o.not || !test(o.not))
/** Can be carried out without asking anything (the day has just ended), the entries it sends you to included. */
export const asksNothing = (list: Do[], test: (w: When) => boolean, story?: string): boolean =>
	list.every((d) => {
		if (d.do === 'if') return asksNothing(test(d.when) ? d.then : (d.else ?? []), test, story)
		if (d.do !== 'go') return !['choose', 'scout', 'bring', 'guests', 'partners', 'night', 'trade', 'restock', 'resolve', 'wares', 'treats', 'ride', 'bond', 'mount', 'energy', 'floodOn', 'newWeather', 'returnBeat', 'tech', 'steps'].includes(d.do)
		const next = entryDoes(d.entry, d.pack ?? 'Core', story)
		return !!next && asksNothing(next, test, story)
	})
