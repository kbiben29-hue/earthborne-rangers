// The campaign (Lure of the Valley): the tracker sheet, Ranger decks and building a Ranger.
import { card, CARDS, LOCATION_START, placeFor, PREBUILT, SPIRE, stratumOf, weathersOf, type Aspect, type CardDef } from '../data/data'
import { entryDoes, optionsOf, type Do, type When, sameEvent } from '../engine/guide'
import { SAME_LINE } from '../engine/loamissions'
import { missionTitle, TODAY_ONLY } from '../engine/missions'
import type { DaySetup } from '../engine/engine'
import type { Game } from '../engine/types'

export interface CampaignRanger {
	name: string
	role: string
	aspect: string
	/** The 30-card deck (plus maladies). */
	deck: string[]
	/** Starting cards swapped out for rewards (can be swapped back at camp). */
	setAside: string[]
	/** Personal rewards this Ranger has unlocked through aspirations (only they may use them). */
	personal?: string[]
}
/** Stewards of the Valley: a personal goal on an Expert card ("Objective (6 seeds: [aspiration])"). */
export interface Aspiration {
	ranger: number
	/** The aspiration card in the deck. */
	card: string
	goal: number
	/** What is counted ("seed", "hunch"…). */
	what: string
	marks: number
	done: boolean
}
export interface CampaignMission {
	id: string
	side: 'A' | 'B'
	day: number
	note: string
	/** Bubbles checked off on the tracker. */
	boxes: number
	/** The location or path card it's about (Journey, Lure, Search…). */
	subject?: string
	/** Which bubbles, where each has a name; the UNEXPLORED location (Collapse!). */
	checked?: string[]
	place?: string
}
export interface Campaign {
	v: 1
	id: string
	name: string
	created: string
	day: number
	location: string
	terrain: string
	weather: string
	weatherSide: 'A' | 'B'
	missions: CampaignMission[]
	rewards: string[]
	events: string[]
	rangers: CampaignRanger[]
	/** Ended last day by camping: rewards can be swapped in before the next day. */
	camped: boolean
	history: { day: number; summary: string }[]
	/** Guide entries the group has been sent to (most recent last). */
	entries: string[]
	/** The day in progress, if any. */
	game: Game | null
	lead: number
	/** The learn-to-play day (coach on, not a real campaign). */
	tutorial?: boolean
	/** Which tutorial chapter it is (chapters.ts); none: the first. */
	chapter?: string
	aspirations?: Aspiration[]
	/** Guide this campaign's setup and first day step by step. */
	guided?: boolean
	/** Expansions mixed into the Valley (pack codes: SiB, SoS, MoP, MoV). */
	expansions?: string[]
	/** The weather for the next day was picked by hand instead of from the tracker. */
	weatherManual?: boolean
	/** Rulebook, Customizing Difficulty with Weather: 'tracker' (recommended) or one weather card every day. */
	weatherMode?: string
	/** Which story: Lure of the Valley, or 'LoA' (Legacy of the Ancestors: its own guide, map and tracker). */
	story?: string
	/** Weather under the Valley, when picked by hand for the next day (else the tracker's). */
	under?: { id: string; side: 'A' | 'B' }
	/** Campaign guide entries written above days on the tracker (by the guide's instructions). */
	dayEntries?: Record<number, string[]>
	/** Weather the guide had you write under days, used instead of the printed one. */
	dayWeather?: Record<number, string>
	/** Endings already shown, when the players went on. */
	endings?: Ending[]
}

