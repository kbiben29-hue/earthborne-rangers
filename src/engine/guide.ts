// What campaign guide entries do, carried out after "Done reading" (guideStep() in engine.ts) or on the campaign
// page (readAtCamp() in campaign.ts). Never the guide's text: only effects, in the order the entry gives them.
// Choice labels are our own words. An entry that isn't here is still followed by hand.
import { card } from '../data/data'
import type { Prompt } from './types'
import { missionTitle, type MissionPick } from './missions'

export type When =
	/** Written on the tracker ("If you've …"). */
	| { event: string }
	/** Gained or completed, either side of the card. */
	| { met: { id: string; subject?: string } }
	/** A mission card in play (that side up, if it matters). */
	| { on: { id: string; side?: 'A' | 'B'; subject?: string } }
	/** One of these days. */
	| { day: number[] }
	/** A mission completed, that side of the card. */
	| { done: { id: string; side: 'A' | 'B' } }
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
	| { do: 'go'; entry: string }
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
	/** A card enters play and does what it says it does then. */
	| { do: 'enter'; id: string }
	/** Back to its set, not the path discard. */
	| { do: 'putBack'; id: string }
	/** `camp`: as if you had camped there, with that path terrain; 'here' = where you are, and nothing you were just given counts as failed. */
	| { do: 'endDay'; camp?: 'here' | { at: string; terrain: string } }
	| { do: 'reward'; id: string }
	/** Turn this mission to its other side (Lure → Confront, Search → Rescue): its subject joins a Ranger the players choose. */
	| { do: 'turn'; id: string }
	/** Once what this entry puts into play is there. */
	| { do: 'afterwards'; then: Do[] }
	/** Progress per Ranger on the predator of Confront. */
	| { do: 'calm'; n: number }
	/** The next predator of the path deck, within reach of a Ranger the players choose. */
	| { do: 'bringNext' }
	/** Out of its set for the rest of the campaign (`goneForGood()` reads it off the tracker). */
	| { do: 'forGood'; id: string }
	/** The Helping Hand on this card goes back to the collection. */
	| { do: 'helped'; id: string }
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
	| { do: 'find'; id: string; deck?: boolean }
	/** This path card isn't in the path deck here. */
	| { do: 'leaveOut'; id: string }
	| { do: 'discard'; id: string }
	/** Each Ranger soothes. */
	| { do: 'soothe'; n: number }
	/** The lead Ranger scouts path cards. */
	| { do: 'scout'; n: number }
	| { do: 'weather'; id: string }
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
	/** The card shown for it. */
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

/** By guide (pack of the box), then entry. */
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
	},
	LoA: {
		'1': [{ do: 'weather', id: '01374' }, { do: 'gain', id: DESCENT, side: 'A' }],
	},
}
/** Entries of the core guide that the Legacy guide has its own version of (it comes first in that campaign). */
const LOA_OWN = ['1', '5', '14', '15', '16', '19', '19.1', '23', '23.1', '24', '24.1', '25']

/** What an entry does, or null when it's still followed by hand. */
export function entryDoes(entry: string, pack = 'Core', story?: string): Do[] | null {
	if (story === 'LoA' && pack === 'Core') return ENTRIES.LoA[entry] ?? (LOA_OWN.includes(entry) ? null : (ENTRIES.Core[entry] ?? null))
	return ENTRIES[pack]?.[entry] ?? null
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
				return [`puts a ${card(d.id).name} on the card with the highest presence`]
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
				return test({ on: { id: d.id, side: 'A' } }) ? [`turns ${missionTitle(d.id)} over to ${missionTitle(d.id, 'B')} and puts the one it’s about into play within reach of a Ranger you choose`] : []
			case 'afterwards':
				return guideSays(d.then, test, day)
			case 'calm':
				return [`adds ${d.n} progress per Ranger to the predator`]
			case 'bringNext':
				return ['puts the next predator from the path deck within reach of a Ranger you choose']
			case 'forGood':
				return [`takes ${card(d.id).name} out of the Valley set for good`]
			case 'helped':
				return ['takes back Helping Hand']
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
			case 'if':
				return guideSays(test(d.when) ? d.then : (d.else ?? []), test, day)
			case 'choose': {
				const open = optionsOf(d, test)
				return open.length === 1 ? guideSays(open[0].then, test, day) : [`asks you to choose: ${open.map((o) => o.label).join(' / ')}`]
			}
		}
	})
}
export const optionsOf = (d: Extract<Do, { do: 'choose' }>, test: (w: When) => boolean) => d.options.filter((o) => !o.not || !test(o.not))
/** Can be carried out without asking anything (the day has just ended), the entries it sends you to included. */
export const asksNothing = (list: Do[], test: (w: When) => boolean, story?: string): boolean =>
	list.every((d) => {
		if (d.do === 'if') return asksNothing(test(d.when) ? d.then : (d.else ?? []), test, story)
		if (d.do !== 'go') return !['choose', 'scout', 'bring', 'guests', 'partners', 'night'].includes(d.do)
		const next = entryDoes(d.entry, 'Core', story)
		return !!next && asksNothing(next, test, story)
	})
