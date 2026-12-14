// Legacy of the Ancestors: the map facts the card data doesn't carry — which stratum each arcology
// location is on, which routes are locked by a passage icon, and which part of the Valley the
// Legacy of the Ancestors campaign uses. Read off the campaign maps (cards 03378–03380).

/** Arcology locations by stratum (1 = just below the Valley, 3 = the deepest). */
export const STRATA: Record<string, 1 | 2 | 3> = {
	// Stratum 1
	'03251': 1, // The Chimney
	'03259': 1, // Drenching Chamber
	'03260': 1, // Oasis of Sunlight
	'03261': 1, // Desert of Endless Night
	'03263': 1, // Orlin's Vault
	'03264': 1, // Scuttler Network
	// Stratum 2
	'03252': 2, // Severed Artery
	'03253': 2, // Branching Artery
	'03254': 2, // Terminal Artery
	'03255': 2, // Mycelial Conclave
	'03262': 2, // Cerulean Curtain
	'03266': 2, // Silent Dormitories
	// Stratum 3
	'03256': 3, // Arboretum of Memory
	'03257': 3, // The Verdant Sphere
	'03258': 3, // The Cage
	'03265': 3, // The Cistern
	'03267': 3, // Carbonforged Maze
	'03268': 3, // Inverted Forest
	'03269': 3, // The Rootway
	'03270': 3, // Talpid's Squeeze
}
export const isArcology = (id: string) => STRATA[id] != null
export const THE_CHIMNEY = '03251'
export const SPIRE = '01385'

/** Passage icons on the map: a route can only be traveled after clearing the matching passage card there. */
export type Lock = 'flooded' | 'overgrown' | 'locked'
export const LOCK_NAME: Record<Lock, string> = { flooded: 'Flooded Passage', overgrown: 'Overgrown Passage', locked: 'Locked Passage' }
/** Icon names in card text: [swim] = Flooded, [buck] = Overgrown, [lock] = Locked. */
export const LOCK_ICON: Record<string, Lock> = { swim: 'flooded', buck: 'overgrown', lock: 'locked' }
export const ROUTE_LOCKS: [a: string, b: string, lock: Lock][] = [
	['03264', '03254', 'flooded'], // Scuttler Network – Terminal Artery
	['03263', '03253', 'locked'], // Orlin's Vault – Branching Artery
	['03259', '03252', 'flooded'], // Drenching Chamber – Severed Artery
	['03254', '03267', 'locked'], // Terminal Artery – Carbonforged Maze
	['03262', '03265', 'overgrown'], // Cerulean Curtain – The Cistern
	['03270', '03258', 'overgrown'], // Talpid's Squeeze – The Cage
	['03269', '03258', 'locked'], // The Rootway – The Cage
]
export function routeLock(a: string, b: string): Lock | null {
	return ROUTE_LOCKS.find(([x, y]) => (x === a && y === b) || (x === b && y === a))?.[2] ?? null
}

/** The part of the Valley on the Legacy of the Ancestors map (its routes are the core ones between them). */
export const LOA_VALLEY = [
	'01378', // Lone Tree Station
	'01384', // Ancestor's Grove
	'01386', // Kobo's Market
	'01383', // Boulder Field
	'01385', // Spire
	'01398', // The Concordant Ziggurats
	'01395', // Greenbriar Knoll
	'01394', // The Plummet
	'01396', // Headwaters Station
]
/** Map pictures: the Legacy of the Ancestors Valley, Stratum 3, Strata 1–2. */
export const LOA_MAPS = ['03378A.jpg', '03379A.jpg', '03380A.jpg']
