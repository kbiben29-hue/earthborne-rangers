// Community decks from RangersDB: the list (data/community-decks.json, refreshed weekly by scripts/update-decks.mjs),
// reading a link or a pasted card list, and which decks to suggest for 1–4 Rangers.
import { card, CARDS, type Aspect, type CardDef } from '../data/data'
import { aspectCards, isExpert, meetsAspect, type CampaignRanger } from './campaign'

export interface CommunityDeck {
	id: number
	name: string
	by: string
	/** AWA, FIT, FOC, SPI */
	aspects: [number, number, number, number]
	role: string
	/** Card id → copies. */
	cards: Record<string, number>
	likes: number
	updated: string
	/** What the author says: made for one Ranger ('s'), for a group ('g'), or both. */
	for?: string
}
export interface DeckList {
	source: string
	updated: string
	decks: CommunityDeck[]
}
/** A deck being looked at: from the list, or read from a pasted card list (role or aspects may be missing). */
export interface DraftDeck {
	name: string
	by?: string
	id?: number
	aspect: string | null
	role: string | null
	cards: Record<string, number>
	/** Lines that look like a card ("2x …") but aren't one the game knows. */
	unknown?: string[]
}

export const ORDER: Aspect[] = ['AWA', 'FIT', 'FOC', 'SPI']
export const deckUrl = (id: number) => `https://rangersdb.com/decks/view/${id}`
const isList = (x: unknown): x is DeckList => !!x && Array.isArray((x as DeckList).decks) && (x as DeckList).decks.length > 0

/** The newest list from the repository; the copy built into the game when that can't be reached. */
export async function loadDecks(): Promise<DeckList> {
	try {
		const r = await fetch('https://raw.githubusercontent.com/kbiben29-hue/earthborne-rangers/main/data/community-decks.json', { signal: AbortSignal.timeout(5000) })
		const j = r.ok ? await r.json() : null
		if (isList(j)) return j
	} catch {}
	return (await import('../../data/community-decks.json')).default as unknown as DeckList
}

// ------------------------------------------------------------ one deck

export const aspectCardFor = (a: number[]): string | null => aspectCards(true).find((c) => ORDER.every((k, i) => c.aspects![k] === a[i]))?.id ?? null
export const draftOf = (d: CommunityDeck): DraftDeck => ({ name: d.name, by: d.by, id: d.id, aspect: aspectCardFor(d.aspects), role: CARDS[d.role]?.type === 'Role' ? d.role : null, cards: d.cards })
const defs = (cards: Record<string, number>) => Object.keys(cards).map((id) => CARDS[id]).filter((c): c is CardDef => !!c)
export const usesStewards = (d: Pick<DraftDeck, 'cards' | 'role' | 'aspect'>) => [...Object.keys(d.cards), d.role, d.aspect].some((id) => id && CARDS[id]?.pack === 'SoV')

const SPECIALTY = ['Artificer', 'Conciliator', 'Explorer', 'Shaper', 'Spirit Speaker']
const BACKGROUND = ['Artisan', 'Forager', 'Shepherd', 'Traveler', 'Tale Spinner']
const mostOf = (cs: CardDef[], sets: string[]) => {
	const n = (s: string) => cs.filter((c) => c.set === s).length
	const best = [...sets].sort((a, b) => n(b) - n(a))[0]
	return n(best) ? best : null
}
/** The role's set is the specialty; the background is the one most of the other cards come from. */
export function kindOf(d: Pick<DraftDeck, 'cards' | 'role'>): { background: string | null; specialty: string | null } {
	const cs = defs(d.cards)
	return { background: mostOf(cs, BACKGROUND), specialty: (d.role && CARDS[d.role]?.set) || mostOf(cs, SPECIALTY) }
}

