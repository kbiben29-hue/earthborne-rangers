// Typed access to src/data/game.json (built by scripts/build-game-data.mjs from the DragnCards card database).
import raw from './game.json'

export type Aspect = 'AWA' | 'FIT' | 'FOC' | 'SPI'
export type Approach = 'conflict' | 'reason' | 'exploration' | 'connection'
export const ASPECTS: Aspect[] = ['AWA', 'FIT', 'FOC', 'SPI']
export const APPROACHES: Approach[] = ['conflict', 'reason', 'exploration', 'connection']

export interface Threshold {
	n?: number
	per?: boolean
	ranger?: boolean
	x?: boolean
	text?: string
}
export interface Side {
	name: string
	img: string
	text?: string
	type?: string
	traits?: string
	prog?: Threshold
	harm?: Threshold
	presence?: number | string | null
	area?: 'reach' | 'along'
	/** A mission's other side that is a gear (Biscuit Basket). */
	tokens?: { n: number; name: string; per: boolean }
	equip?: number
}
export interface CardDef {
	id: string
	name: string
	type: string
	set: string
	pack: string
	/** Path deck assembly instructions (locations). */
	pda?: string
	back: 'path' | 'player' | 'multi_sided' | 'challenge'
	img: string
	traits?: string
	text?: string
	kw?: string[]
	presence?: number | string | null
	harm?: Threshold
	prog?: Threshold
	noHarm?: boolean
	noProg?: boolean
	area?: 'reach' | 'along'
	cost?: number | string | null
	aspect?: Aspect
	level?: number
	equip?: number
	tokens?: { n: number; name: string; per: boolean }
	icons?: Partial<Record<Approach, number>>
	aspects?: Record<Aspect, number>
	limit?: number
	links?: { to: string; path: string }[]
	pivotal?: boolean
	key?: string
	qty: number
	B?: Side
}
export interface ChallengeCard {
	id: string
	AWA: number
	SPI: number
	FIT: number
	FOC: number
	symbol: 'sun' | 'mountain' | 'crest'
	reshuffle: boolean
}

const data = raw as unknown as {
	built: string
	cards: Record<string, CardDef>
	sets: Record<string, string[]>
	challenge: ChallengeCard[]
	prebuilt: Record<string, { role: string; aspect: string; deck: string[] }>
}

export const CARDS = data.cards
export const SETS = data.sets
export const CHALLENGE = data.challenge
export const PREBUILT = data.prebuilt
export const card = (id: string): CardDef => {
	const c = CARDS[id]
	if (!c) throw new Error(`Unknown card ${id}`)
	return c
}

export const IMG_BASE = 'https://raw.githubusercontent.com/kbiben29-hue/earthborne-rangers/main/images/'

// The 8 core terrain sets and their names on the map.
export const TERRAINS: Record<string, string> = {
	woods: 'Woods',
	lakeshore: 'Lakeshore',
	mountain_pass: 'Mountain Pass',
	old_growth: 'Old-Growth',
	grassland: 'Grassland',
	swamp: 'Swamp',
	ravine: 'Ravine',
	river: 'River',
	// Spire in Bloom / Shadow of the Storm
	thoroughfare: 'Thoroughfare',
	nimbus: 'Nimbus',
	// Legacy of the Ancestors (under the Valley)
	ancient_ruins: 'Ancient Ruins',
	cave_system: 'Cave System',
	deep_roots: 'Deep Roots',
	flooded_ruins: 'Flooded Ruins',
	fungal_forest: 'Fungal Forest',
}
/** Expansions that add path cards, locations, missions and weather to the Valley (DragnCards pack codes). */
export const PATH_PACKS: { code: string; name: string }[] = [
	{ code: 'SiB', name: 'Spire in Bloom' },
	{ code: 'SoS', name: 'Shadow of the Storm' },
	{ code: 'LoA', name: 'Legacy of the Ancestors' },
	{ code: 'MoP', name: 'Moments on the Path' },
	{ code: 'MoV', name: 'Moments in the Valley' },
]

/** Every copy of every card in a set, e.g. setCards('Core', 'Woods'). */
export function setCards(pack: string, set: string): string[] {
	const ids = SETS[`${pack}:${set}`] ?? []
	return ids.flatMap((id) => Array(CARDS[id].qty || 1).fill(id))
}

export const coreLocations = (packs: string[] = ['Core']) => Object.values(CARDS).filter((c) => c.type === 'Location' && packs.includes(c.pack) && onMap(c.id, packs))
// ---------------------------------------------------------------- Legacy of the Ancestors: the arcology
/** The three strata of the arcology maps (location ids, top to bottom). */
export const STRATA: string[][] = [
	['03251', '03259', '03260', '03261', '03263', '03264'],
	['03252', '03253', '03254', '03255', '03262', '03266'],
	['03256', '03257', '03258', '03265', '03267', '03268', '03269', '03270'],
]
/** 1–3 under the Valley, 0 on the surface. */
export const stratumOf = (id: string) => STRATA.findIndex((s) => s.includes(id)) + 1
export const CHIMNEY = '03251'
export const SPIRE = '01385'
/** Spire in Bloom's Spire takes the core one's place on the map. Missions, entries and the tracker go on saying SPIRE: compare with `homeOf()`. */
export const NEW_SPIRE = '04004'
/** The one Spire of this campaign, for either card; any other id as it is. */
export const placeFor = (id: string, packs?: string[]) => (id === SPIRE || id === NEW_SPIRE ? (packs?.includes('SiB') ? NEW_SPIRE : SPIRE) : id)
export const homeOf = (id: string) => (id === NEW_SPIRE ? SPIRE : id)
/** Locations on the map of a campaign with these boxes. */
export const onMap = (id: string, packs?: string[]) => (card(id).pack === 'Core' || !!packs?.includes(card(id).pack)) && placeFor(id, packs) === id
export type Passage = 'flooded' | 'locked' | 'overgrown'
/** The passage card that opens each kind of lock, and the gear needed to add progress to it. */
export const PASSAGES: Record<Passage, { card: string; name: string; gear: string }> = {
	flooded: { card: '03342', name: 'Flooded Passage', gear: 'Rebreather' },
	overgrown: { card: '03343', name: 'Overgrown Passage', gear: 'Repellent Spores' },
	locked: { card: '03344', name: 'Locked Passage', gear: 'Lunn’s Door Opener' },
}
/** Lock icons on the maps: the path can't be taken when leaving the first location ("from>to"). */
const LOCKS: Record<string, Passage> = {
	'03259>03252': 'flooded',
	'03264>03254': 'flooded',
	'03263>03253': 'locked',
	'03254>03267': 'locked',
	'03262>03265': 'overgrown',
	'03269>03258': 'locked',
	'03270>03258': 'overgrown',
}
export const lockOn = (from: string, to: string): Passage | null => LOCKS[`${from}>${to}`] ?? null

export const WEATHER_CORE = ['01373', '01374', '01375', '01376']
export const MISSIONS_CORE = (packs: string[] = ['Core']) => Object.values(CARDS).filter((c) => c.type === 'Mission' && packs.includes(c.pack))
export const weathersOf = (packs: string[] = ['Core']) => Object.values(CARDS).filter((c) => c.type === 'Weather' && packs.includes(c.pack))
export const LOCATION_START = '01378' // Lone Tree Station
