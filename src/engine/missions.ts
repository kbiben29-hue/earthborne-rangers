// Core box missions and weather: what they do while a day is played. The effects (tests, challenge icons, refresh)
// are steps here, keyed like rangercards.ts; what they watch for (cards entering play, clearing, travel, the end
// of the day) is in these tables, and the engine carries it out (missions* in engine.ts).
// Only entry numbers here, never the guide's text.
import { card, CARDS, type CardDef } from '../data/data'
import type { Effect, StepWhen } from './dsl'
import { DEPTHS, SAME_LINE, SCUTTLEBUS } from './loamissions'

const eff = (text: string, ...steps: StepWhen[]) => (): Effect => ({ text, pre: [], steps, auto: true })
const self = { r: 'self' } as const
/** "If this mission is attached, exhaust a non-human being. ⏩ Unattach this mission unless a Ranger spends 1 FOC." */
const jammed = (): Effect => ({
	text: 'If this mission is attached, exhaust a non-human being. ⏩ Unattach this mission unless a Ranger spends 1 FOC.',
	cond: { c: 'and', all: [{ c: 'selfAttached' }, { c: 'exists', f: { words: ['being'], not: 'human', ready: true }, bind: false }] },
	pre: [{ k: 'exhaust', to: { r: 'choose', f: { words: ['being'], not: 'human', ready: true } } }],
	steps: [{ k: 'mission', act: 'keepAttached' }],
	auto: true,
})

/** Card parts as steps (same keys as REWRITE). */
export const MISSION_BUILT: Record<string, () => Effect> = {
	// ---- Weather
	// Gathering Storm
	'01374B:refresh': eff(
		'Add 2 rain. With 4 or more rain this card flips and, after the refresh, all prey move along the way and each Ranger exhausts their role.',
		{ k: 'addTok', what: 'tokens', amt: { n: 2 }, to: self },
		{ k: 'mission', act: 'storm', when: { c: 'selfTok', what: 'tokens', min: 4 } },
		{ k: 'flipIf', min: 4 },
	),
	// Thunderhead (as printed: "from each path card and the location")
	'01375B:sun': eff('Remove 1 progress from each path card and the location.', { k: 'remTok', what: 'progress', amt: { n: 1 }, to: { r: 'each', f: { path: true } } }, { k: 'remTok', what: 'progress', amt: { n: 1 }, to: { r: 'location' } }),
	// Howling Winds
	'01375A:refresh': () => ({
		text: 'With 3 or more wind per Ranger: remove it, the lead Ranger draws 1 more path card next round, and this card flips.',
		cond: { c: 'selfTok', what: 'tokens', min: 3, per: true },
		pre: [],
		steps: [{ k: 'remTok', what: 'tokens', amt: { all: true }, to: self }, { k: 'extraPath', n: 1 }, { k: 'flip', to: self }],
		auto: true,
	}),
	'01375A:sun': eff(
		'Add 2 wind, 1 fewer for each fatigue you choose to suffer.',
		{ k: 'number', max: { n: 2 }, text: 'Howling Winds: 2 wind is added. Suffer how much fatigue to add 1 fewer for each?' },
		{ k: 'fatigue', amt: { same: true }, who: 'you' },
		{ k: 'addTok', what: 'tokens', amt: { less: 2 }, to: self },
	),
	// ---- Reclaimer Seeker: the mucus goes on the location beside its own tokens
	'01332A:mountain': eff('Add 1 mucus to the location. At 3 or more, discard them and put a Reclaimer Polyp into play.', { k: 'mission', act: 'mucus' }),
	// ---- Missions
	'01417A:sun': eff('If Quisi Vos is not in the path discard, put her into play.', { k: 'mission', act: 'quisi' }),
	'01420A:crest': jammed,
	'01425A:crest': jammed,
	'01420B:test0': eff('Scout twice your effort; every Reclaimer among those cards enters play.', { k: 'mission', act: 'scoutReclaimers' }),
	'01425B:test0': eff('Scout twice your effort; every Reclaimer among those cards enters play (without ambush).', { k: 'mission', act: 'lureReclaimers' }),
	'01421A:sun': eff('Move 1 vine token from a flora to another flora.', { k: 'mission', act: 'moveMark' }),
	'01421A:mountain': eff('Add 1 vine token to a flora.', { k: 'mission', act: 'addMark' }),
	'01421A:crest': eff('Each Ranger suffers fatigue equal to the vine tokens within their reach.', { k: 'mission', act: 'nip' }),
	'01421B:mountain': eff('If Nal and the Mysterious Verdessian are in play and ready, read entry 1.12.', { k: 'mission', act: 'commune' }),
	'01421B:crest': eff('If Nal and the Mysterious Verdessian are in play, exhaust Nal unless a Ranger suffers 2 fatigue.', { k: 'mission', act: 'strain' }),
	'01422A:test0': eff('Attach this mission to a Reclaimer Seeker in play.', { k: 'attach', what: self, to: { r: 'choose', f: { words: ['reclaimer seeker'] } } }),
	'01422A:sun': eff('Discard an active Reclaimer Seeker. If this mission is attached to it, read entry 1.15.', { k: 'mission', act: 'track' }),
	'01424B:mountain': eff('If Aell is active, add 1 flood token to a flooded card of your choice.', { k: 'mission', act: 'deluge' }),
	'01427B:mountain': eff('Add 1 mucus to the location. At 3 or more, discard them and put a Reclaimer Polyp into play.', { k: 'mission', act: 'mucus' }),
	'01427B:crest': eff('Add harm to a feature equal to the Reclaimers in play. If that clears it, each Ranger suffers 3 fatigue.', { k: 'mission', act: 'collapse' }),
	'01428A:crest': eff('If there are 2 active predators and a set-aside prey, exhaust them. ⏩ Return 1 set-aside prey to the collection.', { k: 'mission', act: 'poach' }),
	'01428B:sun': eff('If the predator has 2 or more progress per Ranger, resolve its crest effect.', { k: 'mission', act: 'provoke' }),
	'01428B:mountain': eff('If the predator has 3 or more harm per Ranger, move it.', { k: 'mission', act: 'prowl' }),
	'01429A:sun': eff('Move 1 trail token from a feature to another feature.', { k: 'mission', act: 'moveMark' }),
	'01429A:mountain': eff('Remove 1 trail token from a feature.', { k: 'mission', act: 'dropMark' }),
	// Flood: while Washed Away is up, a Reclaimer it discards adds progress to the mission instead of fatigue
	'01335A:crest': () => ({
		text: 'If there are more flood tokens than the attached card’s presence, discard that card. Each Ranger suffers 3 fatigue.',
		cond: { c: 'overHost' },
		pre: [],
		steps: [{ k: 'mission', act: 'sweep' }, { k: 'discard', to: { r: 'host' } }],
		auto: true,
	}),
}