export const LINGERING_INJURY = '01240'
export const WEATHER: { id: string; label: string }[] = [
	{ id: '01373', label: 'A Perfect Day' },
	{ id: '01374', label: 'Downpour' },
	{ id: '01375', label: 'Howling Winds' },
	{ id: '01376', label: 'Electric Fog' },
]
/** The weather printed on the Lure of the Valley campaign tracker, by day (days 31–45: the extended tracker). */
export const WEATHER_SCHEDULE: [from: number, to: number, weather: string][] = [
	[1, 3, '01373'],
	[4, 7, '01374'],
	[8, 9, '01373'],
	[10, 12, '01374'],
	[13, 14, '01375'],
	[15, 17, '01374'],
	[18, 20, '01375'],
	[21, 22, '01373'],
	[23, 25, '01374'],
	[26, 28, '01375'],
	[29, 30, '01373'],
	[31, 33, '01374'],
	[34, 35, '01373'],
	[36, 39, '01375'],
	[40, 42, '01374'],
	[43, 45, '01373'],
]
export function weatherForDay(day: number): string {
	return WEATHER_SCHEDULE.find(([a, b]) => day >= a && day <= b)?.[2] ?? '01373'
}
/** Legacy of the Ancestors tracker: the weather on the arcology maps, by day (day 7 and the like start on Shimmering Runoff). */
const SILENCE = { id: '03249', side: 'A' as const }
const GLITTERAIN = { id: '03250', side: 'A' as const }
const RUNOFF = { id: '03250', side: 'B' as const }
const UNDER_SCHEDULE: [from: number, to: number, weather: { id: string; side: 'A' | 'B' }][] = [
	[1, 3, SILENCE],
	[4, 6, GLITTERAIN],
	[7, 8, RUNOFF],
	[9, 12, SILENCE],
	[13, 15, GLITTERAIN],
	[16, 18, SILENCE],
	[19, 21, GLITTERAIN],
	[22, 23, RUNOFF],
	[24, 27, SILENCE],
	[28, 30, GLITTERAIN],
]
export const underForDay = (day: number) => UNDER_SCHEDULE.find(([a, b]) => day >= a && day <= b)?.[2] ?? SILENCE
export const UNDER_WEATHER: { id: string; side: 'A' | 'B'; label: string }[] = [
	{ ...SILENCE, label: 'Enveloping Silence' },
	{ ...GLITTERAIN, label: 'Glitterain' },
	{ ...RUNOFF, label: 'Shimmering Runoff' },
	{ id: '03248', side: 'A', label: 'A Preserved Day' },
]
export const hasArcology = (c: Pick<Campaign, 'expansions'>) => !!c.expansions?.includes('LoA')
export const isUnder = (c: Pick<Campaign, 'location'>) => stratumOf(c.location) > 0
/** Difficulty choices for the weather (rulebook): the tracker, or always one card. */
export const WEATHER_MODES: { id: string; label: string }[] = [
	{ id: 'tracker', label: 'Follow the campaign tracker (recommended)' },
	{ id: '01373', label: 'Easy: always A Perfect Day' },
	{ id: '01374', label: 'Normal: always Downpour' },
	{ id: '01375', label: 'Hard: always Howling Winds' },
	{ id: '01376', label: 'Expert: always Electric Fog' },
]
export const dailyWeather = (c: Pick<Campaign, 'weatherMode' | 'dayWeather'>, day: number) => c.dayWeather?.[day] ?? (c.weatherMode && c.weatherMode !== 'tracker' ? c.weatherMode : weatherForDay(day))
/** Campaign guide entries printed above days on the tracker (core box, and the expansions' starting entries). */
const TRACKER_ENTRIES: Record<string, Record<number, string[]>> = { Core: { 3: ['94.1'], 4: ['1.04'] }, SiB: { 8: ['216.1'] }, SoS: { 24: ['246.1'] } }
/** Entries to read above this day (step 6 of setup): printed ones plus any the guide had you write in. */
export function entriesForDay(c: Pick<Campaign, 'expansions' | 'dayEntries' | 'story'>, day: number): string[] {
	// Legacy of the Ancestors has its own tracker: only what its guide had you write in
	const printed = c.story === 'LoA' ? [] : ['Core', ...(c.expansions ?? [])].flatMap((p) => TRACKER_ENTRIES[p]?.[day] ?? [])
	return [...new Set([...printed, ...(c.dayEntries?.[day] ?? [])])]
}

