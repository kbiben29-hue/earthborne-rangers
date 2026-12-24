// Campaign guide entries: which one to read. A path card's or location's own number sits in its title bar
// (read when it enters play / on arrival, and usually again when it clears); some missions send you to another
// entry instead (rulebook, Campaign Guide Icon). Only numbers here, never the guide's text.
import { card } from '../data/data'
import { TEAM } from './loamissions'

/** Where the entry is read from: the card sending you there, for the prompt and the right guide. */
export interface EntryUse {
	entry: string
	/** Pack whose guide has it. */
	pack?: string
	/** The mission that replaced the card's own entry. */
	by?: string
}
interface Replace {
	/** The entry read instead. */
	entry: string
	/** Which cards' entries it replaces. */
	on: (id: string, at: string | undefined, place?: string) => boolean
	/** Only when the card clears this way (otherwise: always). */
	clearedBy?: 'harm'
	/** Not when the card clears this way (its normal entry is read then). */
	except?: 'harm'
}
const ids =
	(...l: string[]) =>
	(id: string) =>
		l.includes(id)
const human = (id: string) => card(id).type === 'Being' && /\bhuman\b/i.test(card(id).traits ?? '')
const TUMBLEDOWN = '01413'

/** "Use [guide] n instead of the normal entries for …", by mission card and side up. */
const REPLACE: Record<string, Replace> = {
	'01417A': { entry: '91', on: ids('01345', '01342', '01344', '01316') }, // Biscuit Delivery: Hy Pimpot, Kordo, Nal, Quisi Vos
	'01419A': { entry: '1.05', on: ids('01377', '01386', '01381') }, // Rising Waters: White Sky, Kobo's Market, Golden Shore
	'01421B': { entry: '92', on: (id, at) => at === TUMBLEDOWN && [TUMBLEDOWN, '01344', '01330'].includes(id) }, // Deeper Motives: Tumbledown; Nal and the Mysterious Verdessian there
	'01422B': { entry: '1.16', on: ids('01410') }, // Into the Nest: Alluvial Ruins
	'01424A': { entry: '1.19', on: ids('01368') }, // Lost Brother: Aell
	'01424B': { entry: '1.22', on: ids('01368'), clearedBy: 'harm' }, // Washed Away: Aell cleared by harm
	'01427B': { entry: '93', on: (id) => card(id).pack === 'Core' && card(id).set === 'Spire' }, // The Fall of Spire: the Spire set
	'03362B': { entry: '1.108', on: ids('01398') }, // Power Up: The Concordant Ziggurats
	'03363B': { entry: '1.110', on: (id, _, place) => id === place || TEAM.includes(id) }, // Buried Survey Team: the UNEXPLORED location, the people in the rescue deck
	'03368B': { entry: '1.119', on: (id) => card(id).type === 'Being' }, // Spirit Council: every being
	'03369A': { entry: '1.121', on: ids('03257', '03326'), except: 'harm' }, // Overgrown: Verdant Sphere, Familiar Verdessian
	'03376A': { entry: '1.138', on: ids('03265', '03269') }, // At the Source: The Cistern, The Rootway
	'04030B': { entry: '215', on: human }, // Buzzkill: humans with an entry
	'04031B': { entry: '213', on: human }, // Fun and Games: humans with an entry
	'04034B': { entry: '1.204', on: ids('04015'), clearedBy: 'harm' }, // Return Trip: Raemon cleared by harm
}

/** The entry to read for a card whose own entry is `entry`, with these missions in play at location `at`. */
export function entryFor(missions: { id: string; side: 'A' | 'B'; place?: string }[], at: string | undefined, id: string, entry: string, cleared?: string): EntryUse {
	for (const m of missions) {
		const r = REPLACE[m.id + m.side]
		if (!r || (r.except && r.except === cleared) || (r.clearedBy && r.clearedBy !== cleared) || !r.on(id, at, m.place)) continue
		const c = card(m.id)
		return { entry: r.entry, pack: c.pack, by: m.side === 'B' && c.B ? c.B.name : c.name }
	}
	return { entry, pack: card(id).pack }
}

const plain = (s: string) =>
	s
		.toLowerCase()
		.replace(/[^a-z0-9 ]/g, '')
		.replace(/^the /, '')
		.trim()

/** "Arrive at Brookside: [guide] 1.222" on a mission: the entry to read on arriving at this location, and what else it asks for. */
export function arrivalEntry(text: string | undefined, locId: string): { entry: string; when: string } | null {
	const here = plain(card(locId).name)
	for (const line of (text ?? '').split('\n')) {
		const m = line.replace(/<[^>]+>/g, '').match(/^\s*Arrive at (.+?):\s*\[guide\]\s*(\d+(?:\.\d+)?[a-z]?)/i)
		if (!m) continue
		const [place, extra] = m[1].split(/ (?=with )/)
		const places = /^one of these locations$/i.test(place) ? [...(text ?? '').matchAll(/<l>(.*?)<\/l>/g)].map((x) => x[1]) : [place]
		if (places.some((p) => plain(p) === here)) return { entry: m[2], when: extra ? extra.replace(/\[per_ranger\]/g, ' per Ranger') : '' }
	}
	return null
}