/** `stop`: it can't be played like this. `note`: worth knowing (the deck isn't a legal starting deck). */
export function checkDeck(d: DraftDeck): { stop: string[]; note: string[] } {
	const stop: string[] = []
	const note: string[] = []
	const gone = Object.keys(d.cards).filter((id) => !CARDS[id])
	if (gone.length) stop.push(`The game doesn't have ${gone.length} of these cards yet.`)
	const n = Object.values(d.cards).reduce((a, b) => a + b, 0)
	if (n < 30) stop.push(`A Ranger deck is 30 cards: this has ${n}.`)
	if (!d.role) stop.push('Choose the role card.')
	if (!d.aspect) stop.push('Choose the aspect card.')
	const cs = defs(d.cards)
	if (Object.values(d.cards).some((k) => k > 2)) note.push('More than 2 copies of a card.')
	if (n > 30) note.push(`${n} cards: more than the 30 a Ranger starts with.`)
	const asp = d.aspect ? card(d.aspect).aspects! : null
	const high = asp ? cs.filter((c) => !meetsAspect(c, asp)) : []
	if (high.length) note.push(`Needs higher aspects than this Ranger has: ${high.map((c) => c.name).join(', ')}.`)
	const reward = cs.filter((c) => /^Rewards?$|Malady/.test(c.set))
	if (reward.length) note.push(`Has cards you earn during a campaign: ${reward.map((c) => c.name).join(', ')}.`)
	else {
		const { background, specialty } = kindOf(d)
		const of = (s: string | null) => cs.filter((c) => c.set === s).length
		const own = new Set(cs.filter((c) => c.set === 'Personality').map((c) => c.aspect))
		const outside = cs.filter((c) => c.set !== 'Personality' && c.set !== background && c.set !== specialty)
		// 5 + 5 + 1: RangersDB lets the outside interest come from the Ranger's own background or specialty too
		if (own.size !== 4 || cs.length !== 15 || of(background) < 5 || of(specialty) < 5 || of(background) + of(specialty) + outside.length !== 11 || outside.some(isExpert)) note.push('Not built by the starting-deck rules (4 personality, 5 background, 5 specialty, 1 outside interest).')
	}
	return { stop, note }
}
export const isLegal = (d: CommunityDeck) => {
	const c = checkDeck(draftOf(d))
	return !c.stop.length && !c.note.length
}

/** Aspect cards that every card of the deck can be played with (when a pasted list doesn't say). */
export const aspectsThatFit = (d: DraftDeck) => aspectCards(true).filter((a) => defs(d.cards).every((c) => meetsAspect(c, a.aspects!)))
/** A short name for the Ranger: "Kohl Rabi, Walking Library" → "Kohl Rabi". */
export function rangerName(deck: string, n: number): string {
	const s = deck.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').split(/[,|:]| [-–—/] /)[0].replace(/\s+/g, ' ').trim()
	return s && s.length <= 22 && !/\b(deck|build|solo|starter|artisan|artificer|forager|shepherd|traveler|explorer|conciliator|shaper|tale ?spinner|spirit speaker)\b/i.test(s) ? s : `Ranger ${n}`
}
export function toRanger(d: DraftDeck, name: string): CampaignRanger {
	return { name: name.trim() || 'Ranger', role: d.role!, aspect: d.aspect!, deck: Object.entries(d.cards).flatMap(([id, n]) => Array<string>(n).fill(id)), setAside: [] }
}

// ------------------------------------------------------------ a link, a number or a pasted card list