/** An expansion ticked or unticked on the campaign page. Spire in Bloom joining after day 8 starts on the next perfect day. */
export function withBox(c: Campaign, code: string, on: boolean): Partial<Campaign> {
	const expansions = [...(c.expansions ?? []).filter((x) => x !== code), ...(on ? [code] : [])]
	const at = placeFor(c.location, expansions)
	const moved = at === c.location ? {} : { location: at }
	if (code !== 'SiB' || c.story === 'LoA') return { expansions, ...moved }
	const [START, CAUSE] = ['216.1', '04030']
	const from = c.day + (c.game ? 1 : 0)
	const dayEntries = Object.fromEntries(Object.entries(c.dayEntries ?? {}).map(([d, l]) => [d, Number(d) >= from ? l.filter((e) => e !== START) : l]))
	const begun = c.missions.some((m) => m.id === CAUSE) || c.events.some((e) => e.startsWith(`Completed: ${missionTitle(CAUSE)}`))
	if (on && from > 8 && !begun) {
		let day = from
		while (weatherForDay(day) !== '01373') day++
		dayEntries[day] = [...(dayEntries[day] ?? []), START]
	}
	return { expansions, dayEntries, ...moved }
}

/** Weather cards to choose from: the core four plus any expansion weather. */
export function weatherOptions(c: Pick<Campaign, 'expansions'>): { id: string; label: string }[] {
	const extra = weathersOf((c.expansions ?? []).filter((p) => p !== 'LoA')).map((w) => ({ id: w.id, label: `${w.name}${w.B ? ` / ${w.B.name}` : ''} (${w.pack})` }))
	return [...WEATHER, ...extra]
}

export function newCampaign(name: string, rangers: CampaignRanger[], expansions: string[] = [], story?: string): Campaign {
	return {
		v: 1,
		id: Math.random().toString(36).slice(2, 10),
		name,
		created: new Date().toISOString(),
		day: 1,
		location: LOCATION_START,
		terrain: 'woods',
		weather: weatherForDay(1),
		weatherSide: 'A',
		missions: [],
		rewards: [],
		events: [],
		rangers,
		camped: true,
		history: [],
		entries: ['1'],
		game: null,
		lead: 0,
		expansions: story === 'LoA' ? [...new Set([...expansions, 'LoA'])] : expansions,
		...(story ? { story } : {}),
	}
}