// ------------------------------------------------------------------ objectives and entries

export interface Goal {
	/** boxes: bubbles checked off; power: on the location; fungi: in play; sabotage: on the Heart; bare: 1 when the Prototype has no vines left; prey: cards set aside with it; notes: SECRETS written on the tracker; olyv: 1 while Olyv is in play. */
	what: 'progress' | 'tokens' | 'rangers' | 'grounds' | 'summit' | 'fogs' | 'spirit' | 'boxes' | 'power' | 'fungi' | 'prey' | 'sabotage' | 'bare' | 'notes' | 'olyv'
	/** Needed: n × Rangers (per), plus `plus`. */
	n: number
	per?: boolean
	plus?: number
	entry: string
	/** Whose guide it's in (default: the core box's). */
	pack?: string
	/** The entry has you empty the card and check off a bubble: it can be met again. */
	bubble?: boolean
	/** The next side starts right away (Search → Rescue). */
	flips?: boolean
}
/** "Have n on this mission: [guide] …" (id + side). */
export const GOALS: Record<string, Goal> = {
	'01418A': { what: 'rangers', n: 0, entry: '1.40' }, // Accommodation: every Ranger token on it
	'01419A': { what: 'progress', n: 3, entry: '1.07', bubble: true }, // Rising Waters
	'01420A': { what: 'progress', n: 3, entry: '1.09', bubble: true }, // Sensor Network
	'01421A': { what: 'tokens', n: 2, per: true, entry: '1.11', bubble: true }, // Trail of Vines
	'01422B': { what: 'progress', n: 3, entry: '1.17' }, // Into the Nest
	'01423B': { what: 'notes', n: 13, entry: '1.33' }, // The Valley's Secrets
	'01424B': { what: 'progress', n: 1, per: true, plus: 2, entry: '1.23' }, // Washed Away
	'01425A': { what: 'progress', n: 2, entry: '1.24', bubble: true }, // Worm Food
	'01429A': { what: 'tokens', n: 4, per: true, entry: '1.45', flips: true }, // Search
	'03361A': { what: 'tokens', n: 4, per: true, entry: '1.102', pack: 'LoA', flips: true }, // Search Below
	'03362A': { what: 'tokens', n: 3, entry: '1.106', pack: 'LoA', bubble: true }, // Survey the Depths
	'03362B': { what: 'power', n: 4, per: true, entry: '1.109', pack: 'LoA' }, // Power Up
	'03363B': { what: 'boxes', n: 3, entry: '1.111', pack: 'LoA' }, // Buried Survey Team
	'03364A': { what: 'tokens', n: 1, per: true, plus: 2, entry: '1.112', pack: 'LoA' }, // Breathe Easier
	'03364B': { what: 'tokens', n: 1, per: true, plus: 2, entry: '1.112', pack: 'LoA' },
	'03365B': { what: 'prey', n: 3, entry: '1.114', pack: 'LoA' }, // Spore Specimens: path cards attached
	'03366A': { what: 'tokens', n: 1, per: true, plus: 1, entry: '1.115', pack: 'LoA', bubble: true }, // Artificial Adaptation
	'03366B': { what: 'progress', n: 1, per: true, plus: 1, entry: '1.116', pack: 'LoA' }, // Assembly Required
	'03367B': { what: 'sabotage', n: 1, per: true, plus: 2, entry: '1.125', pack: 'LoA' }, // Heart Attack
	'03369A': { what: 'bare', n: 1, entry: '1.122', pack: 'LoA', flips: true }, // Overgrown → Jury Rigged
	'03368A': { what: 'rangers', n: 0, entry: '1.118', pack: 'LoA' }, // Contact Nal
	'03375A': { what: 'fungi', n: 1, per: true, plus: 2, entry: '1.136', pack: 'LoA', flips: true }, // Mycelial Networking
	'04031A': { what: 'grounds', n: 1, entry: '1.209', pack: 'SiB' }, // The Festivities Begin: every Ranger token on Festival Grounds
	'04031B': { what: 'tokens', n: 3, entry: '1.211', pack: 'SiB' }, // Fun and Games: time
	'04032B': { what: 'olyv', n: 1, entry: '1.214', pack: 'SiB' }, // Letter from Bo
	'04035A': { what: 'prey', n: 2, entry: '1.218', pack: 'SiB' }, // Tracking Destruction: features set aside
	'04105A': { what: 'summit', n: 1, entry: '1.227', pack: 'SoS' }, // To the Summit: Snow-Capped Summit in play
	'04106A': { what: 'fogs', n: 2, entry: '1.229', pack: 'SoS' }, // Beyond the Mist: Deep Fogs in the path discard, at one of its locations
	'04106B': { what: 'fogs', n: 2, entry: '1.229', pack: 'SoS' },
	'04107A': { what: 'spirit', n: 1, entry: '1.230', pack: 'SoS' }, // Ghost of a Chance: every Ranger token on Nimbus Spirit (its other side, with two objectives: missionGoals())
	'04109A': { what: 'prey', n: 2, per: true, entry: '1.232', pack: 'SoS' }, // True Colors: shimmers set aside (Ranger cards)
}
/** The Valley's Secrets: the thirteen things to have written on the campaign tracker, in capitals without punctuation. */
export const SECRETS = [
	'MET AN INTERLOPER',
	'SPOKE WITH A SPIRIT',
	'FOUND THE PERFECT FISHING SPOT',
	'PROVED SILAROS HYPOTHESIS',
	'SEEN A PERSON FLY',
	'ERECTED A MIGHTY STATUE',
	'DISCOVERED THE PHILOSOPHERS HONEY',
	'CARVED A DOLEWOOD CANOE',
	'CELEBRATED THE HARVEST FESTIVAL',
	'FACED YOUR DEEPEST FEARS',
	'PRUNED THE HYDRAWORM',
	'WITNESSED A MASTERPIECE',
	'FOUND TALA A HOME',
]
/** How many of them are written, by the game or by hand. */
export const secretsWritten = (events: string[]) => {
	const plain = events.map((e) => e.toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/ +/g, ' '))
	return SECRETS.filter((s) => plain.some((e) => e.includes(s))).length
}
/** "End of the Day: If you haven't completed this mission: [guide] …" */
export const END_OF_DAY: Record<string, string> = { '01424B': '1.22', '01425B': '1.28', '01427B': '1.31', '03368B': '1.120a', '03372A': '1.130', '03372B': '1.130', '04030B': '1.211A' }
/** Missions that can be attached to a feature entering play at these locations. */
export const ATTACH_AT: Record<string, string[]> = {
	'01420A': ['01394', '01390', '01402'], // Sensor Network: The Plummet, The High Basin, Mound of the Navigator
	'01425A': ['01404', '01407'], // Worm Food: The Greenbridge, The Frowning Gate
	'03362A': DEPTHS, // Survey the Depths
}
/** The three groups to save in The Fall of Spire: Dace, Mora, Tollin. */
export const SPIRE_GROUPS = ['01361', '01362', '01363']