const key = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
let byName: Map<string, CardDef> | null = null
function named(s: string): CardDef | undefined {
	if (!byName) {
		byName = new Map()
		for (const c of Object.values(CARDS)) if (c.back === 'player' && !['Aspect', 'Reference'].includes(c.type) && !byName.has(key(c.name))) byName.set(key(c.name), c)
	}
	return byName.get(key(s))
}
/** The deck number in a RangersDB link, or a number on its own. */
export function deckNumber(text: string): number | null {
	const m = text.match(/rangersdb\.com\/(?:[a-z-]+\/)?decks?\/(?:view\/)?(\d+)/i) ?? text.trim().match(/^#?(\d{1,7})$/)
	return m ? Number(m[1]) : null
}
/** Reads a card list: one card a line ("2x Bold", "Bold x2", "Bold"), or a whole RangersDB deck page copied as text. */
export function readList(text: string): DraftDeck {
	const out: DraftDeck = { name: 'Pasted deck', aspect: null, role: null, cards: {}, unknown: [] }
	const lines = text.split(/\r?\n|\t/).map((l) => l.trim()).filter(Boolean)
	// on a copied page the deck's name is the first line after the site's name and menu
	const top = lines.findIndex((l) => /^RangersDB$/i.test(l))
	const title = top >= 0 ? lines.slice(top + 1).find((l) => !/^(My Decks|My Campaigns|Cards|Decklists|Sign in|Login|Settings)$/i.test(l)) : undefined
	if (title) out.name = title
	const take = (line: string): boolean => {
		const m = line.match(/^(?:[-•*]\s*)?(?:(\d)\s*[x×]?\s+|[x×](\d)\s+)?(.+?)(?:\s*[x×(]\s*(\d)\)?)?$/i)
		const c = named(line) ?? (m && named(m[3]))
		if (!c) return false
		if (c.type === 'Role') out.role ??= c.id
		else out.cards[c.id] ??= m && named(m[3]) ? Number(m[1] ?? m[2] ?? m[4] ?? 2) : 2
		return true
	}
	for (const l of lines) {
		if (take(l)) continue
		const parts = l.split(/[,;]/).map((x) => x.trim()).filter(Boolean)
		const got = parts.length > 1 ? parts.filter((p) => /\d\s*[x×]|[x×]\s*\d/i.test(p) && take(p)) : []
		if (!got.length && /^(?:[-•*]\s*)?[1-3]\s*[x×]\s*\D/i.test(l)) out.unknown!.push(l)
	}
	// aspects: "2 AWA" (the site puts the number first) or "AWA 2"; only the part above the cards
	const head = lines.slice(0, Math.max(0, lines.findIndex((l) => /^Personality$/i.test(l))) || undefined).join(' ')
	for (const re of [(a: Aspect) => new RegExp(`(\\d)\\s*${a}\\b`), (a: Aspect) => new RegExp(`\\b${a}\\s*[:=]?\\s*(\\d)`)]) {
		const a = ORDER.map((k) => Number(head.match(re(k))?.[1] ?? 0))
		out.aspect ??= aspectCardFor(a)
	}
	return out
}

// ------------------------------------------------------------ which decks to suggest

export interface Suggestion {
	decks: CommunityDeck[]
	title: string
	why: string
	/** The author made them to be played together. */
	team?: boolean
}
/** Decks their authors published as one team. */
const TEAMS: { ids: number[]; title: string; why: string }[] = [
	{ ids: [3580, 3581, 3582, 3583], title: 'The First Four', why: 'Made to travel together: one leads on Traverse, one on Connect, one on Avoid, and one supports the others.' },
	{ ids: [37427, 37428, 37429], title: 'The trio', why: 'Three Rangers built around helping each other, rather than each being the strongest alone.' },
	{ ids: [27723, 27726], title: 'A two-player pair', why: 'Published as decks 1 and 2 for two players.' },
]
/** One of each deck: copies people saved of a popular deck are left out. */
export function distinct(decks: CommunityDeck[]): CommunityDeck[] {
	const seen = new Set<string>()
	return [...decks]
		.sort((a, b) => b.likes - a.likes || a.id - b.id)
		.filter((d) => {
			const k = d.role + d.aspects + Object.keys(d.cards).sort()
			return !seen.has(k) && !!seen.add(k)
		})
}
const shared = (a: CommunityDeck, b: CommunityDeck) => Object.keys(a.cards).filter((id) => b.cards[id]).length
const strongest = (ds: CommunityDeck[]) => ORDER.map((_, i) => Math.max(...ds.map((d) => d.aspects[i])))
/** How well decks go together: every aspect covered, different specialties, few cards in common; then how liked they are. */
function fit(ds: CommunityDeck[]): number {
	let s = strongest(ds).reduce((n, x) => n + Math.min(x, 3), 0) * 3
	for (let i = 0; i < ds.length; i++) {
		s += Math.log2(1 + ds[i].likes) * 0.8 - (ds[i].for === 's' ? 2 : 0) + (ds[i].for?.includes('g') ? 1 : 0)
		for (let j = i + 1; j < ds.length; j++) {
			const [a, b] = [kindOf(ds[i]), kindOf(ds[j])]
			s -= shared(ds[i], ds[j]) * 1.2 + (a.specialty === b.specialty ? 6 : 0) + (a.background === b.background ? 3 : 0)
		}
	}
	return s
}
function whyTeam(ds: CommunityDeck[]): string {
	const top = strongest(ds)
	const three = ORDER.filter((_, i) => top[i] >= 3)
	let common = 0
	for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) common += shared(ds[i], ds[j])
	const cover = three.length === 4 ? 'Someone is strong (3) in every aspect' : `Strong (3) in ${three.join(', ').replace(/, (\w+)$/, ' and $1')}`
	return `${cover}. ${common ? `${common} card${common > 1 ? 's' : ''} in common` : 'No cards in common, so one core box would be enough at a real table'}.`
}
function combos<T>(xs: T[], n: number): T[][] {
	if (!n) return [[]]
	return xs.flatMap((x, i) => combos(xs.slice(i + 1), n - 1).map((c) => [x, ...c]))
}
/** Suggestions for this many Rangers, best first (one Ranger: decks their authors played solo; more: solo decks only count when there's nothing better). `stewards`: Stewards of the Valley cards are allowed. */
export function suggest(all: CommunityDeck[], rangers: number, stewards: boolean): Suggestion[] {
	const ok = distinct(all.filter(isLegal)).filter((d) => stewards || !usesStewards(draftOf(d)))
	if (rangers === 1)
		return ok
			.filter((d) => d.for?.includes('s') && d.likes > 0)
			.slice(0, 8)
			.map((d) => ({ decks: [d], title: d.name, why: 'Its author made or played it for one Ranger.' }))
	const byId = new Map(all.map((d) => [d.id, d]))
	const teams: Suggestion[] = TEAMS.filter((t) => t.ids.length === rangers)
		.map((t) => ({ title: t.title, why: t.why, team: true, decks: t.ids.map((id) => byId.get(id)).filter((d): d is CommunityDeck => !!d) }))
		.filter((t) => t.decks.length === rangers && t.decks.every((d) => isLegal(d) && (stewards || !usesStewards(draftOf(d)))))
	// a team hardly anyone has tried comes after the well-liked decks
	const likes = (t: Suggestion) => t.decks.reduce((n, d) => n + d.likes, 0)
	const out = teams.filter((t) => likes(t) >= 20)
	const last = teams.filter((t) => likes(t) < 20)
	const pool = ok.filter((d) => d.likes >= 5 && (rangers > 2 || d.for !== 's')).slice(0, 26)
	const ranked = combos(pool, rangers)
		.filter((decks) => new Set(decks.map((d) => kindOf(d).specialty)).size === rangers)
		.map((decks) => ({ decks, s: fit(decks) }))
		.sort((a, b) => b.s - a.s)
	// different teams, not one team with one deck changed
	const used = new Map<number, number>()
	for (const t of out) for (const d of t.decks) used.set(d.id, 1)
	for (const { decks } of ranked) {
		if (out.length >= 4) break
		if (decks.filter((d) => used.has(d.id)).length > rangers - 2 || decks.some((d) => (used.get(d.id) ?? 0) >= 2)) continue
		for (const d of decks) used.set(d.id, (used.get(d.id) ?? 0) + 1)
		out.push({ decks, title: decks.map((d) => kindOf(d).specialty).join(' + '), why: whyTeam(decks) })
	}
	return [...out, ...last]
}