/** Entry 1 still has to be read: a new campaign without its first mission. (Older saves that added it by hand are past it.) */
export function startUnread(c: Campaign): boolean {
	if (c.tutorial || c.game || c.day !== 1 || c.history.length) return false
	const first = entryDoes('1', 'Core', c.story)?.find((d) => d.do === 'gain')
	return first?.do === 'gain' && !c.missions.some((m) => m.id === first.id) && !c.events.some((e) => e.startsWith(`Completed: ${missionTitle(first.id, first.side)}`))
}
/** Entries the day opens with. */
export const dayOpens = (c: Campaign): string[] => (c.tutorial ? [] : c.day === 1 && !c.history.length ? (startUnread(c) ? ['1'] : []) : entriesForDay(c, c.day))
/** Everything a day starts with, from the campaign page. */
export const daySetup = (c: Campaign, seed: number): DaySetup => ({
	seed,
	day: c.day,
	rangers: c.rangers.map((r) => ({ name: r.name, role: r.role, aspect: r.aspect, deck: r.deck })),
	location: c.location,
	terrain: c.terrain,
	weather: c.weather,
	weatherSide: c.weatherSide,
	missions: c.missions.map((m) => ({ id: m.id, side: m.side, subject: m.subject, day: m.day, boxes: m.boxes, checked: m.checked, place: m.place })),
	rewards: c.rewards,
	lead: c.lead,
	packs: c.expansions ?? [],
	under: hasArcology(c) ? (c.under ?? underForDay(c.day)) : undefined,
	story: c.story,
	events: c.events,
	entries: dayOpens(c),
	tomorrow: entriesForDay(c, c.day + 1),
})
export type Ending = 'story' | 'secrets' | 'days'
/** The days printed on the campaign tracker. */
export const TRACKER_DAYS = 30
/** What the story leaves once it's over, on the back of its last mission: The Valley's (or the Arcology's) Secrets. */
const EPILOGUES = ['01423', '03377']
/** What this campaign has come to: its main story told, every secret found after that, the tracker's days used up. */
export function endingsOf(c: Campaign): Ending[] {
	if (c.tutorial) return []
	const found = EPILOGUES.some((id) => c.events.some((e) => e.startsWith(`Completed: ${missionTitle(id, 'B')}`)))
	const told = found || c.missions.some((m) => EPILOGUES.includes(m.id) && m.side === 'B')
	return [...(told ? (['story'] as const) : []), ...(found ? (['secrets'] as const) : []), ...(c.day > TRACKER_DAYS ? (['days'] as const) : [])]
}
/** The ending to show now: between days, until the players go on. */
export const endingNow = (c: Campaign): Ending | null => (c.game ? null : (endingsOf(c).filter((e) => !c.endings?.includes(e)).pop() ?? null))
/** How the reclaimers were dealt with, as the tracker tells it, with a card for it. */
export function storyTold(c: Campaign): { card: string; says: string }[] {
	const has = (text: string) => c.events.some((e) => sameEvent(e, text))
	const out: { card: string; says: string }[] = []
	if (has('RECLAIMERS WASHED AWAY')) out.push({ card: '01368', says: `A great flood washed the reclaimers away. Aell ${has('AELL LOST') ? 'was lost' : 'came through it'}.` })
	if (has('RECLAIMERS CONSUMED')) out.push({ card: '01371', says: `The valley’s worms took the reclaimers. Kasende ${has('KASENDE LOST') ? 'was lost' : 'came home'}.` })
	if (has('SPIRE FALLEN')) out.push({ card: placeFor(SPIRE, c.expansions), says: has('MISSED IT') ? 'Spire fell to the reclaimers before you could get there.' : 'Spire fell to the reclaimers.' })
	return out
}
/** The cards to tap for entry 1 on the campaign page: its choice, or the mission it gives. */
export function startChoices(c: Campaign): { label: string; card: string }[] {
	const does = entryDoes('1', 'Core', c.story) ?? []
	const pick = does.find((d) => d.do === 'choose')
	if (pick?.do === 'choose') return pick.options.map((o) => ({ label: o.label, card: o.card }))
	return does.flatMap((d) => (d.do === 'gain' ? [{ label: `Take the mission ${missionTitle(d.id, d.side, d.subject)}`, card: d.id }] : []))
}
/** Carries out an entry read between days (guide.ts); what needs the table is left out. `option`: the entry's choice. */
export function readAtCamp(c: Campaign, entry: string, option = 0): Campaign {
	const n = structuredClone(c)
	const test = (w: When): boolean => {
		if ('event' in w) return n.events.some((e) => e.toUpperCase().includes(w.event))
		if ('on' in w) return n.missions.some((m) => m.id === w.on.id)
		if (!('met' in w)) return false
		const { id, subject } = w.met
		return n.missions.some((m) => m.id === id && m.subject === subject) || (['A', 'B'] as const).some((s) => n.events.some((e) => e.startsWith(`Completed: ${missionTitle(id, s, subject)}`)))
	}
	const run = (list: Do[]) => {
		for (const d of list)
			if (d.do === 'gain') {
				if (!n.missions.some((m) => m.id === d.id && m.subject === d.subject)) n.missions.push({ id: d.id, side: d.side, ...(d.subject ? { subject: d.subject } : {}), day: n.day, note: '', boxes: 0 })
			} else if (d.do === 'event') {
				if (!test({ event: d.text })) n.events.push(`${d.text} (day ${n.day})`)
			} else if (d.do === 'reward') n.rewards = [...new Set([...n.rewards, d.id])]
			else if (d.do === 'weather') Object.assign(n, { weather: d.id, weatherSide: 'A' })
			else if (d.do === 'above') n.dayEntries = { ...n.dayEntries, [n.day + d.days]: [...new Set([...(n.dayEntries?.[n.day + d.days] ?? []), d.entry])] }
			else if (d.do === 'if') run(test(d.when) ? d.then : (d.else ?? []))
			else if (d.do === 'choose') run(optionsOf(d, test)[option]?.then ?? [])
	}
	run(entryDoes(entry, 'Core', n.story) ?? [])
	return n
}