/** Mission subjects (rulebook): the location or path card named in parentheses. */
export const SUBJECTS: Record<string, string[]> = {
	'01414': ['01385', '01393', '01397', '01410', '01408', '01378'], // Journey
	'01428': ['01327', '01326', '01328'], // Lure / Confront: Quiet, Umbra, Ol' Bloody Clicker
	'01429': ['01338', '01348', '01371'], // Search / Rescue: Lunn, Vira, Kasende
	'03361': ['03309'], // Search Below / Return to Base Camp: Silaro
	'03374': [SCUTTLEBUS], // One Thousand Legs / Before the Mandibles
}
/** Helping Hand and Following a Lead aren't written on the campaign tracker: they last until the day ends. */
export const TODAY_ONLY = ['01415', '01416', '03359']
export const shortName = (id: string) => card(id).name.replace(/,.*$/, '')
export const missionTitle = (id: string, side: 'A' | 'B' = 'A', subject?: string) => {
	const c = card(id)
	return `${side === 'B' && c.B ? c.B.name : c.name}${subject ? ` (${shortName(subject)})` : ''}`
}

export interface MissionPick {
	id: string
	side: 'A' | 'B'
	subject?: string
}
/** Every mission the guide can give you, by the name it uses: both sides of a card, and one line per subject. */
export function missionChoices(packs: string[]): { key: string; label: string; pick: MissionPick }[] {
	const out: { key: string; label: string; pick: MissionPick }[] = []
	const add = (pick: MissionPick) => out.push({ key: `${pick.id}${pick.side}:${pick.subject ?? ''}`, label: missionTitle(pick.id, pick.side, pick.subject), pick })
	const missions = Object.values(CARDS).filter((c: CardDef) => c.type === 'Mission' && packs.includes(c.pack))
	for (const c of missions) {
		if (c.id === TODAY_ONLY[1]) continue // the second copy of Helping Hand
		const sides: ('A' | 'B')[] = c.B && c.B.name !== c.name && c.B.type !== 'Gear' && !SAME_LINE.includes(c.id) ? ['A', 'B'] : ['A']
		if (c.id === '03371') sides.length = 1 // The Cage Crumbles is on the back of two cards
		for (const side of sides) for (const subject of SUBJECTS[c.id] ?? [undefined]) add({ id: c.id, side, subject })
	}
	return out
}
export const missionPick = (key: string): MissionPick => {
	const [a, subject] = key.split(':')
	return { id: a.slice(0, -1), side: a.slice(-1) as 'A' | 'B', ...(subject ? { subject } : {}) }
}

/** Invasion (Path Deck Assembly): Reclaimers added at a destination with these traits, by days since the mission was received. */
export function invasion(side: 'A' | 'B', days: number, traits: string): { seekers: number; polyps: number } {
	const step = days <= 2 ? 0 : days <= 4 ? 1 : 2
	const has = (l: string[]) => l.some((t) => new RegExp(`\\b${t}\\b`, 'i').test(traits))
	if (side === 'A') return { seekers: has(['Ruin', 'Forest', 'Mountain'].slice(0, step + 1)) ? 3 : 0, polyps: 0 }
	return has(['Ruin', 'Forest', 'Mountain']) ? { seekers: step + 1, polyps: 1 } : { seekers: 0, polyps: 0 }
}