export function tutorialCampaign(name: string, chapter?: string): Campaign {
	const c = newCampaign('Tutorial', [prebuiltRanger('UndauntedSeeker', name || 'Ranger')])
	c.tutorial = true
	if (chapter) c.chapter = chapter
	c.entries = []
	return c
}

export const prebuiltRanger = (key: string, name: string): CampaignRanger => ({
	name,
	role: PREBUILT[key].role,
	aspect: PREBUILT[key].aspect,
	deck: PREBUILT[key].deck.slice(),
	setAside: [],
})
export const PREBUILT_NAMES: Record<string, string> = {
	UndauntedSeeker: 'Explorer · Traveler',
	VoiceoftheElders: 'Conciliator · Shepherd',
	MasterfulEngineer: 'Artificer · Artisan',
	AdherentoftheFirstIdeal: 'Shaper · Forager',
}

/** Records the end of a day in the campaign. */
export function finishDay(c: Campaign, g: Game): Campaign {
	const n = structuredClone(c)
	const loc = g.inst[g.location]
	n.location = placeFor(g.ended?.at?.id ?? loc?.id ?? n.location, n.expansions)
	n.terrain = g.ended?.at?.terrain ?? g.terrain
	n.camped = !!g.ended?.camp
	for (const r of g.lingering) {
		const cr = n.rangers[r]
		if (cr && !cr.deck.includes(LINGERING_INJURY)) cr.deck.push(LINGERING_INJURY)
	}
	// Lingering Injury removed during the day ("return this card to your collection"), cards traded with the elders and at the markets
	for (const { ranger, id, gain } of g.gone ?? []) {
		const d = n.rangers[ranger]?.deck
		if (gain) {
			d?.push(id)
			continue
		}
		const k = d?.indexOf(id) ?? -1
		if (k >= 0) d.splice(k, 1)
		// The Adaptive Glass Shard exploded: a card set aside for a reward takes its place (the last one; it can be changed on the deck page)
		const back = k >= 0 && g.tracker?.lost?.includes(id) ? n.rangers[ranger].setAside?.pop() : undefined
		if (back) d.push(back)
	}
	n.history.push({ day: n.day, summary: `${g.ended?.reason ?? 'Day ended.'} (${card(n.location).name})` })
	n.day += 1
	if (g.tracker?.weather) n.dayWeather = { ...n.dayWeather, ...g.tracker.weather }
	// the next day's weather comes from the campaign tracker
	n.weather = dailyWeather(n, n.day)
	n.weatherSide = 'A'
	n.weatherManual = false
	delete n.under
	// Missions completed during the day are crossed off
	for (const d of g.completed ?? []) {
		const k = n.missions.findIndex((x) => x.id === d.id && (x.subject ?? '') === (d.subject ?? ''))
		if (k < 0 && !d.gained) continue
		if (k >= 0) n.missions.splice(k, 1)
		n.events.push(`Completed: ${missionTitle(d.id, d.side, d.subject)} (day ${n.day - 1})`)
	}
	// Events and entries the guide has you write down, where the game carried out the entry
	const T = g.tracker
	if (T) {
		if (T.erase?.length) n.events = n.events.filter((e) => !T.erase!.some((x) => sameEvent(e, x)))
		n.events.push(...T.events.map((e) => `${e} (day ${n.day - 1})`))
		if (T.cross.length) for (const d of Object.keys(n.dayEntries ?? {})) n.dayEntries![Number(d)] = n.dayEntries![Number(d)].filter((e) => !T.cross.some((x) => e.startsWith(x)))
		if (T.lost?.length) n.rewards = n.rewards.filter((x) => !T.lost!.includes(x))
		if (T.rewards?.length) n.rewards = [...new Set([...n.rewards, ...T.rewards])]
		// (an entry already waiting above a day still to come isn't written twice)
		for (const { day, entry } of T.above ?? []) if (!Object.entries(n.dayEntries ?? {}).some(([d, l]) => Number(d) >= n.day && l.includes(entry))) n.dayEntries = { ...n.dayEntries, [day]: [...(n.dayEntries?.[day] ?? []), entry] }
		if (T.next.length) n.dayEntries = { ...n.dayEntries, [n.day]: [...new Set([...(n.dayEntries?.[n.day] ?? []), ...T.next])] }
	}
	// A mission replaced by another one (Etra's Supply Run and Flower Collection) just goes
	if (T?.swapped?.length) n.missions = n.missions.filter((m) => !T.swapped!.includes(m.id) || g.missions.some((u) => g.inst[u]?.id === m.id))
	// Mission cards flipped during play keep their side (a new mission from today), and their bubbles.
	for (const u of g.missions) {
		const i = g.inst[u]
		if (!i || TODAY_ONLY.includes(i.id)) continue
		const m = n.missions.find((x) => x.id === i.id && (x.subject ?? '') === (i.subject ?? ''))
		if (!m) {
			// one the game added while the day was played
			if (i.gained) n.missions.push({ id: i.id, side: i.side, day: i.since ?? n.day - 1, note: '', boxes: i.boxes ?? 0, ...(i.subject ? { subject: i.subject } : {}), ...(i.checked ? { checked: i.checked } : {}) })
			continue
		}
		m.boxes = i.boxes ?? m.boxes
		if (i.checked) m.checked = i.checked
		else delete m.checked
		if (i.place) m.place = i.place
		// Lure's confrontation (the Spirit Council, the scuttlebus, the voice…) has to be finished today: tomorrow it starts over
		// (these were saved on their second side until Dec 2026)
		if (['04031', '04034', '04035'].includes(i.id)) m.side = 'A'
		if (SAME_LINE.includes(i.id) || m.side === i.side) continue
		m.side = i.side
		m.day = i.since ?? m.day
	}
	// Aspirations: records made during the day, and tokens left on objective gear at the end of it
	n.aspirations = aspirationsOf(n)
	for (const a of n.aspirations) {
		if (a.done) continue
		const rec = (g.records ?? []).filter((x) => x.ranger === a.ranger && singular(x.what) === singular(a.what)).reduce((s, x) => s + x.n, 0)
		const tok = Object.values(g.inst)
			.filter((i) => i.id === a.card && i.deckOf === a.ranger && card(i.id).type === 'Gear')
			.reduce((s, i) => s + i.tokens, 0)
		a.marks += rec + tok
		if (a.marks >= a.goal) {
			a.done = true
			const reward = personalReward(a.card)
			if (reward) {
				const R = n.rangers[a.ranger]
				R.personal = [...new Set([...(R.personal ?? []), reward])]
				n.history.push({ day: n.day - 1, summary: `${R.name} completed the aspiration ${card(a.card).name} and unlocked ${card(reward).name}.` })
			}
		}
	}
	n.game = null
	return n
}

const singular = (w: string) => w.toLowerCase().replace(/(ches|shes)$/, (m) => m.slice(0, -2)).replace(/ies$/, 'y').replace(/s$/, '')
/** "Objective (6 hunches: [aspiration])" on a card. */
export function objectiveOf(id: string): { goal: number; what: string } | null {
	const m = (card(id).text ?? '').replace(/<[^>]+>/g, '').match(/Objective \((\d+) ([\w ]+?):/i)
	return m ? { goal: Number(m[1]), what: singular(m[2]) } : null
}
/** The Personal Reward card unlocked by an aspiration card. */
export function personalReward(aspirationCard: string): string | null {
	const nm = card(aspirationCard).name
	return Object.values(CARDS).find((c) => new RegExp(`Personal Reward \\(${nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`, 'i').test((c.text ?? '').replace(/<[^>]+>/g, '')))?.id ?? null
}
/** Aspirations of every Ranger (one per aspiration card in their deck), keeping progress made so far. */
export function aspirationsOf(c: Campaign): Aspiration[] {
	const out: Aspiration[] = []
	c.rangers.forEach((R, k) => {
		for (const id of new Set(R.deck)) {
			const o = objectiveOf(id)
			if (!o) continue
			const old = c.aspirations?.find((a) => a.ranger === k && a.card === id)
			out.push(old ?? { ranger: k, card: id, goal: o.goal, what: o.what, marks: 0, done: false })
		}
	})
	return out
}

// ------------------------------------------------------------ building a Ranger

export const BACKGROUNDS = ['Artisan', 'Forager', 'Shepherd', 'Traveler']
export const SPECIALTIES = ['Artificer', 'Conciliator', 'Explorer', 'Shaper']
export const EXPANSION_BACKGROUNDS = ['Tale Spinner']
export const EXPANSION_SPECIALTIES = ['Spirit Speaker']

export const isExpert = (c: CardDef) => /\bExpert\b/.test(c.traits ?? '')
export const meetsAspect = (c: CardDef, aspects: Record<Aspect, number>) => !c.aspect || !c.level || aspects[c.aspect] >= c.level

/** Ranger cards of a set (core + Stewards of the Valley when allowed). */
export function rangerSet(set: string, withSov: boolean): CardDef[] {
	return Object.values(CARDS).filter((c) => c.back === 'player' && c.set === set && (c.pack === 'Core' || (withSov && c.pack === 'SoV')) && c.type !== 'Role' && c.type !== 'Aspect')
}
export function roles(set: string, withSov: boolean): CardDef[] {
	return Object.values(CARDS).filter((c) => c.type === 'Role' && c.set === set && (c.pack === 'Core' || (withSov && c.pack === 'SoV')))
}
export function aspectCards(withSov: boolean): CardDef[] {
	return Object.values(CARDS).filter((c) => c.type === 'Aspect' && (c.pack === 'Core' || (withSov && c.pack === 'SoV')))
}
export const rewardCards = () => Object.values(CARDS).filter((c) => c.back === 'player' && /^Rewards?$/.test(c.set))

export interface Build {
	name: string
	aspect: string | null
	personality: Partial<Record<Aspect, string>>
	background: string | null
	backgroundCards: string[]
	specialty: string | null
	specialtyCards: string[]
	role: string | null
	outside: string | null
}
export const emptyBuild = (): Build => ({ name: '', aspect: null, personality: {}, background: null, backgroundCards: [], specialty: null, specialtyCards: [], role: null, outside: null })

export function buildProblems(b: Build): string[] {
	const out: string[] = []
	if (!b.name.trim()) out.push('Give your Ranger a name.')
	if (!b.aspect) out.push('Choose an aspect card.')
	const asp = b.aspect ? card(b.aspect).aspects! : null
	for (const a of ['AWA', 'FIT', 'FOC', 'SPI'] as Aspect[]) if (!b.personality[a]) out.push(`Choose a ${a} personality card.`)
	if (!b.background) out.push('Choose a background.')
	else if (b.backgroundCards.length !== 5) out.push(`Pick 5 background cards (${b.backgroundCards.length} so far).`)
	if (!b.specialty) out.push('Choose a specialty.')
	else if (b.specialtyCards.length !== 5) out.push(`Pick 5 specialty cards (${b.specialtyCards.length} so far).`)
	if (!b.role) out.push('Choose a role.')
	if (!b.outside) out.push('Choose an outside interest.')
	if (asp) {
		for (const id of [...Object.values(b.personality), ...b.backgroundCards, ...b.specialtyCards, ...(b.outside ? [b.outside] : [])]) {
			const c = card(id)
			if (!meetsAspect(c, asp)) out.push(`${c.name} needs ${c.aspect} ${c.level}.`)
		}
	}
	if (b.outside) {
		const c = card(b.outside)
		if (isExpert(c)) out.push(`${c.name} is an Expert card and can't be an outside interest.`)
		if (c.set === b.background || c.set === b.specialty) out.push('The outside interest must come from a different background or specialty.')
		if ([...b.backgroundCards, ...b.specialtyCards].includes(b.outside)) out.push('The outside interest is already in your deck.')
	}
	return out
}
/** Another aspect card: cards it no longer allows are taken out. */
export function withAspect(b: Build, aspect: string): Build {
	const ok = (id: string) => meetsAspect(card(id), card(aspect).aspects!)
	return {
		...b,
		aspect,
		personality: Object.fromEntries(Object.entries(b.personality).filter(([, id]) => ok(id))),
		backgroundCards: b.backgroundCards.filter(ok),
		specialtyCards: b.specialtyCards.filter(ok),
		outside: b.outside && ok(b.outside) ? b.outside : null,
	}
}
export function buildToRanger(b: Build): CampaignRanger {
	const ids = [...Object.values(b.personality), ...b.backgroundCards, ...b.specialtyCards, b.outside].filter(Boolean) as string[]
	return { name: b.name.trim(), role: b.role!, aspect: b.aspect!, deck: ids.flatMap((id) => [id, id]), setAside: [] }
}

// ------------------------------------------------------------ saving

const KEY = 'earthborne.campaigns'
export function loadAll(): Campaign[] {
	try {
		const raw = localStorage.getItem(KEY)
		return raw ? (JSON.parse(raw) as Campaign[]) : []
	} catch {
		return []
	}
}
/** Saves a campaign; returns false when the browser's storage is full even after trimming. */
export function saveCampaign(c: Campaign): boolean {
	const all = loadAll().filter((x) => x.id !== c.id && !(c.tutorial && x.tutorial))
	all.unshift(c)
	const tries: (() => void)[] = [
		() => {},
		// storage full: drop finished tutorials and the in-progress games of other campaigns
		() => {
			for (let i = all.length - 1; i > 0; i--) if (all[i].tutorial) all.splice(i, 1)
			for (const x of all.slice(1)) x.game = null
		},
		// still full: shorten the logs
		() => {
			for (const x of all) if (x.game) x.game.log = x.game.log.slice(-150)
		},
	]
	for (const t of tries) {
		t()
		try {
			localStorage.setItem(KEY, JSON.stringify(all))
			return true
		} catch {}
	}
	return false
}
/** Adds campaigns from a file, in place of any with the same id. All or nothing: nothing else is trimmed to make room. */
export function addCampaigns(cs: Campaign[]): boolean {
	try {
		localStorage.setItem(KEY, JSON.stringify([...cs, ...loadAll().filter((x) => !cs.some((c) => c.id === x.id))]))
		return true
	} catch {
		return false
	}
}
export function deleteCampaign(id: string) {
	try {
		localStorage.setItem(KEY, JSON.stringify(loadAll().filter((x) => x.id !== id)))
	} catch {}
}
