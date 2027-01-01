// The Earthborne Rangers rules engine: one day of play. Pure: apply() clones the state.
// Rules source: the Earthborne Rangers rulebook (core set). Card text overrides rules.
// Card text is read by text.ts / dsl.ts into effects; runJobs() carries them out and only
// stops to ask when there is a real choice.
import { ASPECTS, card, CARDS, CHALLENGE, CHIMNEY, homeOf, lockOn, NEW_SPIRE, onMap, PASSAGES, placeFor, setCards, SPIRE, STRATA, stratumOf, TERRAINS, type Aspect, type CardDef, type Passage } from '../data/data'
import type { Amount, Cond, Effect, Filter, MissionAct, Ref, Step, StepWhen } from './dsl'
import { effect as effectOf } from './dsl'
import { arrivalEntry, entryFor } from './entries'
import { asksNothing, CROWN, DRAWS, sameEvent, optionsOf, PARTNERS, partOf, promptDoes, type Do, type Night, type When, guideOf, HIVE, SWARM } from './guide'
import { CAGE, CAPACITOR, consulted, CRUMBLES, EMOTIONS, FLIPS_AT, INJECTOR, juryRigged, PROTOTYPE, REGULATOR, SHOCK, SPHERE, THE_HEART, THERAPY, VERDESSIAN as FAMILIAR } from './heart'
import { LETTER_ENTRIES, LETTER_FOUND, SEAL_BROKEN, BACKALLEY, BOATS_TO, BOND, BROOKSIDE, CORVIDS, CROSSING, CROWD, DEADFALL, DOCKS, FAMILIES, FLOWERS, GROUNDS, OLYV, RAEMON, SCULPTURE, SHARD, CLOAK, WILD_GROWTH } from './spire'
import { BREWING, CLEARED_FOG, DEEP_FOG, EFFIGIES, ELK, elkResponse, GHOST, LODGE, MIST, MIST_AT, NIMBUS_SPIRIT, ON_THE_LINE, OTHER_SIDE, PEAK, RIFT, SNOW, STANCHION, STORM_REGULATOR, STORM_TRAITS, stormReaches, SUMMIT, TENEBRAE, TRUE_COLORS, VEIL, TREEHOUSE } from './storm'
import { CISTERN, CLOUD, CLOUD_EFFECTS, DEPTHS, ESTIANS, GUARDIAN, KNOLL, LOCKED, MAW, MISSION_TOKENS, ORLIN, RATTLING, ROOTS, ROOTWAY, RUBBLE, SAME_LINE, SINKHOLE, TEAM, ZIGGURAT, ZIGGURATS } from './loamissions'
import { ATTACH_AT, END_OF_DAY, GOALS, invasion, missionTitle, secretsWritten, SPIRE_GROUPS, SUBJECTS } from './missions'
import { pick, shuffle } from './rng'
import { AT_ITS_MOMENT, attachesTo, NEAR_ANYONE, POWERLESS } from './rangercards'
import { MOMENT_TEXT, scriptFor } from './scripts'
import { COMMON_TESTS, parse, parseMoment, SPIRIT_TESTS, type Ability, type Parsed, type Sym, type TestDef } from './text'
import { readTiming, type Ev, type On } from './triggers'
import type { Game, Inst, Intent, Job, Mark, ManualOp, Prompt, Ranger } from './types'

// ---------------------------------------------------------------- card helpers

function flat(id: string) {
	return (card(id).text || '').replace(/<f>[\s\S]*?<\/f>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')
}
const parsedCache = new Map<string, Parsed>()
/** Moments on the Path / in the Valley: a moment card shuffled into the path deck. */
export const isPathMoment = (id: string) => {
	const c = CARDS[id]
	return !!c && c.type === 'Moment' && c.back === 'path'
}
export function parsedOf(id: string, side: 'A' | 'B' = 'A', rangers = 1): Parsed {
	const pm = isPathMoment(id)
	const k = id + side + (pm ? `/${rangers}` : '')
	let p = parsedCache.get(k)
	if (!p) {
		const c = card(id)
		p = pm ? parseMoment(MOMENT_TEXT[id] ?? c.text ?? '', rangers) : parse(side === 'B' && c.B ? c.B.text : c.text)
		scriptFor(id, side, p)
		parsedCache.set(k, p)
	}
	return p
}
/**
 * The Philosopher's Garden: "Treat facedown cards as features with the obstacle keyword and a presence of 1. They gain the following test: … Identify."
 * Desert of Endless Night: "Treat facedown cards as features with a presence of 2." (no obstacle, no test; lightUp() turns them faceup).
 * True Colors: a shimmer is a feature with a presence of 0 wherever it lies (its test comes from the mission: givesTest()).
 * Which of the three, for a facedown path card on the table there; its real name, traits, text and thresholds don't count (P, nameOf, typeOf, traitsOf, textOf, presence…).
 */
export function veiled(g: Game, uid: number): 'garden' | 'desert' | 'shimmer' | null {
	const i = g.inst[uid]
	if (i?.shimmer) return i.faceDown && i.attachedTo == null && (i.zone === 'along' || i.zone === 'reach') ? 'shimmer' : null
	if (!i?.faceDown || i.kind !== 'path' || i.attachedTo != null || (i.zone !== 'along' && i.zone !== 'reach')) return null
	const t = g.inst[g.location] ? textOf(g, g.location) : ''
	if (/Treat facedown cards as features with the obstacle keyword and a presence of 1/i.test(t)) return 'garden'
	return /Treat facedown cards as features with a presence of 2/i.test(t) ? 'desert' : null
}
const VEILED = parse('Obstacle.\n<b>[AWA] + [reason]: Identify</b> flip this card faceup.')
VEILED.tests[0].success = { text: 'Flip this card faceup.', pre: [], steps: [{ k: 'unveil' }], auto: true }
/** At the Desert: a plain feature with nothing on it. */
const VEILED_DARK = parse('')
/** Facedown, and not a feature either (under another card, waiting…): it can't be interacted with. */
const hidden = (g: Game, i: Inst) => !!i.faceDown && !veiled(g, i.uid)
/** Every card that can be counted or chosen: the ones in play, and the Garden's and the Desert's facedown features. */
const onTable = (g: Game) => Object.values(g.inst).filter((i) => !hidden(g, i) && i.kind !== 'effigy')
const cloudOn = (g: Game, uid: number) => Object.values(g.inst).find((i) => i.attachedTo === uid && i.id === CLOUD && !i.faceDown)
export const P = (g: Game, uid: number) => {
	const v = veiled(g, uid)
	if (v) return v === 'garden' ? VEILED : VEILED_DARK
	if (g.inst[uid].kind === 'effigy') return VEILED_DARK
	const p = parsedOf(g.inst[uid].id, g.inst[uid].side, g.rangers.length)
	// Spore Cloud: "Replace all challenge effects on the attached card with the following"
	if (g.inst[uid].kind === 'path' && g.missions.some((m) => g.inst[m]?.id === '03365')) {
		if (g.inst[uid].id === CLOUD) return { ...p, challenge: {} }
		if (cloudOn(g, uid)) return { ...p, challenge: CLOUD_EFFECTS }
	}
	return p
}
export const def = (g: Game, uid: number): CardDef => card(g.inst[uid].id)
export function nameOf(g: Game, uid: number): string {
	const i = g.inst[uid]
	if (!i) return 'a card'
	if (i.shimmer && i.faceDown) return 'Shimmer'
	if (veiled(g, uid)) return 'Facedown card'
	const c = card(i.id)
	if (i.kind === 'mission') return missionTitle(i.id, i.side, i.subject)
	return i.side === 'B' && c.B ? c.B.name : c.name
}
export function traitsOf(g: Game, uid: number): string[] {
	const i = g.inst[uid]
	if (i.kind === 'effigy') return []
	const c = card(i.id)
	let tr = (veiled(g, uid) ? '' : (i.side === 'B' && c.B?.traits) || c.traits || '')
		.toLowerCase()
		.split('/')
		.map((t) => t.trim())
		.filter(Boolean)
	for (const a of attachments(g, uid)) {
		if (a.faceDown) continue
		const t = flat(a.id)
		const gain = t.match(/(?:The )?attached \w+ gains the (\w+) trait/i)
		if (gain) tr = [...tr, gain[1].toLowerCase()]
		const lose = t.match(/Attached card loses the (\w+) trait/i)
		if (lose) tr = tr.filter((x) => x !== lose[1].toLowerCase())
	}
	// Buzzkill: "Each Cloudhive Swarm gains the predator trait"
	if (i.id === SWARM && mission(g, '04030B') && !tr.includes('predator')) tr = [...tr, 'predator']
	// Spirit Council: "All beings except Nal gain the spirit trait."
	if (g.dream && card(i.id).type === 'Being' && i.id !== NAL && !tr.includes('spirit')) tr = [...tr, 'spirit']
	// Mycelial: each card with the keyword has the traits of all the others
	for (const u of mycelium(g, uid)) for (const t of (card(g.inst[u].id).traits ?? '').toLowerCase().split('/')) if (t.trim() && !tr.includes(t.trim())) tr.push(t.trim())
	return tr
}
/** The other cards in play with the Mycelial keyword, if this one has it. */
export function mycelium(g: Game, uid: number): number[] {
	const my = (i: Inst) => !i.faceDown && P(g, i.uid).keywords.includes('Mycelial')
	if (!g.packs?.includes('LoA') || !g.inst[uid] || !my(g.inst[uid])) return []
	return Object.values(g.inst).filter((i) => i.uid !== uid && my(i)).map((i) => i.uid)
}
export const textOf = (g: Game, uid: number) => {
	const i = g.inst[uid]
	if (veiled(g, uid) || i.kind === 'effigy') return ''
	const c = card(i.id)
	return ((i.side === 'B' && c.B ? c.B.text : c.text) || '').replace(/<f>[\s\S]*?<\/f>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')
}
/** Legacy of the Ancestors: does this card give light (the illumination keyword, printed, powered or gained)? */
export function shines(g: Game, uid: number): boolean {
	const i = g.inst[uid]
	if (!i || hidden(g, i)) return false
	if (g.lit?.includes(uid)) return true
	if ([uid, ...mycelium(g, uid)].some((u) => P(g, u).keywords.includes('Illumination'))) return true
	if (i.zone === 'reach' && lantern(g, i.owner)) return true
	const p = textOf(g, uid).match(/Powered \[(\d+)\]: This \w+ (?:gains|loses feature and gains being, friendly, and) illumination/i)
	return !!p && i.tokens >= Number(p[1])
}
/** Quisi's Lantern, deployed: each card within reach of its Ranger gains illumination and has 1 more presence. */
const lantern = (g: Game, r: number | null) => r != null && zoneCards(g, 'player', r).some((i) => !i.exhausted && /Deployed: Each card within reach gains illumination/i.test(flat(i.id)))
/** An area is illuminated if it holds a card with illumination (or something says so). */
export function areaLit(g: Game, area: string): boolean {
	if (!g.packs?.includes('LoA')) return false
	// A Sudden Darkness
	if (Object.values(g.inst).some((i) => !i.faceDown && isPathMoment(i.id) && /While this card is in play, areas cannot be illuminated/i.test(flat(i.id)))) return false
	if (g.allLit) return true
	const loc = g.inst[g.location]
	// Oasis of Sunlight
	if (loc && /All areas are illuminated unless a Ranger has fewer than 10 cards remaining/i.test(textOf(g, loc.uid)) && g.rangers.every((R) => R.deck.length >= 10)) return true
	for (const i of Object.values(g.inst)) {
		if (hidden(g, i)) continue
		if (area === 'along' && i.kind === 'weather' && /Along the way is illuminated/i.test(textOf(g, i.uid))) return true
		if (areaOf(g, i.uid) === area && shines(g, i.uid)) return true
	}
	return false
}
export const illuminated = (g: Game, uid: number) => !!g.inst[uid] && areaLit(g, areaOf(g, uid))
export function typeOf(g: Game, uid: number): string {
	const i = g.inst[uid]
	if (veiled(g, uid)) return 'Feature'
	if (i.kind === 'effigy') return 'Effigy'
	const c = card(i.id)
	// The Slumbering Foreman wakes: "loses feature and gains being"
	const w = c.pack === 'LoA' ? textOf(g, uid).match(/Powered \[(\d+)\]: This \w+ loses feature and gains being/i) : null
	if (w && i.tokens >= Number(w[1])) return 'Being'
	return (i.side === 'B' && c.B?.type) || c.type
}
/** `who`: the Ranger it matters to (their Dolewood Canoe changes it); by default the one taking a turn. */
export function presence(g: Game, uid: number, who: number | null = g.acting ?? (g.rangers.length === 1 ? 0 : null)): number {
	const i = g.inst[uid]
	if (!i) return 0
	if (i.kind === 'effigy') return Number(card(i.id).presence) || 0
	if (g.zeroPresence?.includes(uid) || (g.calm?.[uid] ?? 0) > 0) return 0
	const c = card(i.id)
	const v = veiled(g, uid)
	const p = v ? { garden: 1, desert: 2, shimmer: 0 }[v] : i.side === 'B' && c.B?.presence != null ? c.B.presence : c.presence
	let n = typeof p === 'number' ? p : p === 'X' && /number of \[harm\]/.test(c.text || '') ? i.harm : 0
	// The Whispering Fields; Cloudhive Swarm
	if (p === 'X' && /twice the number of facedown cards attached to this/i.test(c.text || '')) n = 2 * attachments(g, uid).filter((a) => a.faceDown).length
	else if (p === 'X' && c.pack === 'Core' && /X is equal to the (?:number|amount) of \w+ on this/i.test(c.text || '')) n = i.tokens
	if (i.id === STORM_REGULATOR) n = i.tokens
	if (c.pack === 'LoA') {
		const t = textOf(g, uid)
		if (p === 'X' && /X is equal to the (?:number|amount) of \w+ on this/i.test(t)) n = i.tokens
		if (p === 'X' && /X is equal to 3 minus/i.test(t)) n = Math.max(0, 3 - i.tokens)
		const zero = t.match(/Powered \[(\d+)\]:[^.]*\. Reduce its presence to 0/i)
		if (zero && i.tokens >= Number(zero[1])) n = 0
	}
	// Surveyed Land: "Reduce the attached feature's presence by 1 for each marker"
	for (const a of attachments(g, uid)) {
		if (/Reduce the attached \w+'s presence by 1 for each/i.test(flat(a.id))) n -= a.tokens
		// A Little Lost: "Attach this moment to the location. Increase its presence by 1."
		const up = isPathMoment(a.id) && flat(a.id).match(/Attach this moment to [\w ]+?\. Increase its presence by (\d+)/i)
		if (up) n += Number(up[1])
	}
	// Dolewood Canoe: "While your [ranger] is on this vehicle, treat the presence of all water features as 1 lower and … non-water features 1 higher."
	const boat = who != null ? g.rangers[who]?.token : null
	if (boat != null && g.inst[boat]?.owner === who && /treat the presence of all water features as 1 lower/i.test(flat(g.inst[boat].id)) && typeOf(g, uid) === 'Feature') n += traitsOf(g, uid).includes('water') ? -1 : 1
	if (i.zone === 'reach' && lantern(g, i.owner)) n += 1
	// Deadfall: "During your turn, if your role is exhausted, increase this being's presence by 1."
	if (i.id === DEADFALL && !v && g.phase === 'turns' && who != null && (g.acting ?? who) === who && g.inst[g.rangers[who].roleUid]?.exhausted) n += 1
	n -= g.dim?.[uid] ?? 0
	return Math.max(0, n)
}
export function keywords(g: Game, uid: number): string[] {
	const i0 = g.inst[uid]
	const out = P(g, uid).keywords.map((k) => k.split(' ')[0]).filter((k) => k !== 'Friendly' || !g.unfriendly?.[uid])
	// "The attached being gains friendly." (That Which Connects Us)
	for (const a of attachments(g, uid)) {
		const m = flat(a.id).match(/The attached \w+ gains (friendly|persistent|obstacle)\./i)
		if (m) out.push(m[1][0].toUpperCase() + m[1].slice(1).toLowerCase())
	}
	// Rescue: "The subject of this mission gains Persistent."
	if (!i0.faceDown && rescued(g, uid)) out.push('Persistent')
	// Return Trip: "Raemon, Caravaneer gains persistent."
	if (i0.id === RAEMON && !i0.faceDown && mission(g, '04034B')) out.push('Persistent')
	// Crossing Over: "The Tenebrae gains persistent."
	if (i0.id === TENEBRAE && !i0.faceDown && mission(g, OTHER_SIDE + 'B')) out.push('Persistent')
	// Scrounging Corvids: 4 or more birds; Crowded Thoroughfare: no obstacle while a Ranger is injured
	if (i0.id === CORVIDS && !i0.faceDown && i0.tokens >= 4) out.push('Obstacle', 'Disconnected')
	if (i0.id === CROWD && !i0.faceDown && g.rangers.some((R) => R.injuries > 0)) out.splice(0, out.length, ...out.filter((k) => k !== 'Obstacle'))
	if (!g.packs?.includes('LoA')) return out
	const i = g.inst[uid]
	const t = textOf(g, uid)
	for (const u of mycelium(g, uid)) for (const k of P(g, u).keywords.map((k) => k.split(' ')[0])) if (!out.includes(k)) out.push(k)
	if (/Powered \[\d+\]: This \w+ loses feature and gains being, friendly/i.test(t) && typeOf(g, uid) === 'Being') out.push('Friendly')
	const lose = t.match(/If this \w+ is illuminated, it loses (\w+)/i)
	if (lose && illuminated(g, uid)) return out.filter((k) => k.toLowerCase() !== lose[1].toLowerCase())
	// what other cards give it
	if (i.kind === 'path') {
		const nm = nameOf(g, uid)
		for (const o of Object.values(g.inst)) {
			if (o.faceDown || card(o.id).pack !== 'LoA') continue
			const x = textOf(g, o.uid)
			const maw = x.match(/All Snapping Maws gain (\w+)/i)
			if (maw && nm === 'Snapping Maw') out.push(maw[1][0].toUpperCase() + maw[1].slice(1).toLowerCase())
			if (/Each being in play that is not illuminated gains Persistent/i.test(x) && typeOf(g, uid) === 'Being' && !illuminated(g, uid)) out.push('Persistent')
			if (/Each predator and prey with no \[harm\] gains Persistent/i.test(x) && !i.harm && traitsOf(g, uid).some((k) => k === 'predator' || k === 'prey')) out.push('Persistent')
		}
	}
	return out
}
export const has = (g: Game, uid: number, kw: string) => keywords(g, uid).includes(kw)
const nRangers = (g: Game) => g.rangers.length
export function threshold(g: Game, uid: number, what: 'prog' | 'harm'): number | 'ranger' | null {
	const i = g.inst[uid]
	if (veiled(g, uid) || i.kind === 'effigy') return null
	const c = card(i.id)
	const t = (i.side === 'B' && c.B?.[what]) || c[what]
	if (!t) return null
	if (t.ranger) return 'ranger'
	if (t.x && /X is equal to the (?:number|amount) of \w+ on this/i.test(textOf(g, uid))) return i.tokens
	if (t.n == null) return null
	let n = t.per ? t.n * nRangers(g) : t.n
	// Washed Out!: "Attach this moment to a feature … Increase its [progress] threshold by 2[per_ranger]."
	if (what === 'prog')
		for (const a of attachments(g, uid)) {
			const up = isPathMoment(a.id) && flat(a.id).match(/Increase its \[progress\] threshold by (\d+)(\[per_ranger\])?/i)
			if (up) n += Number(up[1]) * (up[2] ? nRangers(g) : 1)
		}
	// Buzzkill: "Cloudhive gets +2[per_ranger] [harm] and +4[per_ranger] [progress] thresholds."
	if (i.id === HIVE && mission(g, '04030B')) n += (what === 'harm' ? 2 : 4) * nRangers(g)
	return n
}

// ---------------------------------------------------------------- state helpers

const clone = <T>(x: T): T => structuredClone(x)
export function log(g: Game, s: string) {
	g.log.push(s)
	if (g.log.length > 400) g.log.splice(0, g.log.length - 400)
}
const rangerName = (g: Game, r: number) => g.rangers[r]?.name ?? 'Ranger'
/** Tokens a card comes into play with (a mission's gear side has its own: Biscuit Basket). */
const startTokens = (g: Game, id: string, side: 'A' | 'B') => {
	const c = card(id)
	if (id === WILD_GROWTH && side === 'B') return 4 // Pollen Clouds (printed on the card, not in game.json)
	const t = side === 'B' && c.B?.tokens ? c.B.tokens : c.tokens
	if (id === '04032' && side === 'B') return happened(g, SEAL_BROKEN) ? 0 : 1 // Letter from Bo: its seal
	// Buzzkill: "Each Cloudhive Swarm … enters play with 1 additional bee on it."
	const more = id === SWARM && mission(g, '04030B') ? 1 : 0
	return (t ? t.n * (t.per ? nRangers(g) : 1) : 0) + more
}
function addInst(g: Game, id: string, zone: Inst['zone'], owner: number | null, kind: Inst['kind'], side: 'A' | 'B' = 'A'): number {
	const uid = g.next++
	g.inst[uid] = {
		uid,
		id,
		side,
		exhausted: false,
		progress: 0,
		harm: 0,
		tokens: startTokens(g, id, side),
		zone,
		owner,
		attachedTo: null,
		kind,
	}
	return uid
}
export const inPlay = (g: Game) => Object.values(g.inst).filter((i) => !i.faceDown && i.kind !== 'effigy')
export const zoneCards = (g: Game, zone: Inst['zone'], owner: number | null = null) =>
	Object.values(g.inst).filter((i) => i.zone === zone && (owner == null || i.owner === owner) && i.attachedTo == null)
export const attachments = (g: Game, uid: number) => Object.values(g.inst).filter((i) => i.attachedTo === uid)

function removeInst(g: Game, uid: number, to: 'discard' | 'collection' | 'hand' | 'pathTop' | 'shuffle') {
	const i = g.inst[uid]
	if (!i) return
	// Rulebook, Missions: a mission that would be discarded, or whose card leaves, goes back to the surroundings
	if (i.kind === 'mission') {
		if (i.attachedTo != null) log(g, `${nameOf(g, uid)} returns to the surroundings.`)
		Object.assign(i, { attachedTo: null, zone: 'surroundings', owner: null })
		return
	}
	if (i.beats?.length) g.challengeDiscard.push(...i.beats.splice(0))
	for (const a of attachments(g, uid)) {
		// Flood: "When … its attached card leaves play, attach it to the feature or being with the highest presence" (not when the table is cleared to travel)
		if (to !== 'collection' && !a.faceDown && a.kind === 'path' && isFlood(a.id)) {
			Object.assign(a, { attachedTo: null, zone: 'along', owner: null, tokens: 0 })
			addJob(g, { title: nameOf(g, a.uid), eff: { text: '', pre: [], steps: [{ k: 'flood' }], auto: true }, src: a.uid, ranger: g.acting ?? g.lead })
		} else removeInst(g, a.uid, a.waiting ? 'collection' : 'discard')
	}
	// Universal Power Cells: "When this card becomes unattached, discard 3 tokens from the attached gear."
	const held = i.attachedTo != null ? g.inst[i.attachedTo] : null
	if (held && /When this card becomes unattached, discard 3 tokens from the attached gear/i.test(flat(i.id))) held.tokens = Math.max(0, held.tokens - 3)
	const freed = to !== 'collection' && card(i.id).name === MULCHER ? mission(g, '01418A') : undefined
	for (const r of g.rangers) if (r.token === uid) r.token = freed?.uid ?? null
	const calmed = to !== 'collection' && i.kind === 'path' && !i.faceDown && mission(g, GHOST + 'B') && typeOf(g, uid) === 'Feature' && traitsOf(g, uid).some((t) => STORM_TRAITS.includes(t))
	delete g.inst[uid]
	// Silence the Storm: "Response: After a snow, funnel, mist, or electricity feature leaves play, add 1 power to Storm Regulator."
	if (calmed) for (const s of inPlay(g)) if (s.id === STORM_REGULATOR && !s.faceDown) addTokens(g, s.uid, 'tokens', 1)
	if (i.kind === 'path') {
		if (to === 'pathTop') g.pathDeck.unshift(i.id)
		else if (to === 'shuffle') g.pathDeck = shuffle([...g.pathDeck, i.id], g.rng)
		else if (to !== 'collection') g.pathDiscard.push(i.id)
	} else if (i.kind === 'ranger' && i.deckOf != null) {
		const r = g.rangers[i.deckOf]
		if (to === 'hand') r.hand.push(i.id)
		else if (to !== 'collection') {
			r.discard.push(i.id)
			// Alloy Recycler: "When one of your equipped gear is discarded, you may attach it to this gear, facedown."
			if (to === 'discard' && i.zone === 'player' && i.attachedTo == null && !g.ended && card(i.id).type === 'Gear')
				for (const x of zoneCards(g, 'player', i.owner)) if (x.id === ALLOY_RECYCLER && !x.faceDown) addJob(g, { title: nameOf(g, x.uid), eff: { text: '', pre: [], steps: [{ k: 'salvage', id: i.id, from: i.deckOf }], auto: true }, src: x.uid, ranger: i.owner ?? i.deckOf })
		}
	}
}

const isFlood = (id: string) => /or its attached card leaves play, attach it to the feature or being with the highest presence/i.test(flat(id))

// ---------------------------------------------------------------- Ranger resources

/** Remi's Treehouse: this Ranger's token is up there. */
const inTree = (g: Game, r: number) => {
	const on = g.rangers[r].token
	return on != null && g.inst[on]?.id === TREEHOUSE && !g.inst[on].faceDown
}
/** `raw`: nothing can lessen it any more (that has been asked and counted already). */
export function sufferFatigue(g: Game, r: number, n: number, why = '', raw = false) {
	if (!raw && n > 0 && inTree(g, r)) {
		n--
		log(g, `${card(TREEHOUSE).name}: ${rangerName(g, r)} suffers 1 less fatigue.`)
	}
	if (n <= 0 || g.ended) return
	if (!raw && offerRelief(g, r, n, why)) return
	if (!raw && offerPrevention(g, { e: 'wouldFatigue', ranger: r, n }, { k: 'hurt', what: 'fatigue', n, why })) return
	const R = g.rangers[r]
	if (R.deck.length < n) {
		R.fatigue.push(...R.deck.splice(0))
		endDay(g, `${R.name} is too fatigued to go on${why ? ` (${why})` : ''}.`)
		return
	}
	R.fatigue.push(...R.deck.splice(0, n))
	g.fatiguedThisTest = (g.fatiguedThisTest ?? 0) + n
	g.testFatigue = { ...g.testFatigue, [r]: (g.testFatigue?.[r] ?? 0) + n }
	log(g, `${R.name} suffers ${n} fatigue${why ? ` from ${why}` : ''}.`)
	// Reclaimer Mucus: "When the attached card fatigues a Ranger, add 1[harm] to it."
	const by = pathSource(g, why)
	if (by != null) for (const a of attachments(g, by)) if (/When the attached card fatigues a Ranger, add 1 ?\[harm\] to it/i.test(flat(a.id))) addTokens(g, by, 'harm', 1)
	fire(g, { e: 'fatigue', ranger: r, n })
}
/** The path card in play that a fatigue's reason names ("Prowling Wolhund ☀", "Strong Current"). */
function pathSource(g: Game, why: string): number | null {
	if (!why) return null
	return inPlay(g).find((i) => i.kind === 'path' && why.startsWith(nameOf(g, i.uid)))?.uid ?? null
}
/** Camoweave / Lynx Fur Cloak (fatigue from a path card) and Thoroughly Prepared: offered before the fatigue is suffered. */
function offerRelief(g: Game, r: number, n: number, why: string): boolean {
	const opts: { label: string; steps: Step[] }[] = []
	if (pathSource(g, why) != null)
		for (const i of zoneCards(g, 'player', r)) {
			const m = flat(i.id).match(/(Exhaust|Use (\d+) \w+): When you would suffer 1 or more fatigue from a path card, reduce/i)
			if (!m || (m[2] ? i.tokens < Number(m[2]) : i.exhausted)) continue
			opts.push({ label: `Use ${nameOf(g, i.uid)}: no fatigue`, steps: [{ k: 'payCard', uid: i.uid, exhaust: !m[2], use: m[2] ? Number(m[2]) : 0 }] })
		}
	// "Lucky" Cloak
	for (const i of zoneCards(g, 'player', r))
		if (!i.exhausted && /Exhaust: When you would suffer 1 or more fatigue, draw a challenge card and resolve the following effect/i.test(flat(i.id))) {
			const hurt = (k: number): Step => ({ k: 'hurt', what: 'fatigue', n: k, why })
			opts.push({
				label: `Use ${nameOf(g, i.uid)}: draw a challenge card (${SYM_LABEL.sun} soothe ${n} instead, ${SYM_LABEL.mountain} no fatigue, ${SYM_LABEL.crest} 1 more fatigue or discard it)`,
				steps: [
					{ k: 'payCard', uid: i.uid, exhaust: true, use: 0 },
					{ k: 'byChallenge', sun: [{ k: 'soothe', amt: { n } }], mountain: [{ k: 'note', text: `${nameOf(g, i.uid)} prevents the fatigue.` }], crest: [{ k: 'either', la: `Suffer ${n + 1} fatigue`, lb: `Suffer ${n} fatigue and discard ${nameOf(g, i.uid)}`, a: [hurt(n + 1)], b: [{ k: 'discard', to: { r: 'card', uid: i.uid } }, hurt(n)] }] },
				],
			})
		}
	// The Deep Woods: "When a being fatigues you, you may add any number of [harm] to this feature to prevent an equal amount of fatigue."
	const by = pathSource(g, why)
	const hide = g.rangers[r].token
	if (by != null && typeOf(g, by) === 'Being' && hide != null && g.inst[hide] && /When a being fatigues you, you may add any number of \[harm\] to this feature to prevent an equal amount/i.test(flat(g.inst[hide].id)))
		for (let k = n; k > 0; k--)
			opts.push({ label: `${nameOf(g, hide)}: add ${k} harm to it to prevent ${k} fatigue`, steps: [{ k: 'addTok', what: 'harm', amt: { n: k }, to: { r: 'named', name: nameOf(g, hide) } }, ...(k < n ? [{ k: 'hurt', what: 'fatigue', n: n - k, why } as Step] : [])] })
	g.rangers.forEach((R, k) => {
		for (const x of momentSources(g, k))
			if (/When a Ranger would suffer 1 or more fatigue, they soothe that amount of fatigue instead/i.test(flat(x.id)))
				opts.push({ label: `${R.name} plays ${card(x.id).name}: soothe ${n} instead (${x.cost} ${x.a})`, steps: [{ k: 'payMoment', id: x.id, ranger: k, via: x.via }, { k: 'soothe', amt: { n } }] })
	})
	if (!opts.length) return false
	opts.push({ label: `Suffer ${n} fatigue`, steps: [{ k: 'hurt', what: 'fatigue', n, why }] })
	addJob(g, { title: `${rangerName(g, r)} would suffer ${n} fatigue${why ? ` (${why})` : ''}`, eff: { text: '', pre: [], steps: [{ k: 'options', opts, each: false }], auto: true }, src: null, ranger: r }, 'front')
	return true
}
export function soothe(g: Game, r: number, n: number) {
	const R = g.rangers[r]
	const k = Math.min(n, R.fatigue.length)
	if (!k) return
	R.hand.push(...R.fatigue.splice(R.fatigue.length - k, k))
	log(g, `${R.name} soothes ${k} fatigue.`)
}
export function injure(g: Game, r: number, n = 1, raw = false, noShard = false) {
	const R = g.rangers[r]
	for (let k = 0; k < n; k++) {
		if (!raw && offerPrevention(g, { e: 'wouldInjury', ranger: r }, { k: 'hurt', what: 'injury', n: 1, why: '' }, noShard)) continue
		R.injuries++
		log(g, `${R.name} suffers an injury (${R.injuries}).`)
		// Letter from Bo: "After you suffer an injury, discard 1 seal from this card."
		const letter = mission(g, '04032B')
		if (letter?.tokens && letter.zone === 'player' && letter.owner === r) addJob(g, { title: nameOf(g, letter.uid), eff: parsedOf('04032', 'B').abilities[0].effect, src: letter.uid, ranger: r })
		// The Stouthearted Guardian: "When you would discard your fatigue stack due to an injury, discard this tale instead."
		const tale = attachments(g, R.roleUid).find((i) => /When you would discard your fatigue stack due to an injury, discard this tale instead/i.test(flat(i.id)))
		if (tale && R.fatigue.length) addJob(g, { title: nameOf(g, tale.uid), eff: { text: '', pre: [], steps: [{ k: 'either', a: [{ k: 'discard', to: { r: 'self' } }], b: [{ k: 'dropFatigue' }], la: `Discard ${nameOf(g, tale.uid)} instead of your fatigue stack`, lb: 'Discard my fatigue stack' }], auto: true }, src: tale.uid, ranger: r }, 'front')
		else R.discard.push(...R.fatigue.splice(0))
		if (R.injuries >= 3 && !g.lingering.includes(r)) {
			g.lingering.push(r)
			g.endAfterTurn = `${R.name} suffered a third injury.`
		}
	}
}
export function heal(g: Game, r: number, n = 1) {
	const R = g.rangers[r]
	const k = Math.min(n, R.injuries)
	if (!k) return
	R.injuries -= k
	log(g, `${R.name} heals ${k} injur${k > 1 ? 'ies' : 'y'}.`)
}
/** `tale`: from the top of the fatigue stack, as many as there are (The Tale of Two Rivers). */
export function drawRanger(g: Game, r: number, n = 1, tale = false): boolean {
	const R = g.rangers[r]
	if (tale) log(g, `${R.name} draws ${Math.min(n, R.fatigue.length)} from their fatigue stack.`)
	for (let k = 0; k < n; k++) {
		const c = tale ? R.fatigue.pop() : R.deck.shift()
		if (!c && tale) return true
		if (!c) {
			endDay(g, `${R.name} can't draw a card and is too tired to continue.`)
			return false
		}
		R.hand.push(c)
		if (/When you draw this card, attach it to your role/i.test(card(c).text || '')) {
			R.hand.pop()
			const uid = addInst(g, c, 'attached', r, 'ranger')
			g.inst[uid].attachedTo = R.roleUid
			g.inst[uid].deckOf = r
			log(g, `${R.name} draws ${card(c).name} and attaches it to their role.`)
		}
	}
	return true
}
function endDay(g: Game, reason: string, camp = false, at?: { id: string; terrain: string }, rest = false) {
	if (g.ended) return
	const behind = g.jobs.flatMap((j) => j.eff.steps.flatMap((s) => (s.k === 'queueBack' && j.eff.steps.indexOf(s) >= j.i ? s.queue : [])))
	let entries = [...[...g.queue, ...behind].filter((q) => q.kind === 'guide').map(({ entry, why, pack }) => ({ entry, why, pack })), ...(g.unread ?? [])]
	// what an entry does without asking anything still happens
	const carryOut = (e: (typeof entries)[number]) => {
		const does = promptDoes({ kind: 'guide', ...e }, g.story)
		if (!does || !asksNothing(does, guideTest(g), g.story)) return e
		const job: Job = { title: `Guide entry ${e.entry}`, eff: { text: '', pre: [], steps: does.map((d) => ({ k: 'guideDo' as const, d })), auto: true }, src: null, ranger: g.lead, effort: 0, target: null, that: null, stage: 'steps', i: 0, picks: {} }
		for (; job.i < job.eff.steps.length; job.i++) {
			const s = job.eff.steps[job.i]
			if (s.k === 'guide') job.eff.steps.splice(job.i + 1, 0, ...(promptDoes({ kind: 'guide', entry: s.entry, why: '', pack: s.pack }, g.story) ?? []).map((d) => ({ k: 'guideDo' as const, d })))
			if (s.k !== 'guideDo') continue
			// the table is about to be cleared: tomorrow starts over there
			if (s.d.do === 'travel') at = { id: s.d.to, terrain: s.d.terrain }
			else guideStep(g, s.d, job, '')
		}
		return { ...e, why: `${e.why} (the game has done what it says)` }
	}
	entries = entries.map(carryOut)
	delete g.unread
	// Cardiac Therapy, Clear!: "End of the Day: [guide] 1.125a"
	const lost = mission(g, THERAPY) ?? mission(g, SHOCK)
	if (lost) {
		entries.push({ entry: '1.125a', why: `${nameOf(g, lost.uid)}: the day ends and you haven't completed it (the game writes it on the tracker)`, pack: 'LoA' })
		heartGone(g, 'KILLED THE HEART')
	}
	for (const m of missionsUp(g)) {
		// (Buzzkill: not when the bees are gone already, their entry still unread)
		const e = m.id === '04030' && m.told ? undefined : END_OF_DAY[m.id + m.side]
		if (e && !rest) entries.push(carryOut({ entry: e, why: `${nameOf(g, m.uid)}: the day ends and you haven't completed it`, pack: card(m.id).pack }))
		// Spire Under Attack!: "End of the Day: Check off one bubble next to this mission."
		if (m.id === '01427' && m.side === 'A') bubble(g, m)
	}
	wakeUp(g)
	g.ended = { reason, camp, ...(at ? { at } : {}), ...(entries.length ? { entries } : {}) }
	g.phase = 'over'
	g.jobs = []
	g.queue = [{ kind: 'dayOver', reason }]
	log(g, `The day ends: ${reason}`)
}

// ---------------------------------------------------------------- path cards

/** A deck beside the path deck by name ("Spire", "Otherworld", "detritus"); null = use the path deck. */
function sideDeck(g: Game, name: string): string[] | null {
	const k = Object.keys(g.decks ?? {}).find((x) => x.toLowerCase() === name.toLowerCase())
	return k ? g.decks![k] : null
}
/** The path deck has a card to draw; when it's empty, the discard is shuffled into a new one. */
function pathReady(g: Game): boolean {
	if (g.pathDeck.length) return true
	if (!g.pathDiscard.length) {
		log(g, 'The path deck and discard are empty.')
		return false
	}
	g.pathDeck = shuffle(g.pathDiscard.splice(0), g.rng)
	log(g, 'The path discard is shuffled into a new path deck.')
	return true
}
/** A Circuitous Route, for a path card Ranger r would draw: true = played (the top card is discarded instead), null = waiting for the answer. */
function detour(g: Game, job: Job, key: string, r: number): boolean | null {
	if (!g.pathDeck.length && !g.pathDiscard.length) return false
	for (const { id, via } of momentSources(g, r).filter((x, n, all) => x.id === ROUTE && all.findIndex((y) => y.id === ROUTE && y.via === x.via) === n)) {
		const yes = askOnce(g, job, `${key}r${via ?? ''}`, card(id).name, `Play ${card(id).name}${viaText(g, via)}: discard the top path card and suffer its presence in fatigue`, 'Not now')
		if (yes === null) return null
		if (!yes || !payFor(g, r, id, via) || !pathReady(g)) continue
		const top = g.pathDeck.shift()!
		g.pathDiscard.push(top)
		log(g, `${card(top).name} is discarded from the top of the path deck.`)
		const p = card(top).presence
		sufferFatigue(g, r, typeof p === 'number' ? p : 0, card(id).name)
		return true
	}
	return false
}
/** `sure`: A Circuitous Route has been offered already (or can't be). */
function drawPathCard(g: Game, r: number, why = 'draws', down = false, sure = false) {
	if (!sure && (g.pathDeck.length || g.pathDiscard.length) && momentSources(g, r).some((x) => x.id === ROUTE)) {
		addJob(g, { title: card(ROUTE).name, eff: { text: '', pre: [], steps: [{ k: 'detour', why, down }], auto: true }, src: null, ranger: r }, 'front')
		return
	}
	// "When you would draw 1 path card, if your [ranger] is on this location/feature and there are cards remaining in the Spire deck, (you may) draw 1 card from the Spire deck instead."
	const tok = g.rangers[r].token
	for (const u of [g.location, ...(tok != null ? [tok] : [])]) {
		const m = g.inst[u] ? flat(g.inst[u].id).match(/When you would draw (?:1|a) path card, if your \[ranger\] is on this \w+ and there are cards remaining in the ([\w' -]+?) deck, (?:you may )?draw (?:1|a) card from the [\w' -]+? deck instead/i) : null
		const d = m && (tok === u) ? sideDeck(g, m[1]) : null
		if (d?.length) {
			putPathInPlay(g, d.shift()!, r, `draws from the ${m![1]} deck:`)
			return
		}
	}
	if (!pathReady(g)) return
	const id = g.pathDeck.shift()!
	// The Whispering Fields: "When you would draw a path card, instead attach it facedown to this feature."
	const fields = inPlay(g).find((i) => /When you would draw a path card, instead attach it facedown to this feature/i.test(flat(i.id)))
	if (fields) {
		const u = addInst(g, id, 'attached', fields.owner, 'path')
		Object.assign(g.inst[u], { attachedTo: fields.uid, faceDown: true, tokens: 0 })
		log(g, `${rangerName(g, r)} would draw a path card: it goes facedown under ${nameOf(g, fields.uid)}.`)
		return
	}
	if (down && !isPathMoment(id)) {
		// "It comes into play facedown along the way.": nobody sees what it is, so nothing printed on it happens
		const u = addInst(g, id, 'along', null, 'path')
		Object.assign(g.inst[u], { faceDown: true, unseen: true, tokens: 0 })
		log(g, `${rangerName(g, r)} ${why} a path card facedown (along the way).`)
		missionsOnEnter(g, u, r)
		fire(g, { e: 'enters', ranger: r, uid: u, words: [] })
		return
	}
	putPathInPlay(g, id, r, why)
}
/**
 * Turns a facedown card faceup where it is. Designer ruling: that isn't entering play (no ambush, no "enters play"), it stays in its area
 * and keeps its tokens; one nobody has seen yet gets its starting tokens and its guide entry is read.
 */
function unveil(g: Game, uid: number, job: Pick<Job, 'ranger' | 'target' | 'effort'>) {
	const i = g.inst[uid]
	if (!i?.faceDown) return
	i.faceDown = false
	const c = card(i.id)
	log(g, `The facedown card is turned faceup: ${nameOf(g, uid)}.`)
	if (i.unseen) {
		delete i.unseen
		i.tokens += startTokens(g, i.id, i.side)
		const e = P(g, uid).guide
		if (e) readEntry(g, i.id, e, `${c.name} was turned faceup`)
	}
	// Challenge effects come after the test's own effect: this card is active by then, in its usual place in the order
	const end = g.jobs.findIndex((j) => j.sys === 'finishTest')
	const order = activeCards(g, job.ranger, job.target)
	if (end < 0 || !order.includes(uid)) return
	// … unless its place in the order has already gone by
	const was = g.chal?.order ?? []
	if (g.chal?.at != null && was.includes(uid) && was.indexOf(uid) < was.indexOf(g.chal.at)) return
	for (const sym of g.chal?.icons ?? []) {
		const eff = P(g, uid).challenge[sym]
		if (!eff) continue
		const after = g.jobs.findIndex((j) => j.chal && j.src != null && order.indexOf(j.src) > order.indexOf(uid))
		const j: NewJob = { title: `${nameOf(g, uid)} ${SYM_LABEL[sym]}`, eff, src: uid, ranger: job.ranger, effort: job.effort, target: job.target, chal: true, cid: g.next++ }
		addJob(g, j)
		g.jobs.splice(after >= 0 ? after : g.jobs.findIndex((x) => x.sys === 'finishTest'), 0, g.jobs.pop()!)
	}
}
/** Desert of Endless Night: "If a facedown card is illuminated, flip it faceup." Checked with the clears. */
function lightUp(g: Game) {
	for (const i of Object.values(g.inst)) {
		if (veiled(g, i.uid) !== 'desert' || !illuminated(g, i.uid)) continue
		const test = g.jobs.find((j) => j.sys === 'finishTest')
		log(g, 'Light reaches a facedown card.')
		unveil(g, i.uid, { ranger: test?.ranger ?? g.acting ?? g.lead, target: test?.target ?? null, effort: g.lastTest?.effort ?? 0 })
	}
}
/** Sends the player to a card's own guide entry, or the one a mission has them read instead. */
function readEntry(g: Game, id: string, entry: string, why: string, by?: number) {
	const e = entryFor(missionsUp(g), g.inst[g.location]?.id, id, entry)
	g.queue.push({ kind: 'guide', entry: e.entry, why: e.by ? `${why} (${e.by} replaces its usual entry)` : why, pack: e.pack, of: id, ...(by != null ? { by } : {}) })
}
const missionsUp = (g: Game) => g.missions.map((u) => g.inst[u]).filter((i) => !!i)
/** A mission in play by card id and side up ('01418A'). */
const mission = (g: Game, key: string) => missionsUp(g).find((m) => m.id + m.side === key)
const MULCHER = 'Caustic Mulcher'
const NAL = '01344'
/** What a mission is about; the ones with a single possible subject may come without it (older saves). */
const subjectOf = (m: Inst) => m.subject ?? (SUBJECTS[m.id]?.length === 1 ? SUBJECTS[m.id][0] : undefined)
/** Rescue, Return to Base Camp: the person you're bringing home. */
const isRescue = (m: Inst) => m.side === 'B' && (m.id === '01429' || m.id === '03361')
const rescued = (g: Game, uid: number) => missionsUp(g).some((m) => isRescue(m) && subjectOf(m) === g.inst[uid].id)
/** Confront: the predator it's about, if in play (saves from before missions had subjects: whichever of them is). */
const quarry = (g: Game, m: Inst) => inPlay(g).find((i) => (m.subject ? i.id === m.subject : SUBJECTS['01428'].includes(i.id)))
const daysSince = (g: Game, m: Inst) => Math.max(0, g.day - (m.since ?? g.day))
/** Checks off a bubble next to a mission on the campaign tracker. */
function bubble(g: Game, m: Inst, name?: string): boolean {
	if ((m.boxes ?? 0) >= 3 || (name && m.checked?.includes(name))) return false
	if (name) m.checked = [...(m.checked ?? []), name]
	m.boxes = (m.boxes ?? 0) + 1
	log(g, `${nameOf(g, m.uid)}: bubble ${m.boxes} is checked off on the campaign tracker.`)
	return true
}
export function putPathInPlay(g: Game, id: string, r: number, why = 'draws', area?: 'reach' | 'along', ambush?: 'none' | 'injury', quiet = false, byHand = false): number {
	const c = card(id)
	// Tracking Destruction: "Before Deadfall would enter play, discard her. Then, …"
	const trail = id === DEADFALL && !byHand ? mission(g, '04035A') : undefined
	if (trail) {
		g.pathDiscard.push(id)
		log(g, `${rangerName(g, r)} ${why.replace(/:$/, '')} ${c.name}: she is discarded, but she leaves a trail.`)
		addJob(g, { title: nameOf(g, trail.uid), eff: parsedOf('04035').abilities[0].effect, src: trail.uid, ranger: r })
		return -1
	}
	// Rulebook, Path Moments: they don't enter play; the Ranger who drew it resolves its text, then discards it.
	if (isPathMoment(id)) {
		const uid = addInst(g, id, 'surroundings', null, 'path')
		log(g, `${rangerName(g, r)} ${why.replace(/:$/, '')} a path moment: ${c.name}.`)
		g.moment = uid
		const p = P(g, uid)
		if (p.moment) addJob(g, { title: c.name, eff: p.moment, src: uid, ranger: r })
		addJob(g, SYS('momentDone', r, { target: uid }))
		return uid
	}
	// Arbor Mists: "Each Deep Fog enters play along the way instead of within reach."
	const mists = id === DEEP_FOG && g.inst[g.location] && /Each Deep Fog enters play along the way/i.test(textOf(g, g.location))
	const zone = mists ? 'along' : (area ?? c.area ?? 'along')
	const uid = addInst(g, id, zone === 'reach' ? 'reach' : 'along', zone === 'reach' ? r : null, 'path')
	log(g, `${rangerName(g, r)} ${why} ${c.name} (${zone === 'reach' ? 'within reach' : 'along the way'}).`)
	if (/This \w+ enters play exhausted/i.test(c.text ?? '')) g.inst[uid].exhausted = true
	const p = parsedOf(id)
	const own = p.guide ?? festive(g, id)
	if (own && !quiet) readEntry(g, id, own, `${c.name} entered play`, r)
	missionsOnEnter(g, uid, r)
	if (zone === 'reach' && p.keywords.includes('Ambush') && has(g, uid, 'Ambush') && ambush !== 'none' && !(c.name === 'Pouncing Atrox' && spiritPays(g, '03046', 2, 'the Atrox enters play without ambush'))) {
		if (ambush === 'injury') injure(g, r, 1)
		else sufferFatigue(g, r, presence(g, uid, r), `${c.name} (ambush)`)
	}
	if (p.enters) addJob(g, { title: `${c.name} enters play`, eff: p.enters, src: uid, ranger: r }, 'end')
	fire(g, { e: 'enters', ranger: r, uid, words: [] })
	return uid
}

// ---------------------------------------------------------------- interacting

/** Cards between Ranger r and the card they interact with (rulebook: Fatigue from Interacting). */
export function between(g: Game, r: number, target: number | null): number[] {
	if (target == null || !g.inst[target]) return []
	const t = g.inst[target]
	const tz = t.attachedTo != null ? (g.inst[t.attachedTo] ?? t) : t
	const mine = zoneCards(g, 'reach', r).map((i) => i.uid)
	const roleAttached = attachments(g, g.rangers[r].roleUid).map((i) => i.uid)
	let out: number[] = []
	if (tz.zone === 'reach' && tz.owner === r) out = []
	else if (tz.zone === 'reach') out = mine
	else if (tz.zone === 'along') out = mine
	else if (tz.zone === 'surroundings') out = [...mine, ...zoneCards(g, 'along').map((i) => i.uid)]
	if (tz.zone !== 'player') out = [...out, ...roleAttached.filter((u) => u !== target)]
	// The Chimney: "When you interact with this location, dodge all illuminated cards."
	if (t.kind === 'location' && /dodge all illuminated cards/i.test(textOf(g, target))) out = out.filter((u) => !illuminated(g, u))
	return out.filter((u) => u !== target && u !== tz.uid && !g.inst[u].exhausted && !hidden(g, g.inst[u]) && !(g.dodge ?? []).includes(u))
}
export function blockedBy(g: Game, r: number, target: number | null): number | null {
	// Spiderpad Gloves: "During your turn, you may treat obstacles as if they did not have the obstacle keyword."
	if (zoneCards(g, 'player', r).some((i) => /During your turn, you may treat obstacles as if they did not have the obstacle keyword/i.test(flat(i.id)))) return null
	// Spiderline Stanchion, with your token on it
	const on = g.rangers[r].token
	if (on != null && g.inst[on] && /if your \[ranger\] is on this feature, you may treat obstacles as if they did not have the obstacle keyword/i.test(flat(g.inst[on].id))) return null
	for (const u of between(g, r, target)) if (has(g, u, 'Obstacle')) return u
	return null
}
/** Carried by the Wind on that card: its Ranger Traverses it dodging every obstacle. */
const wind = (g: Game, r: number, target: number | null, name: string) => (target == null || name !== 'Traverse' ? undefined : attachments(g, target).find((a) => a.deckOf === r && /When you Traverse the attached card, dodge all obstacles/i.test(flat(a.id))))
/** Echoes of the Estians on that card: a test that interacts with it needs no energy. */
const echoes = (g: Game, target: number | null) => (target == null ? undefined : attachments(g, target).find((a) => !a.exhausted && /When a Ranger performs a test that interacts with the attached card, commit \d+ effort\. This test can be performed without/i.test(flat(a.id))))
/** Can a test that interacts with this card be performed with no energy left? */
export const freeTest = (g: Game, target: number | null) => !!echoes(g, target)
function interactFatigue(g: Game, r: number, target: number | null): number {
	let total = 0
	for (const u of between(g, r, target)) {
		if (has(g, u, 'Friendly')) continue
		const n = presence(g, u, r)
		if (n > 0) {
			sufferFatigue(g, r, n, nameOf(g, u))
			total += n
		}
	}
	return total
}

/** Active cards for challenge effects, in resolution order. */
export function activeCards(g: Game, r: number, target: number | null): number[] {
	const list: Inst[] = []
	list.push(...g.weather.map((u) => g.inst[u]).filter(Boolean))
	if (g.inst[g.location]) list.push(g.inst[g.location])
	list.push(...g.missions.map((u) => g.inst[u]).filter(Boolean))
	list.push(...zoneCards(g, 'along'))
	list.push(...zoneCards(g, 'reach', r))
	const t = target != null ? g.inst[target] : null
	if (t && t.zone === 'reach' && t.owner != null && t.owner !== r) list.push(...zoneCards(g, 'reach', t.owner))
	list.push(...attachments(g, g.rangers[r].roleUid))
	list.push(...zoneCards(g, 'player', r))
	const withAtt: Inst[] = []
	for (const i of list) {
		withAtt.push(i)
		for (const a of attachments(g, i.uid)) if (!a.faceDown && a.kind !== 'ranger' && !withAtt.includes(a)) withAtt.push(a)
	}
	return [...new Set(withAtt.filter((i) => !hidden(g, i) && (!i.exhausted || i.kind === 'weather' || i.kind === 'mission' || i.kind === 'location')).map((i) => i.uid))]
}

// ---------------------------------------------------------------- matching cards

function wordMatch(g: Game, uid: number, w: string): boolean {
	const i = g.inst[uid]
	const c = card(i.id)
	const tr = traitsOf(g, uid)
	const ty = typeOf(g, uid).toLowerCase()
	const nm = nameOf(g, uid).toLowerCase()
	if (w === 'card') return true
	if (w === 'path card') return c.back === 'path'
	// (a Hydraworm Spawn isn't a Hydraworm)
	if (nm.includes(w) && !(w === 'hydraworm' && nm !== w)) return true
	const parts = w
		.split(' ')
		.map((x) => x.replace(/s$/, ''))
		.filter((x) => x !== 'card')
	return parts.every((p) => tr.some((t) => t === p || t.replace(/s$/, '') === p) || ty === p || (p === 'path' && c.back === 'path'))
}
export function matches(g: Game, uid: number, f: Filter, job: Pick<Job, 'src' | 'ranger' | 'target' | 'that'> | null, scope?: number[]): boolean {
	const i = g.inst[uid]
	if (!i || hidden(g, i)) return false
	if (i.kind === 'role' || i.kind === 'weather' || i.kind === 'mission') return false
	// (most locations have the trail trait: "a trail" can be the location; so can "an ascent")
	if (i.kind === 'location' && !(f.words ?? []).some((w) => /location|^trails?$|^ascents?$/.test(w))) return false
	if (f.notSelf && job && uid === job.src) return false
	if (f.notNamed && nameOf(g, uid) === f.notNamed) return false
	if (f.notThat && job?.that?.includes(uid)) return false
	if (f.words?.length && !f.words.some((w) => wordMatch(g, uid, w))) return false
	if (f.exhausted && !i.exhausted) return false
	if ((f.ready || f.active) && i.exhausted) return false
	if (f.active && scope && !scope.includes(uid)) return false
	if (f.zone === 'reach' && i.zone !== 'reach') return false
	if (f.zone === 'along' && i.zone !== 'along') return false
	if (f.harm && i.harm < f.harm) return false
	if (f.path && i.kind !== 'path') return false
	if (f.attachedToSelf && (job?.src == null || i.attachedTo !== job.src)) return false
	if (f.hasTok != null && i.tokens < f.hasTok) return false
	if (f.sameArea && (job?.src == null || !g.inst[job.src] || areaOf(g, uid) !== areaOf(g, job.src))) return false
	if (f.minPresence != null && presence(g, uid) < f.minPresence) return false
	if (f.maxPresence != null && presence(g, uid) > f.maxPresence) return false
	if (f.myReach && (i.zone !== 'reach' || i.owner !== job?.ranger)) return false
	if (f.kw && !has(g, uid, f.kw)) return false
	if (f.equipped && i.zone !== 'player') return false
	if (f.area && areaOf(g, uid) !== f.area) return false
	if (f.not && traitsOf(g, uid).includes(f.not)) return false
	if (f.nearThat && (job?.that?.[0] == null || !g.inst[job.that[0]] || areaOf(g, uid) !== areaOf(g, job.that[0]))) return false
	if (f.otherArea && ((i.zone !== 'reach' && i.zone !== 'along') || job?.src == null || areaOf(g, uid) === areaOf(g, job.src))) return false
	if (f.hasTokens && !(i.side === 'B' ? card(i.id).B?.tokens : card(i.id).tokens)) return false
	if (f.discardable && cannotLose(g, i)) return false
	if (f.hasProg && !i.progress) return false
	if (f.helped && !missionsUp(g).some((m) => HANDS.includes(m.id) && m.attachedTo === uid)) return false
	if (f.bonded && !attachments(g, uid).some((a) => a.id === BOND && !a.faceDown)) return false
	if (f.trait && !traitsOf(g, uid).includes(f.trait)) return false
	if (f.tale && typeOf(g, uid) !== 'Attachment' && !attachments(g, uid).some((a) => !a.faceDown && traitsOf(g, a.uid).includes('tale'))) return false
	if (f.notFriendly && has(g, uid, 'Friendly')) return false
	if (f.harmRoom) {
		const t = threshold(g, uid, 'harm')
		if (typeof t !== 'number' || i.harm >= t) return false
	}
	if (f.presenceWithinTokens && presence(g, uid) > (job?.src != null ? (g.inst[job.src]?.tokens ?? 0) : 0)) return false
	if (f.presenceWithinProgress && presence(g, uid) > (job?.src != null ? (g.inst[job.src]?.progress ?? 0) : 0)) return false
	if (f.presenceWithinEffort && presence(g, uid) > ((job as Job | null)?.effort ?? 0)) return false
	if (f.mine && (i.zone !== 'player' || i.owner !== job?.ranger)) return false
	// path moments don't enter play (unless one stays in the surroundings or attached)
	if (i.kind === 'path' && !i.kept && i.attachedTo == null && isPathMoment(i.id)) return false
	return true
}
/** Rebreather: "This gear cannot be discarded or returned to your hand by path card effects." */
const cannotLose = (g: Game, i: Inst) => /cannot be discarded or returned to your hand by path card effects/i.test(textOf(g, i.uid))
function candidates(g: Game, f: Filter, job: Job): number[] {
	const scope = f.active ? activeCards(g, job.ranger, job.target) : undefined
	return onTable(g)
		.map((i) => i.uid)
		.filter((u) => matches(g, u, f, job, scope))
}

// ---------------------------------------------------------------- running effects

export type NewJob = Pick<Job, 'title' | 'eff' | 'src' | 'ranger'> & Partial<Pick<Job, 'played' | 'effort' | 'target' | 'that' | 'sys' | 'challenge' | 'chal' | 'cid'>>
export function addJob(g: Game, j: NewJob, where: 'front' | 'end' = 'end') {
	const job: Job = { effort: 0, target: null, that: null, stage: 'cond', i: 0, picks: {}, ...j }
	if (where === 'front') g.jobs.unshift(job)
	else g.jobs.push(job)
}
const SYS = (sys: Job['sys'], ranger: number, extra: Partial<Job> = {}): NewJob => ({ title: sys!, eff: { text: '', pre: [], steps: [], auto: true }, src: null, ranger, sys, ...extra })

function amount(g: Game, a: Amount, job: Job, to?: number): number {
	if ('tale' in a) {
		const k = to ?? job.ranger
		return a.n + (attachments(g, g.rangers[k].roleUid).some((i) => /\bTale\b/.test(card(i.id).traits ?? '')) ? a.tale : 0)
	}
	if ('n' in a) return a.n
	if ('upTo' in a) return a.upTo
	if ('energyOf' in a) return g.rangers[job.ranger].energy[a.energyOf]
	if ('cleared' in a) return g.cleared ?? 0
	if ('progressOn' in a) return job.that?.[0] != null ? (g.inst[job.that[0]]?.progress ?? 0) : 0
	if ('harmOver' in a) {
		const u = job.that?.[0]
		const t = u != null && g.inst[u] ? threshold(g, u, 'harm') : null
		return typeof t === 'number' ? Math.max(0, g.inst[u!].harm - t) : 0
	}
	if ('effort' in a) return Math.max(a.min ?? 0, Math.floor(Math.max(0, job.effort) / (a.per ?? 1)) * (a.mult ?? 1))
	if ('presence' in a) {
		const u = a.presence === 'self' ? job.src : job.that?.[0]
		return Math.max(a.min ?? 0, u != null ? presence(g, u) : 0)
	}
	if ('aspect' in a) return g.rangers[job.ranger].aspects[a.aspect]
	if ('tokens' in a) return job.src != null ? (g.inst[job.src]?.tokens ?? 0) : 0
	if ('all' in a) return to != null && g.inst[to] ? 999 : 0
	if ('same' in a) return job.lastAmt ?? 0
	if ('myFatigue' in a) return g.rangers[job.ranger].fatigue.length
	if ('progressSelf' in a) return Math.min(a.progressSelf, job.src != null ? (g.inst[job.src]?.progress ?? 0) : 0)
	if ('less' in a) return Math.max(0, a.less - (job.lastAmt ?? 0))
	if ('count' in a) return candidates(g, a.count, job).length * a.mult
	if ('sumPresence' in a) return candidates(g, a.sumPresence, job).reduce((n, u) => n + presence(g, u), 0)
	if ('spirits' in a) return inPlay(g).filter((i) => isSpirit(g, i.uid) && (a.spirits === 'along' ? i.zone === 'along' : i.zone === 'reach' && i.owner === (to ?? job.ranger))).length + a.plus
	return 0
}

function choose(g: Game, job: Job, key: string, options: number[], n: number, text: string): number[] | null {
	if (job.picks[key]) return job.picks[key]
	g.queue.unshift({ kind: 'choose', title: job.title, text, options, min: Math.min(n, options.length), max: Math.min(n, options.length), key, ranger: job.ranger })
	return null
}
/** Cards a reference points at. Returns null when the player must choose (prompt queued). */
function refs(g: Game, ref: Ref, job: Job, key: string, title: string): number[] | null {
	switch (ref.r) {
		case 'self':
			return job.src != null && g.inst[job.src] ? [job.src] : []
		case 'that':
			return (job.that ?? (job.target != null ? [job.target] : [])).filter((u) => g.inst[u])
		case 'location':
			return [g.location]
		case 'weather':
			return g.weather.slice()
		case 'role':
			return [g.rangers[job.ranger].roleUid]
		case 'target':
			return job.target != null && g.inst[job.target] ? [job.target] : []
		case 'each':
			return candidates(g, ref.f, job)
		case 'named': {
			const nm = ref.name.toLowerCase()
			if (job.src != null && g.inst[job.src] && nameOf(g, job.src).toLowerCase().includes(nm)) return [job.src]
			return inPlay(g)
				.filter((i) => nameOf(g, i.uid).toLowerCase().includes(nm))
				.map((i) => i.uid)
				.slice(0, 1)
		}
		case 'lastProgress':
			return g.progressTo != null && g.inst[g.progressTo] ? [g.progressTo] : []
		case 'leastTok': {
			const c = candidates(g, ref.f, job)
			const least = Math.min(...c.map((u) => g.inst[u].tokens))
			const tied = c.filter((u) => g.inst[u].tokens === least)
			return tied.length <= 1 ? tied : choose(g, job, key, tied, 1, `${title} (tied for the least power)`)
		}
		case 'card':
			return g.inst[ref.uid] ? [ref.uid] : []
		case 'mostProgress': {
			const c = candidates(g, ref.f, job)
			const most = Math.max(...c.map((u) => g.inst[u].progress))
			const tied = c.filter((u) => g.inst[u].progress === most)
			const got = tied.length <= 1 ? tied : choose(g, job, key, tied, 1, `${title} (tied for the most progress)`)
			if (got) job.that = got
			return got
		}
		case 'host': {
			const h = job.src != null ? g.inst[job.src]?.attachedTo : null
			return h != null && g.inst[h] ? [h] : []
		}
		case 'otherRanger': {
			const others = g.rangers.map((R, k) => (k !== job.ranger ? R.roleUid : -1)).filter((u) => u >= 0)
			if (others.length <= 1) return others
			return choose(g, job, key, others, 1, `${title}: which Ranger?`)
		}
		case 'highest':
		case 'lowest': {
			const c = candidates(g, ref.f, job)
			if (!c.length) return []
			const ps = c.map((u) => presence(g, u))
			const best = ref.r === 'highest' ? Math.max(...ps) : Math.min(...ps)
			const tied = c.filter((u) => presence(g, u) === best)
			if (tied.length === 1) return tied
			return choose(g, job, key, tied, 1, `${title} (tied for ${ref.r} presence)`)
		}
		case 'choose': {
			const c = candidates(g, ref.f, job)
			const got = c.length <= 1 ? c : choose(g, job, key, c, ref.n ?? 1, title)
			if (got) job.that = got
			return got
		}
	}
}

function evalCond(g: Game, c: Cond, job: Job): boolean | null {
	switch (c.c) {
		case 'exists': {
			const found = candidates(g, c.f, job)
			if (c.negate) return found.length === 0
			const ok = found.length >= (c.atLeast ?? 1)
			if (ok && c.bind) {
				if (found.length === 1 || c.atLeast) job.that = found
				else {
					const p = choose(g, job, 'cond', found, 1, `${job.title}: which ${c.f.words?.join(' or ') ?? c.f.trait ?? 'card'}?`)
					if (!p) return null
					job.that = p
				}
			}
			return ok
		}
		case 'selfZone': {
			const i = job.src != null ? g.inst[job.src] : null
			const z = i ? (i.attachedTo != null ? g.inst[i.attachedTo]?.zone : i.zone) : null
			const ok = (z === c.zone) !== !!c.negate
			// "If this being is along the way, move it …": "it" is this card, not the one being tested (Circling Irix)
			if (ok && i && job.that == null) job.that = [i.uid]
			return ok
		}
		case 'selfTok': {
			const i = job.src != null ? g.inst[job.src] : null
			const v = i ? i[c.what] : 0
			if (c.odd) return v % 2 === 1
			return (c.min == null || v >= c.min * (c.per ? nRangers(g) : 1)) && (c.max == null || v <= c.max)
		}
		case 'youFatigue':
			return g.rangers[job.ranger].fatigue.length >= c.min
		case 'injured':
			return g.rangers.some((r) => r.injuries > 0)
		case 'tokenOnSelf': {
			const on = c.you ? job.src != null && g.rangers[job.ranger].token === job.src : g.rangers.some((r) => r.token === job.src)
			return c.negate ? !on : on
		}
		case 'allOn':
			return g.rangers.every((R) => R.token != null && matches(g, R.token, c.f, job))
		case 'youOn': {
			const on = g.rangers[job.ranger].token
			return on != null && !!g.inst[on] && !g.inst[on].faceDown && matches(g, on, c.f, job) && (!c.deck || !!sideDeck(g, c.deck)?.length)
		}
		case 'happened':
			return happened(g, c.text)
		case 'selfAttached': {
			const on = job.src != null && g.inst[job.src]?.attachedTo != null
			return c.negate ? !on : on
		}
		case 'and':
			for (const x of c.all) {
				const v = evalCond(g, x, job)
				if (v !== true) return v
			}
			return true
		case 'or':
			for (const x of c.any) {
				const v = evalCond(g, x, job)
				if (v === null) return null
				if (v) return true
			}
			return false
		case 'ask': {
			if (job.asked != null) return job.asked
			g.queue.unshift({ kind: 'ask', title: job.title, text: c.text, ranger: job.ranger })
			return null
		}
		case 'locTok': {
			const v = g.inst[g.location]?.tokens ?? 0
			return (c.min == null || v >= c.min) && (c.max == null || v <= c.max)
		}
		case 'addedProgress':
			return g.progressTo != null
		case 'addedTo':
			return g.progressTo != null && matches(g, g.progressTo, c.f, job)
		case 'roleReady':
			return !g.inst[g.rangers[job.ranger].roleUid].exhausted
		case 'fatiguedTest':
			return (g.fatiguedThisTest ?? 0) > 0
		case 'location':
			return nameOf(g, g.location).toLowerCase() === c.name.toLowerCase()
		case 'targetIs':
			return job.target != null && matches(g, job.target, c.f, job)
		case 'tokenOn': {
			const t = g.rangers[job.ranger].token
			return t != null && matches(g, t, c.f, job)
		}
		case 'thatZone': {
			const u = job.that?.[0] ?? job.target
			return u != null && g.inst[u]?.zone === c.zone
		}
		case 'turns':
			return (g.phase === 'turns') !== !!c.negate
		case 'spiritspeaking':
			return !!g.rangers[job.ranger].spiritspeak !== !!c.negate
		case 'weather': {
			const w = g.weather.map((u) => g.inst[u]).find(Boolean)
			if (!w) return !!c.negate
			let ok = true
			if (c.trait) ok = traitsOf(g, w.uid).some((t) => t.toLowerCase().replace(/s$/, '') === c.trait!.replace(/s$/, ''))
			if (c.names) ok = c.names.some((n) => nameOf(g, w.uid).toLowerCase().replace(/s$/, '') === n.toLowerCase().replace(/s$/, ''))
			return c.negate ? !ok : ok
		}
		case 'failedTest':
			return g.lastTest?.success === false
		case 'effortAtLeast':
			return c.below ? job.effort < c.n : job.effort >= c.n
		case 'lastAmt':
			return (c.max == null || (job.lastAmt ?? 0) <= c.max) && (c.min == null || (job.lastAmt ?? 0) >= c.min)
		case 'lit': {
			const u = c.who === 'self' ? job.src : c.who === 'that' ? (job.that?.[0] ?? job.target) : c.who === 'location' ? g.location : null
			const ok = c.who === 'reach' ? areaLit(g, `reach:${job.ranger}`) : c.who === 'along' ? areaLit(g, 'along') : u != null && illuminated(g, u)
			// "If this predator is illuminated … discard 1[progress] from it" (Snapping Maw)
			if (c.who === 'self' && u != null && !job.that) job.that = [u]
			return c.negate ? !ok : ok
		}
		case 'powered':
			return job.src != null && (g.inst[job.src]?.tokens ?? 0) >= (c.n === 'rangers' ? nRangers(g) : c.n)
		case 'from':
			return (!!g.from && card(g.from).name.toLowerCase() === c.name.toLowerCase()) !== !!c.negate
		case 'thatIs': {
			const u = job.that?.[0]
			if (u == null) return false
			// (a location chosen as a trail can be a mountain too)
			if (g.inst[u]?.kind === 'location' && c.f.words && Object.keys(c.f).length === 1) return c.f.words.some((w) => wordMatch(g, u, w))
			return matches(g, u, c.f, job)
		}
		case 'selfHas':
			return job.src != null && attachments(g, job.src).some((a) => matches(g, a.uid, c.f, job))
		case 'attachedTo': {
			const h = job.src != null ? g.inst[job.src]?.attachedTo : null
			return h != null && !!g.inst[h] && nameOf(g, h).toLowerCase().startsWith(c.name.toLowerCase())
		}
		case 'energy':
			return g.rangers[job.ranger].energy[c.aspect] > 0
		case 'energyLess':
			return job.src != null && g.rangers[job.ranger].energy[c.aspect] < presence(g, job.src)
		case 'crowded':
			return job.src != null && g.rangers.filter((R) => R.token === job.src).length > (g.inst[job.src]?.tokens ?? 0)
		case 'facedown':
			return job.src != null && attachments(g, job.src).filter((a) => a.faceDown).length >= c.min
		case 'presenceAspect':
			return job.src != null && presence(g, job.src) >= g.rangers[job.ranger].aspects[c.aspect]
		case 'thatClears': {
			const u = job.that?.[0]
			return u != null && !!g.inst[u] && g.inst[u].kind !== 'location' && clearsBy(g, g.inst[u]) === 'progress'
		}
		case 'hostIs': {
			const h = job.src != null ? g.inst[job.src]?.attachedTo : null
			return h != null && !!g.inst[h] && matches(g, h, c.f, job)
		}
		case 'testCleared':
			return !!g.testCleared?.includes(c.type)
		case 'overHost': {
			const i = job.src != null ? g.inst[job.src] : null
			return !!i && i.attachedTo != null && !!g.inst[i.attachedTo] && i.tokens > presence(g, i.attachedTo)
		}
		case 'terrain':
			return (g.terrain === c.name) !== !!c.negate
		case 'pathDiscard':
			return (c.min == null || g.pathDiscard.length >= c.min) && (c.max == null || g.pathDiscard.length <= c.max)
		case 'not': {
			const v = evalCond(g, c.x, job)
			return v === null ? null : !v
		}
	}
}

function whoseReach(g: Game, job: Job): number[] {
	const i = job.src != null ? g.inst[job.src] : null
	if (i?.zone === 'reach' && i.owner != null) return [i.owner]
	return [job.ranger]
}
/** Match a card that isn't in play (for searches). */
function fakeMatch(id: string, f: Filter): boolean {
	const c = card(id)
	if (f.printed != null && c.presence !== f.printed) return false
	if (!f.words?.length) return true
	const tr = (c.traits ?? '').toLowerCase().split('/').map((t) => t.trim())
	const nm = c.name.toLowerCase()
	return f.words.some((w) => w === 'card' || (nm.includes(w) && !(w === 'hydraworm' && nm !== w)) || w.split(' ').every((p) => tr.some((t) => t.replace(/s$/, '') === p) || c.type.toLowerCase() === p))
}

/** Runs one step. 'wait' = a prompt was queued; 'stop' = the rest must not happen. */
function runStep(g: Game, s: Step & { when?: Cond }, job: Job, key: string): 'ok' | 'wait' | 'stop' | 'pause' {
	if (s.when) {
		const v = evalCond(g, s.when, job)
		if (v === null) return 'wait'
		if (!v) return 'ok'
	}
	const r = job.ranger
	const title = job.title
	const each = (ref: Ref, f: (u: number) => void, what: string): 'ok' | 'wait' | 'stop' => {
		const us = refs(g, ref, job, key, `${title}: choose ${what}`)
		if (us === null) return 'wait'
		if (!us.length) return ref.r === 'self' || ref.r === 'that' ? 'stop' : 'ok'
		for (const u of us) if (g.inst[u]) f(u)
		return 'ok'
	}
	switch (s.k) {
		case 'addTok':
			return each(
				s.to,
				(u) => {
					const n = amount(g, s.amt, job, u)
					job.lastAmt = n
					addTokens(g, u, s.what, s.what === 'progress' && byRanger(g, job) ? hammock(g, r, u, n) : n)
				},
				s.what === 'tokens' ? 'a card' : `a card to add ${s.what} to`,
			)
		case 'remTok':
			return each(
				s.to,
				(u) => {
					const i = g.inst[u]
					const want = amount(g, s.amt, job, u)
					if (i[s.what] < want && 'n' in s.amt) job.failed = true
					const n = Math.min(i[s.what], want)
					i[s.what] -= n
					job.lastAmt = n
					if (n && s.what === 'tokens' && !i.tokens) emptied(g, u)
					if (n) log(g, `${n} ${s.what === 'tokens' ? (card(i.id).tokens?.name ?? 'token').toLowerCase() : s.what} removed from ${nameOf(g, u)}.`)
				},
				'a card',
			)
		case 'exhaust':
		case 'ready':
			return each(
				s.to,
				(u) => {
					if (s.k === 'exhaust' && g.inst[u].exhausted && job.stage === 'pre') job.failed = true
					g.inst[u].exhausted = s.k === 'exhaust'
					log(g, `${nameOf(g, u)} is ${s.k === 'exhaust' ? 'exhausted' : 'readied'}.`)
					if (s.k === 'ready') endSpiritspeak(g, u)
				},
				`a card to ${s.k}`,
			)
		case 'discard':
			job.lastAmt = 0
			return each(
				s.to.r === 'choose' && job.src != null && g.inst[job.src]?.kind === 'path' ? { ...s.to, f: { ...s.to.f, discardable: true } } : s.to,
				(u) => {
					if (rooted(g, u)) return
					job.lastAmt = g.inst[u].tokens
					discardCard(g, u)
				},
				'a card to discard',
			)
		case 'flip':
			return each(s.to, (u) => flip(g, u), 'a card to flip')
		case 'shuffleIn':
			return each(
				s.to,
				(u) => {
					if (g.inst[u].kind !== 'path' || rooted(g, u)) return
					log(g, `${nameOf(g, u)} is shuffled into the path deck.`)
					removeInst(g, u, 'shuffle')
				},
				'a card',
			)
		case 'topOfPath':
		case 'bottomOfPath':
			return each(
				s.to,
				(u) => {
					if (g.inst[u].kind !== 'path') return
					log(g, `${nameOf(g, u)} goes ${s.k === 'topOfPath' ? 'on top' : 'to the bottom'} of the path deck.`)
					removeInst(g, u, 'pathTop')
					if (s.k === 'bottomOfPath') g.pathDeck.push(g.pathDeck.shift()!)
				},
				'a card',
			)
		case 'faceDown':
			return each(s.to, (u) => (g.inst[u].faceDown = true), 'a card')
		case 'move':
			return each(
				s.to,
				(u) => {
					const i = g.inst[u]
					let area = s.area
					if (area === 'sameAsThat') {
						const t = job.that?.[0] != null ? g.inst[job.that[0]] : null
						if (t && !staysPut(g, u, t.zone, t.owner) && !(!rangersOwn(g, job) && shepherd(g, u, { k: 'moveNow', zone: t.zone as 'reach', owner: t.owner ?? r, nextTo: t.uid }))) {
							i.zone = t.zone
							i.owner = t.owner
							i.attachedTo = null
							log(g, `${nameOf(g, u)} moves next to ${nameOf(g, t.uid)}.`)
						}
						return
					}
					if (s.ranger === 'other') {
						const others = g.rangers.map((_, k) => k).filter((k) => k !== (i.owner ?? r))
						if (!others.length) return
						const pick = job.picks[key + 'r']?.[0]
						const R = pick != null ? g.rangers.findIndex((x) => x.roleUid === pick) : others[0]
						moveCard(g, u, 'reach', R >= 0 ? R : others[0], false, false, rangersOwn(g, job))
						return
					}
					if (!area || area === 'other') area = i.zone === 'reach' ? 'along' : 'reach'
					moveCard(g, u, area, i.zone === 'reach' && area === 'reach' ? (i.owner ?? r) : r, s.noAmbush, false, rangersOwn(g, job))
				},
				'a card to move',
			)
		case 'fatigue':
		case 'injury':
		case 'soothe':
		case 'heal':
		case 'drawRanger': {
			let who: number[] = s.who === 'each' ? g.rangers.map((_, k) => k) : s.who === 'that' ? whoseReach(g, job) : [r]
			if (s.who === 'onSelf') who = g.rangers.map((R, k) => (R.token != null && R.token === job.src ? k : -1)).filter((k) => k >= 0)
			if (s.who === 'choose' && g.rangers.length > 1) {
				const p = choose(g, job, key, g.rangers.map((R) => R.roleUid), 1, `${title}: which Ranger?`)
				if (!p) return 'wait'
				who = [g.rangers.findIndex((R) => R.roleUid === p[0])]
			}
			// (every answer first: the step starts over after each question)
			if (s.k === 'drawRanger') for (const k of who) if (twoRivers(g, job, k) === null) return 'wait'
			for (const k of who) {
				const n = amount(g, s.amt, 'energyOf' in s.amt ? { ...job, ranger: k } : job, 'spirits' in s.amt || 'tale' in s.amt ? k : undefined)
				if (s.k === 'fatigue') sufferFatigue(g, k, n, job.title)
				else if (s.k === 'injury') injure(g, k, n)
				else if (s.k === 'soothe') soothe(g, k, n)
				else if (s.k === 'heal') heal(g, k, n)
				else drawRanger(g, k, n, !!twoRivers(g, job, k))
			}
			return 'ok'
		}
		case 'drawPath':
			for (let k = 0; k < amount(g, s.amt, job); k++) drawPathCard(g, r, 'draws', s.faceDown)
			return 'ok'
		case 'scoutPath': {
			const n = scouted(g, job, key, amount(g, s.amt, job))
			if (n === null) return 'wait'
			if (n > 0 && g.pathDeck.length) {
				g.queue.unshift({ kind: 'scout', ranger: r, deck: 'path', cards: g.pathDeck.slice(0, n) })
				return 'pause'
			}
			return 'ok'
		}
		case 'detour': {
			const yes = detour(g, job, key, r)
			if (yes === null) return 'wait'
			if (!yes) inline(g, () => drawPathCard(g, r, s.why, s.down, true))
			return 'ok'
		}
		case 'riversEnd': {
			for (const x of job.rivers ?? []) {
				const { discard, hand, name } = g.rangers[x.by]
				const at = discard.lastIndexOf(RIVERS)
				if (g.rangers[x.r].fatigue.length < 5 || typeof x.via === 'number' || at < 0) continue
				hand.push(...discard.splice(at, 1))
				log(g, `${card(RIVERS).name} comes back to ${name}'s hand.`)
			}
			delete job.rivers
			return 'ok'
		}
		case 'teach': {
			const able = g.rangers.map((_, k) => k).filter((k) => lessons(g, k, job.ranger).length)
			if (!able.length) return 'ok'
			const p = able.length > 1 ? choose(g, job, key, able.map((k) => g.rangers[k].roleUid), 1, `${title}: which Ranger?`) : [g.rangers[able[0]].roleUid]
			if (!p) return 'wait'
			const k = g.rangers.findIndex((R) => R.roleUid === p[0])
			const R = g.rangers[k]
			const found = lessons(g, k, job.ranger)
			const names = [...new Set(found.flatMap((x) => traitList(x.id)))].sort()
			const count = (t: string) => found.filter((x) => traitList(x.id).includes(t)).length
			const t = names.length > 1 ? askCard(g, job, key + 't', k, `${R.name}, name a trait: the next moment with it, in your deck and then your discard, goes to your hand.`, names.map((t) => found.map((x) => x.id).sort().find((id) => traitList(id).includes(t))!), false, names.map((t) => `${t} (${count(t)} moment${count(t) > 1 ? 's' : ''})`)) : 0
			if (t === null) return 'wait'
			const next = found.find((x) => traitList(x.id).includes(names[t]))!
			R[next.from].splice(next.at, 1)
			R.hand.push(next.id)
			R.deck = shuffle(R.deck, g.rng)
			log(g, `${R.name} names ${names[t]}: ${card(next.id).name} goes from their ${next.from} to their hand.`)
			return 'ok'
		}
		case 'scoutRanger': {
			const tale = twoRivers(g, job, r)
			if (tale === null) return 'wait'
			const n = scouted(g, job, key, amount(g, s.amt, job))
			if (n === null) return 'wait'
			if (tale) {
				const cards = n > 0 ? g.rangers[r].fatigue.slice(-n).reverse() : []
				if (!cards.length) return 'ok'
				g.queue.unshift({ kind: 'scout', ranger: r, deck: 'fatigue', cards })
				return 'pause'
			}
			if (n > 0 && g.rangers[r].deck.length) {
				g.queue.unshift({ kind: 'scout', ranger: r, deck: 'ranger', cards: g.rangers[r].deck.slice(0, n) })
				return 'pause'
			}
			return 'ok'
		}
		case 'scoutChallenge': {
			const n = scouted(g, job, key, amount(g, s.amt, job))
			if (n === null) return 'wait'
			if (!g.challenge.length) reshuffleChallenge(g)
			const top = g.challenge.slice(0, n).map((c) => CHALLENGE[c].symbol)
			log(g, `${rangerName(g, r)} looks at the top challenge card${n > 1 ? 's' : ''}: ${top.join(', ')}.`)
			return 'ok'
		}
		case 'fatiguesYou':
			return each(
				s.from,
				(u) => {
					job.lastAmt = g.inst[u].exhausted ? 0 : presence(g, u, r)
					sufferFatigue(g, r, job.lastAmt, nameOf(g, u))
				},
				'a card',
			)
		case 'rangerToken': {
			const at = g.rangers[r].token
			if (s.to.r === 'roleToken') {
				// Accommodation: "When a [ranger] is removed from a Caustic Mulcher, place it on this card."
				const nal = at != null && g.inst[at] && nameOf(g, at) === MULCHER ? mission(g, '01418A') : undefined
				if (nal) {
					g.rangers[r].token = nal.uid
					log(g, `${rangerName(g, r)}'s Ranger token goes to ${nameOf(g, nal.uid)}.`)
					return 'ok'
				}
				g.rangers[r].token = null
				log(g, `${rangerName(g, r)}'s Ranger token returns to their role.`)
				return 'ok'
			}
			return each(
				s.to,
				(u) => {
					for (const k of s.each ? g.rangers.map((_, k) => k) : [r]) {
						const on = g.rangers[k].token
						if (nameOf(g, u) === MULCHER && on != null && on === mission(g, '01418A')?.uid) {
							log(g, `${rangerName(g, k)}'s Ranger token stays on ${nameOf(g, on)}.`)
							continue
						}
						g.rangers[k].token = u
						log(g, `${rangerName(g, k)} moves their Ranger token to ${nameOf(g, u)}.`)
					}
				},
				'a card for your Ranger token',
			)
		}
		case 'guide':
			g.queue.unshift({ kind: 'guide', entry: s.entry, why: s.why ? s.why : job.src != null && g.inst[job.src] ? nameOf(g, job.src) : job.title, pack: s.pack ?? (job.src != null && g.inst[job.src] ? card(g.inst[job.src].id).pack : undefined), ...(job.src != null && g.inst[job.src] ? { of: g.inst[job.src].id } : {}) })
			return 'pause'
		case 'searchPath': {
			const pools: string[][] = [g.pathDeck, ...(s.alsoDiscard ? [g.pathDiscard] : [])]
			for (const pool of pools) {
				const k = pool.findIndex((id) => fakeMatch(id, s.f))
				if (k < 0) continue
				const [id] = pool.splice(k, 1)
				g.pathDeck = shuffle(g.pathDeck, g.rng)
				if (s.then === 'discard') {
					g.pathDiscard.push(id)
					log(g, `${card(id).name} is found in the path deck and discarded.`)
				} else job.that = [putPathInPlay(g, id, r, 'finds')].filter((u) => g.inst[u])
				return 'ok'
			}
			job.that = []
			log(g, `No ${s.f.words?.join(' or ') ?? 'card'} to find.`)
			return 'ok'
		}
		case 'searchSet': {
			const set = s.set.replace(/^the /i, '')
			const pool = s.random ? shuffle(setAll(g, set), g.rng) : setAll(g, set)
			// copies of each card already in use (path deck, discard, in play)
			const used = new Map<string, number>()
			for (const x of [...g.pathDeck, ...g.pathDiscard, ...Object.values(g.inst).map((i) => i.id), ...heldAside(g)]) used.set(x, (used.get(x) ?? 0) + 1)
			const inUse = { has: (x: string) => (used.get(x) ?? 0) >= pool.filter((y) => y === x).length, add: (x: string) => used.set(x, (used.get(x) ?? 0) + 1) }
			for (let k = 0; k < (s.perToken ? (job.src != null ? (g.inst[job.src]?.tokens ?? 0) : 0) : (s.n ?? 1)); k++) {
				let id = pool.find((x) => fakeMatch(x, s.f) && !inUse.has(x))
				// Rulebook, Search: a set in use is searched through the path deck and discard
				if (!id) {
					for (const pile of [g.pathDeck, g.pathDiscard]) {
						const j = pile.findIndex((x) => fakeMatch(x, s.f) && pool.includes(x))
						if (j < 0) continue
						id = pile.splice(j, 1)[0]
						used.set(id, (used.get(id) ?? 1) - 1)
						if (pile === g.pathDeck) g.pathDeck = shuffle(g.pathDeck, g.rng)
						break
					}
				}
				if (!id) {
					log(g, `No ${s.f.words?.join(' or ')} in the ${s.set} set.`)
					break
				}
				inUse.add(id)
				if (s.then === 'shuffle') {
					g.pathDeck = shuffle([...g.pathDeck, id], g.rng)
					log(g, `${card(id).name} is shuffled into the path deck.`)
				} else {
					const u = putPathInPlay(g, id, r, 'finds')
					job.that = g.inst[u] ? [u] : []
				}
			}
			return 'ok'
		}
		case 'attach': {
			const what = refs(g, s.what, job, key + 'w', `${title}: choose a card to attach`)
			if (what === null) return 'wait'
			const to = refs(g, s.to, job, key + 't', `${title}: attach to which card?`)
			if (to === null) return 'wait'
			if (!what.length || !to.length) return 'ok'
			for (const u of what) {
				const i = g.inst[u]
				i.attachedTo = to[0]
				i.zone = 'attached'
				if (s.faceDown) {
					for (const a of attachments(g, u)) removeInst(g, a.uid, 'discard')
					for (const R of g.rangers) if (R.token === u) R.token = null
					i.faceDown = true
					i.progress = 0
					i.harm = 0
				}
				log(g, `${nameOf(g, u)} is attached ${s.faceDown ? 'facedown ' : ''}to ${nameOf(g, to[0])}.`)
			}
			return 'ok'
		}
		case 'exhaustRole': {
			const who = s.who === 'each' ? g.rangers.map((_, k) => k) : [r]
			for (const k of who) {
				if (g.inst[g.rangers[k].roleUid].exhausted) continue
				g.inst[g.rangers[k].roleUid].exhausted = true
				log(g, `${rangerName(g, k)}'s role is exhausted.`)
				fire(g, { e: 'exhaustRole', ranger: k })
			}
			return 'ok'
		}
		case 'exhaustGear': {
			const gear = zoneCards(g, 'player', r).filter((i) => i.kind === 'ranger' && !i.exhausted)
			if (gear.length <= s.n) {
				for (const i of gear) i.exhausted = true
				if (gear.length) log(g, `${gear.map((i) => nameOf(g, i.uid)).join(', ')} exhausted.`)
				return 'ok'
			}
			const p = choose(g, job, key, gear.map((i) => i.uid), s.n, `${title}: exhaust ${s.n} of your gear`)
			if (!p) return 'wait'
			for (const u of p) g.inst[u].exhausted = true
			return 'ok'
		}
		case 'discardGear': {
			const gear = zoneCards(g, 'player', r).filter((i) => i.kind === 'ranger' && !cannotLose(g, i))
			if (!gear.length) return 'ok'
			const p = gear.length === 1 ? [gear[0].uid] : choose(g, job, key, gear.map((i) => i.uid), 1, `${title}: discard one of your gear`)
			if (!p) return 'wait'
			discardCard(g, p[0])
			return 'ok'
		}
		case 'discardEnergy': {
			const R = g.rangers[r]
			const a = s.aspect ?? (ASPECTS.slice().sort((x, y) => R.energy[y] - R.energy[x])[0] as Aspect)
			const n = Math.min(R.energy[a], s.n)
			R.energy[a] -= n
			if (n) log(g, `${R.name} discards ${n} ${a} energy.`)
			else if (s.aspect) job.failed = true
			return 'ok'
		}
		case 'flipIf': {
			const i = job.src != null ? g.inst[job.src] : null
			if (i && (s.min == null || i.tokens >= s.min) && (s.max == null || i.tokens <= s.max)) flip(g, i.uid)
			return 'ok'
		}
		case 'endDay':
			endDay(g, s.reason, !!s.camp, s.camp, s.rest)
			return 'stop'
		case 'byChallenge': {
			if (!job.picks[key]) {
				const c = drawChallenge(g)
				const sym = CHALLENGE[c].symbol
				log(g, `Challenge card drawn: ${SYM_LABEL[sym]} ${sym}.`)
				job.picks[key] = [c]
				const steps = s[sym]
				// run the branch as its own effect right after this one
				g.jobs.splice(1, 0, { ...job, title: `${job.title} (${sym})`, eff: { text: '', pre: [], steps, auto: true }, stage: 'pre', i: 0, picks: {} })
			}
			return 'ok'
		}
		case 'eachRanger': {
			const order = g.rangers.map((_, k) => (r + k) % nRangers(g))
			g.jobs.splice(1, 0, ...order.map((k) => ({ ...job, ranger: k, eff: { text: '', pre: [], steps: s.steps, auto: true }, stage: 'pre' as const, i: 0, picks: {} })))
			return 'ok'
		}
		case 'setWeather': {
			const w = Object.values(CARDS).find((c) => c.type === 'Weather' && (c.name.toLowerCase() === s.name.toLowerCase() || c.B?.name.toLowerCase() === s.name.toLowerCase()))
			if (!w) {
				log(g, `No weather card called ${s.name}.`)
				return 'ok'
			}
			for (const u of g.weather) delete g.inst[u]
			const side = w.name.toLowerCase() === s.name.toLowerCase() ? 'A' : 'B'
			const u = addInst(g, w.id, 'surroundings', null, 'weather', side)
			if (s.tokens != null) g.inst[u].tokens = s.tokens
			g.weather = [u]
			log(g, `The weather becomes ${nameOf(g, u)}.`)
			return 'ok'
		}
		case 'weatherChallenges': {
			const w = g.weather.find((u) => g.inst[u])
			if (w == null) return 'ok'
			const p = P(g, w)
			const add: Job[] = []
			for (const sym of ['sun', 'mountain', 'crest'] as Sym[]) if (p.challenge[sym]) add.push({ ...job, title: `${nameOf(g, w)} ${SYM_LABEL[sym]}`, src: w, eff: p.challenge[sym]!, stage: 'cond', i: 0, picks: {}, cid: g.next++ })
			g.jobs.splice(1, 0, ...add)
			return 'ok'
		}
		case 'clearTokens':
			for (const R of g.rangers) if (!s.f || (R.token != null && matches(g, R.token, s.f, job))) R.token = null
			log(g, s.f ? `Ranger tokens leave each ${s.f.words?.join(' or ')}.` : 'All Ranger tokens are removed from the cards in play.')
			return 'ok'
		case 'setToTop': {
			const cards = shuffle(setAll(g, s.set).filter((id) => !g.pathDeck.includes(id) && !g.pathDiscard.includes(id) && !Object.values(g.inst).some((i) => i.id === id)), g.rng).slice(0, s.n)
			g.pathDeck.unshift(...cards)
			log(g, `${cards.length} random card${cards.length === 1 ? '' : 's'} from the ${s.set} set go on top of the path deck.`)
			return 'ok'
		}
		case 'discardToTop': {
			const n = g.pathDiscard.length
			g.pathDeck.unshift(...shuffle(g.pathDiscard.splice(0), g.rng))
			log(g, `The path discard (${n}) is shuffled and placed on top of the path deck.`)
			return 'ok'
		}
		case 'momentIntoTop': {
			const u = job.src
			if (u == null || !g.inst[u]) return 'ok'
			const id = g.inst[u].id
			delete g.inst[u]
			g.pathDeck.splice(pick(Math.min(s.n, g.pathDeck.length) + 1, g.rng), 0, id)
			log(g, `${card(id).name} is shuffled into the top ${s.n} cards of the path deck.`)
			return 'ok'
		}
		case 'reshufflePath': {
			const n = g.pathDiscard.length
			g.pathDeck = shuffle([...g.pathDeck, ...g.pathDiscard.splice(0)], g.rng)
			job.lastAmt = n
			log(g, `The path discard (${n} card${n === 1 ? '' : 's'}) is shuffled into the path deck.`)
			return 'ok'
		}
		case 'options': {
			if (s.each && nRangers(g) > 1) {
				const order = g.rangers.map((_, k) => (r + k) % nRangers(g))
				g.jobs.splice(1, 0, ...order.map((k) => ({ ...job, ranger: k, title: `${job.title}: ${rangerName(g, k)}`, eff: { text: '', pre: [], steps: [{ ...s, each: false }], auto: true }, stage: 'pre' as const, i: 0, picks: {} })))
				return 'ok'
			}
			if (!job.picks[key]) {
				job.option = undefined
				const who = s.each === false || nRangers(g) === 1 ? `${rangerName(g, r)} chooses:` : 'Rangers choose:'
				g.queue.unshift({ kind: 'ask', title: job.title, text: who, ranger: r, yes: s.opts[0]?.label, no: s.opts[1]?.label, options: s.opts.map((o) => o.label) })
				job.picks[key] = [-1]
				return 'wait'
			}
			const pick = job.option ?? (job.asked === false ? 1 : 0)
			job.option = undefined
			job.asked = undefined
			const o = s.opts[pick] ?? s.opts[0]
			log(g, `${job.title}: ${o.label}`)
			g.jobs.splice(1, 0, { ...job, eff: { text: '', pre: [], steps: o.steps, auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'momentTest': {
			const src = job.src
			const td = src != null && g.inst[src] ? P(g, src).momentTests?.[s.i] : undefined
			if (!td) return 'ok'
			const diff = td.inclement != null && inclement(g) ? td.inclement : td.diff === 'X' ? 1 : td.diff
			const who = s.group ? (g.rangers[r].energy[td.aspect] > 0 ? r : g.rangers.findIndex((R) => R.energy[td.aspect] > 0)) : g.rangers[r].energy[td.aspect] > 0 ? r : -1
			if (who < 0) {
				log(g, `${s.group ? 'No Ranger has' : `${rangerName(g, r)} has no`} ${td.aspect} energy for ${td.name}: the test fails.`)
				if (td.fail) g.jobs.splice(1, 0, { ...job, eff: td.fail, stage: 'cond', i: 0, picks: {} })
				return 'ok'
			}
			g.fatiguedThisTest = 0
			g.testFatigue = {}
			g.testCleared = []
			g.lastTest = null
			g.progressTo = null
			log(g, `${nameOf(g, src!)}: ${s.group ? 'group test' : 'test'} ${td.name} (${td.aspect} + ${td.approach}), difficulty ${diff}.`)
			g.queue.unshift({ kind: 'test', ranger: who, src, test: s.i, target: null, aspect: td.aspect, approach: td.approach, name: td.name, diff: diff + mist(g), fatigued: 0, mt: s.i, group: s.group })
			return 'pause'
		}
		case 'challengeAgain': {
			const c = drawChallenge(g)
			const sym = CHALLENGE[c].symbol
			log(g, `Challenge card drawn: ${SYM_LABEL[sym]} ${sym}.`)
			const again: Job = { ...job, title: job.title, eff: { text: '', pre: [], steps: [{ k: 'either', a: [s], b: [], la: 'Draw another challenge card', lb: 'Stop' }], auto: true }, stage: 'pre', i: 0, picks: {} }
			g.jobs.splice(1, 0, { ...job, title: `${job.title} (${sym})`, eff: { text: '', pre: [], steps: s[sym], auto: true }, stage: 'pre', i: 0, picks: {} }, again)
			return 'ok'
		}
		case 'keepMoment': {
			const u = job.src
			if (u != null && g.inst[u]) {
				g.inst[u].kept = true
				g.inst[u].zone = 'surroundings'
				log(g, `${nameOf(g, u)} stays in the surroundings.`)
			}
			return 'ok'
		}
		case 'either': {
			const ans = job.picks[key]
			if (!ans) {
				job.asked = undefined
				const on = s.onThat && job.that?.length ? g.inst[job.that[0]] : undefined
				const shown = on && !on.faceDown ? on.id : null
				g.queue.unshift({ kind: 'ask', title: job.title, text: s.text ?? (shown ? `${nameOf(g, on!.uid)}: choose one.` : 'Choose one:'), ranger: r, yes: s.la, no: s.lb, ...(shown ? { cards: [shown, shown] } : {}) })
				job.picks[key] = [-1]
				return 'wait'
			}
			const steps = job.asked === false ? s.b : s.a
			job.asked = undefined
			g.jobs.splice(1, 0, { ...job, title: job.title, eff: { text: '', pre: [], steps, auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'litTest':
			g.allLit = true
			log(g, 'Every area is illuminated for the rest of this test.')
			return 'ok'
		case 'light':
			return each(
				s.to,
				(u) => {
					g.lit = [...(g.lit ?? []), u]
					log(g, `${nameOf(g, u)} gives light until the end of the turn.`)
				},
				'a card',
			)
		case 'leave': {
			if (!job.picks[key]) {
				job.option = undefined
				job.asked = undefined
				const options = [...s.to.flatMap((d) => [`Travel to ${card(d.id).name}`, `Travel to ${card(d.id).name} and make camp`]), 'Stay here for now']
				g.queue.unshift({ kind: 'ask', title: job.title, text: 'You can travel right away, even past ready obstacles:', ranger: r, options, cards: [...s.to.flatMap((d) => [d.id, d.id]), g.inst[g.location].id] })
				job.picks[key] = [-1]
				return 'wait'
			}
			const pick = job.option ?? (job.asked === false ? 2 * s.to.length : 0)
			job.option = undefined
			job.asked = undefined
			const d = s.to[Math.floor(pick / 2)]
			if (!d) return 'ok'
			// the rest of the test isn't resolved
			g.jobs = []
			endOfTest(g)
			g.acting = null
			goTo(g, d.id, d.path, pick % 2 === 1)
			return 'ok'
		}
		case 'openPassage': {
			g.open = [...new Set([...(g.open ?? []), s.passage])]
			const i = job.src != null ? g.inst[job.src] : null
			if (i) Object.assign(i, { progress: 0, harm: 0, attachedTo: g.location, zone: 'attached', owner: null, faceDown: true })
			log(g, `The ${PASSAGES[s.passage].name.toLowerCase()} is open: you can take its path when you travel.`)
			return 'ok'
		}
		case 'restOfSet': {
			const out = new Set([...g.pathDeck, ...g.pathDiscard, ...Object.values(g.inst).map((i) => i.id)])
			const id = shuffle(setAll(g, s.set).filter((x) => !out.has(x)), g.rng)[0]
			if (id) {
				g.pathDeck = shuffle([...g.pathDeck, id], g.rng)
				log(g, `A random card from the ${s.set} set is shuffled into the path deck.`)
			}
			return 'ok'
		}
		case 'discardToDeck': {
			const got = shuffle(g.pathDiscard, g.rng).slice(0, s.n)
			for (const id of got) g.pathDiscard.splice(g.pathDiscard.indexOf(id), 1)
			g.pathDeck = shuffle([...g.pathDeck, ...got], g.rng)
			if (got.length) log(g, `${got.length} card${got.length > 1 ? 's' : ''} from the path discard ${got.length > 1 ? 'are' : 'is'} shuffled into the path deck.`)
			return 'ok'
		}
		case 'gearToHand':
			for (const i of zoneCards(g, 'player', r)) {
				if (i.kind !== 'ranger' || typeOf(g, i.uid) !== 'Gear' || cannotLose(g, i)) continue
				log(g, `${nameOf(g, i.uid)} returns to ${rangerName(g, r)}'s hand.`)
				removeInst(g, i.uid, 'hand')
			}
			return 'ok'
		case 'resolveChallenge': {
			const u = job.that?.[0]
			const e = u != null && g.inst[u] ? P(g, u).challenge[s.sym] : undefined
			if (e) g.jobs.splice(1, 0, { ...job, title: `${nameOf(g, u!)} ${SYM_LABEL[s.sym]}`, src: u!, eff: e, stage: 'cond', i: 0, picks: {}, that: null, chal: true })
			return 'ok'
		}
		case 'energy': {
			const R = g.rangers[r]
			if (s.byEffort) {
				const n = Math.max(0, job.effort)
				job.lastAmt = n
				R.energy[s.aspect!] += n
				log(g, `${R.name} gains ${n} ${s.aspect}.`)
				return 'ok'
			}
			let a = s.chosen && job.src != null ? (g.inst[job.src]?.aspect ?? s.aspect) : s.aspect
			if (!a) {
				const opts = ASPECTS.filter((x) => s.gain || R.energy[x] > 0)
				if (!opts.length) {
					job.failed = true
					return 'stop'
				}
				const pick = job.picks[key]
				if (!pick) {
					g.queue.unshift({ kind: 'aspect', title: job.title, text: s.gain ? `Gain ${s.n} energy of which type?` : `Spend ${s.n} energy of which type?`, ranger: r, options: opts, key })
					return 'wait'
				}
				a = ASPECTS[pick[0]]
			}
			if (s.gain) {
				R.energy[a] += s.n
				log(g, `${R.name} gains ${s.n} ${a}.`)
			} else {
				if (R.energy[a] < s.n) {
					job.failed = true
					return 'stop'
				}
				R.energy[a] -= s.n
				log(g, `${R.name} spends ${s.n} ${a}.`)
			}
			return 'ok'
		}
		case 'fromDiscard': {
			const R = g.rangers[r]
			const k = R.discard.lastIndexOf(s.id)
			if (k >= 0) {
				R.discard.splice(k, 1)
				R.hand.push(s.id)
				log(g, `${card(s.id).name} returns to ${R.name}'s hand.`)
			}
			return 'ok'
		}
		case 'moveTok': {
			const from = refs(g, s.from, job, key + 'f', `${title}: move ${s.what} from which card?`)
			if (from === null) return 'wait'
			const to = refs(g, s.to, job, key + 't', `${title}: move it to which card?`)
			if (to === null) return 'wait'
			if (!from.length || !to.length || (s.what === 'progress' && merry(g, to[0]))) return 'ok'
			const n = Math.min(g.inst[from[0]][s.what], s.amt ? amount(g, s.amt, job) : (s.n ?? 999))
			g.inst[from[0]][s.what] -= n
			g.inst[to[0]][s.what] += n
			log(g, `${n} ${s.what} moved from ${nameOf(g, from[0])} to ${nameOf(g, to[0])}.`)
			return 'ok'
		}
		case 'extraPath':
			g.extraPath = (g.extraPath ?? 0) + s.n
			return 'ok'
		case 'endRound':
			for (const R of g.rangers) R.rested = true
			return 'ok'
		case 'spiritspeak': {
			const R = g.rangers[r]
			const role = g.inst[R.roleUid]
			if (!role.exhausted) {
				role.exhausted = true
				fire(g, { e: 'exhaustRole', ranger: r })
			}
			if (!R.spiritspeak) log(g, `${R.name} is spiritspeaking: the Spirit Speaker tests replace the common tests until their role readies.`)
			R.spiritspeak = true
			return 'ok'
		}
		case 'spiritTest':
			g.rangers[r].spiritOnce = true
			log(g, `${rangerName(g, r)} may perform one Spirit Speaker test.`)
			return 'ok'
		case 'searchDeck': {
			const R = g.rangers[r]
			const found = [...new Set(R.deck.filter((id) => fakeMatch(id, s.f)))]
			if (found.length > 1 && !job.picks[key]) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: `Search your deck: choose a ${s.f.words?.join(' or ') ?? 'card'}.`, ranger: r, key, from: 'list', cards: found, options: found.map((_, x) => x), optional: false })
				return 'wait'
			}
			const k = R.deck.indexOf(found[job.picks[key]?.[0] ?? 0])
			if (k < 0) {
				log(g, `${R.name} finds no ${s.f.words?.join(' or ') ?? 'card'} in their deck.`)
				job.failed = true
				return 'ok'
			}
			const [id] = R.deck.splice(k, 1)
			R.hand.push(id)
			R.deck = shuffle(R.deck, g.rng)
			log(g, `${R.name} searches their deck for ${card(id).name} and adds it to their hand.`)
			return 'ok'
		}
		case 'payCard': {
			const i = g.inst[s.uid]
			if (!i || (s.exhaust && i.exhausted) || i.tokens < s.use) return 'stop'
			if (s.exhaust) i.exhausted = true
			if (s.use) {
				i.tokens -= s.use
				usedToken(g, s.uid, r)
			}
			log(g, `${rangerName(g, r)} uses ${nameOf(g, s.uid)}.`)
			return 'ok'
		}
		case 'payMoment': {
			return payFor(g, s.ranger ?? r, s.id, s.via) ? 'ok' : 'stop'
		}
		case 'hurt':
			if (s.what === 'fatigue') sufferFatigue(g, r, s.n, s.why, true)
			else injure(g, r, s.n, !s.noShard, s.noShard)
			return 'ok'
		case 'note':
			log(g, s.text)
			return 'ok'
		case 'record': {
			g.records = g.records ?? []
			const rec = g.records.find((x) => x.ranger === r && x.what === s.what)
			if (rec) rec.n += s.n
			else g.records.push({ ranger: r, what: s.what, n: s.n })
			log(g, `${rangerName(g, r)} records ${s.n} ${s.what}${s.n > 1 ? 's' : ''}.`)
			return 'ok'
		}
		case 'discardTo': {
			const R = g.rangers[r]
			const opts = R.discard.map((id, k) => (fakeMatch(id, s.f) ? k : -1)).filter((k) => k >= 0)
			if (!opts.length) {
				log(g, `${R.name} has no ${s.f.words?.join(' or ') ?? 'card'} in their discard.`)
				return 'ok'
			}
			let k = opts[opts.length - 1]
			if (s.pick && opts.length > 1) {
				const p = job.picks[key]
				if (!p) {
					g.queue.unshift({ kind: 'pickHand', title: job.title, text: `Choose a ${s.f.words?.join(' or ') ?? 'card'} in your discard.`, ranger: r, key, from: 'discard', options: opts, optional: false })
					return 'wait'
				}
				k = p[0]
			}
			const [id] = R.discard.splice(k, 1)
			const toHand = s.to === 'hand' || (/total effort was 3 or more, add it to your hand/i.test(job.eff.text) && job.effort >= 3)
			if (toHand) R.hand.push(id)
			else R.fatigue.push(id)
			log(g, `${card(id).name} goes from ${R.name}'s discard ${toHand ? 'to their hand' : 'on top of their fatigue stack'}.`)
			return 'ok'
		}
		case 'handToFatigue': {
			const R = g.rangers[r]
			const opts = R.hand.map((_, k) => k).filter((k) => !s.f || fakeMatch(R.hand[k], s.f))
			if (!opts.length) {
				if (s.f) job.failed = true
				return 'ok'
			}
			if (s.random && !job.picks[key]) job.picks[key] = [opts[pick(opts.length, g.rng)]]
			const p = job.picks[key]
			if (!p) {
				const what = s.to === 'discard' ? 'Discard a card from your hand.' : 'Place a card from your hand on top of your fatigue stack.'
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: s.back ? `Place a card from your hand on top of your fatigue stack to get ${card(s.back).name} back?` : what, ranger: r, key, from: 'hand', options: opts, optional: !!s.back })
				return 'wait'
			}
			if (p[0] < 0) {
				job.failed = true
				return 'stop'
			}
			const [id] = R.hand.splice(p[0], 1)
			if (s.to === 'discard') {
				R.discard.push(id)
				log(g, `${R.name} discards ${card(id).name}.`)
			} else {
				R.fatigue.push(id)
				log(g, `${R.name} places ${card(id).name} on top of their fatigue stack.`)
			}
			if (s.back) {
				const k = R.discard.lastIndexOf(s.back)
				if (k >= 0) {
					R.discard.splice(k, 1)
					R.hand.push(s.back)
					log(g, `${card(s.back).name} returns to ${R.name}'s hand.`)
				}
			}
			return 'ok'
		}
		case 'drawSide': {
			const n = amount(g, s.amt, job)
			for (let k = 0; k < n; k++) {
				const d = sideDeck(g, s.deck)
				if (d === null) drawPathCard(g, r)
				else if (d.length) putPathInPlay(g, d.shift()!, r, `draws from the ${s.deck} deck:`)
				else log(g, `The ${s.deck} deck is empty.`)
			}
			return 'ok'
		}
		case 'scoutSide': {
			const n = amount(g, s.amt, job)
			const d = sideDeck(g, s.deck) ?? g.pathDeck
			if (n > 0 && d.length) {
				g.queue.unshift({ kind: 'scout', ranger: r, deck: sideDeck(g, s.deck) ? `side:${s.deck}` : 'path', cards: d.slice(0, n) })
				return 'pause'
			}
			return 'ok'
		}
		case 'sideToPath': {
			const d = sideDeck(g, s.deck)
			if (d?.length) {
				const id = d.shift()!
				g.pathDeck.unshift(id)
				log(g, `The top card of the ${s.deck} deck goes on top of the path deck.`)
			}
			return 'ok'
		}
		case 'shuffleSide':
			return each(
				s.to,
				(u) => {
					const d = sideDeck(g, s.deck)
					const id = g.inst[u].id
					if (d === null || g.inst[u].kind !== 'path') return
					delete g.inst[u]
					g.decks![Object.keys(g.decks!).find((x) => x.toLowerCase() === s.deck.toLowerCase())!] = shuffle([...d, id], g.rng)
					log(g, `${card(id).name} is shuffled into the ${s.deck} deck.`)
				},
				'a card',
			)
		case 'effect':
			g.jobs.splice(1, 0, { ...job, eff: s.eff, stage: 'cond', i: 0, picks: {} })
			return 'ok'
		case 'dropFatigue': {
			const R = g.rangers[r]
			R.discard.push(...R.fatigue.splice(0))
			log(g, `${R.name} discards their fatigue stack.`)
			return 'ok'
		}
		case 'fatigueToDeck': {
			const R = g.rangers[r]
			const n = Math.min(s.byEffort ? Math.max(0, job.effort) : s.n, R.fatigue.length)
			if (!n) return 'ok'
			R.deck = shuffle([...R.deck, ...R.fatigue.splice(R.fatigue.length - n, n)], g.rng)
			log(g, `${R.name} shuffles ${n} card${n > 1 ? 's' : ''} from their fatigue stack into their deck.`)
			return 'ok'
		}
		case 'playFound': {
			// play the card a search just added to your hand (Call Upon the Spirits)
			// nothing was found: don't play some other card
			if (job.failed) return 'ok'
			const R = g.rangers[r]
			// the found card is the last one added to the hand (handToFatigue may have taken another since)
			const at = R.hand.length - 1
			const id = R.hand[at]
			if (!id) return 'ok'
			const c = card(id)
			const cost = Math.max(0, (typeof c.cost === 'number' ? c.cost : 0) - s.discount)
			const a = c.aspect ?? 'AWA'
			if (R.energy[a] < cost) {
				log(g, `${R.name} can't afford to play ${c.name} now.`)
				return 'ok'
			}
			R.energy[a] -= cost
			R.hand.pop()
			const uid = addInst(g, id, c.type === 'Gear' ? 'player' : 'reach', r, 'ranger')
			g.inst[uid].deckOf = r
			log(g, `${R.name} plays ${c.name}${cost ? ` (${cost} ${a})` : ''}.`)
			if (c.type === 'Gear') inline(g, () => gearPlayed(g, r, uid))
			return 'ok'
		}
		case 'number': {
			const max = amount(g, s.max, job)
			const min = Math.min(s.min ?? 0, max)
			if (s.all || max <= min) {
				job.lastAmt = max
				return 'ok'
			}
			const n = askNumber(g, job, key, s.text, min, max)
			if (n === null) return 'wait'
			job.lastAmt = n
			return 'ok'
		}
		case 'chooseSome': {
			const c = candidates(g, s.f, job)
			const max = Math.min(c.length, amount(g, s.amt, job))
			const min = Math.min(s.min ?? 0, max)
			if (!max) {
				job.that = []
				return 'ok'
			}
			if (c.length === 1 && min === 1) {
				job.that = c
				return 'ok'
			}
			if (!job.picks[key]) {
				g.queue.unshift({ kind: 'choose', title: job.title, text: s.text ?? (job.eff.text || (max === 1 ? 'Choose a card.' : `Choose up to ${max} cards.`)), options: c, min, max, key, ranger: r })
				return 'wait'
			}
			job.that = job.picks[key]
			return 'ok'
		}
		case 'eachFeature': {
			// the trail itself is about to be discarded: nothing chosen for it would matter
			const all = candidates(g, { words: ['feature'], notSelf: true }, job).filter((u) => typeOf(g, u) === 'Feature')
			const ask = (k: string, options: number[], text: string): number[] | null => {
				if (!options.length) return []
				if (job.picks[k]) return job.picks[k]
				g.queue.unshift({ kind: 'choose', title: job.title, text, options, min: 0, max: options.length, key: k, ranger: r })
				return null
			}
			const move = ask(`${key}m`, all.filter((u) => ['along', 'reach'].includes(g.inst[u].zone)), 'Exhaust and move which features? Any you leave get 3 progress or soothe fatigue.')
			if (!move) return 'wait'
			const rest = all.filter((u) => !move.includes(u))
			const grow = ask(`${key}p`, rest, 'Add 3 progress to which features? Each one you leave soothes fatigue equal to its presence.')
			if (!grow) return 'wait'
			const calm = rest.filter((u) => !grow.includes(u)).reduce((n, u) => n + presence(g, u), 0)
			const run = (that: number[], ...steps: Step[]): Job => ({ ...job, that, eff: { text: '', pre: [], steps, auto: true }, stage: 'pre', i: 0, picks: {} })
			const jobs: Job[] = []
			if (move.length) jobs.push(run(move, { k: 'exhaust', to: { r: 'that' } }, { k: 'move', to: { r: 'that' } }))
			if (grow.length) jobs.push(run(grow, { k: 'addTok', what: 'progress', amt: { n: 3 }, to: { r: 'that' } }))
			if (calm) jobs.push(run([], { k: 'soothe', amt: { n: calm } }))
			g.jobs.splice(1, 0, ...jobs)
			return 'ok'
		}
		case 'spendX': {
			const i = job.src != null ? g.inst[job.src] : null
			if (!i?.tokens) {
				job.lastAmt = 0
				return 'ok'
			}
			const n = i.tokens === 1 ? 1 : askNumber(g, job, key, `Use how many ${(card(i.id).tokens?.name ?? 'tokens').toLowerCase()}?`, 1, i.tokens)
			if (n === null) return 'wait'
			i.tokens -= n
			job.lastAmt = n
			usedToken(g, i.uid, r)
			return 'ok'
		}
		case 'divide': {
			const pool = job.lastAmt ?? 0
			const to = s.what === 'soothe' ? g.rangers.filter((R) => R.fatigue.length).map((R) => R.roleUid) : candidates(g, s.f ?? {}, job)
			if (pool <= 0 || !to.length) return 'ok'
			const p = to.length === 1 ? to : choose(g, job, key, to, 1, s.what === 'soothe' ? `${pool} fatigue to soothe: which Ranger first?` : `${pool} progress to hand out: which card gets some?`)
			if (!p) return 'wait'
			const n = to.length === 1 || pool === 1 ? pool : askNumber(g, job, key + 'n', s.what === 'soothe' ? 'Soothe how much?' : `How much for ${nameOf(g, p[0])}?`, 1, pool)
			if (n === null) return 'wait'
			if (s.what === 'soothe') soothe(g, g.rangers.findIndex((R) => R.roleUid === p[0]), n)
			else addTokens(g, p[0], 'progress', hammock(g, r, p[0], n))
			if (pool > n) g.jobs.splice(1, 0, { ...job, eff: { text: '', pre: [], steps: [s], auto: true }, stage: 'pre', i: 0, picks: {}, lastAmt: pool - n })
			return 'ok'
		}
		case 'redistribute': {
			const all = [g.location, ...candidates(g, { words: ['feature'] }, job)]
			const from = all.filter((u) => g.inst[u]?.progress)
			if (!from.length || all.length < 2) return 'ok'
			const go = askOnce(g, job, key + 'q', job.title, 'Move progress between features and the location', 'Done')
			if (go === null) return 'wait'
			if (!go) return 'ok'
			const a = from.length === 1 ? from : choose(g, job, key + 'a', from, 1, 'Take progress from which card?')
			if (!a) return 'wait'
			const b = choose(g, job, key + 'b', all.filter((u) => u !== a[0]), 1, 'Move it to which card?')
			if (!b) return 'wait'
			const have = g.inst[a[0]].progress
			const n = have === 1 ? 1 : askNumber(g, job, key + 'n', 'Move how much?', 1, have)
			if (n === null) return 'wait'
			g.inst[a[0]].progress -= n
			g.inst[b[0]].progress += n
			log(g, `${n} progress moved from ${nameOf(g, a[0])} to ${nameOf(g, b[0])}.`)
			g.jobs.splice(1, 0, { ...job, eff: { text: '', pre: [], steps: [s], auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'spreadOne': {
			const from = candidates(g, { words: ['being'], hasProg: true }, job)
			if (!from.length) return 'ok'
			const a = from.length === 1 ? from : choose(g, job, key + 'a', from, 1, 'Move progress from which being?')
			if (!a) return 'wait'
			const to = [g.location, ...candidates(g, { path: true }, job)].filter((u) => u !== a[0])
			const max = Math.min(to.length, g.inst[a[0]].progress)
			const got = job.picks[key + 'b']
			if (!got) {
				g.queue.unshift({ kind: 'choose', title: job.title, text: `Choose up to ${max} card${max > 1 ? 's' : ''} to get 1 progress each.`, options: to, min: 0, max, key: key + 'b', ranger: r })
				return 'wait'
			}
			g.inst[a[0]].progress -= got.length
			for (const u of got) addTokens(g, u, 'progress', 1)
			return 'ok'
		}
		case 'moveNow': {
			const u = job.that?.[0]
			if (u == null || !g.inst[u]) return 'ok'
			moveCard(g, u, s.zone, s.owner, s.noAmbush || s.nextTo != null, true)
			return 'ok'
		}
		case 'clay': {
			const all = clay(g)
			const got = job.picks[key]
			if (!got) {
				if (!clayFits(g)) return 'ok'
				g.queue.unshift({ kind: 'choose', title: job.title, text: 'Tap the beings and features that trade places.', options: all, min: 0, max: all.length, key, ranger: r, even: true })
				return 'wait'
			}
			const areas = ['along', ...g.rangers.map((_, k) => `reach:${k}`)]
			const cardOf = (a: string) => (a === 'along' ? g.location : g.rangers[Number(a.slice(6))].roleUid)
			const moves: [number, string][] = []
			const uids = got.filter((u) => g.inst[u])
			// a path card takes the place of another one that moves, never in its own area
			let left = uids.filter((u) => g.inst[u].kind === 'path')
			const free = left.map((u) => areaOf(g, u))
			for (const u of [...left, ...uids.filter((x) => g.inst[x].kind !== 'path')]) {
				const path = g.inst[u].kind === 'path'
				if (path) left = left.filter((x) => x !== u)
				const to = areas.filter((a) => {
					if (a === areaOf(g, u)) return false
					if (!path) return true
					const f = free.slice()
					if (!f.includes(a)) return false
					f.splice(f.indexOf(a), 1)
					return areas.every((b) => left.filter((x) => areaOf(g, x) === b).length + f.filter((x) => x === b).length <= left.length)
				})
				if (!to.length) return 'ok'
				const p = to.length === 1 ? [cardOf(to[0])] : choose(g, job, `${key}:${u}`, to.map(cardOf), 1, `Where does ${nameOf(g, u)} go? Tap a Ranger (within their reach)${to.includes('along') ? ' or the location (along the way)' : ''}.`)
				if (!p) return 'wait'
				const a = to.find((x) => cardOf(x) === p[0]) ?? to[0]
				if (path) free.splice(free.indexOf(a), 1)
				moves.push([u, a])
			}
			for (const [u, a] of moves) moveCard(g, u, a === 'along' ? 'along' : 'reach', a === 'along' ? r : Number(a.slice(6)), true, true)
			return 'ok'
		}
		case 'tradeEnergy': {
			const R = g.rangers[r]
			const have = ASPECTS.filter((a) => R.energy[a] > 0)
			if (have.length && !job.picks[`${key}q`]) {
				const options = ['Trade energy', s.or ? `Soothe ${s.or} fatigue` : 'Keep my energy']
				job.option = undefined
				g.queue.unshift({ kind: 'ask', title: job.title, text: `${R.name}: spend energy of one aspect to gain as much of another?`, ranger: r, yes: options[0], options, cards: ['04205', g.inst[R.roleUid].id] })
				job.picks[`${key}q`] = [-1]
				return 'wait'
			}
			const q = job.picks[`${key}q`]
			// (settled once: the amount below is answered through job.option as well)
			if (q && q[0] < 0) {
				job.picks[`${key}q`] = [job.option ?? (job.asked === false ? 1 : 0)]
				job.option = undefined
				job.asked = undefined
			}
			if (!have.length || job.picks[`${key}q`][0] === 1) {
				if (s.or) soothe(g, r, s.or)
				return 'ok'
			}
			const ask = (at: string, text: string, options: Aspect[]) => {
				if (!job.picks[at]) g.queue.unshift({ kind: 'aspect', title: job.title, text, ranger: r, options, key: at })
				return job.picks[at] ? ASPECTS[job.picks[at][0]] : null
			}
			const from = ask(`${key}a`, `${R.name}: spend energy of which aspect? You have ${have.map((a) => `${R.energy[a]} ${a}`).join(', ')}.`, have)
			if (!from) return 'wait'
			const to = ask(`${key}b`, `${R.name}: gain energy of which aspect for your ${from}?`, ASPECTS.filter((a) => a !== from))
			if (!to) return 'wait'
			const n = R.energy[from] === 1 ? 1 : askNumber(g, job, `${key}n`, `${R.name}: how much ${from} becomes ${to}?`, 1, R.energy[from])
			if (n == null) return 'wait'
			R.energy[from] -= n
			R.energy[to] += n
			log(g, `${R.name} trades ${n} ${from} for ${n} ${to}.`)
			return 'ok'
		}
		case 'gratitude': {
			const R = g.rangers[r]
			const { gear: mine, hand } = thanks(g, r)
			const gear = s.or ? [] : mine
			const p = job.picks[`${key}h`]
			if (hand.length && !p) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: `${R.name}: equip a gear from your hand for free?${gear.length ? ' Or skip, to add 2 tokens to one of your equipped gear.' : s.or ? ` Or skip, to soothe ${s.or} fatigue.` : ''}`, ranger: r, key: `${key}h`, from: 'hand', options: hand, optional: true })
				return 'wait'
			}
			if (p && p[0] >= 0) {
				const [id] = R.hand.splice(p[0], 1)
				if (/\bUnique\b/.test((card(id).text ?? '').split('\n')[0])) for (const o of zoneCards(g, 'player', r)) if (o.id === id) removeInst(g, o.uid, 'discard')
				const uid = addInst(g, id, 'player', r, 'ranger')
				g.inst[uid].deckOf = r
				log(g, `${R.name} equips ${card(id).name} for free.`)
				inline(g, () => gearPlayed(g, r, uid))
				return 'ok'
			}
			if (s.or) soothe(g, r, s.or)
			if (!gear.length) return 'ok'
			const to = job.picks[`${key}t`]
			if (!to) {
				g.queue.unshift({ kind: 'choose', title: job.title, text: `${R.name}: add 2 tokens to which of your gear?`, options: gear, min: 0, max: 1, key: `${key}t`, ranger: r })
				return 'wait'
			}
			if (to.length) addTokens(g, to[0], 'tokens', 2)
			return 'ok'
		}
		case 'valor': {
			// The Better Part of Valor: "That being fatigues that Ranger … a number of path cards equal to the chosen being's presence"
			const u = job.that?.[0]
			if (u == null || !g.inst[u]) return 'ok'
			const who = g.inst[u].owner ?? r
			const steps: Step[] = [{ k: 'fatiguesYou', from: { r: 'that' } }, { k: 'shuffleIn', to: { r: 'that' } }, { k: 'scoutPath', amt: { n: presence(g, u, who) } }, { k: 'drawPath', amt: { n: 1 } }]
			g.jobs.splice(1, 0, { ...job, ranger: who, that: [u], eff: { text: '', pre: [], steps, auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'asRanger': {
			const p = g.rangers.length === 1 ? [g.rangers[0].roleUid] : choose(g, job, key, g.rangers.map((R) => R.roleUid), 1, `${title}: which Ranger?`)
			if (!p) return 'wait'
			g.jobs.splice(1, 0, { ...job, ranger: g.rangers.findIndex((R) => R.roleUid === p[0]), eff: { text: '', pre: [], steps: s.steps, auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'dropFacedown':
			if (job.src != null) for (const a of attachments(g, job.src)) if (a.faceDown) removeInst(g, a.uid, 'discard')
			return 'ok'
		case 'onceToday': {
			const id = job.src != null ? g.inst[job.src]?.id : undefined
			if (!id) return 'ok'
			if (g.onceToday?.includes(id)) {
				log(g, `${title}: once per day only, and it was used today.`)
				return 'ok'
			}
			g.onceToday = [...(g.onceToday ?? []), id]
			g.jobs.splice(1, 0, { ...job, eff: { text: '', pre: [], steps: s.steps, auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'exhaustAll': {
			const c = candidates(g, s.f, job)
			for (const u of c) g.inst[u].exhausted = true
			job.lastAmt = c.length
			if (c.length) log(g, `${c.map((u) => nameOf(g, u)).join(', ')} exhausted.`)
			return 'ok'
		}
		case 'fromPile': {
			const R = g.rangers[r]
			const piles: { pile: string[]; owner: number }[] = s.pile === 'discards' ? g.rangers.map((x, k) => ({ pile: x.discard, owner: k })) : s.pile === 'deck' ? [{ pile: R.deck, owner: r }] : s.pile === 'path' ? [{ pile: g.pathDeck, owner: r }] : [{ pile: g.pathDeck, owner: r }, { pile: g.pathDiscard, owner: r }]
			const list: { id: string; pile: string[]; owner: number }[] = []
			for (const x of piles) for (const id of new Set(x.pile)) if (fakeMatch(id, s.f) && !(s.to === 'play' && isPathMoment(id))) list.push({ id, ...x })
			const done = () => {
				if (s.pile === 'deck') R.deck = shuffle(R.deck, g.rng)
				if (s.pile === 'path+discard') g.pathDeck = shuffle(g.pathDeck, g.rng)
			}
			if (!list.length) {
				log(g, `${job.title}: nothing to find.`)
				if (s.to === 'hand') job.failed = true
				return 'ok'
			}
			const p = list.length === 1 && !s.optional ? [0] : job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: s.n > 1 && s.n < 50 ? `Choose a card (${s.n} left).` : 'Choose a card.', ranger: r, key, from: 'list', cards: list.map((x) => x.id), options: list.map((_, k) => k), optional: !!s.optional })
				return 'wait'
			}
			if (p[0] < 0) {
				done()
				return 'ok'
			}
			const { id, pile, owner } = list[p[0]]
			if (s.to === 'topOrBottom') {
				const top = askOnce(g, job, key + 'w', card(id).name, 'Top of the path deck', 'Bottom of the path deck')
				if (top === null) return 'wait'
				pile.splice(pile.indexOf(id), 1)
				g.pathDeck = shuffle(g.pathDeck, g.rng)
				if (top) g.pathDeck.unshift(id)
				else g.pathDeck.push(id)
				log(g, `A card goes to the ${top ? 'top' : 'bottom'} of the path deck.`)
				return 'ok'
			}
			pile.splice(pile.indexOf(id), 1)
			if (s.n <= 1) done()
			if (s.to === 'hand') R.hand.push(id)
			else if (s.to === 'fatigue') g.rangers[owner].fatigue.push(id)
			else inline(g, () => putPathInPlay(g, id, r, 'finds'))
			if (s.to !== 'play') log(g, `${card(id).name} goes ${s.to === 'hand' ? `to ${R.name}'s hand` : `on top of ${rangerName(g, owner)}'s fatigue stack`}.`)
			if (s.n > 1) g.jobs.splice(1, 0, { ...job, eff: { text: '', pre: [], steps: [{ ...s, n: s.n - 1 }], auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'replay': {
			const R = g.rangers[r]
			const opts = recallable(g, r, false)
			if (!opts.length) {
				log(g, `${title}: no moment in ${R.name}'s discard can be played.`)
				return 'ok'
			}
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: 'Play which moment from your discard? Its cost is paid with FOC.', ranger: r, key, from: 'list', cards: opts, options: opts.map((_, k) => k), optional: false })
				return 'wait'
			}
			const id = opts[p[0]]
			const cost = costOf(id) as number
			R.energy.FOC -= cost
			log(g, `${R.name} plays ${card(id).name} from their discard${cost ? ` (${cost} FOC)` : ''}.`)
			inline(g, () => {
				spendConduit(g, r, id)
				resolveMoment(g, r, id)
			})
			return 'ok'
		}
		case 'playAttached': {
			const a = job.src != null ? attachments(g, job.src).find((i) => card(i.id).type === 'Moment') : undefined
			if (a) inline(g, () => resolveMoment(g, r, a.id))
			return 'ok'
		}
		case 'attachMoment': {
			const R = g.rangers[r]
			const opts = R.hand.map((id, k) => (card(id).type === 'Moment' ? k : -1)).filter((k) => k >= 0)
			if (!opts.length || job.src == null || !g.inst[job.src]) return 'ok'
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: 'Attach which moment from your hand?', ranger: r, key, from: 'hand', options: opts, optional: false })
				return 'wait'
			}
			const [id] = R.hand.splice(p[0], 1)
			attachRangerCard(g, r, id, job.src)
			return 'ok'
		}
		case 'pickAspect': {
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'aspect', title: job.title, text: 'Choose the aspect it will give.', ranger: r, options: ASPECTS.slice(), key })
				return 'wait'
			}
			if (job.src != null && g.inst[job.src]) g.inst[job.src].aspect = ASPECTS[p[0]]
			log(g, `${title}: ${ASPECTS[p[0]]}.`)
			return 'ok'
		}
		case 'replicate': {
			const can = (u: number) => P(g, u).abilities.findIndex((a) => a.kind === 'exhaust' && !a.timing && !a.effect.steps.some((x) => ['replicate', 'spendX', 'playAttached'].includes(x.k)) && !/^Discard this gear/.test(a.text))
			const gear = zoneCards(g, 'player').filter((i) => i.uid !== job.src && i.kind === 'ranger' && can(i.uid) >= 0).map((i) => i.uid)
			if (!gear.length) {
				log(g, `${title}: there is no gear it can copy.`)
				return 'ok'
			}
			const p = gear.length === 1 ? gear : choose(g, job, key, gear, 1, `${title}: copy which gear?`)
			if (!p) return 'wait'
			g.jobs.splice(1, 0, { ...job, title: `${title} (${nameOf(g, p[0])})`, src: p[0], eff: P(g, p[0]).abilities[can(p[0])].effect, stage: 'cond', i: 0, picks: {}, that: null })
			return 'ok'
		}
		case 'invent': {
			const list: { id: string; k: number }[] = []
			g.rangers.forEach((R, k) => {
				for (const id of new Set(R.discard)) {
					const c = card(id)
					if (c.type === 'Attachment' && !/^Search the path deck/i.test(flat(id)) && R.energy[c.aspect ?? 'AWA'] >= (Number(c.cost) || 0) && conduitFor(g, k, id) !== null && attachTargets(g, k, id).length) list.push({ id, k })
				}
			})
			if (!list.length) {
				log(g, `${title}: no attachment in a Ranger's discard can be played.`)
				return 'ok'
			}
			const p = list.length === 1 ? [0] : job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: 'Play which attachment (paying its cost)?', ranger: r, key, from: 'list', cards: list.map((x) => x.id), options: list.map((_, k) => k), optional: false })
				return 'wait'
			}
			const { id, k } = list[p[0]]
			const to = attachTargets(g, k, id)
			const h = to.length === 1 ? to : choose(g, job, key + 't', to, 1, `Attach ${card(id).name} to which card?`)
			if (!h) return 'wait'
			const R = g.rangers[k]
			const cost = Number(card(id).cost) || 0
			R.energy[card(id).aspect ?? 'AWA'] -= cost
			R.discard.splice(R.discard.indexOf(id), 1)
			log(g, `${R.name} plays ${card(id).name}${cost ? ` (${cost} ${card(id).aspect})` : ''}.`)
			inline(g, () => {
				spendConduit(g, k, id)
				attachRangerCard(g, k, id, h[0])
			})
			return 'ok'
		}
		case 'calm':
			return each(
				s.to,
				(u) => {
					g.calm = { ...(g.calm ?? {}), [u]: Math.max(g.calm?.[u] ?? 0, s.turns) }
					if (s.turns === 1) log(g, `${nameOf(g, u)}'s presence is 0 until the end of the turn.`)
				},
				'a card',
			)
		case 'dim':
			return each(
				s.to,
				(u) => {
					const n = job.lastAmt ?? 0
					g.dim = { ...(g.dim ?? {}), [u]: (g.dim?.[u] ?? 0) + n }
					log(g, `${nameOf(g, u)}'s presence is ${n} lower until the end of the turn.`)
				},
				'a card',
			)
		case 'hush':
			return each(
				s.to,
				(u) => {
					g.hush = [...(g.hush ?? []), u]
					log(g, `${nameOf(g, u)}'s challenge effects don't resolve for the rest of this test.`)
				},
				'a card',
			)
		case 'cardTest': {
			const t = parsedOf(s.id).tests[s.i]
			const R = g.rangers[r]
			if (!t || R.energy[t.aspect] < 1) return 'ok'
			// The Brilliant Gardener's test is on a feature (with none it can still be performed, for the seed); Sky Whip's on a being
			const plant = t.success.steps.some((x) => x.k === 'record')
			const ok = candidates(g, { words: [plant ? 'feature' : 'being'], notFriendly: /\bWeapon\b/.test(card(s.id).traits ?? '') }, job).filter((u) => blockedBy(g, r, u) == null && !barred(g, r, u))
			if (!ok.length && !plant) {
				log(g, `${title}: there is no being it can affect.`)
				return 'ok'
			}
			const p = ok.length <= 1 ? ok : choose(g, job, key, ok, 1, `${title}: which ${plant ? 'feature' : 'being'}?`)
			if (!p) return 'wait'
			g.fatiguedThisTest = 0
			g.testFatigue = {}
			g.testCleared = []
			g.lastTest = null
			g.progressTo = null
			log(g, `${R.name} performs ${t.name}${p.length ? ` on ${nameOf(g, p[0])}` : ''}.`)
			g.queue.unshift({ kind: 'test', ranger: r, src: null, test: s.i, target: p[0] ?? null, aspect: t.aspect, approach: t.approach, name: t.name, diff: Math.max(0, (t.diff === 'X' ? Math.max(1, presence(g, p[0])) : t.diff) + mist(g) - easier(g, t.raw)), fatigued: 0, mt: s.i, card: s.id })
			return 'pause'
		}
		case 'resolveOne':
		case 'resolveAll': {
			const u = job.that?.[0]
			if (u == null || !g.inst[u]) return 'ok'
			const syms = (['sun', 'mountain', 'crest'] as Sym[]).filter((y) => P(g, u).challenge[y])
			const jobFor = (y: Sym): Job => ({ ...job, title: `${nameOf(g, u)} ${SYM_LABEL[y]}`, src: u, eff: P(g, u).challenge[y]!, stage: 'cond', i: 0, picks: {}, that: null, target: null, chal: job.chal && !g.inst[u].exhausted })
			if (s.k === 'resolveOne' && syms.length > 1) {
				if (!job.picks[key]) {
					job.option = undefined
					g.queue.unshift({ kind: 'ask', title: job.title, text: `Resolve which challenge effect of ${nameOf(g, u)}?`, ranger: r, yes: SYM_LABEL[syms[0]], options: syms.map((y) => `${SYM_LABEL[y]} ${P(g, u).challenge[y]!.text}`) })
					job.picks[key] = [-1]
					return 'wait'
				}
				const y = syms[job.option ?? 0]
				job.option = undefined
				job.asked = undefined
				g.jobs.splice(1, 0, jobFor(y))
			} else g.jobs.splice(1, 0, ...syms.map(jobFor))
			return 'ok'
		}
		case 'leaveDeck': {
			const i = job.src != null ? g.inst[job.src] : null
			if (!i || i.deckOf == null) return 'ok'
			const R = g.rangers[i.deckOf]
			const k = R.deckList.indexOf(i.id)
			if (k >= 0) R.deckList.splice(k, 1)
			g.gone = [...(g.gone ?? []), { ranger: i.deckOf, id: i.id }]
			log(g, `${nameOf(g, i.uid)} returns to the collection.`)
			removeInst(g, i.uid, 'collection')
			return 'ok'
		}
		case 'shatter': {
			const i = job.src != null ? g.inst[job.src] : null
			if (!i || i.tokens <= 0) return 'ok'
			const drawn = Array.from({ length: i.tokens }, () => drawChallenge(g))
			const crests = drawn.filter((c) => CHALLENGE[c].symbol === 'crest').length
			log(g, `${nameOf(g, i.uid)}: ${drawn.length} challenge card${drawn.length > 1 ? 's' : ''} discarded (${drawn.map((c) => SYM_LABEL[CHALLENGE[c].symbol]).join(', ')}).`)
			if (crests < 2) return 'ok'
			log(g, `${nameOf(g, i.uid)} explodes into thousands of pieces!`)
			injure(g, r)
			g.rewards = (g.rewards ?? []).filter((x) => x !== i.id)
			const t = (g.tracker ??= { events: [], next: [], cross: [] })
			t.lost = [...new Set([...(t.lost ?? []), i.id])]
			if (t.rewards) t.rewards = t.rewards.filter((x) => x !== i.id)
			g.jobs.splice(1, 0, { ...job, eff: { text: '', pre: [], steps: [{ k: 'leaveDeck' }], auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'setAside': {
			const i = job.src != null ? g.inst[job.src] : null
			if (i) i.aside = true
			g.marsh = true
			log(g, `${title}: it's set aside. When you next travel, you may go to ${card(MARSH).name}.`)
			return 'ok'
		}
		case 'waitCard': {
			let sets = [s.from].flat()
			let to: string | undefined
			if (s.from === 'nearby') {
				const here = g.inst[g.location].id
				// (a prompt saved when both Spires were on the map keeps its list)
				const old = !!job.picks[key] && !job.picks[`${key}:map`]
				job.picks[`${key}:map`] ??= [old ? 0 : 1]
				const both = !job.picks[`${key}:map`][0]
				const near = [...new Set((card(here).links ?? []).map((l) => l.to))].filter((id) => (both || placeFor(id, g.packs) === id) && card(id).pivotal && takeable(g, card(id).name).length)
				if (!near.length) return 'ok'
				const p = near.length === 1 ? [0] : job.picks[key]
				if (!p) {
					g.queue.unshift({ kind: 'pickHand', title: job.title, text: 'Choose a nearby pivotal location.', ranger: r, key, from: 'list', cards: near, options: near.map((_, k) => k), optional: false })
					return 'wait'
				}
				to = near[p[0]]
				sets = [card(to).name]
			}
			const set = sets.join(' or ')
			const cards = [...new Set(sets.flatMap((x) => takeable(g, x)))]
			if (!cards.length) {
				log(g, `${title}: no card from the ${set} set is left.`)
				return 'ok'
			}
			const p = job.picks[key + 'c']
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: to ? `Choose a card from the ${set} set. It enters play if you travel there.` : `Choose any card from the ${set} set. It enters play after you travel.`, ranger: r, key: key + 'c', from: 'list', cards, options: cards.map((_, k) => k), optional: false })
				return 'wait'
			}
			const id = cards[p[0]]
			takeCopy(g, id)
			const u = addInst(g, id, 'attached', null, 'path')
			Object.assign(g.inst[u], { attachedTo: g.location, faceDown: true, tokens: 0, waiting: { ...(to ? { to } : {}), ...(s.draws ? { draws: true } : {}) } })
			log(g, `${card(id).name} waits facedown on ${nameOf(g, g.location)}${to ? `, for ${card(to).name}` : ''}.`)
			return 'ok'
		}
		case 'putCard': {
			inline(g, () => putPathInPlay(g, s.id, r, s.draws ? 'draws' : 'meets'))
			return 'ok'
		}
		case 'drawChoose': {
			if (g.pathDeck.length < s.n && g.pathDiscard.length) g.pathDeck.push(...shuffle(g.pathDiscard.splice(0), g.rng))
			const cards = g.pathDeck.slice(0, s.n)
			if (!cards.length) return 'ok'
			const amb = cards.map((_, k) => k).filter((k) => parsedOf(cards[k]).keywords.includes('Ambush'))
			const options = amb.length ? amb : cards.map((_, k) => k)
			const p = cards.length === 1 ? [0] : job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: `You draw ${cards.map((id) => card(id).name).join(' and ')}. ${amb.length ? 'A card with ambush must be chosen: it' : 'Choose one: it'} enters play, and the other is discarded.`, ranger: r, key, from: 'list', cards, options, optional: false })
				return 'wait'
			}
			g.pathDeck.splice(0, cards.length)
			const [id] = cards.splice(p[0], 1)
			g.pathDiscard.push(...cards)
			for (const x of cards) log(g, `${card(x).name} is discarded.`)
			inline(g, () => putPathInPlay(g, id, r))
			return 'ok'
		}
		case 'swapCard': {
			const R = g.rangers[r]
			const no = () => {
				if (s.or) soothe(g, r, s.or)
				return 'ok' as const
			}
			const types = [s.type].flat()
			const want = s.trait ?? types.map((t) => t.toLowerCase()).join(' or ')
			const offered = (not: string) => startingCards(g, r, types, not).filter((id) => !s.trait || (card(id).traits ?? '').toLowerCase().includes(s.trait))
			// a trait may have no cards left for you at all (its box isn't in the campaign): don't ask for nothing
			if (s.trait && !offered('').length) {
				log(g, `${title}: no starting ${want} in the collection for ${R.name}.`)
				return no()
			}
			const kind = s.any ? 'card' : want
			const mine = [...new Set([...R.hand, ...(s.from === 'hand' ? [] : R.discard)])].filter((id) => s.any || types.some((t) => t === card(id).type))
			if (!mine.length) {
				log(g, `${title}: ${R.name} has no ${kind} to return.`)
				return no()
			}
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: `Return which ${kind} to your collection? You trade it for another, and your deck changes for good.`, ranger: r, key, from: 'list', cards: mine, options: mine.map((_, k) => k), optional: true })
				return 'wait'
			}
			if (p[0] < 0) return no()
			const back = mine[p[0]]
			const cards = offered(back)
			if (!cards.length) {
				log(g, `${title}: no starting ${want} in the collection to trade for.`)
				return no()
			}
			const q = job.picks[key + 'n']
			if (!q) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: `Trade ${card(back).name} for which starting ${want}?`, ranger: r, key: key + 'n', from: 'list', cards, options: cards.map((_, k) => k), optional: true })
				return 'wait'
			}
			if (q[0] < 0) return no()
			const id = cards[q[0]]
			const pile = R.hand.includes(back) ? R.hand : R.discard
			pile.splice(pile.indexOf(back), 1)
			const k = R.deckList.indexOf(back)
			if (k >= 0) R.deckList.splice(k, 1)
			R.deckList.push(id)
			g.gone = [...(g.gone ?? []), { ranger: r, id: back }, { ranger: r, id, gain: true }]
			log(g, `${R.name} returns ${card(back).name} to the collection and takes ${card(id).name}.`)
			if (s.to === 'hand') R.hand.push(id)
			else {
				const uid = addInst(g, id, 'player', r, 'ranger')
				g.inst[uid].deckOf = r
				inline(g, () => gearPlayed(g, r, uid))
			}
			return 'ok'
		}
		case 'cooperate':
			g.bonus = { ranger: r, boost: job.effort }
			log(g, `${rangerName(g, r)} may take another test right after this one, with +${job.effort} effort.`)
			return 'ok'
		case 'climb': {
			const got = refs(g, { r: 'choose', f: { words: ['ascent'] } }, job, key, 'Climb which ascent?')
			if (!got) return 'wait'
			const at = got[0]
			if (at == null) {
				log(g, `${title}: there is no ascent to climb.`)
				return 'ok'
			}
			const role = g.rangers[r].roleUid
			const name = nameOf(g, at)
			const ways: { la: string; short: string; id: string; steps: Step[] }[] = [
				{ la: `${name}: add 2 progress`, short: '2 progress', id: g.inst[at].id, steps: [] },
				{ la: `Move your Ranger token to ${name}`, short: 'your token', id: g.inst[role].id, steps: [{ k: 'rangerToken', to: { r: 'that' } }] },
			]
			if (typeOf(g, at) === 'Feature') ways.push({ la: `Exhaust ${name}`, short: 'exhaust it', id: g.inst[at].id, steps: [{ k: 'exhaust', to: { r: 'that' } }] })
			const [mine, asked] = [`${key}o`, `${key}w`]
			const done = (job.picks[mine] ??= [])
			if (job.picks[asked]) {
				done.push(job.option ?? (job.asked === false ? 1 : 0))
				delete job.picks[asked]
				job.option = undefined
				job.asked = undefined
			}
			if (done.length < job.effort) {
				const sofar = done.length ? ` So far: ${done.map((k) => ways[k].short).join(', ')}.` : ''
				g.queue.unshift({ kind: 'ask', title: job.title, text: `Choice ${done.length + 1} of ${job.effort} (you may choose the same again).${sofar}`, ranger: r, yes: ways[0].la, options: ways.map((w) => w.la), cards: ways.map((w) => w.id) })
				job.picks[asked] = [-1]
				return 'wait'
			}
			// all at once, the progress last, so that the ascent can't clear in between
			const steps: Step[] = ways.flatMap((w, k) => (done.includes(k) ? w.steps : []))
			const n = 2 * done.filter((k) => k === 0).length
			if (n) steps.push({ k: 'addTok', what: 'progress', amt: { n }, to: { r: 'that' } })
			g.jobs.splice(1, 0, { ...job, that: [at], eff: { text: '', pre: [], steps, auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'pickOne': {
			const from = s.from.filter((o) => !o.when || evalCond(g, o.when, job))
			if (!job.picks[key]) {
				job.option = undefined
				job.asked = undefined
				const name = (on?: 'weather' | 'role') => (on === 'weather' ? g.weather[0] : on === 'role' ? g.rangers[r].roleUid : null)
				const options = from.map((o) => (name(o.on) != null ? `${nameOf(g, name(o.on)!)}: ${o.la}` : o.la))
				g.queue.unshift({ kind: 'ask', title: job.title, text: s.text, ranger: r, yes: options[0], options })
				job.picks[key] = [-1]
				return 'wait'
			}
			const got = from[job.option ?? (job.asked === false ? 1 : 0)]
			job.option = undefined
			job.asked = undefined
			if (got?.steps.length) g.jobs.splice(1, 0, { ...job, eff: { text: '', pre: [], steps: got.steps, auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'again':
			g.bonus = { ranger: r }
			log(g, `${rangerName(g, r)} may take another test right after this one, dodging every path card.`)
			return 'ok'
		case 'sense': {
			const down = job.src != null ? attachments(g, job.src).filter((a) => a.faceDown) : []
			const n = Math.min(down.length, Math.max(0, job.effort))
			if (!n) {
				log(g, `${title}: there are no facedown cards to look at.`)
				return 'ok'
			}
			if (!job.picks[key + 's']) job.picks[key + 's'] = shuffle(down.map((a) => a.uid), g.rng).slice(0, n)
			const seen = job.picks[key + 's'].filter((u) => g.inst[u])
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: 'Choose 1 to put into play (its ambush is ignored).', ranger: r, key, from: 'list', cards: seen.map((u) => g.inst[u].id), options: seen.map((_, k) => k), optional: false })
				return 'wait'
			}
			const id = g.inst[seen[p[0]]].id
			delete g.inst[seen[p[0]]]
			inline(g, () => putPathInPlay(g, id, r, 'finds', undefined, 'none'))
			return 'ok'
		}
		case 'rustle': {
			const down = job.src != null ? attachments(g, job.src).filter((a) => a.faceDown) : []
			if (!down.length) {
				job.failed = true
				return 'stop'
			}
			const a = down[pick(down.length, g.rng)]
			delete g.inst[a.uid]
			inline(g, () => putPathInPlay(g, a.id, r, 'startles', undefined, 'injury'))
			return 'ok'
		}
		case 'drawIf': {
			const instead = detour(g, job, key, r)
			if (instead === null) return 'wait'
			if (instead) return 'ok'
			const n0 = g.next
			inline(g, () => {
				drawPathCard(g, r, 'draws', false, true)
				const u = inPlay(g).find((i) => i.uid >= n0 && nameOf(g, i.uid) === s.name)
				if (u) sufferFatigue(g, r, presence(g, u.uid, r), nameOf(g, u.uid))
			})
			return 'ok'
		}
		case 'recycle': {
			const R = g.rangers[r]
			if (!R.discard.length) return 'ok'
			const all = !s.upTo && R.discard.length <= s.n
			const p = all ? [0] : job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: `${R.name}: shuffle a card from your discard into your deck (${s.n} left).`, ranger: r, key, from: 'discard', options: R.discard.map((_, k) => k), optional: !!s.upTo })
				return 'wait'
			}
			if (p[0] < 0) return 'ok'
			const got = R.discard.splice(p[0], all ? s.n : 1)
			R.deck = shuffle([...R.deck, ...got], g.rng)
			log(g, `${R.name} shuffles ${got.map((id) => card(id).name).join(' and ')} into their deck.`)
			if (!all && s.n > 1) g.jobs.splice(1, 0, { ...job, eff: { text: '', pre: [], steps: [{ ...s, n: s.n - 1 }], auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'pollen':
			return each(s.to, (u) => addPollen(g, u), 'a flora')
		case 'stalk': {
			const from = job.src != null && g.inst[job.src] ? areaOf(g, job.src) : null
			const near = candidates(g, s.f, job).filter((u) => ['along', 'reach'].includes(g.inst[u].zone) && areaOf(g, u) !== from)
			const areas = near.filter((u, k) => near.findIndex((x) => areaOf(g, x) === areaOf(g, u)) === k)
			if (from == null || !areas.length) return 'stop'
			const p = areas.length > 1 ? choose(g, job, key, areas, 1, `${title}: next to which prey?`) : areas
			if (!p) return 'wait'
			const to = g.inst[p[0]]
			job.that = p
			moveCard(g, job.src!, to.zone as 'along' | 'reach', to.owner ?? r)
			return 'ok'
		}
		case 'swapHand': {
			const R = g.rangers[r]
			const picked = (job.picks[key + 'all'] ??= [])
			const p = job.picks[key]
			if (p && p[0] >= 0) picked.push(p[0])
			const left = R.hand.map((_, k) => k).filter((k) => !picked.includes(k))
			if (left.length && !(p && p[0] < 0)) {
				delete job.picks[key]
				const text = `${R.name}: shuffle a card from your hand into your deck? You draw as many as you shuffle in${picked.length ? ` (${picked.length} so far)` : ''}. Skip when you're done.`
				g.queue.unshift({ kind: 'pickHand', title: job.title, text, ranger: r, key, from: 'hand', options: left, optional: true })
				return 'wait'
			}
			const n = picked.length
			if (!n) return 'ok'
			R.deck = shuffle([...R.deck, ...picked.map((k) => R.hand[k])], g.rng)
			R.hand = R.hand.filter((_, k) => !picked.includes(k))
			log(g, `${R.name} shuffles ${n} card${n > 1 ? 's' : ''} from their hand into their deck.`)
			g.jobs.splice(1, 0, { ...job, eff: { text: '', pre: [], steps: [{ k: 'drawRanger', amt: { n } }], auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'dance': {
			const R = g.rangers[r]
			if (R.token == null || !g.inst[R.token] || !matches(g, R.token, { words: ['human'] }, job)) return 'ok'
			const free = candidates(g, { words: ['human'] }, job).filter((u) => !g.rangers.some((x) => x.token === u))
			if (!free.length) return 'ok'
			const p = free.length === 1 ? free : choose(g, job, key, free, 1, `${R.name}: dance with whom next?`)
			if (!p) return 'wait'
			R.token = p[0]
			log(g, `${R.name}'s Ranger token moves to ${nameOf(g, p[0])}.`)
			if (g.inst[p[0]].zone !== 'reach' || g.inst[p[0]].owner !== r) moveCard(g, p[0], 'reach', r, false, false, true)
			return 'ok'
		}
		case 'flood': {
			const f = job.src != null ? g.inst[job.src] : null
			if (!f) return 'ok'
			const c = candidates(g, { words: ['feature', 'being'], notSelf: true }, job).filter((u) => ['Feature', 'Being'].includes(typeOf(g, u)) && g.inst[u].attachedTo == null && !attachments(g, u).some((a) => !a.faceDown && isFlood(a.id)))
			if (!c.length) {
				g.queue.unshift({ kind: 'guide', entry: '1.06', why: `${nameOf(g, f.uid)} has nothing left to attach to`, pack: card(f.id).pack })
				return 'pause'
			}
			const best = Math.max(...c.map((u) => presence(g, u)))
			const tied = c.filter((u) => presence(g, u) === best)
			const p = tied.length === 1 ? tied : choose(g, job, key, tied, 1, `${title}: attach it to which card (tied for the highest presence)?`)
			if (!p) return 'wait'
			Object.assign(f, { attachedTo: p[0], zone: 'attached', owner: null, tokens: 0 })
			log(g, `${nameOf(g, f.uid)} is attached to ${nameOf(g, p[0])}.`)
			if (g.inst[p[0]].zone !== 'along') moveCard(g, p[0], 'along', r)
			return 'ok'
		}
		case 'guardian': {
			const me = job.src != null ? g.inst[job.src] : null
			if (!me) return 'ok'
			const isFeature = (u: number) => typeOf(g, u) === 'Feature'
			const c = candidates(g, s.act === 'exhaust' ? { words: ['feature'], active: true } : { words: ['feature'], exhausted: true }, job).filter(isFeature)
			if (!c.length) return 'ok'
			const least = Math.min(...c.map((u) => presence(g, u)))
			const tied = c.filter((u) => presence(g, u) === least)
			const dflt = tied.length === 1 ? tied : choose(g, job, key, tied, 1, `${title}: ${s.act} which feature (tied for the lowest presence)?`)
			if (!dflt) return 'wait'
			let u = dflt[0]
			const other = candidates(g, { words: ['feature'] }, job).filter((x) => isFeature(x) && x !== u && presence(g, x) <= me.progress && !(s.act === 'exhaust' && g.inst[x].exhausted))
			if (me.progress && other.length) {
				const p = job.picks[key + 'o']
				if (!p) {
					g.queue.unshift({ kind: 'choose', title: job.title, text: `It will ${s.act} ${nameOf(g, u)}. Choose another feature to affect that one instead: it costs progress on ${nameOf(g, me.uid)} equal to that feature's presence. Or choose none.`, options: other, min: 0, max: 1, key: key + 'o', ranger: r })
					return 'wait'
				}
				if (p.length) {
					u = p[0]
					const n = presence(g, u)
					me.progress -= n
					log(g, `${n} progress discarded from ${nameOf(g, me.uid)}.`)
				}
			}
			if (s.act === 'exhaust') {
				g.inst[u].exhausted = true
				log(g, `${nameOf(g, u)} is exhausted.`)
				return 'ok'
			}
			const on = g.rangers.map((R, k) => (R.token === u ? k : -1)).filter((k) => k >= 0)
			inline(g, () => {
				discardCard(g, u)
				for (const k of on) injure(g, k, 1)
			})
			return 'ok'
		}
		case 'veil': {
			// "Flip 1 path card facedown. It keeps any attachments.": tokens stay on it too (designer ruling)
			const c = inPlay(g).filter((i) => i.kind === 'path' && i.attachedTo == null && (i.zone === 'along' || i.zone === 'reach') && !(s.dark && illuminated(g, i.uid))).map((i) => i.uid)
			if (!c.length) return 'ok'
			const p = c.length === 1 ? c : choose(g, job, key, c, 1, s.dark ? 'Choose the path card that turns facedown. It is a feature with presence 2 until light reaches it.' : 'Choose the path card that turns facedown. It becomes an obstacle until someone identifies it.')
			if (!p) return 'wait'
			log(g, `${nameOf(g, p[0])} turns facedown.`)
			g.inst[p[0]].faceDown = true
			return 'ok'
		}
		case 'unveil':
			if (job.src != null) unveil(g, job.src, job)
			return 'ok'
		case 'holdExhausted': {
			const c = candidates(g, { path: true, exhausted: true }, job)
			if (!c.length) return 'ok'
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'choose', title: job.title, text: 'You may choose a path card to stay exhausted.', options: c, min: 0, max: 1, key, ranger: r })
				return 'wait'
			}
			if (p.length) {
				g.hold = p[0]
				log(g, `${nameOf(g, p[0])} will stay exhausted.`)
			}
			return 'ok'
		}
		case 'equipMission': {
			const i = job.src != null ? g.inst[job.src] : null
			if (!i) return 'ok'
			Object.assign(i, { zone: 'player', owner: r })
			log(g, `${rangerName(g, r)} equips ${nameOf(g, i.uid)}.`)
			if (equipUsed(g, r) > equipLimit(g, r)) g.queue.unshift({ kind: 'equip', ranger: r })
			return 'ok'
		}
		case 'biscuit': {
			const i = job.src != null ? g.inst[job.src] : null
			if (!i?.tokens) return 'ok'
			let to = g.rangers[r].roleUid
			if (s.to === 'human') {
				const c = candidates(g, { words: ['human'] }, job).filter((u) => !g.inst[u].biscuits)
				if (!c.length) {
					log(g, `${title}: there is no human without a biscuit.`)
					return 'ok'
				}
				const p = c.length === 1 ? c : choose(g, job, key, c, 1, `${title}: who gets a biscuit?`)
				if (!p) return 'wait'
				to = p[0]
			}
			i.tokens--
			g.inst[to].biscuits = (g.inst[to].biscuits ?? 0) + 1
			log(g, `1 biscuit goes to ${nameOf(g, to)}.`)
			if (s.to === 'human') addTokens(g, to, 'progress', hammock(g, r, to, 4))
			if (!i.tokens) emptied(g, i.uid)
			return 'ok'
		}
		case 'heir': {
			const u = job.that?.[0]
			if (u != null && g.inst[u] && u !== job.src && job.src != null && g.inst[u].kind !== 'location' && clearsBy(g, g.inst[u]) === 'progress') g.inst[u].heir = job.src
			return 'ok'
		}
		case 'unfriendly':
			if (job.src != null && g.inst[job.src]) {
				g.unfriendly = { ...g.unfriendly, [job.src]: s.turns }
				log(g, `${nameOf(g, job.src)} isn't friendly until the end of the next turn.`)
			}
			return 'ok'
		case 'takeShape': {
			const list = [...new Set(g.pathDiscard)].filter((id) => card(id).type === 'Being' && !fakeMatch(id, { words: ['human'] }))
			if (job.src == null || !g.inst[job.src]) return 'ok'
			if (!list.length) {
				log(g, `${title}: no non-human being in the path discard.`)
				return 'ok'
			}
			const p = list.length === 1 ? [0] : job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: 'Choose the being from the path discard whose shape it takes.', ranger: r, key, from: 'list', cards: list, options: list.map((_, k) => k), optional: false })
				return 'wait'
			}
			const id = list[p[0]]
			g.pathDiscard.splice(g.pathDiscard.indexOf(id), 1)
			const u = addInst(g, id, 'attached', null, 'path')
			Object.assign(g.inst[u], { attachedTo: job.src, faceDown: true, tokens: 0 })
			log(g, `${nameOf(g, job.src)} takes the shape of ${card(id).name}.`)
			return 'ok'
		}
		case 'dropShape': {
			const a = job.src != null ? shapeOf(g, job.src) : undefined
			if (!a) return 'ok'
			const is = (w: string) => (card(a.id).traits ?? '').toLowerCase().split('/').some((t) => t.trim() === w)
			const other: Ref = { r: 'choose', f: { words: ['being'], notSelf: true } }
			const steps: Step[] = []
			if (is('predator')) steps.push({ k: 'addTok', what: 'harm', amt: { n: 3 }, to: other })
			if (is('prey')) steps.push({ k: 'addTok', what: 'progress', amt: { n: 4 }, to: other })
			if (!steps.length) steps.push({ k: 'exhaust', to: { r: 'choose', f: { words: ['being'], notSelf: true, ready: true } } })
			log(g, `${card(a.id).name} is shuffled into the path deck.`)
			removeInst(g, a.uid, 'shuffle')
			g.jobs.splice(1, 0, { ...job, eff: { text: '', pre: [], steps, auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'collect': {
			if (job.src == null || !g.inst[job.src]) return 'ok'
			const list = collectable(g, job.src, !!s.twin)
			if (!list.length) {
				log(g, `${title}: no being in the path discard to attach.`)
				return 'ok'
			}
			const p = list.length === 1 ? [0] : job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: s.twin ? 'Attach which being from the path discard? The being in play with its name gets 2 progress.' : 'Attach which being from the path discard?', ranger: r, key, from: 'list', cards: list, options: list.map((_, k) => k), optional: false })
				return 'wait'
			}
			const id = list[p[0]]
			const twins = s.twin ? beingsNamed(g, card(id).name) : []
			const to = twins.length > 1 ? choose(g, job, `${key}twin`, twins, 1, `Add 2 progress to which ${card(id).name}?`) : twins
			if (!to) return 'wait'
			g.pathDiscard.splice(g.pathDiscard.indexOf(id), 1)
			const u = addInst(g, id, 'attached', null, 'path')
			Object.assign(g.inst[u], { attachedTo: job.src, faceDown: true, tokens: 0 })
			log(g, `${card(id).name} is attached facedown to ${nameOf(g, job.src)}.`)
			if (to.length) {
				g.inst[job.src].tokens++
				addTokens(g, to[0], 'progress', hammock(g, r, to[0], 2))
			}
			return 'ok'
		}
		case 'salvage': {
			const pile = s.from != null ? g.rangers[s.from].discard : []
			if (job.src == null || !g.inst[job.src] || s.id == null || !pile.includes(s.id)) return 'ok'
			if (!job.picks[key]) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: `${card(s.id).name} was discarded. Attach it to ${nameOf(g, job.src)}, facedown? You can commit it to a test later.`, ranger: r, key, from: 'list', cards: [s.id], options: [0], optional: true })
				return 'wait'
			}
			if (job.picks[key][0] < 0) return 'ok'
			pile.splice(pile.lastIndexOf(s.id), 1)
			const u = addInst(g, s.id, 'attached', g.inst[job.src].owner, 'ranger')
			Object.assign(g.inst[u], { attachedTo: job.src, deckOf: s.from, faceDown: true, tokens: 0 })
			log(g, `${card(s.id).name} is attached facedown to ${nameOf(g, job.src)}.`)
			return 'ok'
		}
		case 'drum': {
			const drum = job.src != null ? g.inst[job.src] : null
			const by = g.lastTest?.ranger
			if (!drum || drum.exhausted || drum.tokens < 1 || by == null) return 'ok'
			// the effects with the revealed icon resolve anyway
			const list = (g.chal?.order ?? [])
				.filter((u) => g.inst[u] && !g.inst[u].exhausted && typeOf(g, u) === 'Being' && !g.hush?.includes(u))
				.flatMap((u) => (['sun', 'mountain', 'crest'] as Sym[]).filter((y) => !g.chal?.icons?.includes(y)).flatMap((y) => challengeOf(g, u, y).map((e) => ({ u, y, e }))))
			if (!list.length) return 'ok'
			if (!job.picks[key]) {
				job.option = undefined
				const options = [...list.map((x) => `${nameOf(g, x.u)} ${SYM_LABEL[x.y]} ${x.e.text}`), 'Not now']
				g.queue.unshift({ kind: 'ask', title: job.title, text: `${SYM_LABEL[g.lastTest!.symbol]} was revealed. Exhaust ${nameOf(g, drum.uid)} and use 1 beat to resolve another challenge effect too?`, ranger: r, yes: options[0], options, cards: [...list.map((x) => g.inst[x.u].id), null] })
				job.picks[key] = [-1]
				return 'wait'
			}
			const x = list[job.option ?? list.length]
			job.option = undefined
			job.asked = undefined
			if (!x) return 'ok'
			drum.exhausted = true
			drum.tokens--
			usedToken(g, drum.uid, r)
			log(g, `${rangerName(g, r)} uses ${nameOf(g, drum.uid)}: ${nameOf(g, x.u)} ${SYM_LABEL[x.y]} resolves too.`)
			// after the effects of the revealed icon
			const n = g.jobs.length
			challengeJobs(g, x.y, [x.u], { ranger: by, effort: job.effort, target: job.target }, x.e.text)
			const more = g.jobs.splice(n)
			const end = g.jobs.findIndex((j) => j.sys === 'finishTest')
			g.jobs.splice(end < 0 ? g.jobs.length : end, 0, ...more)
			return 'ok'
		}
		case 'sway': {
			const u = job.target
			// like any challenge effect: not once the being is gone or exhausted
			if (u == null || !g.inst[u] || g.inst[u].exhausted || g.hush?.includes(u)) return 'ok'
			const shown = g.chal?.icons ?? []
			const list = (['sun', 'mountain', 'crest'] as Sym[])
				.sort((a, b) => Number(shown.includes(b)) - Number(shown.includes(a)))
				.flatMap((y) => challengeOf(g, u, y).map((e) => ({ y, e })))
				.filter((x) => !s.done.includes(x.y + x.e.text))
			if (!list.length) return 'ok'
			if (!job.picks[key]) {
				job.option = undefined
				const options = [...list.map((x) => `${SYM_LABEL[x.y]} ${x.e.text}`), s.done.length ? 'No more' : 'None of them']
				g.queue.unshift({ kind: 'ask', title: job.title, text: `${shown.map((y) => SYM_LABEL[y]).join(' and ')} was revealed. Which challenge effect of ${nameOf(g, u)} resolves${s.done.length ? ' next' : ''}?`, ranger: r, yes: options[0], options, cards: [...list.map(() => g.inst[u].id), null] })
				job.picks[key] = [-1]
				return 'wait'
			}
			const x = list[job.option ?? list.length]
			job.option = undefined
			job.asked = undefined
			if (!x) {
				if (!s.done.length) log(g, `${rangerName(g, r)} uses ${title}: no challenge effect of ${nameOf(g, u)} resolves.`)
				return 'ok'
			}
			// that effect next, then ask about the rest
			const n = g.jobs.length
			challengeJobs(g, x.y, [u], { ranger: r, effort: job.effort, target: u }, x.e.text)
			addJob(g, { title: job.title, eff: { text: '', pre: [], steps: [{ k: 'sway', done: [...s.done, x.y + x.e.text] }], auto: true }, src: null, ranger: r, effort: job.effort, target: u })
			g.jobs.splice(1, 0, ...g.jobs.splice(n))
			return 'ok'
		}
		case 'goForth': {
			const able = g.rangers.filter(canTest).map((R) => R.roleUid)
			const p = able.length < 2 ? able : choose(g, job, key, able, 1, 'which Ranger performs a test?')
			if (!p) return 'wait'
			const who = g.rangers.findIndex((R) => R.roleUid === p[0])
			if (who < 0) return 'ok'
			g.bonus = { ranger: who, bold: r }
			log(g, `${rangerName(g, who)} may perform a test now, at double difficulty.`)
			return 'ok'
		}
		case 'consult': {
			job.that = []
			const pairs = (job.src != null ? collected(g, job.src) : []).map((a) => ({ a, to: kin(g, a.id) })).filter((x) => x.to.length)
			if (!pairs.length) {
				log(g, `${title}: no attached card shares a trait with a being in play.`)
				return 'ok'
			}
			const p = pairs.length === 1 ? [0] : job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: 'Shuffle which attached card into the path deck? A being that shares a trait with it gets 3 progress and is exhausted.', ranger: r, key, from: 'list', cards: pairs.map((x) => x.a.id), options: pairs.map((_, k) => k), optional: false })
				return 'wait'
			}
			const { a, to } = pairs[p[0]]
			const t = to.length === 1 ? to : choose(g, job, `${key}kin`, to, 1, `Add 3 progress to which being that shares a trait with ${card(a.id).name}, and exhaust it?`)
			if (!t) return 'wait'
			log(g, `${card(a.id).name} is shuffled into the path deck.`)
			removeInst(g, a.uid, 'shuffle')
			job.that = t
			return 'ok'
		}
		case 'topCard': {
			const id = g.pathDeck[0]
			if (!id) {
				log(g, 'The path deck is empty.')
				return 'ok'
			}
			const c = card(id)
			const n = typeof c.presence === 'number' ? c.presence : 0
			const to = candidates(g, { path: true }, job).filter((u) => n > 0 && typeOf(g, u) === c.type)
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift(
					to.length
						? { kind: 'choose', title: job.title, text: `The top card of the path deck is ${c.name} (${c.type}, presence ${n}). Add ${n} progress to which ${c.type.toLowerCase()} in play?`, options: to, min: 1, max: 1, key, ranger: r }
						: { kind: 'ask', title: job.title, text: `The top card of the path deck is ${c.name}${n ? `, and no other ${c.type.toLowerCase()} is in play` : ', with no presence to add'}.`, ranger: r, options: ['OK'], cards: [id] },
				)
				if (!to.length) job.picks[key] = [-1]
				return 'wait'
			}
			job.asked = undefined
			job.option = undefined
			log(g, `${rangerName(g, r)} looks at the top card of the path deck.`)
			if (p[0] >= 0) addTokens(g, p[0], 'progress', hammock(g, r, p[0], n))
			return 'ok'
		}
		case 'testFatigueUnder': {
			const R = g.rangers[r]
			const n = Math.min(g.testFatigue?.[r] ?? 0, R.fatigue.length)
			if (!n) return 'ok'
			R.deck.push(...R.fatigue.splice(R.fatigue.length - n, n))
			g.testFatigue = { ...g.testFatigue, [r]: 0 }
			log(g, `${R.name} places ${n} fatigue on the bottom of their deck.`)
			return 'ok'
		}
		case 'restack': {
			const n = Math.min(job.lastAmt ?? 0, g.rangers[r].hand.length)
			if (n) g.jobs.splice(1, 0, { ...job, eff: { text: '', pre: [], steps: Array.from({ length: n }, () => ({ k: 'handToFatigue' }) as Step), auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'taleEnergy': {
			const c = job.played ? card(job.played) : null
			if (!c?.aspect || !/\bTale\b/.test(c.traits ?? '')) return 'ok'
			g.rangers[r].energy[c.aspect]++
			log(g, `${rangerName(g, r)} gains 1 ${c.aspect}.`)
			return 'ok'
		}
		case 'decideTravel':
			if (s.bus) g.bus = s.bus
			decideTravel(g)
			return 'ok'
		case 'travelOn':
			travelPhase(g)
			return 'ok'
		case 'goOn':
			goTo(g, s.to, s.path, false)
			return 'ok'
		case 'effigy': {
			const up = standing(g).filter((i) => !i.exhausted)
			const may = s.act === 'soothe'
			if (!up.length) {
				log(g, `${title}: there is no ready effigy.`)
				return 'ok'
			}
			const ask = may ? 'You may exhaust an effigy to soothe 1 fatigue.' : 'Exhaust which effigy? Its presence is added to your effort.'
			const k = up.length > 1 || may ? askCard(g, job, key, r, ask, up.map((i) => i.id), may) : 0
			if (k === null) return 'wait'
			const e = up[k]
			if (!e) return 'ok'
			e.exhausted = true
			log(g, `The effigy of ${nameOf(g, e.uid)} is exhausted.`)
			if (may) soothe(g, r, 1)
			else if (job.src != null && g.inst[job.src]) addTokens(g, job.src, 'progress', job.effort + presence(g, e.uid))
			return 'ok'
		}
		case 'fogBack': {
			const i = job.src != null ? g.inst[job.src] : null
			if (i?.clearing) i.fogBack = true
			return 'ok'
		}
		case 'studyRift': {
			const i = job.src != null ? g.inst[job.src] : undefined
			if (!i?.beats?.length) {
				log(g, `${title}: no challenge card is attached.`)
				return 'ok'
			}
			// the cards looked at stay the same while you choose; each one tapped is discarded
			const seen = (job.picks[key + 'seen'] ??= shuffle([...i.beats], g.rng).slice(0, Math.max(0, job.effort)))
			if (job.picks[key]) {
				const c = seen[job.option ?? (job.asked === false ? 1 : 0)]
				job.option = undefined
				job.asked = undefined
				delete job.picks[key]
				if (c == null) return 'ok'
				seen.splice(seen.indexOf(c), 1)
				log(g, `A challenge card (${SYM_LABEL[CHALLENGE[c].symbol]}) is discarded from ${nameOf(g, i.uid)}.`)
				dropBeat(g, i, i.beats.indexOf(c))
			}
			if (!seen.length) return 'ok'
			const options = [...seen.map((c) => `Discard ${SYM_LABEL[CHALLENGE[c].symbol]} ${CHALLENGE[c].symbol}`), 'Done']
			g.queue.unshift({ kind: 'ask', title, text: 'Tap each challenge card you want to discard. The others stay attached, facedown.', ranger: r, yes: options[0], options, faces: [...seen, null] })
			job.picks[key] = [-1]
			return 'wait'
		}
		case 'tenebraeTo': {
			const t = inPlay(g).find((i) => i.id === TENEBRAE)
			const rift = inPlay(g).find((i) => i.id === RIFT)
			if (!t || (s.area === 'rift' && !rift)) return 'ok'
			let area = s.area === 'rift' ? areaOf(g, rift!.uid) : ''
			if (!area) {
				// each area is shown as its card: the location for along the way, a role for within reach
				const areas = ['along', ...g.rangers.map((_, k) => `reach:${k}`)]
				const cardOf = (a: string) => (a === 'along' ? g.location : g.rangers[Number(a.slice(6))].roleUid)
				const top = Math.max(...areas.map((a) => pathIn(g, a)))
				const most = areas.filter((a) => pathIn(g, a) === top)
				const p = most.length > 1 ? choose(g, job, key, most.map(cardOf), 1, `${title}: these areas have the most path cards (${top}). Where does ${nameOf(g, t.uid)} go? (The location = along the way, a role = within that Ranger's reach.)`) : [cardOf(most[0])]
				if (!p) return 'wait'
				area = most.find((a) => cardOf(a) === p[0]) ?? most[0]
			}
			if (area === areaOf(g, t.uid)) log(g, `${nameOf(g, t.uid)} is already there.`)
			else if (area === 'along') moveCard(g, t.uid, 'along', r)
			else if (area.startsWith('reach:')) moveCard(g, t.uid, 'reach', Number(area.slice(6)))
			return 'ok'
		}
		case 'shimmer': {
			if (s.act === 'place') {
				if (card(g.inst[g.location].id).pivotal) return 'ok'
				const id = g.rangers[r].deck.shift()
				if (!id) return 'ok'
				Object.assign(g.inst[addInst(g, id, 'reach', r, 'ranger')], { deckOf: r, faceDown: true, shimmer: true, tokens: 0 })
				log(g, `${title}: the top card of ${rangerName(g, r)}'s deck is a shimmer within reach.`)
				return 'ok'
			}
			if (s.act === 'aside') {
				const m = mission(g, TRUE_COLORS + 'A')
				const i = job.target != null ? g.inst[job.target] : undefined
				if (!m || !i?.shimmer) return 'ok'
				m.prey = [...(m.prey ?? []), i.id]
				removeInst(g, i.uid, 'collection')
				log(g, `${nameOf(g, m.uid)}: a shimmer is set aside (${m.prey.length} of ${2 * nRangers(g)}).`)
				return 'ok'
			}
			const c = zoneCards(g, 'reach', r).filter((i) => veiled(g, i.uid) === 'shimmer').map((i) => i.uid)
			if (!c.length) return 'ok'
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'choose', title, text: c.length > 1 ? 'Tap the shimmers you draw. Each one you leave costs 1 fatigue.' : 'Tap the shimmer to draw it, or leave it for 1 fatigue.', options: c, min: 0, max: c.length, key, ranger: r })
				return 'wait'
			}
			for (const u of p) {
				removeInst(g, u, 'hand')
				log(g, `${rangerName(g, r)} draws a shimmer.`)
			}
			inline(g, () => {
				for (let n = c.filter((u) => !p.includes(u)).length; n > 0 && !g.ended; n--) sufferFatigue(g, r, 1, title)
			})
			return 'ok'
		}
		case 'riftLook': {
			const m = mission(g, OTHER_SIDE + 'B')
			const rift = inPlay(g).find((i) => i.id === RIFT)
			if (!m || m.told || !rift || !inPlay(g).some((i) => i.id === TENEBRAE)) return 'ok'
			if ((rift.beats?.length ?? 0) < 3) {
				log(g, `${title}: ${nameOf(g, rift.uid)} has fewer than 3 challenge cards.`)
				return 'ok'
			}
			const seen = (job.picks[key + 'seen'] ??= shuffle([...rift.beats!], g.rng).slice(0, 3))
			const same = seen.every((c) => CHALLENGE[c].symbol === CHALLENGE[seen[0]].symbol)
			if (!job.picks[key]) {
				job.picks[key] = [-1]
				const options = seen.map((c) => `${SYM_LABEL[CHALLENGE[c].symbol]} ${CHALLENGE[c].symbol}`)
				g.queue.unshift({ kind: 'ask', title, text: same ? 'All 3 have the same icon! Tap a card to go on.' : 'These 3 don\'t all have the same icon. They go back facedown. Tap a card to go on.', ranger: r, yes: options[0], options, faces: seen })
				return 'wait'
			}
			job.option = undefined
			job.asked = undefined
			if (same) {
				m.told = true
				missionEntry(g, '1.237', `${nameOf(g, m.uid)}: 3 challenge cards with the same icon (${shortDays(g, m)})`, false, 'SoS')
			}
			return 'ok'
		}
		case 'mission':
			return missionStep(g, s.act, job, key)
		case 'guideDo':
			return guideStep(g, s.d, job, key)
		case 'queueBack':
			g.queue.push(...s.queue)
			return 'pause'
		case 'manual':
			if (!s.text.trim()) return 'ok'
			g.queue.unshift({ kind: 'manual', title: job.title, text: s.text, ranger: r })
			return 'pause'
	}
}

/** The being facedown under The Shapeshifter. */
const shapeOf = (g: Game, uid: number) => attachments(g, uid).find((a) => a.faceDown && a.kind === 'path')
/** The path cards facedown under a gear (Zoological Recorder, Zoological Compendium). */
const collected = (g: Game, uid: number) => attachments(g, uid).filter((a) => a.faceDown && a.kind === 'path')
const beings = (g: Game) => inPlay(g).filter((i) => typeOf(g, i.uid) === 'Being').map((i) => i.uid)
const beingsNamed = (g: Game, name: string) => beings(g).filter((u) => nameOf(g, u) === name)
/** Beings in play that share a trait with a card. */
const kin = (g: Game, id: string) => {
	const tr = (card(id).traits ?? '').toLowerCase().split('/').map((t) => t.trim()).filter(Boolean)
	return beings(g).filter((u) => traitsOf(g, u).some((t) => tr.includes(t)))
}
/** Beings in the path discard that gear can take: named like a being in play and like none attached (`twin`), or any non-human. */
function collectable(g: Game, uid: number, twin: boolean): string[] {
	const list = [...new Set(g.pathDiscard)].filter((id) => card(id).type === 'Being')
	if (!twin) return list.filter((id) => !fakeMatch(id, { words: ['human'] }))
	const had = collected(g, uid).map((a) => card(a.id).name)
	return list.filter((id) => !had.includes(card(id).name) && beingsNamed(g, card(id).name).length > 0)
}
/** Is this effect something a Ranger does (their cards, their tests), rather than a path card's own doing? */
function byRanger(g: Game, job: Job): boolean {
	const k = job.src != null ? g.inst[job.src]?.kind : undefined
	return !job.chal && (k === undefined || k === 'ranger' || k === 'role' || job.effort > 0)
}
/** Memlev Hammock, deployed: 1 more progress when you add it to a being, 1 less to a feature. */
function hammock(g: Game, r: number, uid: number, n: number): number {
	if (n <= 0 || !g.inst[uid]) return n
	const up = zoneCards(g, 'player', r).filter((i) => !i.exhausted && /When you add 1 or more \[progress\] to a being, increase the \[progress\] added by 1/i.test(flat(i.id))).length
	const ty = typeOf(g, uid)
	return Math.max(0, n + (ty === 'Being' ? up : ty === 'Feature' ? -up : 0))
}

/** Copies of a card not on the table, in the path deck or in its discard. */
function spare(g: Game, id: string): number {
	const used = [...g.pathDeck, ...g.pathDiscard, ...Object.values(g.decks ?? {}).flat(), ...Object.values(g.inst).map((i) => i.id), ...heldAside(g)].filter((x) => x === id).length
	return (card(id).qty ?? 1) - used
}
/** Cards of a set that can be taken: from the box, or (rulebook, Search) from the path deck and discard if they're in there. */
const takeable = (g: Game, set: string) => [...new Set(setAll(g, set))].filter((id) => !isPathMoment(id) && (spare(g, id) > 0 || g.pathDeck.includes(id) || g.pathDiscard.includes(id)))
function takeCopy(g: Game, id: string) {
	if (spare(g, id) > 0) return
	const inDeck = g.pathDeck.includes(id)
	const pile = inDeck ? g.pathDeck : g.pathDiscard
	pile.splice(pile.indexOf(id), 1)
	if (inDeck) g.pathDeck = shuffle(g.pathDeck, g.rng)
}
const STARTING_SETS = ['Artisan', 'Forager', 'Shepherd', 'Traveler', 'Tale Spinner', 'Artificer', 'Conciliator', 'Explorer', 'Shaper', 'Spirit Speaker']
/** Starting cards of these types (core, and Stewards of the Valley when it's in the campaign) left in the collection that this Ranger meets the aspect requirement for (2 copies of each in the box). */
function startingCards(g: Game, r: number, types: string[], not: string): string[] {
	const R = g.rangers[r]
	const owned = g.rangers.flatMap((x) => x.deckList)
	return Object.values(CARDS)
		.filter((c) => types.includes(c.type) && c.back === 'player' && (c.pack === 'Core' || (c.pack === 'SoV' && !!g.packs?.includes('SoV'))) && STARTING_SETS.includes(c.set) && c.id !== not && (!c.aspect || !c.level || R.aspects[c.aspect] >= c.level) && owned.filter((x) => x === c.id).length < 2)
		.sort((a, b) => STARTING_SETS.indexOf(a.set) - STARTING_SETS.indexOf(b.set) || a.name.localeCompare(b.name))
		.map((c) => c.id)
}

/** Jobs added by `f` run right after the one being carried out, before the rest of the turn. */
function inline(g: Game, f: () => void) {
	const rest = g.jobs
	const now = rest[0]
	g.jobs = now ? [now] : []
	f()
	if (g.ended) return
	const added = g.jobs.filter((j) => j !== now)
	g.jobs = rest
	g.jobs.splice(1, 0, ...added)
}
/** Yes / no question in the middle of an effect. null = waiting for the answer. */
function askOnce(g: Game, job: Job, key: string, title: string, yes: string, no: string): boolean | null {
	const p = job.picks[key]
	if (p && p[0] >= 0) return p[0] === 1
	if (p) {
		job.picks[key] = [job.asked === false ? 0 : 1]
		job.asked = job.was
		job.was = undefined
		return job.picks[key][0] === 1
	}
	job.was = job.asked
	job.asked = undefined
	g.queue.unshift({ kind: 'ask', title, text: 'Choose one:', ranger: job.ranger, yes, no })
	job.picks[key] = [-1]
	return null
}
function askNumber(g: Game, job: Job, key: string, text: string, min: number, max: number): number | null {
	const p = job.picks[key]
	if (p && p[0] >= 0) return p[0]
	if (p) {
		const n = min + (job.option ?? 0)
		job.picks[key] = [n]
		job.option = undefined
		job.asked = job.was
		job.was = undefined
		return n
	}
	job.was = job.asked
	job.option = undefined
	const opts = Array.from({ length: max - min + 1 }, (_, k) => String(min + k))
	g.queue.unshift({ kind: 'ask', title: job.title, text, ranger: job.ranger, yes: opts[0], options: opts })
	job.picks[key] = [-1]
	return null
}
/** Phonoscopic Headset: "Exhaust: When a Ranger scouts, increase the number of cards scouted by 1." */
function scouted(g: Game, job: Job, key: string, n: number): number | null {
	const h = n > 0 ? zoneCards(g, 'player').find((i) => !i.exhausted && /Exhaust: When a Ranger scouts, increase the number of cards scouted by 1/i.test(flat(i.id))) : undefined
	if (!h) return n
	const yes = askOnce(g, job, key + 'h', job.title, `Exhaust ${nameOf(g, h.uid)}: scout ${n + 1} instead of ${n}`, `Scout ${n}`)
	if (yes === null) return null
	if (!yes) return n
	h.exhausted = true
	log(g, `${nameOf(g, h.uid)}: 1 more card scouted.`)
	return n + 1
}

/** The Tale of Two Rivers: does this effect scout and draw from Ranger k's fatigue stack? Asked once for the whole effect; null = waiting. */
function twoRivers(g: Game, job: Job, k: number): boolean | null {
	if (job.rivers?.some((x) => x.r === k)) return true
	if (!g.rangers[k].fatigue.length) return false
	const seen = new Set<string>()
	for (let by = 0; by < nRangers(g); by++)
		for (const { id, via } of momentSources(g, by)) {
			const key = `rivers${k}:${by}:${via ?? ''}`
			if (id !== RIVERS || seen.has(key)) continue
			seen.add(key)
			const whose = nRangers(g) > 1 ? `${rangerName(g, k)}'s` : 'your'
			const yes = askOnce(g, job, key, `${card(id).name}: ${job.title}`, `Play ${card(id).name}${viaText(g, via)}: use ${whose} fatigue stack instead of ${whose} deck`, 'Not now')
			if (yes === null) {
				const q = g.queue[0]
				if (q.kind === 'ask') q.ranger = by
				return null
			}
			if (!yes || !payFor(g, by, id, via)) continue
			job.rivers = [...(job.rivers ?? []), { r: k, by, via }]
			// "Then, if that Ranger has 5 or more fatigue …": once the whole effect is done
			if (!job.eff.steps.some((s) => s.k === 'riversEnd')) job.eff = { ...job.eff, steps: [...job.eff.steps, { k: 'riversEnd' }] }
			return true
		}
	return false
}
const traitList = (id: string) => (card(id).traits ?? '').split('/').map((t) => t.trim()).filter(Boolean)
/** The Best Teacher: the moments Ranger k can find, in order: their deck, then their discard from the top (not the one `by` is playing). */
function lessons(g: Game, k: number, by: number): { id: string; from: 'deck' | 'discard'; at: number }[] {
	const R = g.rangers[k]
	const now = k === by ? R.discard.lastIndexOf(TEACHER) : -1
	const moment = (x: { id: string }) => card(x.id).type === 'Moment' && traitList(x.id).length > 0
	return [...R.deck.map((id, at) => ({ id, from: 'deck' as const, at })).filter(moment), ...R.discard.map((id, at) => ({ id, from: 'discard' as const, at })).filter((x) => x.at !== now && moment(x)).reverse()]
}

// ---------------------------------------------------------------- playing moments from elsewhere (Perfect Recall, Reverb Locket)

/** undefined: from hand; 'recall': with Perfect Recall, from the discard; a number: the Reverb Locket it's attached to. */
type Via = 'recall' | number | undefined
interface MomentSource {
	id: string
	via: Via
	hand?: number
	cost: number
	a: Aspect
}
const RECALL = '01006'
const NEEDLE_MOSS = '03014'
const CELL_RECYCLER = '03025'
const ALLOY_RECYCLER = '03007'
const DRUM = '03048'
const OCARINA = '03064'
const INFLUENTIAL = '03030'
const CONDUCTOR = '03035'
const GO_FORTH = '03061'
const TEACHER = '03004'
const ROUTE = '03018'
const RIVERS = '03062'
/** Has energy for a test (Go Forth, Fearless Ranger). */
const canTest = (R: Game['rangers'][number]) => ASPECTS.some((a) => R.energy[a] > 0)
const BRIGHTFRUIT = '03204'
const isManifestation = (id: string) => /^Manifestation\b/.test(flat(id))
const isConduit = (i: Inst) => /\bConduit\b/.test(card(i.id).text?.split('\n')[0] ?? '')
/** A conduit with a token (undefined: none needed; null: needed but there is none). */
function conduitFor(g: Game, r: number, id: string): Inst | undefined | null {
	if (!isManifestation(id)) return undefined
	return zoneCards(g, 'player', r).find((i) => isConduit(i) && i.tokens > 0) ?? null
}
function spendConduit(g: Game, r: number, id: string) {
	const c = conduitFor(g, r, id)
	if (!c) return
	c.tokens--
	fire(g, { e: 'conduit', ranger: r, n: 1 })
}
/** Moments in the discard that Perfect Recall can play now (`responses`: the ones that wait for their moment). */
export function recallable(g: Game, r: number, responses: boolean): string[] {
	const R = g.rangers[r]
	return [...new Set(R.discard)].filter((id) => {
		const c = card(id)
		if (c.type !== 'Moment' || id === RECALL || typeof c.cost !== 'number' || c.cost > R.energy.FOC || isResponse(id) !== responses || conduitFor(g, r, id) === null) return false
		const t = parsedOf(id).tests[0]
		return !t || R.energy[t.aspect] - (t.aspect === 'FOC' ? c.cost : 0) > 0
	})
}
/** Every Response moment a Ranger could play right now: from hand, with Perfect Recall, or attached to a Reverb Locket. */
function momentSources(g: Game, k: number): MomentSource[] {
	const R = g.rangers[k]
	const out: MomentSource[] = []
	const add = (id: string, via: Via, a: Aspect, hand?: number) => {
		const c = card(id)
		const cost = typeof c.cost === 'number' ? c.cost : 0
		if (c.type === 'Moment' && isResponse(id) && R.energy[a] >= cost && conduitFor(g, k, id) !== null) out.push({ id, via, hand, cost, a })
	}
	R.hand.forEach((id, h) => add(id, undefined, card(id).aspect ?? 'AWA', h))
	if (R.hand.includes(RECALL)) for (const id of recallable(g, k, true)) add(id, 'recall', 'FOC')
	for (const i of zoneCards(g, 'player', k)) {
		if (i.exhausted || i.tokens < 1 || !P(g, i.uid).abilities.some((a) => a.effect.steps.some((x) => x.k === 'playAttached'))) continue
		for (const m of attachments(g, i.uid)) if (typeof card(m.id).cost === 'number') add(m.id, i.uid, card(m.id).aspect ?? 'AWA')
	}
	return out
}
const viaText = (g: Game, via: Via) => (via === undefined ? '' : via === 'recall' ? ` with ${card(RECALL).name}` : ` from ${nameOf(g, via)}`)
/** Pays for a Response moment and puts it where it goes. False: it can't be played any more. */
function payFor(g: Game, k: number, id: string, via: Via): boolean {
	const x = momentSources(g, k).find((s) => s.id === id && s.via === via)
	if (!x) return false
	const R = g.rangers[k]
	R.energy[x.a] -= x.cost
	spendConduit(g, k, id)
	if (via === undefined) R.discard.push(...R.hand.splice(R.hand.indexOf(id), 1))
	else if (via === 'recall') R.discard.push(...R.hand.splice(R.hand.indexOf(RECALL), 1))
	else {
		g.inst[via].exhausted = true
		g.inst[via].tokens--
		usedToken(g, via, k)
	}
	log(g, `${R.name} plays ${card(id).name}${viaText(g, via)}${x.cost ? ` (${x.cost} ${x.a})` : ''}.`)
	return true
}
/** A moment's effects, once it's paid for. */
function resolveMoment(g: Game, r: number, id: string, target: number | null = null, x = 0) {
	const c = card(id)
	for (const i of zoneCards(g, 'player', r))
		if (/After you play a moment, soothe 1 fatigue/i.test(flat(i.id))) addJob(g, { title: nameOf(g, i.uid), eff: effectOf('Soothe 1 fatigue.'), src: i.uid, ranger: r })
	const p = parsedOf(id)
	const effs: Effect[] = p.choice
		? [p.choice]
		: [...p.abilities.filter((a) => a.kind !== 'other').map((a) => a.effect), ...p.other.filter((l) => !/^(Manifestation|Choose one|(?:Objective|Aspiration) \()/i.test(l)).map((l) => effectOf(l.replace(/^Response:\s*When [^,]+,\s*/i, '')))]
	for (const e of effs) addJob(g, { title: c.name, eff: e, src: null, ranger: r, effort: x })
	p.tests.forEach((t, k) => addJob(g, { title: c.name, eff: { text: t.raw, pre: [], steps: [{ k: 'cardTest', id, i: k }], auto: true }, src: null, ranger: r }))
	fire(g, { e: 'play', ranger: r, type: 'moment', target, id })
}
/** "Attach to a being within reach (of any Ranger)." */
function inReachOf(g: Game, k: number, id: string, uid: number): boolean {
	const m = flat(id).match(/^Attach to an? \w+ within reach( of any Ranger)?/i)
	const i = g.inst[uid]
	return !m || (i?.zone === 'reach' && (!!m[1] || i.owner === k))
}
/** Cards an attachment can go on, for Ranger k. */
function attachTargets(g: Game, k: number, id: string): number[] {
	const t = flat(id)
	if (/Attach to your role/i.test(t)) return [g.rangers[k].roleUid]
	const f: Filter = { ...attachesTo(t), ...(/one of your equipped/i.test(t) ? { mine: true } : {}) }
	return inPlay(g)
		.filter((i) => matches(g, i.uid, f, { src: null, ranger: k, target: null, that: null }) && (!/Attach to [^.]*equipped/i.test(t) || i.zone === 'player') && inReachOf(g, k, id, i.uid) && (!isSpirit(g, i.uid) || /\bSpiritual\b/.test(card(id).traits ?? '')))
		.map((i) => i.uid)
}
function attachRangerCard(g: Game, r: number, id: string, host: number) {
	const uid = addInst(g, id, 'attached', null, 'ranger')
	g.inst[uid].deckOf = r
	g.inst[uid].attachedTo = host
	g.inst[uid].owner = g.inst[host]?.owner ?? null
	log(g, `${card(id).name} is attached to ${nameOf(g, host)}.`)
	if (card(id).type !== 'Attachment') return
	const wp = flat(id).match(/When you play this attachment, (.+?\.)/i)
	if (wp) addJob(g, { title: card(id).name, eff: effectOf(wp[1]), src: uid, ranger: r })
	// Root Snare: "Attach to a feature, and add 2[progress] to it."
	const ap = flat(id).match(/Attach to an? \w+, and add (\d+) ?\[progress\] to it/i)
	if (ap) addTokens(g, host, 'progress', hammock(g, r, host, Number(ap[1])))
}
const CLAY = '03034'
const ESSAYS = '03010'
const GRATITUDE = '03201'
const NO_FEAR = '03028'
const VALOR = '03058'
const DEEPER = '03012'
/** What a gear asks for when it's played: a moment (Reverb Locket), an aspect (Infusion Canteen), room to equip it. */
function gearPlayed(g: Game, r: number, uid: number) {
	const t = flat(g.inst[uid].id)
	const ask = (step: Step) => addJob(g, { title: nameOf(g, uid), eff: { text: '', pre: [], steps: [step], auto: true }, src: uid, ranger: r })
	if (/When you play this gear, attach a moment to it from your hand/i.test(t)) ask({ k: 'attachMoment' })
	if (/When you play this gear, choose an aspect/i.test(t)) ask({ k: 'pickAspect' })
	if (equipUsed(g, r) > equipLimit(g, r)) g.queue.unshift({ kind: 'equip', ranger: r })
}

// ---------------------------------------------------------------- cancelling (Calming Presence, Nidocyte Sentinel, Paratrepsis Whistle, Safeguard)

/** A challenge effect is about to resolve: may a card cancel it? null = waiting for the answer. */
function guardChallenge(g: Game, job: Job): boolean | null {
	const u = job.src
	if (job.cid == null || u == null || !g.inst[u] || (!job.chal && g.inst[u].kind !== 'weather')) return false
	g.chal = g.chal ?? { asked: [], done: [] }
	if (g.chal.asked.includes(job.cid)) return false
	for (const a of attachments(g, u)) {
		if (a.faceDown || a.kind !== 'ranger') continue
		const t = flat(a.id)
		const calm = t.match(/Before a challenge effect on the attached card would resolve, you may discard (\d+) ?\[progress\] from it to cancel/i)
		const alarm = t.match(/Use (\d+) \w+: When a challenge effect on the attached being would resolve, cancel that effect/i)
		if (!(calm && g.inst[u].progress >= Number(calm[1])) && !(alarm && a.tokens >= Number(alarm[1]))) continue
		const yes = askOnce(g, job, `guard${a.uid}`, `${job.title}: ${job.eff.text}`, calm ? `${nameOf(g, a.uid)}: discard ${calm[1]} progress from ${nameOf(g, u)} to cancel it` : `Use ${nameOf(g, a.uid)} to cancel it`, 'Let it resolve')
		if (yes === null) return null
		if (!yes) continue
		if (calm) g.inst[u].progress -= Number(calm[1])
		else a.tokens -= Number(alarm![1])
		log(g, `${nameOf(g, a.uid)} cancels ${job.title}.`)
		return true
	}
	// Extraspatial Veil: "Use 1 shift: Before a challenge effect on the weather would resolve, cancel that effect."
	if (g.inst[u].kind === 'weather')
		for (const v of zoneCards(g, 'player')) {
			if (v.id !== VEIL || v.faceDown || v.tokens < 1) continue
			const yes = askOnce(g, job, `guard${v.uid}`, `${job.title}: ${job.eff.text}`, `${nameOf(g, v.uid)}: use 1 shift to cancel it`, `${nameOf(g, u)}: let it resolve`)
			if (yes === null) {
				if (g.queue[0]?.kind === 'ask' && v.owner != null) g.queue[0].ranger = v.owner
				return null
			}
			if (!yes) continue
			v.tokens--
			log(g, `${nameOf(g, v.uid)} cancels ${job.title}.`)
			return true
		}
	g.chal.asked.push(job.cid)
	return false
}
/** A step is about to injure a Ranger or harm a being: may a card cancel it? */
function guardHarm(g: Game, s: Step, job: Job, key: string): boolean | null {
	const harm = s.k === 'addTok' && s.what === 'harm'
	if ((!harm && s.k !== 'injury') || job.src == null || !g.inst[job.src]) return false
	const isPred = (u: number | null | undefined) => u != null && !!g.inst[u] && traitsOf(g, u).includes('predator')
	const byPredator = isPred(job.src) || (harm && 'presence' in s.amt && s.amt.presence === 'that' && isPred(job.that?.[0]))
	const on = harm ? (s.to.r === 'self' ? job.src : s.to.r === 'that' ? (job.that?.[0] ?? null) : null) : null
	if (harm && (s.to.r === 'location' || (on != null && g.inst[on] && typeOf(g, on) !== 'Being'))) return false
	const opts: { key: string; label: string; pay: () => boolean }[] = []
	if (byPredator)
		for (const i of zoneCards(g, 'player'))
			if (!i.exhausted && i.tokens > 0 && /When a Ranger would suffer an injury from a predator or \[harm\] would be added to a being by a predator, cancel that effect/i.test(flat(i.id)))
				opts.push({
					key: `w${i.uid}`,
					label: `Use ${nameOf(g, i.uid)} to cancel it`,
					pay: () => {
						i.exhausted = true
						i.tokens--
						usedToken(g, i.uid, i.owner ?? job.ranger)
						return true
					},
				})
	// Safeguard costs its Ranger an injury: offered for what cards do, not for harm the Rangers deal themselves
	if (g.inst[job.src].kind !== 'ranger' && (job.chal || !harm))
		g.rangers.forEach((R, k) => {
			if (!harm && k === job.ranger) return
			for (const x of momentSources(g, k))
				if (/When a Ranger would suffer an injury or \[harm\] would be added to a being, cancel that effect/i.test(flat(x.id)) && !opts.some((o) => o.key === `s${k}`))
					opts.push({
						key: `s${k}`,
						label: `${R.name} plays ${card(x.id).name}${viaText(g, x.via)}: cancel it, ${R.name} suffers 1 injury`,
						pay: () => {
							if (!payFor(g, k, x.id, x.via)) return false
							injure(g, k, 1)
							return true
						},
					})
		})
	const what = harm ? `harm added to ${on != null && g.inst[on] ? nameOf(g, on) : 'a being'}` : 'an injury'
	for (const o of opts) {
		const yes = askOnce(g, job, `${key}${o.key}`, `${job.title}: ${what}`, o.label, 'Let it happen')
		if (yes === null) return null
		if (yes && o.pay()) {
			log(g, `${job.title}: ${what} is cancelled.`)
			return true
		}
	}
	return false
}
/** A challenge effect resolved: Tracked gains a track, Harmonize gives energy. */
function challengeResolved(g: Game, job: Job) {
	if (job.cid == null || job.src == null) return
	g.chal = g.chal ?? { asked: [], done: [] }
	if (g.chal.done.includes(job.cid)) return
	g.chal.done.push(job.cid)
	if (!g.inst[job.src]) return
	for (const a of attachments(g, job.src)) {
		const t = flat(a.id)
		if (/After a challenge effect on the attached being resolves, add 1 track/i.test(t)) addTokens(g, a.uid, 'tokens', 1)
		if (/After a challenge effect on the attached being resolves, the Ranger that played this card gains 1 energy of any type/i.test(t) && a.deckOf != null)
			addJob(g, { title: nameOf(g, a.uid), eff: { text: t, pre: [], steps: [{ k: 'energy', n: 1, gain: true }], auto: true }, src: a.uid, ranger: a.deckOf }, 'front')
	}
}

/** Carries out queued effects until one needs the player. */
function runJobs(g: Game) {
	let guard = 0
	while (g.jobs.length && !g.queue.length && !g.ended && guard++ < 500) {
		const job = g.jobs[0]
		if (job.sys) {
			g.jobs.shift()
			sysJob(g, job)
			checkClears(g)
			continue
		}
		if (job.stage === 'cond') {
			// Rulebook, Challenge Effects: cards cleared or exhausted by the test or an earlier challenge effect don't resolve theirs.
			const si = job.chal && job.src != null ? g.inst[job.src] : null
			if (job.chal && (!si || g.hush?.includes(si.uid) || (si.exhausted && si.kind === 'path') || (si.exhausted && si.kind === 'ranger'))) {
				g.jobs.shift()
				continue
			}
			if (job.eff.cond) {
				const v = evalCond(g, job.eff.cond, job)
				if (v === null) return
				if (!v) {
					g.jobs.shift()
					continue
				}
			}
			const stop = guardChallenge(g, job)
			if (stop === null) return
			if (stop) {
				g.jobs.shift()
				continue
			}
			if (job.chal && job.src != null && g.chal) g.chal.at = job.src
			job.stage = 'pre'
			job.i = 0
		}
		const list = job.stage === 'pre' ? job.eff.pre : job.eff.steps
		if (job.i >= list.length) {
			if (job.stage === 'pre') {
				if (job.failed) {
					if (job.chal) challengeResolved(g, job)
					log(g, `${job.title}: that couldn't be done, so nothing more happens.`)
					g.jobs.shift()
					continue
				}
				job.stage = 'steps'
				job.i = 0
				continue
			}
			g.jobs.shift()
			if (job.chal) challengeResolved(g, job)
			checkClears(g)
			continue
		}
		const key = `${job.stage}:${job.i}`
		const st = list[job.i]
		if (st.k === 'injury' || (st.k === 'addTok' && st.what === 'harm')) {
			const on = st.when ? evalCond(g, st.when, job) : true
			if (on === null) return
			const stop = on ? guardHarm(g, st, job, key) : false
			if (stop === null) return
			if (stop) {
				job.i++
				continue
			}
		}
		const res = runStep(g, list[job.i], job, key)
		if (res === 'wait') return
		if (res === 'pause') {
			job.i++
			return
		}
		if (res === 'stop' && job.stage === 'pre') job.failed = true
		if (res === 'stop' && (list[job.i].k === 'payCard' || list[job.i].k === 'payMoment')) {
			log(g, `${job.title}: can't be used any more.`)
			g.jobs.shift()
			continue
		}
		job.i++
	}
}

function endOfTest(g: Game) {
	g.dodge = []
	g.zeroPresence = []
	g.fatiguedThisTest = 0
	g.testFatigue = {}
	g.testCleared = []
	g.allLit = false
	delete g.hush
	delete g.steady
}
/** Shuffles the challenge deck. Stave of the Sun: "After the challenge deck is shuffled, add 1 glint to this conduit." */
function reshuffleChallenge(g: Game) {
	g.challenge = shuffle([...g.challenge, ...g.challengeDiscard.splice(0)], g.rng)
	for (const i of zoneCards(g, 'player')) if (/After the challenge deck is shuffled, add 1 glint/i.test(flat(i.id))) addTokens(g, i.uid, 'tokens', 1)
}
/** Transdimensional Rift: "After a challenge card without [shuffle] resolves during a test other than the ones on this feature, attach it facedown to this feature, to a maximum of 5." */
function feedRift(g: Game, c: number, testOf?: number | null) {
	const rift = inPlay(g).find((i) => i.id === RIFT && !i.faceDown && i.uid !== testOf && (i.beats?.length ?? 0) < 5)
	const at = g.challengeDiscard.lastIndexOf(c)
	if (!rift || at < 0) return
	g.challengeDiscard.splice(at, 1)
	rift.beats = [...(rift.beats ?? []), c]
	log(g, `The challenge card is attached facedown to ${nameOf(g, rift.uid)}: ${rift.beats.length}.`)
}
function sysJob(g: Game, job: Job) {
	switch (job.sys) {
		case 'finishTest':
			if (job.challenge != null && CHALLENGE[job.challenge].reshuffle) {
				reshuffleChallenge(g)
				log(g, 'The challenge deck is reshuffled.')
			} else if (job.challenge != null) feedRift(g, job.challenge, job.testOf)
			// Scepter of Harmony: "After you perform a test in which no challenge effects were resolved, add 1 song to this conduit."
			if (g.chal && !g.chal.done.length) for (const i of zoneCards(g, 'player', job.ranger)) if (/After you perform a test in which no challenge effects were resolved, add 1 song/i.test(flat(i.id))) addTokens(g, i.uid, 'tokens', 1)
			endOfTest(g)
			if (job.bold) {
				g.acting = null
				if (g.endAfterTurn && !g.ended) endDay(g, g.endAfterTurn)
			} else if (!job.noTurn) endTurn(g, job.ranger)
			return
		case 'endTurn':
			endTurn(g, job.ranger)
			return
		case 'newRound':
			newRound(g)
			return
		case 'momentDone': {
			const u = job.target
			if (u != null && g.inst[u] && g.inst[u].attachedTo == null && !g.inst[u].kept) {
				const nm = nameOf(g, u)
				removeInst(g, u, 'discard')
				log(g, `${nm} is discarded.`)
			}
			if (g.moment === u) g.moment = null
			return
		}
		case 'drawPath': {
			// the next path card of this round; what it brings is resolved before the one after
			const rest = g.jobs
			g.jobs = []
			drawPathCard(g, job.ranger)
			if (!g.ended) g.jobs.push(...rest)
			return
		}
		case 'moments':
			addMoments(g, g.inst[g.location]?.id)
			return
		case 'readyAll':
			readyAll(g)
			return
		case 'clearDone':
			if (job.target != null) clearDone(g, job.target)
			return
	}
}

// ---------------------------------------------------------------- core missions (tables in missions.ts)

/** Path cards that stay facedown with a mission: its subject, or the survey team. */
const asideFor = (m: Inst): string[] => {
	if (m.id === '03363') return TEAM
	const s = subjectOf(m)
	return s && card(s).back === 'path' ? [s] : []
}
/** Path cards out of their set: prey set aside by Lure, and subjects attached facedown to their mission. */
function heldAside(g: Game): string[] {
	const here = new Set(Object.values(g.inst).filter((i) => i.kind === 'path').map((i) => i.id))
	return missionsUp(g).flatMap((m) => [...(m.prey ?? []), ...asideFor(m).filter((id) => !here.has(id))])
}
const shortDays = (g: Game, m: Inst) => `${daysSince(g, m)} day${daysSince(g, m) === 1 ? '' : 's'} since you received it`
const preyPresence = (m: Inst) => (m.prey ?? []).reduce((n, id) => n + (Number(card(id).presence) || 0), 0)
/** Sends the players to a mission's entry; when they're leaving to make camp, it's read as the day ends. */
function missionEntry(g: Game, entry: string, why: string, camp = false, pack = 'Core') {
	if (camp) g.unread = [...(g.unread ?? []), { entry, why, pack }]
	else g.queue.push({ kind: 'guide', entry, why, pack })
}
/** Vine tokens go on flora, trail tokens on features. */
const markOf = (m: Inst): { what: 'vines' | 'trails'; name: string; f: Filter } => (m.id === '01421' ? { what: 'vines', name: 'vine', f: { words: ['flora'] } } : { what: 'trails', name: 'trail', f: { words: ['feature'] } })
function markCard(g: Game, uid: number, m: Inst, n: number) {
	const k = markOf(m)
	const i = g.inst[uid]
	i[k.what] = Math.max(0, (i[k.what] ?? 0) + n)
	log(g, `${Math.abs(n)} ${k.name} token${Math.abs(n) > 1 ? 's' : ''} ${n > 0 ? 'added to' : 'removed from'} ${nameOf(g, uid)}.`)
}
function missionProgress(g: Game, m: Inst) {
	m.progress++
	log(g, `1 progress added to ${nameOf(g, m.uid)}.`)
}
/** A path card enters play. */
function missionsOnEnter(g: Game, uid: number, r: number) {
	const at = g.inst[g.location]?.id
	for (const m of missionsUp(g)) {
		const key = m.id + m.side
		if (key === '01421A' && traitsOf(g, uid).includes('flora')) markCard(g, uid, m, 1)
		legacyOnEnter(g, m, uid, r)
		if (typeOf(g, uid) !== 'Feature') continue
		if (key === '04032A' && !card(at).pivotal && !happened(g, LETTER_FOUND)) addMark(g, uid, 'letter', 1)
		if (key === '01429A' && !/Ranger Station/i.test(card(at).traits ?? '')) markCard(g, uid, m, 2)
		if (ATTACH_AT[key]?.includes(at) && m.attachedTo == null && !m.checked?.includes(at))
			addJob(g, {
				title: nameOf(g, m.uid),
				eff: { text: '', pre: [], steps: [{ k: 'either', a: [{ k: 'attach', what: { r: 'self' }, to: { r: 'target' } }], b: [], la: `Attach it to ${nameOf(g, uid)}: clear that feature for 1 ${m.id === '03362' ? 'survey' : 'progress'} here`, lb: 'Not to this one' }], auto: true },
				src: m.uid,
				ranger: r,
				target: uid,
			})
	}
}
/** A path card has cleared and is about to be discarded; true = it's set aside instead. */
function missionsOnClear(g: Game, i: Inst, how: 'progress' | 'harm' | 'ranger'): boolean {
	if (i.kind !== 'path') return false
	const nm = nameOf(g, i.uid)
	const type = typeOf(g, i.uid)
	const traits = traitsOf(g, i.uid)
	let kept = false
	for (const m of missionsUp(g)) {
		const title = nameOf(g, m.uid)
		switch (m.id + m.side) {
			case '01418B':
				if (nm === MULCHER && how === 'harm') missionEntry(g, '1.41', `${title}: you cleared the ${MULCHER} by harm`)
				break
			case '01419A':
				for (const f of attachments(g, i.uid)) {
					if (f.faceDown || !isFlood(f.id)) continue
					missionProgress(g, m)
					log(g, `${nameOf(g, f.uid)} is shuffled into the path deck.`)
					removeInst(g, f.uid, 'shuffle')
				}
				break
			case '01420A':
			case '01425A':
				if (m.attachedTo === i.uid && type === 'Feature') missionProgress(g, m)
				break
			case '01420B':
				if (nm !== 'Reclaimer Seeker') break
				bubble(g, m)
				missionEntry(g, '1.10', `${title}: you cleared a Reclaimer Seeker (bubble ${m.boxes} is checked off for you)`)
				break
			case '01421A':
			case '01429A':
			case '03361A': {
				const k = markOf(m)
				const n = i[k.what] ?? 0
				if (!n) break
				m.tokens += n
				i[k.what] = 0
				log(g, `${n} ${k.name} token${n > 1 ? 's' : ''} from ${nm} go${n > 1 ? '' : 'es'} to ${title}.`)
				break
			}
			case '01422B':
				if (nm === 'Reclaimer Grub' && g.inst[g.location].id === '01410') missionProgress(g, m)
				break
			case '01427B':
				if (how !== 'progress' || !SPIRE_GROUPS.includes(i.id) || m.saved?.includes(i.id)) break
				m.saved = [...(m.saved ?? []), i.id]
				log(g, `${title}: ${m.saved.length} of 3 groups saved.`)
				break
			case '01428A':
				if (kept || !traits.includes('prey')) break
				m.prey = [...(m.prey ?? []), i.id]
				kept = true
				log(g, `${nm} is set aside (${preyPresence(m)} presence of prey so far).`)
				break
			case '04033A':
				if (how !== 'harm' || !FLOWERS.includes(i.id) || !bubble(g, m, i.id)) break
				log(g, `${title}: ${nm} collected (${m.boxes} of 3).${m.boxes === 3 ? ' Return to Etra.' : ''}`)
				break
			case '04035A':
				if (how !== 'progress' || m.attachedTo !== i.uid) break
				m.prey = [...(m.prey ?? []), i.id]
				kept = true
				log(g, `${title}: ${nm} is set aside (${m.prey.length} of 2).`)
				break
			case '04034B': {
				const n = type === 'Feature' ? mark(g, i.uid, 'supply') : 0
				const raemon = n ? inPlay(g).find((x) => x.id === RAEMON) : undefined
				if (!raemon) break
				addMark(g, i.uid, 'supply', -n)
				addTokens(g, raemon.uid, 'tokens', n)
				log(g, `${n} suppl${n > 1 ? 'ies go' : 'y goes'} back to ${nameOf(g, raemon.uid)}.`)
				break
			}
			case '01430A':
			case '01430B':
				if (!traits.includes('ruin') || (m.boxes ?? 0) >= 3) break
				bubble(g, m)
				missionEntry(g, '1.49', `${title}: ${nm}, a ruin, was cleared (bubble ${m.boxes} is checked off for you)`)
				break
			default:
				if (legacyOnClear(g, m, i, how)) kept = true
		}
	}
	return kept
}
/** What happens instead when the subject of Confront or Rescue clears. */
function subjectClears(g: Game, i: Inst, how: 'progress' | 'harm' | 'ranger'): Effect | null {
	if (i.kind !== 'path') return null
	for (const m of missionsUp(g)) {
		const title = nameOf(g, m.uid)
		const by = how === 'harm' ? 'harm' : 'progress'
		if (m.id === '01428' && m.side === 'B' && quarry(g, m)?.uid === i.uid) return { text: '', pre: [], steps: [{ k: 'guide', entry: how === 'harm' ? '1.44' : '1.43', pack: 'Core', why: `${title}: cleared by ${by}` }], auto: true }
		if (m.id === '01429' && m.side === 'B' && m.subject === i.id && how === 'harm')
			return { text: '', pre: [], steps: [{ k: 'guide', entry: '1.48', pack: 'Core', why: `${title}: cleared by ${by} (the game asks who carries them)` }, { k: 'mission', act: 'carry' }], auto: true }
		if (m.id + m.side === '04035B' && i.id === DEADFALL && how === 'harm') return { text: '', pre: [], steps: [{ k: 'guide', entry: '1.219', pack: 'SiB', why: `${title}: ${nameOf(g, i.uid)} was cleared by harm` }], auto: true }
		// Buzzkill: "Clear Cloudhive with [harm] / [progress]"
		if (m.id + m.side === '04030B' && i.id === HIVE) {
			m.told = true
			return { text: '', pre: [], steps: [{ k: 'guide', entry: how === 'harm' ? '1.211B' : '1.211C', pack: 'SiB', why: `${title}: ${nameOf(g, i.uid)} was cleared by ${by}` }], auto: true }
		}
		const own = legacySubjectClears(g, m, i, how, title)
		if (own) return own
	}
	return null
}
/** Missions whose bubbles each belong to a location: Rising Waters, Sensor Network, Survey the Depths. */
const NAMED_BUBBLES = ['01419', '01420', '03362']
/** Green objective boxes: "Have n on this mission: [guide] …". */
function missionGoals(g: Game) {
	if (g.phase === 'setup' || g.phase === 'over') return
	// Rescue: "Clear [progress]: Discard all [progress] from this being. They remain in play."
	for (const i of inPlay(g)) {
		const t = i.progress && i.kind === 'path' && rescued(g, i.uid) ? threshold(g, i.uid, 'prog') : null
		if (typeof t !== 'number' || i.progress < t) continue
		i.progress = 0
		log(g, `${nameOf(g, i.uid)} feels better for a while: all progress is discarded and they stay with you.`)
	}
	for (const m of missionsUp(g)) {
		// Gruesome Feast: "When there are 2+[per_ranger] Reclaimers in play, attach this mission to the location."
		if (m.id + m.side === '01425B' && m.attachedTo == null && inPlay(g).filter((i) => i.kind === 'path' && traitsOf(g, i.uid).includes('reclaimer')).length >= 2 + nRangers(g)) {
			Object.assign(m, { attachedTo: g.location, zone: 'attached' })
			log(g, `The lure works: ${nameOf(g, m.uid)} is attached to ${nameOf(g, g.location)}. Travel away to finish it.`)
		}
		// Buzzkill: "Response: When … there is no mirth in play" (once entry 1.211 has put the bees there)
		if (m.id + m.side === '04030B' && !m.told && !mirthful(g).length && !g.jobs.some((j) => j.title === 'Guide entry 1.211')) {
			m.told = true
			missionEntry(g, '1.211A', `${nameOf(g, m.uid)}: there is no mirth left in play`, false, 'SiB')
		}
		// Silence the Storm: no power on Storm Regulator, or 6+[per_ranger]
		const dial = m.id + m.side === GHOST + 'B' && !m.told ? inPlay(g).find((i) => i.id === STORM_REGULATOR && !i.faceDown) : undefined
		if (dial && (dial.tokens <= 0 || dial.tokens >= 6 + nRangers(g))) {
			m.told = true
			missionEntry(g, dial.tokens <= 0 ? '1.231A' : '1.231B', `${nameOf(g, m.uid)}: ${dial.tokens <= 0 ? 'there is no power left' : `there is ${dial.tokens} power`} on ${nameOf(g, dial.uid)} (${shortDays(g, m)})`, false, 'SoS')
		}
		const goal = GOALS[m.id + m.side]
		if (!goal || m.told) continue
		const need = goal.n * (goal.per ? nRangers(g) : 1) + (goal.plus ?? 0)
		if (goal.what === 'rangers' ? !g.rangers.every((R) => R.token === m.uid) : goalCount(g, m, goal.what) < need) continue
		const pack = goal.pack ?? 'Core'
		const title = nameOf(g, m.uid)
		if (goal.bubble) {
			m.progress = 0
			m.tokens = 0
			bubble(g, m, NAMED_BUBBLES.includes(m.id) ? g.inst[g.location].id : undefined)
			if (m.id === '03362' && m.attachedTo != null) removeInst(g, m.uid, 'discard')
			// Rising Waters: the Floods go back to the collection
			if (m.id === '01419') {
				for (const i of Object.values(g.inst)) if (isFlood(i.id)) removeInst(g, i.uid, 'collection')
				g.pathDeck = g.pathDeck.filter((id) => !isFlood(id))
				g.pathDiscard = g.pathDiscard.filter((id) => !isFlood(id))
			}
			missionEntry(g, goal.entry, `${title}: objective met (the card is emptied and bubble ${m.boxes} checked off for you)`, false, pack)
		} else {
			m.told = true
			if (legacyGoal(g, m, goal.entry, title)) continue
			const why = `${title}: objective met (${shortDays(g, m)}${goal.flips && m.id !== '01429' ? '; the game flips the mission and puts them into play' : ''})`
			if (goal.flips) addJob(g, { title, eff: { text: '', pre: [], steps: [{ k: 'guide', entry: goal.entry, pack, why }, { k: 'flip', to: { r: 'self' } }], auto: true }, src: m.uid, ranger: g.acting ?? g.lead })
			else missionEntry(g, goal.entry, why, false, pack)
		}
	}
}
/** "Travel away …" (rulebook, Travel step 1: before the table is cleared). */
function missionsOnLeave(g: Game, camp: boolean) {
	const at = g.inst[g.location].id
	for (const m of missionsUp(g)) {
		const title = nameOf(g, m.uid)
		switch (m.id + m.side) {
			case '01417A':
				if (at !== '01378' || !inPlay(g).some((i) => i.id === '01345')) break
				missionEntry(g, '1.01', `${title}: you travel away from Lone Tree Station with Hy Pimpot in play (the game flips the mission)`, camp)
				flip(g, m.uid)
				break
			case '01425B':
				if (m.attachedTo === g.location) missionEntry(g, '1.27', `${title}: you travel away while the lure is working`, camp)
				break
			case '01427B':
				if (homeOf(at) === SPIRE && SPIRE_GROUPS.every((id) => m.saved?.includes(id))) missionEntry(g, '1.30', `${title}: all three groups are saved and you travel away from Spire`, camp)
				break
		}
	}
}
/** "Arrive at …" that needs more than the name printed on the card (entries.ts reads those). */
function missionsOnArrive(g: Game, m: Inst, loc: CardDef) {
	const title = nameOf(g, m.uid)
	switch (m.id + m.side) {
		case '01414A':
		case '01414B':
			if (m.subject ? m.subject === homeOf(loc.id) : SUBJECTS['01414'].includes(homeOf(loc.id))) missionEntry(g, '1.50', `${title}: you arrived at ${loc.name}${m.subject ? ` (${shortDays(g, m)})` : ' (only if this is where Journey sends you)'}`)
			break
		case '01428A':
			if (preyPresence(m) >= 5) {
				m.told = true
				addJob(g, { title, eff: { text: '', pre: [], steps: [{ k: 'guide', entry: '1.42', pack: 'Core', why: `${title}: you arrived with ${preyPresence(m)} presence of prey` }, { k: 'flip', to: { r: 'self' } }], auto: true }, src: m.uid, ranger: g.lead })
			}
			break
		case '01429B':
			if (/Ranger Station/i.test(loc.traits ?? '')) missionEntry(g, '1.46', `${title}: you arrived at ${loc.name}, a Ranger Station`)
			break
	}
}
/** "Arrive at Brookside with …": did you? undefined = the players judge. */
function arrivedWith(g: Game, m: Inst): boolean | undefined {
	if (m.id + m.side === '04033B') return m.tokens >= 2 + 2 * nRangers(g)
	if (m.id + m.side === '04034B') return inPlay(g).some((i) => i.id === RAEMON)
	return undefined
}
/** Localized weather (Storm Brewing): Pristine Snow while you are there; the day's own weather waits, tokens and all. */
function localWeather(g: Game) {
	const at = g.inst[g.location].id
	const now = g.inst[g.weather[0]]
	const local = missionsUp(g).some((m) => m.id === BREWING && stormReaches(at, daysSince(g, m)))
	const put = (id: string, side: 'A' | 'B') => {
		for (const u of g.weather) delete g.inst[u]
		g.weather = [addInst(g, id, 'surroundings', null, 'weather', side)]
		return g.inst[g.weather[0]]
	}
	if (local && !g.daySky && now && now.id !== SNOW) {
		g.daySky = { id: now.id, side: now.side, tokens: now.tokens }
		log(g, `The storm hangs over ${card(at).name}: the weather here is ${nameOf(g, put(SNOW, 'A').uid)}.`)
	} else if (!local && g.daySky) {
		const { id, side, tokens } = g.daySky
		delete g.daySky
		// (something else may have changed the weather meanwhile: that stays)
		if (now?.id !== SNOW) return
		const back = put(id, side)
		back.tokens = tokens
		log(g, `Out of the storm, the weather is ${nameOf(g, back.uid)} again.`)
	}
}
/** A mission card was just added by the guide. */
function missionGained(g: Game, m: Inst) {
	if (m.id === BREWING) localWeather(g)
	const act = (a: MissionAct) => addJob(g, { title: nameOf(g, m.uid), eff: { text: '', pre: [], steps: [{ k: 'mission', act: a }], auto: true }, src: m.uid, ranger: g.lead })
	if (/The attached (being|feature) gains Persistent/i.test(textOf(g, m.uid)) && !isRescue(m)) act('help')
	if (isRescue(m) || (m.id === '03374' && m.side === 'B')) return act('bringAttach')
	if (m.id === '03363' && !m.place) act('unexplored')
	heartGained(g, m)
	if (m.id === '03369' && m.side === 'B') equipMission(g, m.uid)
	if (m.id === '03362' && m.side === 'B') powerNodes(g, m)
	if (m.id === '01428' && m.side === 'B') return act('bring')
	// the subject is attached facedown to its mission, wherever it was (FAQ)
	const aside = asideFor(m)
	if (!aside.length) return
	for (const i of Object.values(g.inst)) if (aside.includes(i.id)) removeInst(g, i.uid, 'collection')
	g.pathDeck = g.pathDeck.filter((id) => !aside.includes(id))
	g.pathDiscard = g.pathDiscard.filter((id) => !aside.includes(id))
}
/** The other side is a new mission (or the confrontation of the same one). */
function missionFlipped(g: Game, m: Inst) {
	// Spore Specimens: both sides are the same mission, and its spores stay on it
	if (m.id === '03365') return void (m.told = false)
	Object.assign(m, { progress: 0, tokens: 0, told: false })
	delete m.prey
	delete m.saved
	delete m.marks?.line
	for (const R of g.rangers) if (R.token === m.uid) R.token = null
	if (m.attachedTo != null) removeInst(g, m.uid, 'discard')
	// Lure / Confront and Accommodation / Intervention stay the same line on the tracker
	if (m.id !== '01418' && !SAME_LINE.includes(m.id)) Object.assign(m, { since: g.day, boxes: 0, checked: undefined })
	if (m.id === '03368') return m.side === 'B' ? addJob(g, { title: nameOf(g, m.uid), eff: { text: '', pre: [], steps: [{ k: 'mission', act: 'dream' }], auto: true }, src: m.uid, ranger: g.lead }) : wakeUp(g)
	// Lost Letter: nobody searches for it any more
	if (m.id === '04032' && m.side === 'B') for (const i of Object.values(g.inst)) delete i.marks?.letter
	if (m.id === '03369' && m.side === 'A') Object.assign(m, { zone: 'surroundings', owner: null })
	if (m.side === 'B' && ['01428', '01429', '03361', '03362', '03367', '03369', '03374'].includes(m.id)) missionGained(g, m)
	if (m.id === '03375') for (const i of Object.values(g.inst)) if (i.marks?.voice) delete i.marks.voice
	if (m.id === '03375' && m.side === 'B') addJob(g, { title: nameOf(g, m.uid), eff: { text: '', pre: [], steps: [{ k: 'mission', act: 'voice' }], auto: true }, src: m.uid, ranger: g.acting ?? g.lead })
}
/** The steps only missions have. */
function missionStep(g: Game, act: MissionAct, job: Job, key: string): 'ok' | 'wait' | 'stop' | 'pause' {
	const r = job.ranger
	const m = job.src != null ? g.inst[job.src] : undefined
	const pickOne = (options: number[], text: string, k = key) => (options.length === 1 ? options : choose(g, job, k, options, 1, `${job.title}: ${text}`))
	/** One Ranger may pay for the group: their number, -1 = nobody, null = waiting. */
	const volunteer = (who: number[], text: string): number | null => {
		if (!who.length) return -1
		const p = job.picks[key]
		if (!p) {
			g.queue.unshift({ kind: 'choose', title: job.title, text, options: who.map((k) => g.rangers[k].roleUid), min: 0, max: 1, key, ranger: r })
			return null
		}
		return p.length ? g.rangers.findIndex((R) => R.roleUid === p[0]) : -1
	}
	const named = (id: string) => inPlay(g).find((i) => i.id === id)
	const reclaimers = () => inPlay(g).filter((i) => i.kind === 'path' && traitsOf(g, i.uid).includes('reclaimer')).length
	const VERDESSIAN = '01330'
	const enter = (id: string, why: string, area?: 'reach', quiet = false, who = r) => {
		takeCopy(g, id)
		return putPathInPlay(g, id, who, why, area, quiet ? 'none' : undefined, quiet)
	}
	switch (act) {
		case 'storm': {
			// "After refresh": once every card has readied
			const at = g.jobs.findIndex((j) => j.sys === 'readyAll')
			const steps: Step[] = [{ k: 'move', to: { r: 'each', f: { words: ['prey'] } }, area: 'along' }, { k: 'exhaustRole', who: 'each' }]
			g.jobs.splice(at < 0 ? 1 : at + 1, 0, { ...job, title: 'Heavy rain', eff: { text: '', pre: [], steps, auto: true }, stage: 'cond', i: 0, picks: {} })
			return 'ok'
		}
		case 'mucus': {
			const l = g.inst[g.location]
			l.mucus = (l.mucus ?? 0) + 1
			log(g, `1 mucus added to ${nameOf(g, l.uid)}.`)
			if (l.mucus < 3) return 'ok'
			l.mucus = 0
			const polyp = setAll(g, 'General').find((id) => card(id).name === 'Reclaimer Polyp')
			if (polyp && takeable(g, 'General').includes(polyp)) enter(polyp, 'finds')
			else log(g, 'The Reclaimer Polyp is already in play.')
			return 'ok'
		}
		case 'quisi': {
			const id = '01316'
			if (g.pathDiscard.includes(id) || !takeable(g, 'The Valley').includes(id)) return 'ok'
			enter(id, 'finds')
			return 'ok'
		}
		case 'keepAttached': {
			if (!m || m.attachedTo == null) return 'ok'
			const a: Aspect = m.id === '04035' ? 'AWA' : 'FOC'
			const who = volunteer(g.rangers.map((_, k) => k).filter((k) => g.rangers[k].energy[a] > 0), `Which Ranger spends 1 ${a} to keep it attached? (choose nobody to let it come off)`)
			if (who === null) return 'wait'
			if (who < 0) removeInst(g, m.uid, 'discard')
			else {
				g.rangers[who].energy[a]--
				log(g, `${rangerName(g, who)} spends 1 ${a} to keep ${nameOf(g, m.uid)} attached.`)
			}
			return 'ok'
		}
		case 'scoutReclaimers':
		case 'lureReclaimers': {
			const n = scouted(g, job, key, 2 * Math.max(0, job.effort))
			if (n === null) return 'wait'
			const top = g.pathDeck.splice(0, n)
			const found = top.filter((id) => /\bReclaimer\b/.test(card(id).traits ?? ''))
			const rest = top.filter((id) => !found.includes(id))
			g.pathDeck.unshift(...rest)
			for (const id of found) putPathInPlay(g, id, r, 'finds', undefined, act === 'lureReclaimers' ? 'none' : undefined)
			if (!found.length && top.length) log(g, `No Reclaimer among those ${top.length} cards.`)
			if (g.ended || !rest.length) return 'ok'
			g.queue.unshift({ kind: 'scout', ranger: r, deck: 'path', cards: rest })
			return 'pause'
		}
		case 'moveMark': {
			if (!m) return 'ok'
			const k = markOf(m)
			const all = candidates(g, k.f, job)
			const from = all.filter((u) => g.inst[u][k.what])
			if (!from.length || all.length < 2) return 'ok'
			const a = pickOne(from, `move a ${k.name} token from which card?`)
			if (!a) return 'wait'
			const b = pickOne(all.filter((u) => u !== a[0]), `move the ${k.name} token to which card?`, `${key}to`)
			if (!b) return 'wait'
			markCard(g, a[0], m, -1)
			markCard(g, b[0], m, 1)
			return 'ok'
		}
		case 'addMark':
		case 'dropMark': {
			if (!m) return 'ok'
			const k = markOf(m)
			const c = candidates(g, k.f, job).filter((u) => act === 'addMark' || g.inst[u][k.what])
			if (!c.length) return 'ok'
			const p = pickOne(c, `${act === 'addMark' ? 'add a' : 'remove a'} ${k.name} token ${act === 'addMark' ? 'to' : 'from'} which card?`)
			if (!p) return 'wait'
			markCard(g, p[0], m, act === 'addMark' ? 1 : -1)
			return 'ok'
		}
		case 'gather': {
			const from = job.target != null ? g.inst[job.target] : undefined
			const n = from ? Math.min(job.effort >= 3 ? 2 : 1, pollenOn(from)) : 0
			if (!m || !from || !n) return 'ok'
			if (from.id === WILD_GROWTH) from.tokens -= n
			else from.pollen = from.pollen! - n
			m.tokens += n
			log(g, `${n} pollen moved from ${nameOf(g, from.uid)} to ${nameOf(g, m.uid)}.`)
			return 'ok'
		}
		case 'gust': {
			const sky = g.weather.map((u) => g.inst[u]).find((i) => i?.id === WILD_GROWTH && i.side === 'A')
			const c = sky ? candidates(g, { trait: 'flora' }, job).filter((u) => g.inst[u].pollen) : []
			if (!sky || !c.length) return 'ok'
			const p = pickOne(c, 'the wind takes 1 pollen from which flora?')
			if (!p) return 'wait'
			g.inst[p[0]].pollen!--
			sky.tokens++
			log(g, `1 pollen moved from ${nameOf(g, p[0])} to ${nameOf(g, sky.uid)}.`)
			return 'ok'
		}
		case 'sober': {
			const c = mirthful(g)
			if (!c.length) return 'ok'
			const p = c.length === 1 ? c : choose(g, job, key, c, 1, 'discard 1 mirth from which card?')
			if (!p) return 'wait'
			addMark(g, p[0], 'mirth', -1)
			return 'ok'
		}
		case 'morning':
			if (m?.side === 'A' && happened(g, LETTER_FOUND)) flip(g, m.uid)
			return 'ok'
		case 'mail':
			if (job.target != null) addMark(g, job.target, 'letter', -1)
			return 'ok'
		case 'whereNext': {
			if (!m) return 'ok'
			const seen = m.checked ?? []
			const k = askCard(g, job, key, r, 'You searched for the letter. Which entry do you read?', LETTER_ENTRIES.map(() => m.id), false, LETTER_ENTRIES.map((e) => `Entry ${e}${seen.includes(e) ? ' (read before)' : ''}`))
			if (k === null) return 'wait'
			m.checked = [...new Set([...seen, LETTER_ENTRIES[k]])]
			g.queue.unshift({ kind: 'guide', entry: LETTER_ENTRIES[k], why: `${nameOf(g, m.uid)}: your search`, pack: 'SiB' })
			return 'pause'
		}
		case 'trail': {
			const c = candidates(g, { words: ['feature'] }, job)
			if (!m || !c.length) return 'ok'
			const p = c.length === 1 ? c : choose(g, job, key, c, 1, 'Which feature did Deadfall damage? (1 harm, and the mission is attached to it)')
			if (!p) return 'wait'
			addTokens(g, p[0], 'harm', 1)
			Object.assign(m, { attachedTo: p[0], zone: 'attached' })
			log(g, `${nameOf(g, m.uid)} is attached to ${nameOf(g, p[0])}.`)
			return 'ok'
		}
		case 'rampage': {
			const d = named(DEADFALL)
			if (!d || d.harm < 2 * nRangers(g)) return 'ok'
			const again = (['sun', 'crest'] as const).flatMap((sym): Job[] => {
				const e = P(g, d.uid).challenge[sym]
				return e ? [{ ...job, title: `${nameOf(g, d.uid)} ${SYM_LABEL[sym]}`, eff: e, src: d.uid, stage: 'cond', i: 0, picks: {}, that: null, chal: false }] : []
			})
			g.jobs.splice(1, 0, ...again)
			return 'ok'
		}
		case 'spill': {
			const raemon = named(RAEMON)
			const all = candidates(g, { words: ['feature'] }, job)
			if (!raemon?.tokens || !all.length) return 'ok'
			const least = Math.min(...all.map((u) => mark(g, u, 'supply')))
			const p = pickOne(all.filter((u) => mark(g, u, 'supply') === least), 'a box of supplies falls off. By which feature?')
			if (!p) return 'wait'
			raemon.tokens--
			addMark(g, p[0], 'supply', 1)
			return 'ok'
		}
		case 'nip':
			for (let k = 0; k < nRangers(g) && !g.ended; k++) sufferFatigue(g, k, zoneCards(g, 'reach', k).reduce((n, i) => n + (i.vines ?? 0), 0), job.title)
			return 'ok'
		case 'commune': {
			const both = [named(NAL), named(VERDESSIAN)]
			if (m && both.every((i) => i && !i.exhausted)) missionEntry(g, '1.12', `${nameOf(g, m.uid)}: Nal and the Mysterious Verdessian are both ready (so far: ${m.marks?.inquiry ?? 0} inquiry, ${m.marks?.interrogation ?? 0} interrogation)`)
			return 'ok'
		}
		case 'strain': {
			const nal = named(NAL)
			if (!nal || !named(VERDESSIAN) || nal.exhausted) return 'ok'
			const who = volunteer(g.rangers.map((_, k) => k), 'Which Ranger suffers 2 fatigue so Nal isn’t exhausted? (choose nobody to exhaust Nal)')
			if (who === null) return 'wait'
			if (who >= 0) sufferFatigue(g, who, 2, job.title)
			else {
				nal.exhausted = true
				log(g, `${nameOf(g, nal.uid)} is exhausted.`)
			}
			return 'ok'
		}
		case 'track': {
			const c = candidates(g, { words: ['reclaimer seeker'], active: true }, job)
			if (!c.length) return 'ok'
			const p = pickOne(c, 'discard which Reclaimer Seeker?')
			if (!p) return 'wait'
			const tagged = m?.attachedTo === p[0]
			discardCard(g, p[0])
			if (tagged) missionEntry(g, '1.15', `${nameOf(g, m!.uid)}: the tagged Reclaimer Seeker slips away`)
			return 'ok'
		}
		case 'deluge': {
			if (!candidates(g, { words: ['aell, ambitious shaper'], active: true }, job).length) return 'ok'
			const wet = inPlay(g).filter((i) => attachments(g, i.uid).some((a) => !a.faceDown && isFlood(a.id))).map((i) => i.uid)
			if (!wet.length) return 'ok'
			const p = pickOne(wet, 'add a flood token to which card?')
			if (!p) return 'wait'
			addTokens(g, attachments(g, p[0]).find((a) => isFlood(a.id))!.uid, 'tokens', 1)
			return 'ok'
		}
		case 'sweep': {
			const host = m?.attachedTo != null ? g.inst[m.attachedTo] : undefined
			const away = mission(g, '01424B')
			if (away && host && traitsOf(g, host.uid).includes('reclaimer')) missionProgress(g, away)
			else for (let k = 0; k < nRangers(g) && !g.ended; k++) sufferFatigue(g, k, 3, job.title)
			return 'ok'
		}
		case 'collapse': {
			const c = candidates(g, { words: ['feature'] }, job)
			const n = reclaimers()
			if (!c.length || !n) return 'ok'
			const p = pickOne(c, `add ${n} harm to which feature?`)
			if (!p) return 'wait'
			addTokens(g, p[0], 'harm', n)
			const t = threshold(g, p[0], 'harm')
			if (typeof t === 'number' && t > 0 && g.inst[p[0]].harm >= t) for (let k = 0; k < nRangers(g) && !g.ended; k++) sufferFatigue(g, k, 3, job.title)
			return 'ok'
		}
		case 'poach': {
			if (!m?.prey?.length) return 'ok'
			const c = candidates(g, { words: ['predator'], active: true }, job)
			const two = job.picks[key] ?? (c.length < 2 ? [] : c.length === 2 ? c : choose(g, job, key, c, 2, `${job.title}: exhaust which 2 predators?`))
			if (!two) return 'wait'
			if (two.length < 2) return 'ok'
			job.picks[key] = two
			const prey = m.prey
			const at = job.picks[`${key}prey`]?.[0]
			if (prey.length > 1 && at == null) {
				g.queue.unshift({ kind: 'pickHand', title: job.title, text: 'Return which set-aside prey to the collection?', ranger: r, key: `${key}prey`, from: 'list', cards: prey, options: prey.map((_, k) => k), optional: false })
				return 'wait'
			}
			for (const u of two) g.inst[u].exhausted = true
			log(g, `${two.map((u) => nameOf(g, u)).join(' and ')} are exhausted.`)
			const gone = prey[at ?? 0]
			if (gone) {
				m.prey = prey.filter((_, k) => k !== (at ?? 0))
				log(g, `${card(gone).name} is lost: it goes back to the collection.`)
			}
			return 'ok'
		}
		case 'provoke': {
			const q = m && quarry(g, m)
			const e = q && q.progress >= 2 * nRangers(g) ? P(g, q.uid).challenge.crest : undefined
			if (q && e) g.jobs.splice(1, 0, { ...job, title: `${nameOf(g, q.uid)} ${SYM_LABEL.crest}`, eff: e, src: q.uid, stage: 'cond', i: 0, picks: {}, that: null, chal: false })
			return 'ok'
		}
		case 'prowl': {
			const q = m && quarry(g, m)
			if (q && q.harm >= 3 * nRangers(g)) moveCard(g, q.uid, q.zone === 'reach' ? 'along' : 'reach', r)
			return 'ok'
		}
		case 'bring':
		case 'bringAttach': {
			if (!m) return 'ok'
			const who = subjectOf(m)
			if (!who) {
				g.queue.unshift({ kind: 'manual', title: job.title, text: act === 'bring' ? 'Put the predator you lured into play within reach of a Ranger of your choice (☰, Search for a card).' : 'Put the person you’re rescuing into play within reach of a Ranger of your choice and attach this mission to them (☰, Search for a card).', ranger: r })
				return 'pause'
			}
			let at = Object.values(g.inst).find((i) => i.id === who)
			if (!at) {
				const p = pickOne(g.rangers.map((R) => R.roleUid), `${card(who).name} enters play within reach of which Ranger?`)
				if (!p) return 'wait'
				at = g.inst[enter(who, m.id === '03374' ? 'faces' : 'is joined by', 'reach', true, g.rangers.findIndex((R) => R.roleUid === p[0]))]
			}
			if (act === 'bringAttach' && !at.faceDown) {
				Object.assign(m, { attachedTo: at.uid, zone: 'attached' })
				log(g, `${nameOf(g, m.uid)} is attached to ${nameOf(g, at.uid)}.`)
			}
			return 'ok'
		}
		case 'carry': {
			if (!m) return 'ok'
			const p = pickOne(g.rangers.map((R) => R.roleUid), `who carries ${nameOf(g, m.uid)}? (they can only have 2 equip squares of gear)`)
			if (!p) return 'wait'
			const who = g.rangers.findIndex((R) => R.roleUid === p[0])
			const nm = nameOf(g, m.uid)
			for (const a of attachments(g, m.uid)) removeInst(g, a.uid, 'discard')
			for (const R of g.rangers) if (R.token === m.uid) R.token = null
			Object.assign(m, { attachedTo: p[0], zone: 'attached', owner: who, faceDown: true, exhausted: false, progress: 0, harm: 0 })
			log(g, `${rangerName(g, who)} carries ${nm} to the nearest Ranger Station.`)
			if (equipUsed(g, who) > equipLimit(g, who)) g.queue.unshift({ kind: 'equip', ranger: who })
			return 'ok'
		}
		case 'help': {
			const lead = m?.id === '03359'
			const c = candidates(g, { words: [lead ? 'feature' : 'being'] }, job)
			if (!m || !c.length) return 'ok'
			const p = pickOne(c, lead ? 'which feature are you following?' : 'who are you helping?')
			if (!p) return 'wait'
			Object.assign(m, { attachedTo: p[0], zone: 'attached' })
			log(g, `${nameOf(g, m.uid)} is attached to ${nameOf(g, p[0])}.`)
			return 'ok'
		}
	}
	return heartStep(g, act, job, key, pickOne, enter) ?? legacyStep(g, act, job, key, pickOne, volunteer, enter)
}

// ---------------------------------------------------------------- Legacy of the Ancestors missions (tables in loamissions.ts)

const isEstian = (id: string) => id in ESTIANS || Object.values(ESTIANS).includes(id)
const mark = (g: Game, uid: number, what: Mark) => g.inst[uid]?.marks?.[what] ?? 0
function addMark(g: Game, uid: number, what: Mark, n: number) {
	const i = g.inst[uid]
	if (!i || !n) return
	const had = i.marks?.[what] ?? 0
	i.marks = { ...i.marks, [what]: Math.max(0, had + n) }
	log(g, `${Math.abs(n)} ${what} ${n > 0 ? 'added to' : 'removed from'} ${nameOf(g, uid)}.`)
}
/** The cards in play with mirth on them, missions included. */
const mirthful = (g: Game) => Object.values(g.inst).filter((i) => (i.marks?.mirth ?? 0) > 0).map((i) => i.uid)
/** Fun and Games: "[progress] cannot be added or moved to humans with mirth on them." */
const merry = (g: Game, uid: number) => mark(g, uid, 'mirth') > 0 && !!mission(g, '04031B') && traitsOf(g, uid).includes('human')
/** How many path cards are in this area, facedown and attached ones too. */
const pathIn = (g: Game, area: string) => Object.values(g.inst).filter((i) => i.kind === 'path' && areaOf(g, i.uid) === area).length
/** Missions whose test belongs to other cards. */
const GIVERS = ['04031A', '04032A', '04033B', '04035B', '03365A', '03366A', '03374B', '03367B', THERAPY, SHOCK, ON_THE_LINE + 'B', GHOST + 'A', OTHER_SIDE + 'A', TRUE_COLORS + 'A']
function givesTest(g: Game, m: Inst, uid: number): boolean {
	switch (m.id + m.side) {
		// The Festivities Begin: "While Festival Grounds has no tasks remaining on it, it gains the following test"
		case '04031A':
			return g.inst[uid].id === GROUNDS && !g.inst[uid].faceDown && !g.inst[uid].tokens
		case '04032A':
			return mark(g, uid, 'letter') > 0
		// On the Line: "While you are at Sentinel Peak, Spiderline Stanchion gains the following tests"
		case ON_THE_LINE + 'B':
			return g.inst[uid].id === STANCHION && !g.inst[uid].faceDown && g.inst[g.location].id === PEAK
		// Ghost of a Chance: "While Nimbus Spirit has [progress] equal to or greater than his threshold, he gains the following test"
		case GHOST + 'A': {
			const need = g.inst[uid].id === NIMBUS_SPIRIT && !g.inst[uid].faceDown ? threshold(g, uid, 'prog') : null
			return typeof need === 'number' && g.inst[uid].progress >= need
		}
		// The Other Side: "If The Tenebrae is in play and is the only path card in its area, it gains the following test"
		case OTHER_SIDE + 'A':
			return g.inst[uid].id === TENEBRAE && !g.inst[uid].faceDown && pathIn(g, areaOf(g, uid)) === 1
		// True Colors: "Shimmers are features with 0 presence and the following test"
		case TRUE_COLORS + 'A':
			return veiled(g, uid) === 'shimmer'
		case '04033B':
			return pollenOn(g.inst[uid]) > 0
		case '04035B':
			return g.inst[uid].id === DEADFALL && !g.inst[uid].faceDown
		case '03365A':
			return mark(g, uid, 'spore') > 0
		case '03366A':
			return mark(g, uid, 'adapter') > 0
		case '03374B':
			return m.attachedTo === uid
		// Heart Attack: "While at The Cage each machine gains the following test"
		case '03367B':
			return g.inst[g.location].id === CAGE && g.inst[uid].kind === 'path' && traitsOf(g, uid).includes('machine')
		// Cardiac Therapy: "When 4 emotions are attached to this mission, the Heart gains the following test"
		case THERAPY:
			return g.inst[uid].id === THE_HEART && (m.prey?.length ?? 0) >= EMOTIONS.length
		// Clear!: "When all three of these cards are in play and Powered [per_ranger], the Heart gains …"
		case SHOCK:
			return g.inst[uid].id === THE_HEART && [INJECTOR, REGULATOR, CAPACITOR].every((id) => inPlay(g).some((i) => i.id === id && i.tokens >= nRangers(g)))
	}
	return false
}
/** On the Line: why Ranger r can't perform this test of it now ('' = they can). The mark `line` = how many of its tests have been passed today. */
function lineShut(g: Game, m: Inst, r: number, test: number): string {
	if (m.id + m.side !== ON_THE_LINE + 'B') return ''
	const tests = P(g, m.uid).tests
	if (test > mark(g, m.uid, 'line')) return `A Ranger has to succeed at ${tests[test - 1]?.name} first.`
	if (test === 1 && onTable(g).some((i) => areaOf(g, i.uid) === `reach:${r}` && typeOf(g, i.uid) === 'Being' && !has(g, i.uid, 'Friendly'))) return `${rangerName(g, r)} has a being within reach that isn't friendly.`
	if (test === 2 && g.rangers[r].hand.length < 5) return `${rangerName(g, r)} needs 5 or more cards in hand.`
	if (test === 3 && inclement(g)) return 'The weather is inclement.'
	return ''
}
const LINE_NEXT = ['Spot (with no beings within reach that aren\'t friendly)', 'Visualize (with 5 or more cards in hand)', 'Fire (when the weather is not inclement)']
const inclement = (g: Game) => g.weather.some((u) => g.inst[u] && traitsOf(g, u).includes('inclement'))
/** A printed difficulty of "n[per_ranger]". */
const perRanger = (g: Game, t: TestDef) => (typeof t.diff === 'number' && /: \w+ \[\d+\[per_ranger\]\]/.test(t.raw) ? t.diff * nRangers(g) : t.diff)
/** Unstable Ziggurat: "While your [ranger] is on this structure, you can perform the following test" (Redirect). */
const offPerch = (g: Game, r: number, uid: number, test: number) => g.inst[uid]?.id === ZIGGURAT && test === 1 && g.rangers[r].token !== uid
/** Why a mission's own test can't be performed now ('' = it can). */
function missionShut(g: Game, uid: number): string {
	const m = g.inst[uid]
	if (m.kind !== 'mission') return ''
	switch (m.id + m.side) {
		case '04032B':
			return m.tokens ? '' : 'The seal is already broken.'
		case '03363B':
			return g.decks?.rescue?.length ? '' : 'You can only dig where the survey team is buried (the UNEXPLORED location).'
		case '03365B':
			return m.tokens ? '' : 'There are no spores on this mission to distribute.'
		case '03366B':
			return g.inst[g.location].id === ORLIN ? '' : `${nameOf(g, uid)} has this test only at ${card(ORLIN).name}.`
		case '03369A':
			return inPlay(g).some((i) => i.id === PROTOTYPE && i.vines) ? '' : `The ${card(PROTOTYPE).name.replace(/ \(.*/, '')} isn't in play: there are no vines to pull.`
		case '03369B':
			return (m.boxes ?? 0) >= 3 ? '' : 'All three components are needed first.'
	}
	return ''
}
/** A path card enters play. */
function legacyOnEnter(g: Game, m: Inst, uid: number, r: number) {
	const i = g.inst[uid]
	const at = g.inst[g.location]?.id
	switch (m.id + m.side) {
		case '03361A':
			if (typeOf(g, uid) === 'Feature' && stratumOf(at) && at !== CHIMNEY) markCard(g, uid, m, 2)
			break
		case '03363B':
			// entry 1.110E: Quisi and Harlan find each other again
			if (i.id !== TEAM[1] && i.id !== TEAM[2]) break
			if (m.checked?.includes(i.id === TEAM[1] ? TEAM[2] : TEAM[1]) || inPlay(g).some((x) => x.uid !== uid && (x.id === TEAM[1] || x.id === TEAM[2]))) addJob(g, { title: nameOf(g, m.uid), eff: { text: '', pre: [], steps: [{ k: 'mission', act: 'reunion' }], auto: true }, src: m.uid, ranger: r })
			break
		case '03365A':
			if (typeOf(g, uid) === 'Feature' && has(g, uid, 'Mycelial')) addMark(g, uid, 'spore', 1)
			break
		case '03366A':
			if (traitsOf(g, uid).includes('machine')) addMark(g, uid, 'adapter', presence(g, uid, r))
			break
		case '03368B':
			if (typeOf(g, uid) === 'Being') addMark(g, uid, 'guidance', 1)
			break
		case '03369A':
			if (i.id !== PROTOTYPE) break
			i.vines = 3 + nRangers(g)
			log(g, `${i.vines} vines cover ${nameOf(g, uid)}.`)
			break
	}
}
/** A path card has cleared; true = it's set aside instead of discarded. */
function legacyOnClear(g: Game, m: Inst, i: Inst, how: 'progress' | 'harm' | 'ranger'): boolean {
	const nm = nameOf(g, i.uid)
	const title = nameOf(g, m.uid)
	const at = g.inst[g.location].id
	const r = g.acting ?? g.lead
	const later = (steps: Step[]) => addJob(g, { title, eff: { text: '', pre: [], steps, auto: true }, src: m.uid, ranger: r }, 'front')
	switch (m.id + m.side) {
		case '03362A':
			if (m.attachedTo !== i.uid || typeOf(g, i.uid) !== 'Feature') return false
			m.tokens++
			log(g, `1 survey added to ${title}.`)
			return false
		case '03362B':
			if (i.id !== ZIGGURAT || !i.tokens) return false
			if (at === ZIGGURATS) {
				g.inst[g.location].tokens += i.tokens
				log(g, `${i.tokens} power moves from ${nm} to ${nameOf(g, g.location)}.`)
			}
			i.tokens = 0
			return false
		case '03363B':
			if (!TEAM.includes(i.id)) return false
			if (how === 'harm') {
				g.decks = { ...g.decks, rescue: shuffle([...(g.decks?.rescue ?? []), i.id], g.rng) }
				log(g, `${nm} is shuffled back into the rescue deck.`)
			} else {
				log(g, `${nm} is safe.`)
				bubble(g, m, i.id)
			}
			return true
		case '03364A':
		case '03364B':
			if (i.id === RUBBLE) later([{ k: 'either', la: 'Search the rubble for quantum cubes (draw a challenge card)', lb: 'Leave it', a: [{ k: 'byChallenge', sun: [{ k: 'addTok', what: 'tokens', amt: { n: 2 }, to: { r: 'self' } }], mountain: [{ k: 'addTok', what: 'tokens', amt: { n: 1 }, to: { r: 'self' } }, { k: 'drawPath', amt: { n: 1 } }], crest: [{ k: 'ready', to: { r: 'each', f: { words: ['being'] } } }] }], b: [] }])
			return false
		case '03365A':
		case '03365B':
			if (!cloudOn(g, i.uid)) return false
			m.prey = [...(m.prey ?? []), i.id]
			log(g, `${nm} is attached facedown to ${title} (${m.prey.length} so far).`)
			return true
		case '03367B': {
			const h = inPlay(g).find((x) => x.id === THE_HEART)
			if (how === 'harm' && h && traitsOf(g, i.uid).includes('machine')) addMark(g, h.uid, 'sabotage', 1)
			return false
		}
		case THERAPY:
			// "When an organ is cleared, all emotions attached to it are released. Attach them to this mission facedown."
			if (!traitsOf(g, i.uid).includes('organ')) return false
			for (const a of attachments(g, i.uid)) {
				if (a.faceDown || !EMOTIONS.includes(a.id)) continue
				const name = nameOf(g, a.uid)
				removeInst(g, a.uid, 'collection')
				m.prey = [...(m.prey ?? []), a.id]
				log(g, `${name} is released (${m.prey.length} of ${EMOTIONS.length}).`)
			}
			return false
		case '03368B': {
			const n = mark(g, i.uid, 'guidance')
			if (n) later([{ k: 'scoutPath', amt: { n } }])
			return false
		}
		case '03369B': {
			const part = nm === 'Capacitive Leech' ? 'leech' : /^Sparking Circuit/.test(nm) ? 'circuit' : traitsOf(g, i.uid).includes('fungus') ? 'fungus' : undefined
			if (part && bubble(g, m, part) && m.zone === 'player' && m.owner != null && equipUsed(g, m.owner) > equipLimit(g, m.owner)) g.queue.push({ kind: 'equip', ranger: m.owner })
			return false
		}
		case '03374A':
			if (typeOf(g, i.uid) !== 'Feature' || !stratumOf(at)) return false
			m.prey = [...(m.prey ?? []), i.id]
			log(g, `${nm} is set aside as camouflage (${preyPresence(m)} presence so far).`)
			return true
		case '03375B':
			if (!i.marks?.voice || how !== 'progress') return false
			bubble(g, m)
			missionEntry(g, '1.137', `${title}: you cleared the flora with the voice (bubble ${m.boxes} is checked off and the voice moves on for you)`, false, 'LoA')
			i.marks.voice = 0
			if ((m.boxes ?? 0) < 3) later([{ k: 'mission', act: 'voice' }])
			return false
		case '03376A':
		case '03376B':
			if (i.id !== ROOTS || (at !== CISTERN && at !== ROOTWAY) || !bubble(g, m, at)) return false
			missionEntry(g, '1.139', `${title}: you cleared the ${nm} here (the bubble for ${card(at).name} is checked off for you${m.boxes === 2 ? '; that was the second one' : ''})`, false, 'LoA')
			if (m.side === 'B') flip(g, m.uid)
			return false
	}
	return false
}
/** What happens instead when these clear: Silaro on the way to base camp, the scuttlebus you're riding, the beings of the Spirit Council that stay. */
function legacySubjectClears(g: Game, m: Inst, i: Inst, how: 'progress' | 'harm' | 'ranger', title: string): Effect | null {
	const by = how === 'harm' ? 'harm' : 'progress'
	const eff = (entry: string, why: string, ...steps: StepWhen[]): Effect => ({ text: '', pre: [], steps: [{ k: 'guide', entry, pack: 'LoA', why: `${title}: ${why}` }, ...steps], auto: true })
	switch (m.id + m.side) {
		case '03361B':
			return subjectOf(m) === i.id && how === 'harm' ? eff('1.102c', `cleared by ${by} (the game asks who carries him)`, { k: 'mission', act: 'carry' }) : null
		case '03369A':
			// entry 1.121B
			return i.id === FAMILIAR && how === 'progress' ? eff('1.121', 'cleared by progress (the game moves the vines; it stays)', { k: 'mission', act: 'wither' }, { k: 'remTok', what: 'progress', amt: { all: true }, to: { r: 'self' } }) : null
		case '03374B':
			return m.attachedTo === i.uid ? eff(how === 'harm' ? '1.134' : '1.135', `cleared by ${by}`) : null
		case '03368B': {
			const stays = { r: 'self' } as const
			const scout: StepWhen = { k: 'scoutPath', amt: { n: mark(g, i.uid, 'guidance') } }
			if (i.id === NAL)
				return how === 'harm'
					? eff('1.119', `${nameOf(g, i.uid)} was cleared by harm (the fatigue is handed out; she stays)`, { k: 'fatigue', amt: { n: 3 }, who: 'each' }, { k: 'remTok', what: 'harm', amt: { all: true }, to: stays }, scout)
					: eff('1.119', `${nameOf(g, i.uid)} was cleared by progress (the game asks which beings move; she stays)`, { k: 'remTok', what: 'progress', amt: { all: true }, to: stays }, { k: 'chooseSome', f: { words: ['being'] }, amt: { n: 20 }, text: 'You may move each being: choose the ones to move.' }, { k: 'move', to: { r: 'that' } }, scout)
			return i.id in ESTIANS && how === 'progress' ? eff('1.119', `${nameOf(g, i.uid)} was cleared by progress (they stay)`, { k: 'remTok', what: 'progress', amt: { all: true }, to: stays }, scout) : null
		}
	}
	return null
}
function goalCount(g: Game, m: Inst, what: 'progress' | 'tokens' | 'boxes' | 'power' | 'fungi' | 'prey' | 'rangers' | 'sabotage' | 'bare' | 'notes' | 'olyv' | 'grounds' | 'summit' | 'fogs' | 'spirit'): number {
	switch (what) {
		case 'summit':
			return inPlay(g).some((i) => i.id === SUMMIT && !i.faceDown) ? 1 : 0
		case 'spirit':
			return g.rangers.every((R) => R.token != null && g.inst[R.token]?.id === NIMBUS_SPIRIT) ? 1 : 0
		case 'fogs':
			return inTheMist(g) ? g.pathDiscard.filter((id) => id === DEEP_FOG).length : 0
		case 'grounds':
			return g.rangers.every((R) => R.token != null && g.inst[R.token]?.id === GROUNDS) ? 1 : 0
		case 'olyv':
			return inPlay(g).some((i) => i.id === OLYV && !i.faceDown) ? 1 : 0
		case 'notes':
			return secretsWritten(written(g))
		case 'progress':
		case 'tokens':
			return m[what]
		case 'boxes':
			return m.boxes ?? 0
		case 'prey':
			return m.prey?.length ?? 0
		case 'power':
			return g.inst[g.location].id === ZIGGURATS ? g.inst[g.location].tokens : 0
		case 'sabotage':
			return inPlay(g).filter((i) => i.id === THE_HEART).reduce((n, i) => n + mark(g, i.uid, 'sabotage'), 0)
		case 'bare':
			return inPlay(g).some((i) => i.id === PROTOTYPE && !i.vines) ? 1 : 0
		case 'fungi':
			return inPlay(g).filter((i) => i.kind === 'path' && traitsOf(g, i.uid).includes('fungus')).length
	}
	return 0
}
/** Objectives where the game does what the entry says; true = handled here. */
function legacyGoal(g: Game, m: Inst, entry: string, title: string): boolean {
	const run = (why: string, ...steps: StepWhen[]) => {
		addJob(g, { title, eff: { text: '', pre: [], steps: [{ k: 'guide', entry, pack: 'LoA', why: `${title}: ${why}` }, ...steps], auto: true }, src: m.uid, ranger: g.lead })
		return true
	}
	switch (m.id + m.side) {
		case '03367B':
			return run('the Heart is sabotaged (the game writes it on the tracker and ends the day)', { k: 'mission', act: 'kill' })
		case '03361A':
			return run(`objective met (${shortDays(g, m)}; the game flips the mission and puts Silaro into play${daysSince(g, m) >= 2 ? ', then the next predator' : ''})`, { k: 'flip', to: { r: 'self' } }, ...(daysSince(g, m) >= 2 ? [{ k: 'searchPath', f: { words: ['predator'] }, then: 'play' } as StepWhen] : []))
		case '03362B': {
			const l = g.inst[g.location]
			const n = l.tokens
			l.tokens = 0
			for (const i of Object.values(g.inst)) {
				if (i.id === ZIGGURAT) removeInst(g, i.uid, 'collection')
				else if (i.kind === 'path' && /^power$/i.test(card(i.id).tokens?.name ?? '')) i.tokens = 0
			}
			g.pathDeck = g.pathDeck.filter((id) => id !== ZIGGURAT)
			g.pathDiscard = g.pathDiscard.filter((id) => id !== ZIGGURAT)
			addTokens(g, l.uid, 'progress', n)
			missionEntry(g, entry, `${title}: objective met (the power becomes progress here and the Unstable Ziggurats are put away for you)`, false, 'LoA')
			return true
		}
		case '03368A':
			return run('every Ranger token is on it (the game asks if now is the time)', { k: 'either', la: 'Now is the time', lb: 'Perhaps another day', a: [{ k: 'flip', to: { r: 'self' } }], b: [{ k: 'mission', act: 'notYet' }] })
	}
	return false
}
/** Power Up: 2 Unstable Ziggurats are shuffled into the path deck at the Concordant Ziggurats (entries 1.107 and 1.108). */
function powerNodes(g: Game, m: Inst) {
	if (g.inst[g.location].id !== ZIGGURATS || m.told) return
	const n = Math.max(0, spare(g, ZIGGURAT))
	if (!n) return
	g.pathDeck = shuffle([...g.pathDeck, ...Array<string>(n).fill(ZIGGURAT)], g.rng)
	log(g, `${nameOf(g, m.uid)}: ${n} Unstable Ziggurat${n > 1 ? 's are' : ' is'} shuffled into the path deck.`)
}
/** What these missions set up where you are (arriving, or starting the day there), before the location's entry is read. */
function missionSites(g: Game, loc: string, travelled: boolean) {
	heartSites(g, loc, travelled)
	for (const m of missionsUp(g)) {
		const title = nameOf(g, m.uid)
		if (m.id === '03362' && m.side === 'B') powerNodes(g, m)
		if (m.id === '03363' && m.place === loc && (m.side === 'B' || travelled)) {
			if (m.side === 'A') flip(g, m.uid)
			const left = TEAM.filter((id) => !m.checked?.includes(id))
			if ((m.boxes ?? 0) >= 3 || !left.length) continue
			g.decks = { ...g.decks, rescue: shuffle([...Array<string>(nRangers(g)).fill(RUBBLE), GUARDIAN, GUARDIAN, ...left], g.rng) }
			log(g, `${nameOf(g, m.uid)}: the rescue deck is ready (${g.decks.rescue.length} cards).`)
		}
		if (m.id === '03376' && (loc === CISTERN || loc === ROOTWAY)) {
			if (g.terrain !== 'deep_roots') {
				const add = [ROOTS, ...Array<string>(nRangers(g)).fill(MAW)]
				g.pathDeck = shuffle([...g.pathDeck, ...add], g.rng)
				log(g, `${title}: Snarling Roots and ${nRangers(g)} Snapping Maw${nRangers(g) > 1 ? 's' : ''} are shuffled into the path deck.`)
			}
			if (loc === ROOTWAY && spare(g, LOCKED) > 0) putPathInPlay(g, LOCKED, g.lead, 'finds')
		}
	}
}
/** On the way to the next location. */
function missionsOnRoad(g: Game, path: string) {
	for (const m of missionsUp(g)) {
		// Fun and Games: "Response: When you travel, flip this mission."
		if (m.id === '04031' && m.side === 'B') flip(g, m.uid)
		// Buzzkill: "Response: When you travel …"
		if (m.id === '04030' && m.side === 'B' && !m.told) {
			m.told = true
			missionEntry(g, '1.211A', `${nameOf(g, m.uid)}: you travel away`, false, 'SiB')
		}
		if (m.id === '03362' && m.side === 'A' && m.tokens) {
			log(g, `${nameOf(g, m.uid)}: its surveys are discarded.`)
			m.tokens = 0
		}
		// "Response: When you travel, if you are (not) traveling on Fungal Forest terrain, flip this card."
		if (m.id === '03365' && (path === 'fungal_forest') === (m.side === 'B') && (m.side === 'B' || m.tokens))
			addJob(g, { title: nameOf(g, m.uid), eff: { text: '', pre: [], steps: [{ k: 'either', la: m.side === 'A' ? 'Flip it: test the spores you collected' : 'Flip it: collect more spores', lb: 'Leave it on this side', a: [{ k: 'flip', to: { r: 'self' } }], b: [] }], auto: true }, src: m.uid, ranger: g.lead })
	}
}
/** Start of the day. */
function legacyMorning(g: Game) {
	for (const m of missionsUp(g)) {
		const title = nameOf(g, m.uid)
		const job = (...steps: Step[]) => addJob(g, { title, eff: { text: '', pre: [], steps, auto: true }, src: m.uid, ranger: g.lead })
		if (m.id === '03363' && !m.place) job({ k: 'mission', act: 'unexplored' })
		if (m.id === '03361' && m.side === 'B') job({ k: 'guide', entry: '1.102d', pack: 'LoA', why: `${title}: start of the day (the game puts him into play)` }, { k: 'mission', act: 'bringAttach' })
		if (m.id === '03369' && m.side === 'B') equipMission(g, m.uid)
		const e = m.id === '03377' && m.side === 'A' ? RATTLING[daysSince(g, m)] : undefined
		if (e) job({ k: 'guide', entry: e, pack: 'LoA', why: `${title}: start of the day (${shortDays(g, m)})` })
	}
}
/** The vision of Greenbriar Knoll ends: everything is as it was before it. */
function wakeUp(g: Game) {
	const d = g.dream
	if (!d) return
	for (const i of Object.values(g.inst)) if (i.kind === 'path' && !(i.faceDown && i.attachedTo != null && ['role', 'ranger'].includes(g.inst[i.attachedTo]?.kind ?? ''))) removeInst(g, i.uid, 'collection')
	for (const { ranger, id } of d.lent) {
		const R = g.rangers[ranger]
		const pile = [R.hand, R.discard, R.fatigue, R.deck].find((l) => l.includes(id))
		if (pile) pile.splice(pile.indexOf(id), 1)
		else {
			const i = Object.values(g.inst).find((x) => x.id === id && x.deckOf === ranger)
			if (i) removeInst(g, i.uid, 'collection')
		}
	}
	for (const a of attachments(g, g.location)) removeInst(g, a.uid, 'discard')
	for (const R of g.rangers) if (R.token === g.location) R.token = null
	delete g.inst[g.location]
	g.inst[d.location.uid] = d.location
	g.location = d.location.uid
	g.pathDeck = d.pathDeck
	g.pathDiscard = d.pathDiscard
	delete g.dream
	log(g, `The vision fades: you are back at ${nameOf(g, g.location)}.`)
}
/** The steps of these missions. */
function legacyStep(g: Game, act: MissionAct, job: Job, key: string, pickOne: (options: number[], text: string, k?: string) => number[] | null, volunteer: (who: number[], text: string) => number | null, enter: (id: string, why: string) => number): 'ok' | 'wait' | 'stop' | 'pause' {
	const r = job.ranger
	const m = job.src != null ? g.inst[job.src] : undefined
	const title = job.title
	/** "… unless you discard 1 energy": true = paid, null = waiting. */
	const pays = (k: number, a: Aspect, no: string, at = key): boolean | null => {
		if (g.rangers[k].energy[a] < 1) return false
		const yes = askOnce(g, job, at, nRangers(g) > 1 ? `${title}: ${rangerName(g, k)}` : title, `Discard 1 ${a} energy`, no)
		if (yes) {
			g.rangers[k].energy[a]--
			log(g, `${rangerName(g, k)} discards 1 ${a} energy.`)
		}
		return yes
	}
	const voice = () => inPlay(g).find((i) => i.marks?.voice)
	const flora = () => candidates(g, { words: ['flora'], path: true }, job)
	switch (act) {
		case 'lurk': {
			const n = scouted(g, job, key, 1)
			if (n === null) return 'wait'
			const top = g.pathDeck.slice(0, n)
			const k = top.findIndex((id) => card(id).type === 'Being')
			if (k >= 0) putPathInPlay(g, g.pathDeck.splice(k, 1)[0], r, 'finds')
			const rest = k >= 0 ? top.filter((_, j) => j !== k) : top
			if (g.ended || !rest.length) return 'ok'
			g.queue.push({ kind: 'scout', ranger: r, deck: 'path', cards: rest })
			return 'pause'
		}
		case 'rebuild': {
			const k = g.pathDiscard.indexOf(ZIGGURAT)
			if (k < 0) return 'ok'
			g.pathDeck = shuffle([...g.pathDeck, ...g.pathDiscard.splice(k, 1)], g.rng)
			log(g, 'An Unstable Ziggurat is shuffled back into the path deck.')
			return 'ok'
		}
		case 'surge': {
			const l = g.inst[g.location]
			const c = inPlay(g).filter((i) => i.id === ZIGGURAT).map((i) => i.uid)
			if (!l.tokens || !c.length) return 'ok'
			const p = pickOne(c, 'which Unstable Ziggurat gets the power?')
			if (!p) return 'wait'
			l.tokens--
			addTokens(g, p[0], 'tokens', 1)
			return 'ok'
		}
		case 'overload': {
			if (!m || g.rangers[r].token !== m.uid || m.tokens <= 2 * nRangers(g)) return 'ok'
			m.tokens -= nRangers(g)
			log(g, `${nameOf(g, m.uid)}: ${nRangers(g)} power is discarded.`)
			injure(g, r, 1)
			return 'ok'
		}
		case 'unexplored': {
			if (!m || m.place) return 'ok'
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title, text: 'Which location is marked UNEXPLORED on your campaign tracker?', ranger: r, key, from: 'list', cards: DEPTHS, options: DEPTHS.map((_, k) => k), optional: false })
				return 'wait'
			}
			m.place = DEPTHS[p[0]]
			log(g, `${title}: ${card(m.place).name} is UNEXPLORED.`)
			// the day starts right there
			if (g.inst[g.location].id === m.place && m.side === 'B') missionSites(g, m.place, false)
			return 'ok'
		}
		case 'dig': {
			const n = scouted(g, job, key, Math.max(0, job.effort))
			const d = g.decks?.rescue
			if (n === null) return 'wait'
			if (!d?.length || !n) return 'ok'
			// Shifting Rubble has to go on top: it's kept apart until the others are placed
			const top = d.splice(0, n)
			const rest = top.filter((id) => id !== RUBBLE)
			job.picks.rubble = [top.length - rest.length]
			if (!rest.length) return 'ok'
			d.unshift(...rest)
			g.queue.unshift({ kind: 'scout', ranger: r, deck: 'side:rescue', cards: rest })
			return 'pause'
		}
		case 'unearth': {
			const d = g.decks?.rescue
			if (!d) return 'ok'
			const n = job.picks.rubble?.[0] ?? 0
			d.unshift(...Array<string>(n).fill(RUBBLE))
			if (n) log(g, `${n} Shifting Rubble ${n > 1 ? 'are' : 'is'} placed on top of the rescue deck.`)
			if (d.length) putPathInPlay(g, d.shift()!, r, 'digs up')
			else log(g, 'The rescue deck is empty.')
			return 'ok'
		}
		case 'aftershock': {
			if (!g.decks?.rescue?.length) return 'ok'
			const paid = pays(r, 'AWA', 'The rescue deck is shuffled')
			if (paid === null) return 'wait'
			if (paid) return 'ok'
			g.decks.rescue = shuffle(g.decks.rescue, g.rng)
			log(g, 'The rescue deck is shuffled.')
			return 'ok'
		}
		case 'reunion':
			for (let k = 0; k < nRangers(g); k++) soothe(g, k, 2)
			for (const i of inPlay(g)) if (i.id === TEAM[1] || i.id === TEAM[2]) addTokens(g, i.uid, 'progress', 2 * nRangers(g))
			return 'ok'
		case 'collect': {
			const what: Mark = m?.id === '03365' ? 'spore' : 'adapter'
			const n = job.target != null ? Math.min(Math.max(0, job.effort), mark(g, job.target, what)) : 0
			if (!m || !n) return 'ok'
			addMark(g, job.target!, what, -n)
			addTokens(g, m.uid, 'tokens', n)
			return 'ok'
		}
		case 'spread': {
			const from = inPlay(g).filter((i) => mark(g, i.uid, 'spore') > 1).map((i) => i.uid)
			if (!from.length) return 'ok'
			const p = pickOne(from, 'which card’s spores spread?')
			if (!p) return 'wait'
			const to = candidates(g, { path: true, active: true }, job).filter((u) => u !== p[0])
			if (!to.length) return 'ok'
			const n = mark(g, p[0], 'spore')
			const each = Math.floor(n / to.length)
			const odd = n % to.length
			const more = odd ? choose(g, job, `${key}more`, to, odd, `${title}: which ${odd > 1 ? `${odd} cards get` : 'card gets'} 1 more spore?`) : []
			if (!more) return 'wait'
			addMark(g, p[0], 'spore', -n)
			for (const u of to) addMark(g, u, 'spore', each + (more.includes(u) ? 1 : 0))
			return 'ok'
		}
		case 'bloom':
			for (const u of candidates(g, { path: true, active: true }, job)) if (mark(g, u, 'spore')) addMark(g, u, 'spore', 1)
			return 'ok'
		case 'cloud': {
			if (!m) return 'ok'
			const c = candidates(g, { words: ['being', 'flora'], path: true }, job).filter((u) => !cloudOn(g, u) && (traitsOf(g, u).includes('flora') || !traitsOf(g, u).includes('human')))
			const n = Math.min(Math.max(0, job.effort), m.tokens)
			if (!c.length || !n) return 'ok'
			if (!takeable(g, 'General').includes(CLOUD)) {
				log(g, 'Every Spore Cloud is already in play.')
				return 'ok'
			}
			const p = pickOne(c, 'attach the Spore Cloud to which card?')
			if (!p) return 'wait'
			takeCopy(g, CLOUD)
			const u = addInst(g, CLOUD, 'attached', null, 'path')
			Object.assign(g.inst[u], { attachedTo: p[0], tokens: n })
			m.tokens -= n
			log(g, `A Spore Cloud with ${n} spore${n > 1 ? 's' : ''} is attached to ${nameOf(g, p[0])}.`)
			return 'ok'
		}
		case 'puff':
		case 'choke': {
			const cl = m && cloudOn(g, m.uid)
			if (act === 'choke') {
				if (!m || m.exhausted || g.rangers[r].fatigue.length < 3) return 'ok'
				m.exhausted = true
				log(g, `${nameOf(g, m.uid)} is exhausted.`)
				injure(g, r, 1)
			}
			if (cl) cl.tokens = Math.max(0, cl.tokens - 1)
			return 'ok'
		}
		case 'alarm':
		case 'debris': {
			const id = act === 'alarm' ? GUARDIAN : RUBBLE
			if (act === 'debris' && inPlay(g).filter((i) => i.id === RUBBLE).length >= nRangers(g)) return 'ok'
			if (takeable(g, 'General').includes(id)) enter(id, 'finds')
			else log(g, `Every ${card(id).name} is already in play.`)
			return 'ok'
		}
		case 'arc': {
			const c = candidates(g, { words: ['machine'], active: true }, job).filter((u) => mark(g, u, 'adapter') && g.inst[u].tokens && /^power$/i.test(card(g.inst[u].id).tokens?.name ?? ''))
			if (!c.length) return 'ok'
			const p = pickOne(c, 'which machine loses 1 power and 1 adapter?')
			if (!p) return 'wait'
			g.inst[p[0]].tokens--
			addMark(g, p[0], 'adapter', -1)
			return 'ok'
		}
		case 'slip': {
			if (!m || g.inst[g.location].id !== ORLIN) return 'ok'
			const paid = pays(r, 'AWA', 'Add 1 error to the mission')
			if (paid === null) return 'wait'
			if (!paid) addTokens(g, m.uid, 'tokens', 1)
			return 'ok'
		}
		case 'counsel': {
			const nal = inPlay(g).find((i) => i.id === NAL)
			const n = zoneCards(g, 'reach', r).filter((i) => !i.faceDown && typeOf(g, i.uid) === 'Being').reduce((s, i) => s + mark(g, i.uid, 'guidance'), 0)
			if (nal) addMark(g, nal.uid, 'guidance', n)
			return 'ok'
		}
		case 'lead': {
			const c = candidates(g, { words: ['being'], myReach: true }, job)
			if (!c.length) return 'ok'
			const p = pickOne(c, 'which being leads the way?')
			if (!p) return 'wait'
			moveCard(g, p[0], 'along', r, false, false, true)
			addMark(g, p[0], 'guidance', mark(g, p[0], 'guidance'))
			return 'ok'
		}
		case 'notYet':
			for (let k = 0; k < nRangers(g); k++) soothe(g, k, 2)
			for (const R of g.rangers) if (R.token === m?.uid) R.token = null
			if (m) m.told = false
			return 'ok'
		case 'dream': {
			if (!m || g.dream) return 'ok'
			// spirits whose cards were removed from their sets: the reward version goes to a Ranger's hand
			const lent: { ranger: number; id: string }[] = []
			for (const reward of Object.values(ESTIANS)) {
				if (!g.rewards.includes(reward)) continue
				const p = pickOne(g.rangers.map((R) => R.roleUid), `who takes the ${card(reward).name} reward card in hand?`, key + reward)
				if (!p) return 'wait'
				lent.push({ ranger: g.rangers.findIndex((R) => R.roleUid === p[0]), id: reward })
			}
			for (const i of Object.values(g.inst)) {
				if (!g.inst[i.uid] || i.kind !== 'path' || isSpirit(g, i.uid) || traitsOf(g, i.uid).includes('spirit')) continue
				const host = i.attachedTo != null ? g.inst[i.attachedTo] : undefined
				if (host && host.kind !== 'path' && host.kind !== 'location') continue
				removeInst(g, i.uid, 'discard')
			}
			for (const a of attachments(g, g.location)) removeInst(g, a.uid, 'discard')
			for (const R of g.rangers) if (R.token === g.location) R.token = null
			const here = g.inst[g.location]
			delete g.inst[g.location]
			g.dream = { location: here, pathDeck: g.pathDeck, pathDiscard: g.pathDiscard, lent: [] }
			g.location = addInst(g, KNOLL, 'surroundings', null, 'location')
			const inUse = Object.values(g.inst).map((i) => i.id)
			const spirits = Object.keys(ESTIANS).filter((id) => !g.rewards.includes(ESTIANS[id]) && !inUse.includes(id))
			g.pathDiscard = []
			g.pathDeck = shuffle([...['Old-Growth', 'Grassland', 'Ravine'].flatMap((s) => setAll(g, s)).filter((id) => !inUse.includes(id)), ...spirits], g.rng)
			for (const { ranger, id } of lent) {
				const R = g.rangers[ranger]
				const owner = g.rangers.findIndex((x) => x.discard.includes(id) || x.fatigue.includes(id))
				if (owner >= 0) {
					const pile = g.rangers[owner].discard.includes(id) ? g.rangers[owner].discard : g.rangers[owner].fatigue
					pile.splice(pile.indexOf(id), 1)
				} else g.dream.lent.push({ ranger, id })
				R.hand.push(id)
				log(g, `${R.name} takes ${card(id).name}.`)
			}
			log(g, `A vision: ${card(KNOLL).name}. Bring the three Estian spirits into play, then travel away.`)
			putPathInPlay(g, NAL, g.lead, 'is joined by', 'along', 'none', true)
			refresh(g)
			return 'ok'
		}
		case 'wake': {
			if (!m) return 'ok'
			wakeUp(g)
			g.missions = g.missions.filter((u) => u !== m.uid)
			g.completed = [...(g.completed ?? []), { id: m.id, side: 'A' }]
			for (const R of g.rangers) if (R.token === m.uid) R.token = null
			delete g.inst[m.uid]
			log(g, 'Mission complete: Contact Nal.')
			onTracker(g, 'CONSULTED THE SPIRITS')
			refresh(g)
			readyToConfront(g)
			return 'ok'
		}
		case 'lieInWait': {
			if (!m || !/\bArtery\b/.test(card(g.inst[g.location].id).name)) return 'ok'
			if (preyPresence(m) >= 5) {
				g.jobs.splice(1, 0, { ...job, eff: { text: '', pre: [], steps: [{ k: 'guide', entry: '1.133', pack: 'LoA', why: `${title}: the blind holds (the game flips the mission and puts the scuttlebus into play)` }, { k: 'flip', to: { r: 'self' } }], auto: true }, stage: 'pre', i: 0, picks: {}, chal: false })
				return 'ok'
			}
			const prey = m.prey ?? []
			if (prey.length) {
				const p = job.picks[key]
				if (!p) {
					g.queue.unshift({ kind: 'pickHand', title, text: 'Discard 1 camouflage, or each Ranger suffers 1 fatigue.', ranger: r, key, from: 'list', cards: prey, options: prey.map((_, k) => k), optional: true })
					return 'wait'
				}
				if (p[0] >= 0) {
					m.prey = prey.filter((_, k) => k !== p[0])
					g.pathDiscard.push(prey[p[0]])
					log(g, `${card(prey[p[0]]).name} is discarded from the camouflage.`)
					return 'ok'
				}
			}
			for (let k = 0; k < nRangers(g) && !g.ended; k++) sufferFatigue(g, k, 1, title)
			return 'ok'
		}
		case 'holdOn': {
			const bus = m?.attachedTo
			if (bus == null) return 'ok'
			for (let k = 0; k < nRangers(g); k++) {
				if (g.rangers[k].token !== bus || job.picks[`${key}held${k}`]) continue
				const paid = pays(k, 'FOC', 'Fall off: take the Ranger token back', `${key}r${k}`)
				if (paid === null) return 'wait'
				job.picks[`${key}held${k}`] = [1]
				if (paid) continue
				g.rangers[k].token = null
				log(g, `${rangerName(g, k)} falls off ${nameOf(g, bus)}.`)
			}
			return 'ok'
		}
		case 'voice': {
			const c = flora()
			if (!c.length) {
				log(g, 'There is no flora in play for the voice token.')
				return 'ok'
			}
			const p = pickOne(c, 'which flora holds the voice?')
			if (!p) return 'wait'
			addMark(g, p[0], 'voice', 1)
			return 'ok'
		}
		case 'chase': {
			const v = voice()
			const c = v ? flora().filter((u) => u !== v.uid) : []
			if (!v || !c.length) return 'ok'
			const yes = askOnce(g, job, key, title, 'Suffer 1 fatigue: move the voice to another flora', 'Stay')
			if (yes === null) return 'wait'
			if (!yes) return 'ok'
			const p = pickOne(c, 'the voice moves to which flora?', `${key}to`)
			if (!p) return 'wait'
			sufferFatigue(g, r, 1, title)
			addMark(g, v.uid, 'voice', -1)
			addMark(g, p[0], 'voice', 1)
			return 'ok'
		}
		case 'fade': {
			const v = voice()
			if (v && !v.exhausted) {
				v.exhausted = true
				log(g, `${nameOf(g, v.uid)} is exhausted.`)
			}
			return 'ok'
		}
		case 'lose': {
			const v = voice()
			if (!v?.exhausted || !m) return 'ok'
			log(g, 'You lose the voice in the network.')
			flip(g, m.uid)
			return 'ok'
		}
		case 'strangle': {
			const foes = candidates(g, { words: ['reclaimer'] }, job)
			const plants = candidates(g, { words: ['flora'], ready: true }, job)
			if (!foes.length || !plants.length) return 'ok'
			const f = pickOne(foes, 'which reclaimer?')
			if (!f) return 'wait'
			const p = pickOne(plants, 'exhaust which flora?', `${key}flora`)
			if (!p) return 'wait'
			g.inst[p[0]].exhausted = true
			log(g, `${nameOf(g, p[0])} is exhausted.`)
			addTokens(g, f[0], 'harm', presence(g, p[0], r))
			return 'ok'
		}
	}
	return 'ok'
}


// ---------------------------------------------------------------- Legacy of the Ancestors: the heart chapter (tables in heart.ts)

/** Something the guide has you write on the campaign tracker (done by finishDay). */
function onTracker(g: Game, event: string, next: string[] = [], cross: string[] = []) {
	const t = g.tracker ?? { events: [], next: [], cross: [] }
	g.tracker = { ...t, events: [...t.events, event], next: [...t.next, ...next], cross: [...t.cross, ...cross] }
	log(g, `Campaign tracker: ${event}.`)
}
/** Written on the campaign tracker, today's events too. */
const happened = (g: Game, event: string) => written(g).some((e) => sameEvent(e, event))
const written = (g: Game) => [...(g.events ?? []), ...(g.tracker?.events ?? []), ...(g.completed ?? []).map((c) => `Completed: ${missionTitle(c.id, c.side, c.subject)}`)]
/** A mission the game adds by itself, as the entry just read says. */
function gainMission(g: Game, id: string, side: 'A' | 'B' = 'A', subject?: string) {
	const uid = addInst(g, id, 'surroundings', null, 'mission', side)
	Object.assign(g.inst[uid], { since: g.day, boxes: 0, gained: true, ...(subject ? { subject } : {}) })
	g.missions.push(uid)
	log(g, `New mission: ${nameOf(g, uid)}.`)
	missionGained(g, g.inst[uid])
}
const HANDS = ['01415', '01416']
/** A Helping Hand nobody has: one lying in the surroundings, or a copy still in the box. */
const freeHand = (g: Game): Inst | string | undefined => missionsUp(g).find((m) => HANDS.includes(m.id) && m.attachedTo == null) ?? HANDS.find((id) => !Object.values(g.inst).some((i) => i.id === id))
/** The one being cleared, else the last of them to enter play. */
const thisOne = (g: Game, id: string) => {
	const all = Object.values(g.inst).filter((i) => i.id === id && i.kind === 'path' && !i.faceDown)
	return all.find((i) => i.clearing) ?? all.sort((a, b) => b.uid - a.uid)[0]
}
/** Where an entry's ride can take you, each with the path you arrive by (and, for the Swift, the last place you fly over). */
function rides(g: Game, on: 'lake' | 'river' | 'swift' | 'ben' | 'alley', both = false): { to: string; path: string; over?: string }[] {
	const here = g.inst[g.location].id
	if (on === 'lake') return ['01378', '01381', '01380'].filter((to) => to !== here).map((to) => ({ to, path: 'lakeshore' }))
	const known = (id: string) => (onMap(id, g.packs) || (both && id === SPIRE)) && !stratumOf(id)
	if (on === 'river') {
		const places = Object.values(CARDS).filter((c) => c.type === 'Location' && known(c.id))
		const joined = new Set(places.flatMap((c) => (c.links ?? []).filter((l) => l.path === 'river' && known(l.to)).flatMap((l) => [c.id, l.to])))
		return [...joined].filter((to) => to !== here).map((to) => ({ to, path: 'river' }))
	}
	const out: { to: string; path: string; over?: string }[] = []
	if (on === 'alley') {
		// by thoroughfare whatever the progress; with enough of it, as if from any of the village's locations
		const t = threshold(g, g.location, 'prog')
		const free = typeof t === 'number' && g.inst[g.location].progress >= t
		for (const from of [here, ...(free ? [NEW_SPIRE, CROSSING, BROOKSIDE, DOCKS] : [])])
			for (const l of card(from).links ?? []) {
				if (l.to === here || !known(l.to) || (!free && l.path !== 'thoroughfare') || (l.path === 'river' && !hasBoat(g))) continue
				if (!out.some((w) => w.to === l.to && w.path === l.path)) out.push({ to: l.to, path: l.path, over: from })
			}
		return out
	}
	const fly = (from: string, seen: string[]) => {
		if (seen.length > (on === 'ben' ? 2 : 3)) return
		for (const l of card(from).links ?? []) {
			if (seen.includes(l.to) || !known(l.to)) continue
			if (!out.some((w) => w.to === l.to && w.path === l.path)) out.push({ to: l.to, path: l.path, over: from })
			fly(l.to, [...seen, l.to])
		}
	}
	fly(here, [here])
	return out
}
/** A condition in a guide entry, as things stand. */
export const guideTest = (g: Game, of?: string) => (w: When): boolean => {
	if ('not' in w) return !guideTest(g, of)(w.not)
	if ('all' in w) return w.all.every(guideTest(g, of))
	if ('of' in w) return of ? of === w.of : g.inst[g.location]?.id === w.of || inPlay(g).some((i) => i.id === w.of)
	if ('clearing' in w) return Object.values(g.inst).some((i) => !!i.clearing && (!of || i.id === of) && (!w.by || i.clearing === w.by))
	if ('rangers' in w) return nRangers(g) >= w.rangers
	if ('terrain' in w) return g.terrain === w.terrain
	if ('place' in w) return traitsOf(g, g.location).includes(w.place)
	if ('discarded' in w) return g.pathDiscard.some((id) => card(id).name === w.discarded)
	if ('crowd' in w) return g.pathDiscard.filter(isHuman).length >= w.crowd
	if ('tired' in w) return g.rangers.reduce((n, R) => n + R.fatigue.length, 0) > w.tired * nRangers(g)
	if ('cleared' in w) return Object.values(g.inst).some((i) => i.id === w.cleared && !!i.clearing && (!w.by || i.clearing === w.by))
	if ('helping' in w) return missionsUp(g).some((m) => HANDS.includes(m.id) && m.attachedTo != null && g.inst[m.attachedTo]?.id === w.helping)
	if ('busy' in w) return !freeHand(g)
	if ('holds' in w) return Object.values(g.inst).some((i) => i.id === w.holds.id && !i.faceDown && i.tokens >= w.holds.min)
	if ('marked' in w) return inPlay(g).some((i) => !!i.marks?.[w.marked] && typeOf(g, i.uid) === 'Feature')
	if ('basket' in w) return Object.values(g.inst).some((i) => i.id === '01417' && i.zone === 'player')
	if ('event' in w) return written(g).some((e) => e.toUpperCase().replace(/’/g, "'").includes(w.event.replace(/’/g, "'")))
	if ('day' in w) return w.day.includes(g.day)
	if ('tomorrow' in w) return !!(g.tomorrow?.includes(w.tomorrow) || g.tracker?.next.includes(w.tomorrow) || g.tracker?.above?.some((a) => a.day === g.day + 1 && a.entry === w.tomorrow))
	if ('inPlay' in w) return inPlay(g).some((i) => i.id === w.inPlay)
	if ('on' in w) return missionsUp(g).some((m) => m.id === w.on.id && (!w.on.side || m.side === w.on.side) && (!w.on.subject || (m.subject ? m.subject === w.on.subject : Object.values(g.inst).some((i) => i.id === w.on.subject))))
	if ('at' in w) return homeOf(g.inst[g.location]?.id) === w.at
	if ('checkedHere' in w) return missionsUp(g).some((m) => m.id === w.checkedHere && !!m.checked?.includes(g.inst[g.location]?.id))
	if ('has' in w)
		return missionsUp(g).some((m) => m.id === w.has.id && m.side === w.has.side && (w.has.what === 'boxes' ? (m.boxes ?? 0) : w.has.what === 'days' ? daysSince(g, m) : (m.marks?.inquiry ?? 0) + (m.marks?.interrogation ?? 0)) >= w.has.min)
	if ('more' in w) {
		const k = mission(g, '01421B')?.marks ?? {}
		return (k[w.more] ?? 0) > (k[w.more === 'inquiry' ? 'interrogation' : 'inquiry'] ?? 0)
	}
	if ('done' in w) {
		const { id, side } = w.done
		const { subject } = w.done
		return (g.completed ?? []).some((c) => c.id === id && c.side === side && (!subject || c.subject === subject)) || written(g).some((e) => e.toLowerCase().startsWith(`completed: ${missionTitle(id, side, subject)}`.toLowerCase()))
	}
	const { id, subject } = w.met
	const sides = w.met.side ? [w.met.side] : (['A', 'B'] as const)
	const done = sides.map((side) => `completed: ${missionTitle(id, side, subject)}`.toLowerCase())
	return missionsUp(g).some((m) => m.id === id && sides.some((s) => s === m.side) && (m.subject ?? '') === (subject ?? '')) || (g.completed ?? []).some((c) => c.id === id && sides.some((s) => s === c.side) && (c.subject ?? '') === (subject ?? '')) || written(g).some((e) => done.some((t) => e.toLowerCase().startsWith(t)))
}
/** "Done reading": the entry's effects run before anything that was waiting behind it (guide.ts). */
function readGuide(g: Game, head: Extract<Prompt, { kind: 'guide' }>) {
	g.queue.shift()
	const does = promptDoes(head, g.story)
	if (!does) return
	const rest = g.queue.splice(0)
	const steps: Step[] = [...does.map((d) => ({ k: 'guideDo' as const, d: d.do === 'sting' ? { ...d, of: head.of } : d.do === 'bond' ? { ...d, by: head.by } : d })), ...(rest.length ? [{ k: 'queueBack' as const, queue: rest }] : [])]
	addJob(g, { title: `Guide entry ${head.entry}`, eff: { text: '', pre: [], steps, auto: true }, src: null, ranger: g.lead }, 'front')
}
function guideStep(g: Game, d: Do, job: Job, key: string): 'ok' | 'wait' {
	const test = guideTest(g)
	/** These come next, before the rest of the entry. */
	const next = (list: Do[]) => void job.eff.steps.splice(job.i + 1, 0, ...list.map((x) => ({ k: 'guideDo' as const, d: x })))
	const step = (s: Step) => void job.eff.steps.splice(job.i + 1, 0, s)
	const t = () => (g.tracker ??= { events: [], next: [], cross: [] })
	switch (d.do) {
		case 'gain':
			if (!missionsUp(g).some((m) => m.id === d.id && m.side === d.side && (m.subject ?? '') === (d.subject ?? ''))) gainMission(g, d.id, d.side, d.subject)
			break
		case 'event': {
			const text = d.text.replace('{place}', card(g.inst[g.location].id).name.toUpperCase())
			if (!test({ event: text })) onTracker(g, text)
			break
		}
		case 'complete': {
			const m = missionsUp(g).find((x) => x.id === d.id && (x.side === d.side || d.id === '01414') && (!d.subject || !x.subject || x.subject === d.subject))
			if (!m) break
			// the basket is written down as the delivery it was; the same for Spire in Bloom's second sides that aren't on the tracker
			if (['01417', '04031', '04032', '04034', '04035'].includes(m.id)) m.side = 'A'
			completeMission(g, m)
			break
		}
		case 'settle': {
			const m = missionsUp(g).find((x) => x.id === d.id && x.side === d.side && x.subject === d.subject)
			if (m) completeMission(g, m)
			else {
				g.completed = [...(g.completed ?? []), { id: d.id, side: d.side, ...(d.subject ? { subject: d.subject } : {}), gained: true }]
				log(g, `Mission complete: ${missionTitle(d.id, d.side, d.subject)}.`)
			}
			break
		}
		case 'bubble': {
			const m = missionsUp(g).find((x) => x.id === d.id)
			if (m) bubble(g, m, g.inst[g.location].id)
			break
		}
		case 'answer': {
			const m = mission(g, '01421B')
			if (!m) break
			m.marks = { ...m.marks, [d.mark]: (m.marks?.[d.mark] ?? 0) + 1 }
			log(g, `1 ${d.mark} token added to ${nameOf(g, m.uid)}.`)
			break
		}
		case 'go':
			step({ k: 'guide', entry: d.entry, pack: d.pack ?? 'Core', why: `${job.title} sends you on` })
			break
		case 'afterDraw':
			g.afterDraw = [...(g.afterDraw ?? []), ...d.then]
			break
		case 'shuffleIn': {
			let n = 0
			const side = d.deck ? sideDeck(g, d.deck) : null
			const deck = side ?? g.pathDeck
			for (; n < d.n && spare(g, d.id) > 0 && !goneForGood(g).includes(d.id); n++) deck.push(d.id)
			deck.splice(0, deck.length, ...shuffle(deck, g.rng))
			if (n) log(g, `${n} ${card(d.id).name}${n > 1 ? 's are' : ' is'} shuffled into the ${side ? d.deck : 'path'} deck.`)
			break
		}
		case 'afterArrival': {
			// before the starting hands: arrive() is still to come
			const waiting = [...g.queue, ...g.jobs.flatMap((j) => j.eff.steps.flatMap((s) => (s.k === 'queueBack' ? s.queue : [])))]
			const k = g.jobs.findIndex((j) => j.sys === 'moments')
			if (g.phase === 'setup' && waiting.some((q) => q.kind === 'mulligan')) g.afterArrival = [...(g.afterArrival ?? []), ...d.then]
			else if (k < 0) next(d.then)
			else g.jobs.splice(k + 1, 0, afterSetup(g, d.then))
			break
		}
		case 'bring': {
			if (test({ inPlay: d.id }) || !(spare(g, d.id) > 0 || g.pathDeck.includes(d.id) || g.pathDiscard.includes(d.id))) break
			const roles = g.rangers.map((R) => R.roleUid)
			const p = roles.length === 1 ? roles : choose(g, job, key, roles, 1, `${job.title}: ${card(d.id).name} enters play within reach of which Ranger?`)
			if (!p) return 'wait'
			takeCopy(g, d.id)
			putPathInPlay(g, d.id, g.rangers.findIndex((R) => R.roleUid === p[0]), 'is joined by', 'reach', undefined, true)
			break
		}
		case 'endStory':
			completeStory(g)
			break
		case 'reclaimersGone': {
			const out = isFlood
			for (const i of Object.values(g.inst)) if (i.kind === 'path' && out(i.id)) removeInst(g, i.uid, 'collection')
			for (const i of inPlay(g)) if (g.inst[i.uid] && i.kind === 'path' && traitsOf(g, i.uid).includes('reclaimer')) removeInst(g, i.uid, 'collection')
			g.pathDeck = g.pathDeck.filter((id) => !out(id))
			g.pathDiscard = g.pathDiscard.filter((id) => !out(id))
			log(g, 'The Reclaimers in play and the Floods return to the General set.')
			break
		}
		case 'travel':
			// whatever was going on stops here, as when the way out is taken in the middle of a test
			g.jobs = []
			g.queue = []
			endOfTest(g)
			g.acting = null
			goTo(g, d.to, d.terrain, false)
			break
		case 'fatigue':
			for (let r = 0; r < nRangers(g) && !g.ended; r++) sufferFatigue(g, r, d.n, job.title)
			break
		case 'enter':
			if (!(spare(g, d.id) > 0 || g.pathDeck.includes(d.id) || g.pathDiscard.includes(d.id))) break
			takeCopy(g, d.id)
			putPathInPlay(g, d.id, d.next ? (g.lead + 1) % nRangers(g) : g.lead, 'finds')
			break
		case 'reshuffle':
			g.pathDeck = shuffle([...g.pathDeck, ...g.pathDiscard.splice(0)], g.rng)
			log(g, 'The path discard is shuffled into the path deck.')
			break
		case 'comeOff':
			for (const R of g.rangers) if (R.token != null && g.inst[R.token]?.id === d.id) R.token = null
			log(g, `The Ranger tokens on ${card(d.id).name} return to their roles.`)
			break
		case 'refresh': {
			// as you arrive, that phase is already under way: only what the card just turned over adds is missing
			const k = g.phase === 'refresh' ? g.jobs.findIndex((j) => j.sys === 'readyAll') : -1
			if (k >= 0) {
				const m = mission(g, '04031B')
				const rf = m && P(g, m.uid).refresh
				if (m && rf) g.jobs.splice(k, 0, { ...afterSetup(g, []), title: `${nameOf(g, m.uid)} (refresh)`, eff: rf, src: m.uid })
				break
			}
			// the rest of the test isn't resolved, but what is being cleared still goes, and entries still waiting are read
			g.queue = job.eff.steps.slice(job.i + 1).flatMap((s) => (s.k === 'queueBack' ? s.queue.filter((q) => q.kind === 'guide') : []))
			g.jobs = g.jobs.filter((j) => j !== job && (j.sys === 'clearDone' || (j.src != null && !!g.inst[j.src]?.clearing)))
			endOfTest(g)
			g.acting = null
			refresh(g)
			break
		}
		case 'mirth': {
			// whoever is being cleared by this entry, or the friend it names
			const being = d.id ? thisOne(g, d.id)?.uid : g.jobs.find((j) => j.sys === 'clearDone')?.target
			if (being != null && g.inst[being]) {
				g.inst[being].progress = 0
				addMark(g, being, 'mirth', 1)
			}
			const m = mission(g, '04031B')
			if (m) m.exhausted = false
			break
		}
		case 'sting': {
			const being = d.of ? thisOne(g, d.of) : undefined
			if (being) addTokens(g, being.uid, 'harm', 1)
			break
		}
		case 'mirthOn': {
			// (the one being cleared by this entry)
			const being = g.jobs.find((j) => j.sys === 'clearDone')?.target
			const n = being != null ? mark(g, being, 'mirth') : 0
			const m = mission(g, '04030B')
			if (!n || !m) break
			addMark(g, being!, 'mirth', -n)
			addMark(g, m.uid, 'mirth', n)
			break
		}
		case 'packUp':
			for (const i of Object.values(g.inst).filter((x) => x.kind === 'path' && d.ids.includes(x.id))) {
				log(g, `${nameOf(g, i.uid)} leaves.`)
				// (what is being cleared goes once it has finished clearing)
				if (i.clearing) i.aside = true
				else removeInst(g, i.uid, 'collection')
			}
			g.pathDeck = g.pathDeck.filter((id) => !d.ids.includes(id))
			g.pathDiscard = g.pathDiscard.filter((id) => !d.ids.includes(id))
			break
		case 'putBack':
			// (someone being carried is facedown on a role)
			for (const i of Object.values(g.inst).filter((x) => x.id === d.id && x.kind === 'path')) {
				log(g, `${card(i.id).name} leaves.`)
				removeInst(g, i.uid, 'collection')
			}
			break
		case 'endDay':
			if (d.camp === 'here') {
				const at = g.inst[g.location].id
				step({ k: 'endDay', reason: `You make camp at ${card(at).name}.`, camp: { id: at, terrain: g.terrain }, rest: !d.evening })
			} else step({ k: 'endDay', reason: d.camp ? `You make camp at ${card(d.camp.at).name}.` : `${job.title}: the day ends.`, ...(d.camp ? { camp: { id: d.camp.at, terrain: d.camp.terrain } } : {}) })
			break
		case 'reward':
			if (g.rewards.includes(d.id)) break
			g.rewards = [...g.rewards, d.id]
			t().rewards = [...(t().rewards ?? []), d.id]
			log(g, `Reward unlocked: ${card(d.id).name}.`)
			break
		case 'above':
			t().above = [...(t().above ?? []), { day: g.day + d.days, entry: d.entry }]
			log(g, `Campaign tracker: entry ${d.entry} in ${d.days} days.`)
			break
		case 'find':
			if (test({ inPlay: d.id }) || (d.deck && !g.pathDeck.includes(d.id)) || !(spare(g, d.id) > 0 || g.pathDeck.includes(d.id) || g.pathDiscard.includes(d.id))) break
			if (d.deck) {
				g.pathDeck.splice(g.pathDeck.indexOf(d.id), 1)
				g.pathDeck = shuffle(g.pathDeck, g.rng)
			} else takeCopy(g, d.id)
			putPathInPlay(g, d.id, g.lead, 'finds', undefined, undefined, d.quiet)
			break
		case 'turn': {
			const m = mission(g, `${d.id}${d.back ? 'B' : 'A'}`)
			if (!m) break
			// (the job that sent you here would turn it too: only once)
			for (const j of g.jobs) if (j.src === m.uid) j.eff.steps = j.eff.steps.filter((s, k) => k < j.i || s.k !== 'flip')
			flip(g, m.uid)
			break
		}
		case 'stock': {
			const it = thisOne(g, d.id)
			if (!it) break
			it.tokens += d.n
			log(g, `${d.n} ${(card(d.id).tokens?.name ?? 'tokens').toLowerCase()} added to ${nameOf(g, it.uid)}.`)
			break
		}
		case 'restock': {
			const to = thisOne(g, RAEMON)
			for (let k = 0; to && k < d.n; k++) {
				const taken = Array.from({ length: k }, (_, j) => job.picks[`${key}:${j}`]?.[0])
				const from = inPlay(g).filter((i) => typeOf(g, i.uid) === 'Feature' && mark(g, i.uid, 'supply') > taken.filter((u) => u === i.uid).length).map((i) => i.uid)
				if (!from.length) break
				const p = from.length === 1 ? from : choose(g, job, `${key}:${k}`, from, 1, `${job.title}: pick up a box of supplies from which feature?`)
				if (!p) return 'wait'
				job.picks[`${key}:${k}`] = p
			}
			for (let k = 0; to && k < d.n; k++) {
				const u = job.picks[`${key}:${k}`]?.[0]
				if (u == null) break
				addMark(g, u, 'supply', -1)
				to.tokens++
			}
			break
		}
		case 'resolve': {
			// one job per Ranger, right after this entry (he's still clearing: his own job is behind these)
			const it = thisOne(g, d.id)
			const eff = it && P(g, it.uid).challenge[d.sym]
			if (!it || !eff) break
			const order = g.rangers.map((_, k) => (g.lead + k) % nRangers(g))
			g.jobs.splice(g.jobs.indexOf(job) + 1, 0, ...order.map((r): Job => ({ ...afterSetup(g, []), title: `${nameOf(g, it.uid)}: ${rangerName(g, r)}`, ranger: r, src: it.uid, eff })))
			break
		}
		case 'wares': {
			const order = g.rangers.map((_, k) => (g.lead + k) % nRangers(g))
			g.jobs.splice(g.jobs.indexOf(job) + 1, 0, ...order.map((r): Job => ({ ...afterSetup(g, []), title: `${job.title}: ${rangerName(g, r)}`, ranger: r, eff: { text: '', pre: [], steps: [{ k: 'gratitude', or: d.or }], auto: true } })))
			break
		}
		case 'treats': {
			const order = g.rangers.map((_, k) => (g.lead + k) % nRangers(g))
			g.jobs.splice(g.jobs.indexOf(job) + 1, 0, ...order.map((r): Job => ({ ...afterSetup(g, []), title: `${job.title}: ${rangerName(g, r)}`, ranger: r, eff: { text: '', pre: [], steps: [{ k: 'tradeEnergy', or: d.or }], auto: true } })))
			break
		}
		case 'swap': {
			const m = mission(g, `${d.from}A`)
			if (!m) break
			log(g, `${missionTitle(d.to, 'A')} replaces ${nameOf(g, m.uid)}.`)
			g.missions = g.missions.filter((u) => u !== m.uid)
			for (const R of g.rangers) if (R.token === m.uid) R.token = null
			delete g.inst[m.uid]
			t().swapped = [...new Set([...(t().swapped ?? []), d.from])]
			gainMission(g, d.to, 'A')
			break
		}
		case 'afterwards':
			g.jobs.push({ ...afterSetup(g, d.then), title: job.title })
			break
		case 'calm': {
			const m = mission(g, '01428B')
			const q = m && quarry(g, m)
			if (q) addTokens(g, q.uid, 'progress', d.n * nRangers(g))
			break
		}
		case 'bringNext': {
			const id = g.pathDeck.find((x) => fakeMatch(x, { words: ['predator'] }))
			if (!id) {
				log(g, 'No predator to find in the path deck.')
				break
			}
			const roles = g.rangers.map((R) => R.roleUid)
			const p = roles.length === 1 ? roles : choose(g, job, key, roles, 1, `${job.title}: ${card(id).name} enters play within reach of which Ranger?`)
			if (!p) return 'wait'
			g.pathDeck.splice(g.pathDeck.indexOf(id), 1)
			g.pathDeck = shuffle(g.pathDeck, g.rng)
			putPathInPlay(g, id, g.rangers.findIndex((R) => R.roleUid === p[0]), 'finds', 'reach')
			break
		}
		case 'forGood':
			// it leaves the table once it has finished clearing
			for (const i of Object.values(g.inst)) if (i.id === d.id) i.aside = true
			g.pathDeck = g.pathDeck.filter((id) => id !== d.id)
			g.pathDiscard = g.pathDiscard.filter((id) => id !== d.id)
			log(g, `${card(d.id).name} is out of the Valley set for the rest of the campaign.`)
			break
		case 'effigy': {
			const open = canBeEffigy(g)
			if (!open.length) {
				log(g, 'No being from your completed missions can become an effigy now.')
				break
			}
			const k = open.length > 1 ? askCard(g, job, key, g.lead, 'Which being becomes an effigy at Terra Lodge?', open) : 0
			if (k === null) return 'wait'
			onTracker(g, `Effigy: ${card(open[k]).name}`)
			for (const i of Object.values(g.inst)) if (i.id === open[k] && i.kind === 'path') removeInst(g, i.uid, 'collection')
			g.pathDeck = g.pathDeck.filter((id) => id !== open[k])
			g.pathDiscard = g.pathDiscard.filter((id) => id !== open[k])
			raiseEffigies(g)
			break
		}
		case 'helped': {
			const hands = missionsUp(g).filter((m) => HANDS.includes(m.id))
			const on = hands.filter((m) => m.attachedTo != null && g.inst[m.attachedTo]?.id === d.id)
			for (const m of on.length ? on : hands.length === 1 && hands[0].attachedTo == null ? hands : []) {
				log(g, `${nameOf(g, m.uid)} returns to the collection.`)
				g.missions = g.missions.filter((u) => u !== m.uid)
				for (const R of g.rangers) if (R.token === m.uid) R.token = null
				delete g.inst[m.uid]
			}
			break
		}
		case 'help': {
			const who = thisOne(g, d.id)
			const free = freeHand(g)
			if (!who || !free) break
			const uid = typeof free === 'string' ? addInst(g, free, 'attached', null, 'mission') : free.uid
			Object.assign(g.inst[uid], { since: g.day, boxes: 0, gained: true, attachedTo: who.uid, zone: 'attached' })
			if (typeof free === 'string') g.missions.push(uid)
			log(g, `New mission: ${nameOf(g, uid)}, attached to ${nameOf(g, who.uid)}.`)
			break
		}
		case 'keep': {
			const who = thisOne(g, d.id)
			if (who) who.progress = 0
			break
		}
		case 'progress': {
			const it = thisOne(g, d.id)
			if (it) addTokens(g, it.uid, 'progress', d.n)
			break
		}
		case 'beside': {
			const who = thisOne(g, d.who)
			if (!who || test({ inPlay: d.id }) || !(g.pathDeck.includes(d.id) || (d.any && (spare(g, d.id) > 0 || g.pathDiscard.includes(d.id))))) break
			if (d.any) takeCopy(g, d.id)
			else {
				g.pathDeck.splice(g.pathDeck.indexOf(d.id), 1)
				g.pathDeck = shuffle(g.pathDeck, g.rng)
			}
			putPathInPlay(g, d.id, who.owner ?? g.lead, 'finds', who.zone === 'reach' ? 'reach' : 'along', undefined, true)
			break
		}
		case 'strip': {
			const who = thisOne(g, d.id)
			for (const a of who ? attachments(g, who.uid) : []) if (a.kind === 'path') removeInst(g, a.uid, 'discard')
			break
		}
		case 'trade': {
			// one job per Ranger, right after this entry
			const order = g.rangers.map((_, k) => (g.lead + k) % nRangers(g))
			const looks: number[] = []
			for (const r of d.search ? order : []) {
				if (!g.rangers[r].deck.some((id) => card(id).type === 'Gear')) continue
				const k = askCard(g, job, `${key}:${r}`, r, `${rangerName(g, r)}: search your deck for a gear first?`, [d.who, g.inst[g.rangers[r].roleUid].id], false, ['Search your deck for a gear', 'No thanks'])
				if (k === null) return 'wait'
				if (k === 0) looks.push(r)
			}
			const steps = (list: number[], s: Step): Job[] => list.map((r) => ({ ...afterSetup(g, []), title: `${job.title}: ${rangerName(g, r)}`, ranger: r, eff: { text: '', pre: [], steps: [s], auto: true } }))
			g.jobs.splice(g.jobs.indexOf(job) + 1, 0, ...steps(looks, { k: 'searchDeck', f: { words: ['gear'] } }), ...steps(order, { k: 'swapCard', type: 'Gear', from: 'hand', to: 'hand', or: d.or }))
			break
		}
		case 'ride': {
			// (a prompt saved when both Spires were on the map keeps its list)
			job.picks[`${key}:map`] ??= [job.picks[`${key}:to`] ? 0 : 1]
			const all = rides(g, d.on, !job.picks[`${key}:map`][0])
			const here = g.inst[g.location].id
			const places = [...new Set(all.map((w) => w.to))].sort((a, b) => card(a).name.localeCompare(card(b).name))
			const k = askCard(g, job, `${key}:to`, g.lead, 'Travel at once, even past ready obstacles? Where to?', [here, ...places], false, ['Stay here for now', ...places.map((id) => card(id).name)])
			if (k === null) return 'wait'
			if (!k) break
			const to = places[k - 1]
			const by = all.filter((w) => w.to === to)
			const p = by.length > 1 ? askCard(g, job, `${key}:by`, g.lead, `Which way to ${card(to).name}? The last path you cross makes the path deck.`, by.map((w) => w.over!), false, by.map((w) => `Over ${card(w.over!).name}: ${TERRAINS[w.path] ?? w.path}`)) : 0
			if (p === null) return 'wait'
			const camp = askCard(g, job, `${key}:camp`, g.lead, `You reach ${card(to).name}.`, [to, to], false, [`Travel to ${card(to).name}`, `Travel to ${card(to).name} and make camp`])
			if (camp === null) return 'wait'
			// the rest of the test isn't resolved
			g.jobs = []
			g.queue = []
			endOfTest(g)
			g.acting = null
			goTo(g, to, by[p].path, camp === 1)
			break
		}
		case 'bond': {
			const bond = Object.values(g.inst).find((i) => i.id === BOND && i.attachedTo == null)
			if (!bond) break
			const r = d.by ?? g.lead
			const kin = FAMILIES[g.terrain]
			const near = kin ? inPlay(g).filter((i) => i.id === kin.parent && i.kind === 'path' && !i.faceDown && !i.clearing).map((i) => i.uid) : []
			if (kin && !near.length && (g.pathDeck.includes(kin.parent) || g.pathDiscard.includes(kin.parent))) {
				const pile = g.pathDeck.includes(kin.parent) ? g.pathDeck : g.pathDiscard
				pile.splice(pile.indexOf(kin.parent), 1)
				if (pile === g.pathDeck) g.pathDeck = shuffle(g.pathDeck, g.rng)
				near.push(putPathInPlay(g, kin.parent, r, 'finds'))
			}
			if (!near.length) {
				discardCard(g, bond.uid)
				addJob(g, SYS('drawPath', r), 'front')
				break
			}
			const p = near.length > 1 ? choose(g, job, key, near, 1, `Which ${card(kin.parent).name} is the parent?`) : near
			if (!p) return 'wait'
			Object.assign(bond, { attachedTo: p[0], zone: 'attached', owner: null })
			log(g, `${nameOf(g, bond.uid)} is attached to ${nameOf(g, p[0])}.`)
			if (spare(g, kin.young) > 0) putPathInPlay(g, kin.young, r, 'finds')
			break
		}
		case 'mount': {
			const it = thisOne(g, d.id)
			if (!it) break
			const roles = g.rangers.map((R) => R.roleUid)
			const p = roles.length === 1 ? roles : choose(g, job, key, roles, 1, `${job.title}: who rides ${nameOf(g, it.uid)}?`)
			if (!p) return 'wait'
			Object.assign(it, { attachedTo: p[0], zone: 'attached', owner: null, progress: 0 })
			log(g, `${nameOf(g, it.uid)} is attached to ${rangerName(g, roles.indexOf(p[0]))}’s role.`)
			break
		}
		case 'danced': {
			const all = Object.values(g.inst).filter((i) => i.clearing && i.kind === 'path' && isHuman(i.id))
			const who = all.find((i) => g.rangers.some((R) => R.token === i.uid)) ?? all[0]
			const known = who && PARTNERS[who.id]
			next(known && !test({ event: known[0] }) ? [{ do: 'event', text: known[0] }, { do: 'reward', id: known[1] }] : [{ do: 'reward', id: CROWN }])
			break
		}
		case 'exhaustBeings':
			for (const i of inPlay(g))
				if (i.kind === 'path' && typeOf(g, i.uid) === 'Being' && !i.exhausted) {
					i.exhausted = true
					log(g, `${nameOf(g, i.uid)} is exhausted.`)
				}
			break
		case 'guests': {
			const pool = [...new Set(setAll(g, 'The Valley'))].filter((id) => isHuman(id) && spare(g, id) > 0)
			const come: string[] = []
			while (come.length < d.n) {
				const open = pool.filter((id) => !come.includes(id))
				if (!open.length) break
				const k = askCard(g, job, `${key}:${come.length}`, g.lead, `Who joins the path deck? (${come.length} of up to ${d.n} so far)`, open, true)
				if (k === null) return 'wait'
				if (k >= open.length) break
				come.push(open[k])
			}
			if (come.length) g.pathDeck = shuffle([...g.pathDeck, ...come], g.rng)
			for (const id of come) log(g, `${card(id).name} is shuffled into the path deck.`)
			break
		}
		case 'noSetup':
			g.jobs = g.jobs.filter((j) => j === job || j.src !== g.location || !j.title.startsWith('Arrival at '))
			g.noDraw = true
			break
		case 'partners': {
			const order = g.rangers.map((_, k) => (g.lead + k) % nRangers(g))
			const out = goneForGood(g)
			const here = inPlay(g).map((i) => i.id)
			const pool = Object.values(CARDS)
				.filter((c) => c.back === 'path' && (g.packs ?? ['Core']).includes(c.pack) && isHuman(c.id) && !out.includes(c.id) && !here.includes(c.id) && (spare(g, c.id) > 0 || g.pathDeck.includes(c.id) || g.pathDiscard.includes(c.id)))
				.map((c) => c.id)
			const with_: string[] = []
			for (const r of order) {
				const open = pool.filter((id) => !with_.includes(id))
				if (!open.length) break
				const k = askCard(g, job, `${key}:${r}`, r, `${rangerName(g, r)}: who do you dance with?`, open)
				if (k === null) return 'wait'
				with_.push(open[k])
			}
			with_.forEach((id, n) => {
				takeCopy(g, id)
				g.rangers[order[n]].token = putPathInPlay(g, id, order[n], 'dances with', 'reach', 'none', true)
			})
			break
		}
		case 'draw': {
			const sym = CHALLENGE[drawChallenge(g)].symbol
			const safe = d.safe.includes(sym)
			log(g, `Challenge card drawn: ${SYM_LABEL[sym]} ${sym}: ${safe ? 'you get across safely' : 'it goes wrong'}.`)
			if (!safe) next(d.else)
			break
		}
		case 'injury':
			for (let r = 0; r < nRangers(g) && !g.ended; r++) injure(g, r, d.n)
			break
		case 'night':
			return night(g, d.at, job, key)
		case 'energy':
			for (let r = 0; r < nRangers(g); r++)
				if (!job.picks[`${key}:${r}`]) {
					g.queue.unshift({ kind: 'aspect', title: job.title, text: `${rangerName(g, r)}: gain 1 energy of which type?`, ranger: r, options: ASPECTS.slice(), key: `${key}:${r}` })
					return 'wait'
				}
			g.rangers.forEach((R, r) => {
				const a = ASPECTS[job.picks[`${key}:${r}`][0]]
				R.energy[a]++
				log(g, `${R.name} gains 1 ${a}.`)
			})
			break
		case 'flooded': {
			const m = mission(g, '01419A')
			for (const id of ['01377', '01386', '01381']) {
				const text = `${card(id).name.toUpperCase()} FLOODED`
				if (m && !m.checked?.includes(id) && !test({ event: text })) onTracker(g, text)
			}
			break
		}
		case 'dry': {
			const text = `${card(g.inst[g.location].id).name} FLOODED`
			g.events = g.events?.filter((e) => !sameEvent(e, text))
			const tr = t()
			tr.events = tr.events.filter((e) => !sameEvent(e, text))
			tr.erase = [...(tr.erase ?? []), text]
			log(g, `Campaign tracker: ${text.toUpperCase()} is crossed off.`)
			break
		}
		case 'newPath':
			// only as the day begins: the table is already laid otherwise
			if (g.phase === 'setup') buildPathDeck(g, g.inst[g.location].id, g.terrain)
			break
		case 'home': {
			const it = thisOne(g, d.id)
			if (!it) break
			log(g, `${nameOf(g, it.uid)} returns to the ${card(d.id).set} set.`)
			if (it.clearing) it.aside = true
			else removeInst(g, it.uid, 'collection')
			break
		}
		case 'shift': {
			const it = thisOne(g, d.id)
			if (it) moveCard(g, it.uid, it.zone === 'reach' ? 'along' : 'reach', g.acting ?? g.lead)
			break
		}
		case 'floodOn': {
			const id = '01335'
			const dry = inPlay(g).filter((i) => i.kind === 'path' && i.attachedTo == null && ['Feature', 'Being'].includes(typeOf(g, i.uid)) && !attachments(g, i.uid).some((a) => !a.faceDown && isFlood(a.id)))
			if (!dry.length) break
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'choose', title: job.title, text: 'Attach a Flood to which card? (none if you like)', options: dry.map((i) => i.uid), min: 0, max: 1, key, ranger: job.ranger })
				return 'wait'
			}
			if (!p.length) break
			let uid: number
			if (spare(g, id) > 0 || g.pathDeck.includes(id) || g.pathDiscard.includes(id)) {
				takeCopy(g, id)
				uid = addInst(g, id, 'attached', null, 'path')
			} else {
				// both are in play: one of them moves
				const all = Object.values(g.inst).filter((i) => i.id === id && !i.faceDown).map((i) => i.uid)
				const f = all.length > 1 ? choose(g, job, `${key}f`, all, 1, `${job.title}: which Flood moves there?`) : all
				if (!f) return 'wait'
				if (!f.length) break
				uid = f[0]
			}
			Object.assign(g.inst[uid], { attachedTo: p[0], zone: 'attached', owner: null, tokens: 0 })
			log(g, `${nameOf(g, uid)} is attached to ${nameOf(g, p[0])}.`)
			if (g.inst[p[0]].zone !== 'along') moveCard(g, p[0], 'along', g.lead)
			break
		}
		case 'newWeather': {
			const now = g.weather.map((u) => g.inst[u]).filter(Boolean)
			// (the arcology's weather stays below ground)
			const open = Object.values(CARDS).filter((c) => c.type === 'Weather' && c.pack !== 'LoA' && (g.packs ?? ['Core']).includes(c.pack) && !now.some((i) => i.id === c.id)).map((c) => c.id)
			const k = askCard(g, job, key, g.lead, 'Which weather does Aell call up? It keeps as many tokens as the last.', open)
			if (k === null) return 'wait'
			const tokens = now.reduce((n, i) => n + i.tokens, 0)
			for (const u of g.weather) delete g.inst[u]
			g.weather = [addInst(g, open[k], 'surroundings', null, 'weather')]
			g.inst[g.weather[0]].tokens = tokens
			if (g.skies) g.skies.valley = { id: open[k], side: 'A' }
			log(g, `Weather: ${card(open[k]).name}.`)
			break
		}
		case 'returnBeat': {
			const pile = g.challengeDiscard
			if (!pile.length) break
			if (!job.picks[key]) {
				job.option = undefined
				job.asked = undefined
				const options = [...pile.map((c) => SYM_LABEL[CHALLENGE[c].symbol]), 'No thanks']
				g.queue.unshift({ kind: 'ask', title: job.title, text: 'Shuffle one of these back into the challenge deck?', ranger: job.ranger, yes: options[0], options, faces: [...pile, null] })
				job.picks[key] = [-1]
				return 'wait'
			}
			const k = job.option ?? (job.asked === false ? 1 : 0)
			job.option = undefined
			job.asked = undefined
			if (k >= pile.length) break
			g.challenge = shuffle([...g.challenge, ...pile.splice(k, 1)], g.rng)
			log(g, 'A challenge card is shuffled back into the challenge deck.')
			break
		}
		case 'tech': {
			const isTech = (id: string) => /\btech\b/i.test(card(id).traits ?? '')
			const plan: (() => void)[] = []
			for (const r of g.rangers.map((_, k) => (g.lead + k) % nRangers(g))) {
				const R = g.rangers[r]
				const low = Object.values(g.inst).filter((i) => i.kind === 'ranger' && !i.faceDown && (i.owner ?? i.deckOf) === r && isTech(i.id) && i.tokens < startTokens(g, i.id, i.side))
				const found = [...new Set(R.deck)].filter((id) => isTech(id) && card(id).type === 'Gear')
				if (!low.length && !found.length) continue
				const k = askCard(g, job, `${key}:${r}`, r, `${R.name}: refill a tech, or put one from your deck into play?`, [...low.map((i) => i.id), ...found], true, [...low.map((i) => `Refill ${nameOf(g, i.uid)}`), ...found.map((id) => `Take ${card(id).name}`)])
				if (k === null) return 'wait'
				if (k < low.length)
					plan.push(() => {
						low[k].tokens = startTokens(g, low[k].id, low[k].side)
						log(g, `${nameOf(g, low[k].uid)} is refilled.`)
					})
				else if (k < low.length + found.length)
					plan.push(() => {
						const id = found[k - low.length]
						R.deck.splice(R.deck.indexOf(id), 1)
						R.deck = shuffle(R.deck, g.rng)
						const uid = addInst(g, id, 'player', r, 'ranger')
						g.inst[uid].deckOf = r
						log(g, `${R.name} puts ${card(id).name} into play.`)
						inline(g, () => gearPlayed(g, r, uid))
					})
			}
			for (const f of plan) f()
			break
		}
		case 'dropFatigue':
			for (const R of g.rangers) R.discard.push(...R.fatigue.splice(0))
			log(g, 'Each Ranger discards their fatigue stack.')
			break
		case 'steps':
			job.eff.steps.splice(job.i + 1, 0, ...d.steps)
			break
		case 'leaveOut':
			g.pathDeck = g.pathDeck.filter((id) => id !== d.id)
			break
		case 'discard':
			for (const i of inPlay(g).filter((x) => x.id === d.id)) {
				log(g, `${nameOf(g, i.uid)} is discarded.`)
				removeInst(g, i.uid, 'discard')
			}
			break
		case 'soothe':
			g.rangers.forEach((_, r) => soothe(g, r, d.n))
			break
		case 'scout':
			step({ k: 'scoutPath', amt: { n: d.n } })
			break
		case 'weather':
			if (g.weather.some((u) => g.inst[u].id === d.id && g.inst[u].side === 'A')) break
			for (const u of g.weather) delete g.inst[u]
			g.weather = [addInst(g, d.id, 'surroundings', null, 'weather')]
			if (g.skies) g.skies.valley = { id: d.id, side: 'A' }
			log(g, `Weather: ${card(d.id).name}.`)
			break
		case 'forecast':
			t().weather = { ...t().weather, ...Object.fromEntries(d.days.map((n) => [g.day + n, d.id])) }
			log(g, `Campaign tracker: ${card(d.id).name} is the weather for day${d.days.length > 1 ? 's' : ''} ${d.days.map((n) => g.day + n).join(', ')}.`)
			if (d.days.includes(0)) next([{ do: 'weather', id: d.id }])
			break
		case 'if':
			next(test(d.when) ? d.then : (d.else ?? []))
			break
		case 'choose': {
			const open = optionsOf(d, test)
			if (open.length > 1 && !job.picks[key]) {
				job.option = undefined
				g.queue.unshift({ kind: 'ask', title: job.title, text: 'What do you do?', ranger: job.ranger, yes: open[0].label, options: open.map((o) => o.label), cards: open.map((o) => (o.card === 'here' ? g.inst[g.location].id : o.card && placeFor(o.card, g.packs))) })
				job.picks[key] = [-1]
				return 'wait'
			}
			const o = open[open.length > 1 ? (job.option ?? (job.asked === false ? 1 : 0)) : 0]
			job.option = undefined
			job.asked = undefined
			if (!o) break
			log(g, `${job.title}: ${o.label}.`)
			next(o.then)
		}
	}
	return 'ok'
}
const afterSetup = (g: Game, then: Do[]): Job => ({ title: 'Campaign guide', eff: { text: '', pre: [], steps: then.map((d) => ({ k: 'guideDo' as const, d })), auto: true }, src: null, ranger: g.lead, effort: 0, target: null, that: null, stage: 'cond', i: 0, picks: {} })
/** Fun and Games: "Use [guide] 213 instead of the normal entries for each human (if they have a [guide])." */
const festive = (g: Game, id: string): '213' | '215' | undefined => (!isHuman(id) || !/\[guide\]/.test(card(id).text ?? '') ? undefined : mission(g, '04031B') ? '213' : mission(g, '04030B') ? '215' : undefined)
const isHuman = (id: string) => card(id).type === 'Being' && /\bhuman\b/i.test(card(id).traits ?? '')
/** Asks for one of these cards, shown as cards: its place in the list (the list's length = done), or null while waiting. */
function askCard(g: Game, job: Job, key: string, ranger: number, text: string, ids: string[], stop = false, labels = ids.map((id) => card(id).name)): number | null {
	const had = job.picks[key]
	if (had && had[0] >= 0) return had[0]
	if (!had) {
		const options = [...labels, ...(stop ? ['Done'] : [])]
		job.option = undefined
		job.asked = undefined
		g.queue.unshift({ kind: 'ask', title: job.title, text, ranger, yes: options[0], options, cards: [...ids, ...(stop ? [null] : [])] })
		job.picks[key] = [-1]
		return null
	}
	const k = job.option ?? (job.asked === false ? 1 : 0)
	job.option = undefined
	job.asked = undefined
	job.picks[key] = [k]
	return k
}
/**
 * Entry 24.1: in turn, each Ranger draws a challenge card or passes; a pair in front of one of them does something (once for each icon: our reading).
 * One step for each turn: how things stand goes along in the next step.
 */
function night(g: Game, was: Night | undefined, job: Job, key: string): 'ok' | 'wait' {
	const n = nRangers(g)
	const again = (at: Night) => void job.eff.steps.splice(job.i + 1, 0, { k: 'guideDo', d: { do: 'night', at } })
	if (!was) {
		reshuffleChallenge(g)
		again({ turn: g.lead, front: g.rangers.map(() => []), out: g.rangers.map(() => false), got: g.rangers.map(() => []) })
		return 'ok'
	}
	const at = structuredClone(was)
	if (at.out.every(Boolean) || !g.challenge.length) {
		g.challengeDiscard.push(...at.front.flat())
		reshuffleChallenge(g)
		log(g, 'The challenge deck is reshuffled.')
		return 'ok'
	}
	const r = at.turn
	at.turn = (r + 1) % n
	if (at.out[r]) {
		again(at)
		return 'ok'
	}
	const icons = (k: number) => at.front[k].map((c) => SYM_LABEL[CHALLENGE[c].symbol]).join(' ') || 'nothing yet'
	const k = askCard(g, job, key, r, `${rangerName(g, r)}: draw a challenge card, or pass and be out? In front of you: ${icons(r)}. Two ${SYM_LABEL.sun}: a reward. Two ${SYM_LABEL.mountain}: scout 6 and energy. Two ${SYM_LABEL.crest}: an injury, and you're out.`, ['01221', '01365'], false, ['Draw a challenge card', 'Pass'])
	if (k === null) return 'wait'
	if (k === 1) {
		at.out[r] = true
		log(g, `${rangerName(g, r)} passes.`)
		again(at)
		return 'ok'
	}
	// the card is only seen, not taken, until it's clear whose it is
	const c = g.challenge[0]
	const sym = CHALLENGE[c].symbol
	const who = [r, ...g.rangers.map((_, x) => x).filter((x) => x !== r && !at.out[x])]
	let to = r
	if (CHALLENGE[c].reshuffle && who.length > 1) {
		const p = askCard(g, job, `${key}to`, r, `${rangerName(g, r)} draws ${SYM_LABEL[sym]} with a reshuffle icon. In front of whom does it go?`, who.map((x) => g.inst[g.rangers[x].roleUid].id), false, who.map((x) => `${rangerName(g, x)} (${icons(x)})`))
		if (p === null) return 'wait'
		to = who[p]
	}
	g.challenge.shift()
	at.front[to].push(c)
	log(g, `${rangerName(g, r)} draws ${SYM_LABEL[sym]} ${sym}${to === r ? '' : ` and places it in front of ${rangerName(g, to)}`}.`)
	again(at)
	if (at.front[to].filter((x) => CHALLENGE[x].symbol === sym).length < 2 || at.got[to].includes(sym)) return 'ok'
	at.got[to].push(sym)
	const R = g.rangers[to]
	if (sym === 'sun') {
		log(g, `${R.name} has conquered their fears.`)
		job.eff.steps.splice(job.i + 1, 0, { k: 'guideDo', d: { do: 'reward', id: '01221' } })
	} else if (sym === 'mountain') {
		for (const a of ASPECTS) R.energy[a]++
		log(g, `${R.name} gains 1 energy of each aspect.`)
		addJob(g, { title: job.title, eff: { text: '', pre: [], steps: [{ k: 'scoutPath', amt: { n: 6 } }], auto: true }, src: null, ranger: to }, 'front')
	} else {
		g.challengeDiscard.push(...at.front[to].splice(0))
		at.out[to] = true
		log(g, `Fear overwhelms ${R.name}.`)
		injure(g, to)
	}
	return 'ok'
}
function completeMission(g: Game, m: Inst) {
	log(g, `Mission complete: ${nameOf(g, m.uid)}.`)
	g.missions = g.missions.filter((u) => u !== m.uid)
	g.completed = [...(g.completed ?? []), { id: m.id, side: m.side, ...(m.subject ? { subject: m.subject } : {}), ...(m.gained ? { gained: true } : {}) }]
	for (const R of g.rangers) if (R.token === m.uid) R.token = null
	delete g.inst[m.uid]
}
/** "Complete all Story and Interlude missions" (except these). */
function completeStory(g: Game, but: (m: Inst) => boolean = () => false) {
	for (const m of missionsUp(g)) if (!but(m) && traitsOf(g, m.uid).some((t) => t === 'story' || t === 'interlude')) completeMission(g, m)
}
/** The Heart has stopped: what entries 1.125a, 1.126a and 1.127a write down. */
function heartGone(g: Game, event: 'KILLED THE HEART' | 'SILENCED THE HEART') {
	completeStory(g)
	onTracker(g, event, ['1.129'], event === 'KILLED THE HEART' ? ['199'] : [])
}
const heartJob = (g: Game, title: string, src: number | null, ...steps: StepWhen[]) => addJob(g, { title, eff: { text: '', pre: [], steps, auto: true }, src, ranger: g.lead })
/** One of these missions was just gained: what the entry that gives it sets up. */
function heartGained(g: Game, m: Inst) {
	const at = g.inst[g.location]?.id
	switch (m.id + m.side) {
		case '03367B':
			// "Complete all story and interlude missions except for Rattling the Cage. Gain the Heart Attack mission."
			return completeStory(g, (x) => x.uid === m.uid || x.id === '03377')
		case '03369A':
			if (at === SPHERE) plantPrototype(g)
			return
		case THERAPY:
		case SHOCK: {
			if (at !== CAGE) return
			// both missions at once bring the Crimson Guardians only once
			const other = mission(g, m.id + m.side === THERAPY ? SHOCK : THERAPY)
			const add = [...(other ? [] : Array<string>(Math.max(0, Math.min(nRangers(g), spare(g, GUARDIAN)))).fill(GUARDIAN)), ...(m.id + m.side === THERAPY ? EMOTIONS.filter((id) => spare(g, id) > 0) : [])]
			if (!add.length) return
			g.pathDeck = shuffle([...g.pathDeck, ...add], g.rng)
			log(g, `${nameOf(g, m.uid)}: ${[...new Set(add)].map((id) => `${add.filter((x) => x === id).length > 1 ? `${add.filter((x) => x === id).length} ` : ''}${card(id).name}`).join(', ')} shuffled into the path deck.`)
			return
		}
	}
}
function plantPrototype(g: Game) {
	if (Object.values(g.inst).some((i) => i.id === PROTOTYPE)) return
	takeCopy(g, PROTOTYPE)
	putPathInPlay(g, PROTOTYPE, g.lead, 'finds', undefined, 'none', true)
}
/** To the Heart of It, at the Verdant Sphere: Overgrown hasn't been received or completed yet. */
const unseenPrototype = (g: Game) => !!mission(g, '03367A') && !missionsUp(g).some((m) => m.id === '03369') && !written(g).some((e) => /completed: (?:overgrown|jury rigged)|jury.?rigged a solution/i.test(e))
/** Where the heart chapter goes on: arriving, or starting the day there. */
function heartSites(g: Game, loc: string, travelled: boolean) {
	if (loc === SPHERE) {
		if (mission(g, '03369A')) plantPrototype(g)
		else if (unseenPrototype(g)) heartJob(g, nameOf(g, mission(g, '03367A')!.uid), mission(g, '03367A')!.uid, { k: 'mission', act: 'overgrow' })
	}
	if (loc !== CAGE) return
	const dark = travelled ? mission(g, '03358A') : undefined
	const m = mission(g, '03367A')
	if (dark) heartJob(g, nameOf(g, dark.uid), dark.uid, { k: 'mission', act: 'discover' })
	else if (m) heartJob(g, nameOf(g, m.uid), m.uid, { k: 'mission', act: 'confront' })
}
const heartNote = (g: Game, loc: string) => (loc === CAGE && mission(g, '03367A') ? ' (go to 107.1; the game asks what you decide and sets it up)' : loc === SPHERE && unseenPrototype(g) ? ' (go to 106.1; the game adds the mission and the Prototype)' : '')
/** Entries 1.120 and 1.123: "If you are at the Cage, read 107.1." */
function readyToConfront(g: Game) {
	const m = mission(g, '03367A')
	if (g.inst[g.location].id !== CAGE || !m) return
	heartJob(g, nameOf(g, m.uid), m.uid, { k: 'guide', entry: '107.1', pack: 'LoA', why: `${nameOf(g, m.uid)}: you are at the Cage (the game asks what you decide and sets it up)` }, { k: 'mission', act: 'confront' })
}
/** The Heart or the Prototype just flipped: The Cage Crumbles first ("When you flip the heart"), then its own Response. */
function heartFlipped(g: Game, uid: number) {
	const r = g.acting ?? g.lead
	const n0 = g.jobs.length
	const crumbles = g.inst[uid].id === THE_HEART ? missionsUp(g).filter((m) => CRUMBLES.includes(m.id + m.side)) : []
	for (const m of crumbles) addJob(g, { title: nameOf(g, m.uid), eff: { text: '', pre: [], steps: [{ k: 'mission', act: 'crumble' }], auto: true }, src: m.uid, ranger: r })
	addJob(g, { title: nameOf(g, uid), eff: { text: '', pre: [], steps: [{ k: 'mission', act: 'pulse' }], auto: true }, src: uid, ranger: r })
	// right after what made it flip
	if (n0) g.jobs.splice(1, 0, ...g.jobs.splice(n0))
}
/** Draws a challenge card and attaches it to an organ. */
function attachBeat(g: Game, uid: number) {
	const c = drawChallenge(g)
	g.challengeDiscard.splice(g.challengeDiscard.lastIndexOf(c), 1)
	const i = g.inst[uid]
	i.beats = [...(i.beats ?? []), c]
	log(g, `A challenge card (${SYM_LABEL[CHALLENGE[c].symbol]}) is attached to ${nameOf(g, uid)}: ${i.beats.length}.`)
}
/** Discards an attached challenge card. Rulebook, Reshuffle Icon: when one is discarded, the discard goes back into the deck. */
function dropBeat(g: Game, i: Inst, at: number) {
	const [c] = i.beats?.splice(at, 1) ?? []
	if (c == null) return
	g.challengeDiscard.push(c)
	if (!CHALLENGE[c].reshuffle) return
	reshuffleChallenge(g)
	log(g, 'The challenge deck is reshuffled.')
}
/** One of the first n challenge cards attached to it; null = waiting. */
function pickBeat(g: Game, job: Job, key: string, i: Inst, n: number, text: string): number | null {
	if (n <= 1) return 0
	if (job.picks[key]) return job.option ?? (job.asked === false ? 1 : 0)
	job.option = undefined
	const l = i.beats!.slice(0, n)
	const options = l.map((c) => `${SYM_LABEL[CHALLENGE[c].symbol]} ${CHALLENGE[c].symbol}`)
	g.queue.unshift({ kind: 'ask', title: job.title, text, ranger: job.ranger, yes: options[0], options, faces: l })
	job.picks[key] = [-1]
	return null
}
/** The steps of the heart chapter; undefined = not one of them. */
function heartStep(g: Game, act: MissionAct, job: Job, key: string, pickOne: (options: number[], text: string, k?: string) => number[] | null, enter: (id: string, why: string) => number): 'ok' | 'wait' | 'stop' | 'pause' | undefined {
	const r = job.ranger
	const m = job.src != null ? g.inst[job.src] : undefined
	const heart = inPlay(g).find((i) => i.id === THE_HEART)
	const isPowered = (i: Inst) => i.tokens > 0 && /^power$/i.test(card(i.id).tokens?.name ?? '')
	const attach = (u: number) => {
		if (!m) return
		Object.assign(m, { attachedTo: u, zone: 'attached', owner: null })
		log(g, `${nameOf(g, m.uid)} is attached to ${nameOf(g, u)}.`)
	}
	/** One of several answers: its number, null = waiting. */
	const decide = (text: string, options: string[]): number | null => {
		if (job.picks[key]) return job.option ?? (job.asked === false ? 1 : 0)
		job.option = undefined
		g.queue.unshift({ kind: 'ask', title: job.title, text, ranger: r, yes: options[0], options })
		job.picks[key] = [-1]
		return null
	}
	switch (act) {
		case 'heart': {
			if (heart) return 'ok'
			if (missionsUp(g).some((x) => x.id === '03372')) {
				log(g, 'The Heart is still: it isn’t put into play.')
				return 'ok'
			}
			takeCopy(g, THE_HEART)
			g.inst[putPathInPlay(g, THE_HEART, r, 'finds', undefined, 'none', true)].side = 'B'
			return 'ok'
		}
		case 'beat': {
			if (!m) return 'ok'
			attachBeat(g, m.uid)
			if (m.beats!.length < FLIPS_AT[m.id]) return 'ok'
			// "After all [sun] effects have resolved, flip this card."
			const end = g.jobs.findIndex((j) => j.sys === 'finishTest')
			let at = 0
			g.jobs.slice(0, end < 0 ? undefined : end).forEach((j, k) => j.title.includes(SYM_LABEL.sun) && (at = k))
			g.jobs.splice(at + 1, 0, { ...job, title: nameOf(g, m.uid), eff: { text: '', pre: [], steps: [{ k: 'mission', act: 'expand' }], auto: true }, stage: 'pre', i: 0, picks: {}, chal: false, cid: undefined })
			return 'ok'
		}
		case 'expand':
			if (m) flip(g, m.uid)
			return 'ok'
		case 'pulse': {
			if (!m) return 'ok'
			let left = job.picks.left?.[0]
			if (left == null) {
				left = m.beats?.length ?? 0
				if (m.id === THE_HEART && g.steady && left > 1) {
					const k = pickBeat(g, job, key, m, left, 'Beat Regulator: which one resolves? The others are discarded.')
					if (k === null) return 'wait'
					const [c] = m.beats!.splice(k, 1)
					for (let n = 1; n < left; n++) dropBeat(g, m, 0)
					m.beats!.unshift(c)
					left = 1
				}
				if (m.id === THE_HEART) delete g.steady
				m.exhausted = true
				log(g, `${nameOf(g, m.uid)} is exhausted${left ? ` while its challenge card${left > 1 ? 's resolve' : ' resolves'}` : ''}.`)
			} else {
				// the one that just resolved
				dropBeat(g, m, 0)
				left--
			}
			const sym = left > 0 ? CHALLENGE[m.beats![0]].symbol : undefined
			if (!sym) {
				m.exhausted = false
				log(g, `${nameOf(g, m.uid)} is readied.`)
				return 'ok'
			}
			log(g, `${nameOf(g, m.uid)}: the ${SYM_LABEL[sym]} effects resolve.`)
			g.chal ??= { asked: [], done: [] }
			const n0 = g.jobs.length
			challengeJobs(g, sym, activeCards(g, r, null), { ranger: r, effort: job.effort, target: null })
			g.jobs.splice(1, 0, ...g.jobs.splice(n0), { ...job, stage: 'pre', i: 0, picks: { left: [left] } })
			return 'ok'
		}
		case 'crumble': {
			const n = m?.tokens ?? 0
			if (!m || !n) return 'ok'
			m.tokens = 0
			log(g, `${nameOf(g, m.uid)}: ${n} fracture${n > 1 ? 's are' : ' is'} discarded.`)
			for (let k = 0; k < Math.floor(n / nRangers(g)) && !g.ended; k++) {
				if (!takeable(g, 'General').includes(RUBBLE)) {
					log(g, `Every ${card(RUBBLE).name} is already in play.`)
					break
				}
				enter(RUBBLE, 'is showered with')
			}
			return 'ok'
		}
		case 'steady':
			g.steady = true
			log(g, `${job.title}: if The Heart flips, only 1 of its challenge cards will resolve.`)
			return 'ok'
		case 'stimulate': {
			if (!heart?.beats?.length) {
				log(g, 'No challenge card is attached to The Heart.')
				return 'ok'
			}
			const k = pickBeat(g, job, key, heart, heart.beats.length, 'Discard which challenge card from The Heart?')
			if (k === null) return 'wait'
			log(g, `A challenge card (${SYM_LABEL[CHALLENGE[heart.beats[k]].symbol]}) is discarded from ${nameOf(g, heart.uid)}.`)
			dropBeat(g, heart, k)
			return 'ok'
		}
		case 'conduct': {
			const machines = candidates(g, { words: ['machine'] }, job)
			const from = machines.filter((u) => isPowered(g.inst[u]))
			if (!from.length || machines.length < 2) return 'stop'
			const a = pickOne(from, 'move 1 power from which machine?', `${key}from`)
			if (!a) return 'wait'
			const b = pickOne(machines.filter((u) => u !== a[0]), 'to which machine?', `${key}to`)
			if (!b) return 'wait'
			g.inst[a[0]].tokens--
			log(g, `1 power moves from ${nameOf(g, a[0])} to ${nameOf(g, b[0])}.`)
			addTokens(g, b[0], 'tokens', 1)
			return 'ok'
		}
		case 'feed':
			if (!heart) return 'ok'
			if (heart.harm) {
				heart.harm--
				log(g, `1 harm removed from ${nameOf(g, heart.uid)}.`)
			} else attachBeat(g, heart.uid)
			return 'ok'
		case 'shock': {
			if (!m) return 'ok'
			const n = nRangers(g)
			const pay = m.tokens >= n ? askOnce(g, job, key, job.title, `Discard ${n} power from ${nameOf(g, m.uid)}`, 'Suffer 1 injury') : false
			if (pay === null) return 'wait'
			if (pay) {
				m.tokens -= n
				log(g, `${n} power removed from ${nameOf(g, m.uid)}.`)
			} else injure(g, r, 1)
			return 'ok'
		}
		// ---- the emotions
		case 'settle':
			if (heart) attach(heart.uid)
			return 'ok'
		case 'shift': {
			const c = candidates(g, { words: ['organ'], path: true }, job).filter((u) => u !== m?.attachedTo)
			if (!m || !c.length) {
				log(g, 'There is no other organ in play.')
				return 'ok'
			}
			const p = pickOne(c, 'attach it to which organ?')
			if (!p) return 'wait'
			attach(p[0])
			return 'ok'
		}
		case 'ache': {
			const host = m?.attachedTo != null ? g.inst[m.attachedTo] : undefined
			if (!m || !heart || host?.id === THE_HEART) return 'ok'
			const pay = host && isPowered(host) ? askOnce(g, job, key, job.title, `Discard 1 power from ${nameOf(g, host.uid)}`, 'It goes back to The Heart') : false
			if (pay === null) return 'wait'
			if (pay) {
				host!.tokens--
				log(g, `1 power removed from ${nameOf(g, host!.uid)}.`)
			} else attach(heart.uid)
			return 'ok'
		}
		case 'drain':
			for (const i of inPlay(g).filter(isPowered)) {
				i.tokens--
				log(g, `1 power removed from ${nameOf(g, i.uid)}.`)
			}
			return 'ok'
		// ---- Overgrown, Jury Rigged
		case 'pull':
		case 'wither': {
			const p = inPlay(g).find((i) => i.id === PROTOTYPE && i.vines)
			if (!p) return 'ok'
			const to = act === 'wither' ? (m ? [m.uid] : []) : candidates(g, { words: ['flora'], path: true, active: true }, job)
			if (!to.length) {
				log(g, 'There is no active flora to move the vine to.')
				return 'ok'
			}
			const c = pickOne(to, 'move the vine to which flora?')
			if (!c) return 'wait'
			const n = Math.min(act === 'wither' ? 2 : 1, p.vines!)
			p.vines! -= n
			g.inst[c[0]].vines = (g.inst[c[0]].vines ?? 0) + n
			log(g, `${n} vine${n > 1 ? 's move' : ' moves'} from ${nameOf(g, p.uid)} to ${nameOf(g, c[0])} (${p.vines} left).`)
			return 'ok'
		}
		case 'tangle':
			if (zoneCards(g, 'reach', r).some((i) => !i.faceDown && (i.vines ?? 0) >= 2)) sufferFatigue(g, r, 1, job.title)
			return 'ok'
		case 'overgrow':
			if (unseenPrototype(g)) gainMission(g, '03369')
			return 'ok'
		case 'rigged':
			if (!m) return 'ok'
			completeMission(g, m)
			onTracker(g, 'JURY RIGGED A SOLUTION')
			readyToConfront(g)
			return 'ok'
		// ---- the decisions at the Cage
		case 'discover': {
			const k = decide('Rangers choose:', ['Search for another solution', 'Destroy the heart immediately'])
			if (k === null) return 'wait'
			if (m) completeMission(g, m)
			gainMission(g, '03367', k ? 'B' : 'A')
			return 'ok'
		}
		case 'confront': {
			if (!m || mission(g, THERAPY) || mission(g, SHOCK)) return 'ok'
			const spirits = consulted(written(g))
			const device = juryRigged(written(g))
			const k = decide(`On your tracker: consulted the spirits: ${spirits ? 'yes' : 'no'}; jury rigged a solution: ${device ? 'yes' : 'no'}. Rangers choose:`, ['Keep working on a solution', `Finish this: confront the Heart${spirits && device ? '' : spirits || device ? ' (with only one of the two)' : ' (all you can do is destroy it)'}`, 'Rest: make camp, the day ends'])
			if (k === null) return 'wait'
			if (k === 0) return 'ok'
			if (k === 2) {
				endDay(g, 'You make camp near the Cage.', true)
				return 'stop'
			}
			const entry = spirits && device ? '107.2a' : spirits ? '107.2b' : device ? '107.2c' : '107.2'
			missionEntry(g, entry, `${job.title}: you confront the Heart (the game adds the missions and the cards)`, false, 'LoA')
			if (!spirits && !device) gainMission(g, '03367', 'B')
			else {
				if (spirits) gainMission(g, '03370')
				if (device) gainMission(g, '03371')
				if (!spirits) gainMission(g, '03370', 'B')
				if (!device) gainMission(g, '03371', 'B')
			}
			return 'ok'
		}
		case 'verdict': {
			if (!m) return 'ok'
			const soul = m.id === '03370'
			const last = missionsUp(g).some((x) => CRUMBLES.includes(x.id + x.side))
			if (!last && g.completed?.some((c) => c.id === (soul ? '03371' : '03370') && c.side === 'A')) {
				completeStory(g)
				onTracker(g, 'SAVED THE HEART')
				gainMission(g, '03358', 'B')
				heartJob(g, 'The Heart is saved', null, { k: 'guide', entry: '1.128', pack: 'LoA', why: 'Both treatments worked (the game writes it on the tracker and adds the next mission)' }, { k: 'mission', act: 'campNow' })
				return 'ok'
			}
			const k = last ? 0 : decide('Rangers choose:', ['Let the heart pass away', soul ? 'Use your device to save it (Clear! is still to do)' : 'Don’t give up (Cardiac Therapy is still to do)'])
			if (k === null) return 'wait'
			if (k) {
				completeMission(g, m)
				return 'ok'
			}
			missionEntry(g, soul ? '1.126a' : '1.127a', `${job.title}: the Heart passes away (the game writes it on the tracker)`, false, 'LoA')
			heartGone(g, 'SILENCED THE HEART')
			endDay(g, 'The Heart is silent.')
			return 'stop'
		}
		case 'kill':
			missionEntry(g, '1.125a', 'The Heart stops (the game writes it on the tracker)', false, 'LoA')
			heartGone(g, 'KILLED THE HEART')
			endDay(g, 'The Heart is dead.')
			return 'stop'
		case 'campNow': {
			const yes = askOnce(g, job, key, job.title, 'End the day here (you count as having camped)', 'Play on')
			if (yes === null) return 'wait'
			if (!yes) return 'ok'
			endDay(g, 'You rest beside the beating Heart.', true)
			return 'stop'
		}
	}
	return undefined
}


// ---------------------------------------------------------------- abilities that happen at a moment (triggers.ts)

const timingCache = new Map<string, On[] | null>()
export function timingOf(t: string): On[] | null {
	if (!timingCache.has(t)) timingCache.set(t, readTiming(t))
	return timingCache.get(t)!
}
/** The Ranger who controls a Ranger card in play ("you" on its text). */
function controller(g: Game, i: Inst): number | null {
	if (i.kind === 'role') return g.rangers.findIndex((R) => R.roleUid === i.uid)
	return i.deckOf ?? i.owner ?? null
}
function onMatches(g: Game, on: On, ev: Ev, src: number | null, ctl: number): boolean {
	if (on.ev !== ev.e) return false
	if (on.you && ev.ranger !== ctl) return false
	const host = src != null ? g.inst[src]?.attachedTo : null
	switch (ev.e) {
		case 'success':
			if (on.tests && !on.tests.includes(ev.test)) return false
			if (on.spirit && !ev.spirit) return false
			if (on.minEffort && ev.effort < on.minEffort) return false
			if (on.attached && (host == null || ev.target !== host)) return false
			if (on.fromHost && (host == null || ev.src !== host)) return false
			if (on.words && (ev.target == null || !g.inst[ev.target] || !matches(g, ev.target, { words: on.words }, null))) return false
			return true
		case 'fatigue':
		case 'wouldFatigue':
			return !on.minN || ev.n >= on.minN
		case 'clear':
			if (on.by && on.by !== ev.how) return false
			if (on.attached && host !== ev.uid) return false
			if (on.minPresence && ev.presence < on.minPresence) return false
			if (on.words && (!g.inst[ev.uid] || !matches(g, ev.uid, { words: on.words }, null))) return false
			return true
		case 'play':
			if (on.types && !on.types.includes(ev.type)) return false
			if (on.onPath && (ev.target == null || g.inst[ev.target]?.kind !== 'path')) return false
			return true
		case 'enters':
			return !on.words || (!!g.inst[ev.uid] && matches(g, ev.uid, { words: on.words }, null))
		default:
			return true
	}
}
/** Moments in hand whose "Response: After …" is offered by the test screen instead. */
const SUCCESS_RESPONSE = /Response: After you succeed at an? (\w+) test, /i
type Offer = { src: number | null; id: string; ctl: number; a: Ability; moment: boolean; via?: Via }
function offers(g: Game, ev: Ev): Offer[] {
	const out: Offer[] = []
	for (const i of Object.values(g.inst)) {
		// (a moment attached to a Reverb Locket has to be played: momentSources)
		if (i.faceDown || (i.kind !== 'ranger' && i.kind !== 'role') || card(i.id).type === 'Moment') continue
		const ctl = controller(g, i)
		if (ctl == null || ctl < 0) continue
		// Deployed gear works only while ready
		if (i.exhausted && isDeployed(i.id)) continue
		for (const a of P(g, i.uid).abilities) {
			if (!a.timing) continue
			const ons = timingOf(a.timing)
			if (!ons?.some((on) => onMatches(g, on, ev, i.uid, ctl))) continue
			if (a.kind === 'exhaust' && i.exhausted) continue
			// Transverse Ocarina: X melodies, for the presence of the card it exhausts
			if (i.id === OCARINA) {
				const on = ev.e === 'play' && ev.target != null ? g.inst[ev.target] : undefined
				if (!on || on.exhausted || i.tokens < presence(g, on.uid)) continue
			} else if ((a.kind === 'exhaust' || a.kind === 'use') && a.use && i.tokens < a.use) continue
			out.push({ src: i.uid, id: i.id, ctl, a, moment: false })
		}
	}
	g.rangers.forEach((_, k) => {
		const seen = new Set<string>()
		for (const { id, via } of momentSources(g, k)) {
			if (seen.has(`${id}/${via}`)) continue
			seen.add(`${id}/${via}`)
			if (ev.e === 'success' && SUCCESS_RESPONSE.test(flat(id))) continue
			if (id === TEACHER && !g.rangers.some((_, n) => lessons(g, n, k).length)) continue
			if (id === GRATITUDE && !g.rangers.some((_, n) => Object.values(thanks(g, n)).some((x) => x.length))) continue
			for (const a of parsedOf(id).abilities) {
				if (a.kind !== 'response' || !a.timing) continue
				if (timingOf(a.timing)?.some((on) => onMatches(g, on, ev, null, k))) out.push({ src: null, id, ctl: k, a, moment: true, via })
			}
		}
	})
	return out
}
function offerJob(g: Game, o: Offer, ev: Ev, prefix: Step[] = [], declineTo: Step[] = []): NewJob {
	if (o.id === OCARINA && ev.e === 'play' && ev.target != null) {
		const x = presence(g, ev.target)
		o = { ...o, a: { ...o.a, use: x, effect: { ...o.a.effect, text: `exhaust ${nameOf(g, ev.target)} (${x} ${x === 1 ? 'melody' : 'melodies'})` } } }
	}
	const pay: Step[] = o.moment ? [{ k: 'payMoment', id: o.id, ranger: o.ctl, via: o.via }] : o.a.kind === 'exhaust' || o.a.kind === 'use' ? [{ k: 'payCard', uid: o.src!, exhaust: o.a.kind === 'exhaust', use: o.a.use ?? 0 }] : []
	const body = [...pay, ...prefix, ...o.a.effect.pre, ...o.a.effect.steps]
	// Rulebook, Response: responses on cards in play must resolve if possible (unless they say "may"); moments from hand and costs are a choice
	// Needle Moss is discarded with its flora: remember the harm and the area
	if (ev.e === 'clear' && o.id === NEEDLE_MOSS) body.splice(0, body.length, { k: 'addTok', what: 'harm', amt: { n: g.inst[ev.uid].harm }, to: { r: 'choose', f: { words: ['being'], area: areaOf(g, ev.uid) } } })
	const optional = o.moment || o.a.kind === 'exhaust' || o.a.kind === 'use' || /\byou may\b/i.test(o.a.text) || declineTo.length > 0
	const name = card(o.id).name
	const short = o.a.effect.text.length > 90 ? o.a.effect.text.slice(0, 88) + '…' : o.a.effect.text
	const steps: Step[] = optional ? [{ k: 'either', a: body, b: declineTo, la: `${o.moment ? 'Play' : 'Use'} ${name}${viaText(g, o.via)}: ${short}`, lb: declineTo.length ? 'Take it' : 'Not now' }] : body
	const target = 'target' in ev ? ev.target : 'uid' in ev ? ev.uid : null
	const theirs = /^(they|that ranger)\b/i.test(o.a.effect.text) ? ev.ranger : o.ctl
	const effort = 'effort' in ev ? ev.effort : 'n' in ev ? ev.n : 0
	return { title: name, eff: { text: o.a.text, cond: o.a.effect.cond, pre: [], steps, auto: true }, src: o.src, ranger: theirs, effort, ...('id' in ev ? { played: ev.id } : {}), target, that: target != null && g.inst[target] ? [target] : null }
}
/** Something happened: offer each Ranger card that responds to it. */
export function fire(g: Game, ev: Ev) {
	if (g.ended) return
	for (const o of offers(g, ev)) addJob(g, offerJob(g, o, ev))
	spireResponds(g, ev)
}
/** Pollen on a flora or on the weather. */
const pollenOn = (i: Inst) => (i.id === WILD_GROWTH ? i.tokens : (i.pollen ?? 0))
/** Wild Growth's pollen, on a flora. */
function addPollen(g: Game, uid: number) {
	const i = g.inst[uid]
	i.pollen = (i.pollen ?? 0) + 1
	log(g, `1 pollen added to ${nameOf(g, uid)}.`)
}
/** Wild Growth: 4 or more pollen gathers on it and flips it. Pollen Clouds: with none left, it flips back. Checked with the clears. */
function gatherPollen(g: Game) {
	const sky = g.weather.map((u) => g.inst[u]).find((i) => i?.id === WILD_GROWTH)
	if (!sky) return
	if (sky.side === 'B') {
		if (sky.tokens <= 0) flip(g, sky.uid)
		return
	}
	const dusty = inPlay(g).filter((i) => i.pollen && traitsOf(g, i.uid).includes('flora'))
	const n = dusty.reduce((a, i) => a + i.pollen!, sky.tokens)
	if (n < 4) return
	for (const i of dusty) delete i.pollen
	sky.tokens = n
	log(g, `${n} pollen gathers on ${nameOf(g, sky.uid)}.`)
	flip(g, sky.uid)
}
/** Backalley Shortcut: "While your [ranger] is on this feature, you cannot interact with humans." Why Ranger r can't interact with that card. */
export function barred(g: Game, r: number, target: number | null): string | null {
	const on = g.rangers[r].token
	if (on == null || g.inst[on]?.id !== BACKALLEY || g.inst[on].faceDown || target == null || !g.inst[target] || !traitsOf(g, target).includes('human')) return null
	return `${g.rangers[r].name}'s Ranger token is on ${nameOf(g, on)}: they can't interact with humans.`
}
/** Spire in Bloom: Responses on a location, a being and the weather. */
function spireResponds(g: Game, ev: Ev) {
	const loc = g.inst[g.location]
	if (ev.e === 'success' && ev.test === 'traverse' && loc?.id === BROOKSIDE && ev.target === loc.uid && ev.effort >= 2)
		addJob(g, { title: nameOf(g, loc.uid), eff: parsedOf(BROOKSIDE).abilities[0].effect, src: loc.uid, ranger: ev.ranger, effort: ev.effort })
	if (ev.e === 'enters' && g.inst[ev.uid] && !g.inst[ev.uid].faceDown && traitsOf(g, ev.uid).includes('flora') && g.weather.some((u) => g.inst[u]?.id === WILD_GROWTH && g.inst[u].side === 'A')) addPollen(g, ev.uid)
	// Parental Bond: a young cleared by harm (ab1) or by progress (ab2)
	if (ev.e === 'clear' && (ev.how === 'harm' || ev.how === 'progress') && g.inst[ev.uid] && traitsOf(g, ev.uid).includes('young'))
		for (const b of Object.values(g.inst))
			if (b.id === BOND && !b.faceDown && b.attachedTo != null && b.attachedTo !== ev.uid && g.inst[b.attachedTo])
				addJob(g, { title: nameOf(g, b.uid), eff: parsedOf(BOND).abilities[ev.how === 'harm' ? 1 : 2].effect, src: b.uid, ranger: ev.ranger })
	if (ev.e === 'clear' && ev.presence > 0 && g.inst[ev.uid]?.kind === 'path' && !traitsOf(g, g.location).includes('ranger station'))
		for (const i of inPlay(g)) if (i.id === OLYV && !i.faceDown && i.uid !== ev.uid) addTokens(g, i.uid, 'tokens', ev.presence)
}
/** "When you would suffer …, … to prevent it": offer the prevention before it happens. */
function offerPrevention(g: Game, ev: Ev, hurt: Step, noShard = false): boolean {
	// Adaptive Glass Shard: "When you would suffer an injury, add 2 cracks to this gear instead."
	const shard = ev.e === 'wouldInjury' && !noShard && hurt.k === 'hurt' ? offers(g, ev).find((o) => o.id === SHARD) : undefined
	if (shard) {
		const job = offerJob(g, shard, ev, [], [{ ...hurt, noShard: true } as Step])
		for (const s of job.eff.steps) if (s.k === 'either') Object.assign(s, { text: `${rangerName(g, ev.ranger)} would suffer an injury.`, lb: 'Take the injury' })
		addJob(g, job, 'front')
		return true
	}
	if (ev.e === 'wouldFatigue') {
		const R = g.rangers[ev.ranger]
		for (const o of offers(g, ev)) {
			const t = o.a.text
			const pay: Step[] = o.a.kind === 'exhaust' || o.a.kind === 'use' ? [{ k: 'payCard', uid: o.src!, exhaust: o.a.kind === 'exhaust', use: o.a.use ?? 0 }] : []
			const nm = card(o.id).name
			const why = hurt.k === 'hurt' ? hurt.why : ''
			// Songweave Mantle
			if (/discard a card from your hand\. If you do, either prevent 1 of that fatigue or, if you have 5 or more fatigue, prevent all of it/i.test(t) && R.hand.length) {
				const left = R.fatigue.length >= 5 ? 0 : ev.n - 1
				const a: Step[] = [...pay, { k: 'handToFatigue', to: 'discard' }, { k: 'note', text: `${nm} prevents ${left ? 1 : 'all of the'} fatigue.` }, ...(left ? [{ k: 'hurt', what: 'fatigue', n: left, why } as Step] : [])]
				addJob(g, { title: nm, eff: { text: t, pre: [], steps: [{ k: 'either', a, b: [hurt], la: `Use ${nm}: discard a card to prevent ${left ? '1' : 'all'} of ${ev.n} fatigue`, lb: 'Take it' }], auto: true }, src: o.src, ranger: o.ctl }, 'front')
				return true
			}
			// The Bravest Ranger
			if (/you may instead place that many cards from your hand on top of your fatigue stack/i.test(t) && R.hand.length >= ev.n) {
				const a: Step[] = [...pay, ...Array.from({ length: ev.n }, () => ({ k: 'handToFatigue' }) as Step)]
				addJob(g, { title: nm, eff: { text: t, pre: [], steps: [{ k: 'either', a, b: [hurt], la: `Use ${nm}: place ${ev.n} card${ev.n > 1 ? 's' : ''} from your hand on your fatigue stack instead`, lb: 'Take the fatigue' }], auto: true }, src: o.src, ranger: o.ctl }, 'front')
				return true
			}
		}
	}
	const os = offers(g, ev).filter((o) => /\bto prevent (it|that)/i.test(o.a.effect.text) || /\bprevent (it|that)/i.test(o.a.text))
	if (!os.length) return false
	const o = os[0]
	// the cost is whatever comes before "to prevent"; the effect is the prevention itself
	const cost = o.a.effect.text.replace(/,?\s*(?:to )?prevent (?:it|that [^.]*|all of it)\.?.*$/i, '').trim()
	const steps = cost ? effectOf(cost).steps : []
	if (steps.some((x) => x.k === 'manual')) return false
	for (const x of steps)
		if (x.k === 'remTok' && 'n' in x.amt) {
			const need = x.amt.n
			const pool = x.to.r === 'self' ? [o.src!] : x.to.r === 'choose' ? onTable(g).filter((i) => matches(g, i.uid, (x.to as { f: Filter }).f, null)).map((i) => i.uid) : []
			if (!pool.some((u) => (g.inst[u]?.[x.what] ?? 0) >= need)) return false
		}
	const j = offerJob(g, { ...o, a: { ...o.a, effect: { text: o.a.effect.text, pre: [], steps: [...steps, { k: 'note', text: `${card(o.id).name} prevents it.` }], auto: true } } }, ev, [], [hurt])
	addJob(g, j, 'front')
	return true
}
function endSpiritspeak(g: Game, uid: number) {
	for (const R of g.rangers)
		if (R.roleUid === uid && R.spiritspeak) {
			R.spiritspeak = false
			log(g, `${R.name}'s role readies: they stop spiritspeaking.`)
		}
}

// ---------------------------------------------------------------- turn order

/** `test`: for performing a test (Dace and Go Forth, Fearless Ranger give one more, whoever's turn it is). */
export function canTakeTurn(g: Game, r: number, test = false): string | null {
	if (g.phase !== 'turns') return 'It is not the Ranger turns phase.'
	if (g.queue.length || g.jobs.length) return 'Finish the current step first.'
	if (test && g.bonus?.ranger === r && g.bonus.bold != null) return null
	if (g.rangers[r].rested) return `${rangerName(g, r)} has rested this round.`
	if (test && g.bonus?.ranger === r) return null
	const others = g.rangers.filter((x, k) => k !== r && !x.rested).length
	if (g.lastTurn === r && others > 0 && !g.inst[g.rangers[r].roleUid].exhausted) return 'role'
	if (g.lastTurn === r && others > 0) return `Another Ranger must take a turn first (${rangerName(g, r)}'s role is already exhausted).`
	return null
}
function beginTurn(g: Game, r: number, useRole?: boolean, test = false): string | null {
	const why = canTakeTurn(g, r, test)
	if (why === 'role') {
		if (!useRole) return 'Exhaust your role to take a second turn in a row.'
		g.inst[g.rangers[r].roleUid].exhausted = true
		log(g, `${rangerName(g, r)} exhausts their role to take another turn.`)
		fire(g, { e: 'exhaustRole', ranger: r })
	} else if (why) return why
	// the other test was to come right after the first
	if (g.bonus && !(test && g.bonus.ranger === r)) delete g.bonus
	g.acting = r
	return null
}
function endTurn(g: Game, r: number) {
	g.lastTurn = r
	g.acting = null
	g.lit = []
	if (g.unfriendly) g.unfriendly = Object.fromEntries(Object.entries(g.unfriendly).map(([u, n]) => [u, n - 1] as const).filter(([, n]) => n > 0))
	if (g.calm) g.calm = Object.fromEntries(Object.entries(g.calm).map(([u, n]) => [u, n - 1] as const).filter(([, n]) => n > 0))
	delete g.dim
	if (g.endAfterTurn && !g.ended) endDay(g, g.endAfterTurn)
}

// ---------------------------------------------------------------- tests

export interface TestChoice {
	src: number | null
	test: number | string
	name: string
	aspect: Aspect
	approach: string
	diff: number | 'X'
	needsTarget: string | null
}
/** The tests on the Ranger's reference card: common tests, or the Spirit Speaker tests while spiritspeaking. */
export function baseTests(g: Game, r: number) {
	const R = g.rangers[r]
	if (R.spiritspeak) return SPIRIT_TESTS
	if (R.spiritOnce) return [...COMMON_TESTS, ...SPIRIT_TESTS]
	return COMMON_TESTS
}
export const isSpirit = (g: Game, uid: number) => !!g.inst[uid] && P(g, uid).keywords.includes('Spirit')
export function availableTests(g: Game, r: number): TestChoice[] {
	const out: TestChoice[] = baseTests(g, r).map((t) => ({ src: null, test: t.key, name: t.name, aspect: t.aspect, approach: t.approach, diff: t.diff, needsTarget: t.targets || null }))
	for (const i of onTable(g)) {
		if (g.rangers[r].spiritspeak && !isSpirit(g, i.uid)) continue
		if (i.zone === 'player' && i.owner !== r) continue
		if (i.zone === 'attached' && i.attachedTo != null && g.inst[i.attachedTo]?.zone === 'player' && g.inst[i.attachedTo]?.owner !== r) continue
		for (const m of missionsUp(g)) if (givesTest(g, m, i.uid)) P(g, m.uid).tests.forEach((t, k) => !lineShut(g, m, r, k) && out.push({ src: i.uid, test: `m${m.uid}.${k}`, name: t.name, aspect: t.aspect, approach: t.approach, diff: perRanger(g, t), needsTarget: null }))
		if (!testOpen(g, i.uid) || GIVERS.includes(g.inst[i.uid].id + g.inst[i.uid].side)) continue
		P(g, i.uid).tests.forEach((t, k) => !offPerch(g, r, i.uid, k) && !riftShut(g, i.uid, k) && out.push({ src: i.uid, test: k, name: t.name, aspect: t.aspect, approach: t.approach, diff: t.diff, needsTarget: null }))
	}
	return out
}
/** Transdimensional Rift's Venture: "Perform this test only if there are 2 or more challenge cards attached to this feature." */
const riftShut = (g: Game, uid: number, test: number) => g.inst[uid]?.id === RIFT && test === 1 && (g.inst[uid].beats?.length ?? 0) < 2
/** "If this feature is illuminated, it … gains the following test": only then. */
const testOpen = (g: Game, uid: number) => !(/While at a non-pivotal location this mission gains the following test/i.test(textOf(g, uid)) && card(g.inst[g.location].id).pivotal) && !shut(g, uid) && !missionShut(g, uid)
const noCards = (g: Game, uid: number) => /shuffle an attached card into the path deck/i.test(textOf(g, uid)) && !collected(g, uid).length
const shut = (g: Game, uid: number) => noCards(g, uid) || (/If there is not a being attached to this \w+, it gains the following test/i.test(textOf(g, uid)) && !!shapeOf(g, uid)) || (/If this \w+ is illuminated, it [\w ]*gains the following test/i.test(textOf(g, uid)) && !illuminated(g, uid))
/** `r`: the Ranger performing it (any Ranger, if left out). */
export function commonTargetOk(g: Game, key: string, uid: number, r: number | null = null): boolean {
	if (!g.inst[uid] || hidden(g, g.inst[uid])) return false
	const ty = typeOf(g, uid)
	if (key === 'influence') return ty === 'Feature' || ty === 'Being'
	if (key === 'commune') return isSpirit(g, uid)
	// Stewards of the Valley: common tests can't interact with spirits
	if (isSpirit(g, uid)) return false
	if (key === 'traverse' && r != null && inTree(g, r)) return false
	if (key === 'traverse') return (ty === 'Feature' || ty === 'Location') && (!has(g, uid, 'Untraversable') || (/While your \[ranger\] is on this feature it loses untraversable/i.test(textOf(g, uid)) && g.rangers.some((R) => R.token === uid)))
	// The Ferrymen: "Rangers can Connect with features that have the Mycelial keyword."
	// Mycelial Incense: "You can Connect with flora features."
	if (key === 'connect' && ty === 'Feature' && traitsOf(g, uid).includes('flora') && zoneCards(g, 'player', r).some((i) => /You can Connect with flora features/i.test(flat(i.id)))) return true
	if (key === 'connect' && ty === 'Feature' && traitsOf(g, uid).includes('flora') && mission(g, '03375B')) return true
	if (key === 'connect' && ty === 'Feature') return has(g, uid, 'Mycelial') && inPlay(g).some((i) => /Rangers can Connect with features that have the Mycelial keyword/i.test(textOf(g, i.uid)))
	if (key === 'connect') return ty === 'Being' && !has(g, uid, 'Disconnected')
	if (key === 'avoid') return ty === 'Being'
	return false
}

/** Clinging Mist: "Increase the difficulty of all tests by 1." */
const mist = (g: Game) => (g.weather.some((u) => g.inst[u] && /Increase the difficulty of all tests by 1/i.test(textOf(g, u))) ? 1 : 0)

/** "Reduce the difficulty of this test by 1 for each flora in play." */
function easier(g: Game, raw: string): number {
	const m = raw.match(/Reduce the difficulty of this test by 1 for each (\w+) in play/i)
	// The Undergrove
	const fog = /Increase the difficulty by 1 for each Deep Fog in play/i.test(raw) ? inPlay(g).filter((i) => i.id === DEEP_FOG && !i.faceDown).length : 0
	return (m ? onTable(g).filter((i) => matches(g, i.uid, { words: [m[1].toLowerCase()] }, null)).length : 0) - fog
}
function startTest(g: Game, it: Extract<Intent, { t: 'test' }>): string | null {
	const r = it.ranger
	// a test this card has because of a mission
	const gained = typeof it.test === 'string' && it.src != null ? it.test.match(/^m(\d+)\.(\d+)$/) : null
	if (gained) {
		const m = g.inst[Number(gained[1])]
		if (!m || !g.inst[it.src!] || !givesTest(g, m, it.src!)) return 'That card no longer has this test.'
		const not = lineShut(g, m, r, Number(gained[2]))
		if (not) return not
		it = { ...it, src: m.uid, test: Number(gained[2]), target: it.src }
	}
	let aspect: Aspect, approach: string, name: string, diff: number | 'X'
	let target = it.target ?? null
	if (typeof it.test === 'string') {
		const t = baseTests(g, r).find((x) => x.key === it.test)
		if (!t) return g.rangers[r].spiritspeak ? 'While spiritspeaking you can only perform Spirit Speaker tests.' : 'Unknown test.'
		;({ aspect, approach, name, diff } = t)
		if (t.targets && target == null) return `Choose a ${t.targets} first.`
		if (t.key === 'traverse' && inTree(g, r)) return `${rangerName(g, r)} can't Traverse from ${card(TREEHOUSE).name} (Climb down first).`
		if (t.targets && !commonTargetOk(g, t.key, target!, r)) return `${name} needs a ${t.targets}.`
	} else {
		if (it.src == null || !g.inst[it.src]) return 'That card is no longer in play.'
		const si = g.inst[it.src]
		// Rulebook, Tests: any card in play except cards in other Rangers' player areas
		if (si.zone === 'player' && si.owner != null && si.owner !== r) return `${nameOf(g, it.src)} is in ${rangerName(g, si.owner)}'s player area.`
		const t = P(g, it.src).tests[it.test]
		if (!t) return 'Unknown test.'
		if (offPerch(g, r, it.src, it.test)) return `Your Ranger token has to be on ${nameOf(g, it.src)} for this test (Climb first).`
		if (riftShut(g, it.src, it.test)) return `${nameOf(g, it.src)} needs 2 or more challenge cards attached for this test.`
		if (noCards(g, it.src)) return `${nameOf(g, it.src)} has no card attached.`
		if (!testOpen(g, it.src)) return shut(g, it.src) && shapeOf(g, it.src) ? `${nameOf(g, it.src)} already has a being attached.` : missionShut(g, it.src) ? missionShut(g, it.src) : g.inst[it.src].kind === 'mission' ? `${nameOf(g, it.src)} has this test only at a non-pivotal location.` : `${nameOf(g, it.src)} has this test only while it is illuminated.`
		;({ aspect, approach, name, diff } = t)
		diff = perRanger(g, t)
		if (target == null && g.inst[it.src].zone !== 'player') target = it.src
		if (t.use && g.inst[it.src].tokens < t.use) return `${nameOf(g, it.src)} has no tokens left to use.`
	}
	if (g.rangers[r].energy[aspect] < 1 && !freeTest(g, target)) return `${rangerName(g, r)} needs at least 1 ${aspect} energy.`
	// Rulebook, Friendly: a weapon can't affect a friendly card
	if (typeof it.test === 'number' && it.src != null && target != null && target !== it.src && traitsOf(g, it.src).includes('weapon') && has(g, target, 'Friendly')) return `${nameOf(g, it.src)} is a weapon: it can't affect ${nameOf(g, target)} (friendly).`
	const no = barred(g, r, target)
	if (no) return no
	const ob = wind(g, r, target, name) ? null : blockedBy(g, r, target)
	if (ob != null) return `${nameOf(g, ob)} (obstacle) is in the way.`
	const err = beginTurn(g, r, it.useRole, true)
	if (err) return err
	if (typeof it.test === 'string' && SPIRIT_TESTS.some((x) => x.key === it.test) && !g.rangers[r].spiritspeak) g.rangers[r].spiritOnce = false
	if (typeof it.test === 'number' && it.src != null) {
		const t = P(g, it.src).tests[it.test]
		if (t.use) {
			g.inst[it.src].tokens -= t.use
			usedToken(g, it.src, r)
		}
	}
	const x = target != null ? Math.max(1, presence(g, target)) : 1
	let less = 0
	if (typeof it.test === 'number' && it.src != null) {
		less = easier(g, P(g, it.src).tests[it.test].raw)
		const lt = P(g, it.src).tests[it.test].raw.match(/If this \w+ is illuminated, decrease the difficulty of this test by (\d+)/i)
		if (lt && illuminated(g, it.src)) less += Number(lt[1])
	}
	log(g, `${rangerName(g, r)} performs ${name}${target != null ? ` on ${nameOf(g, target)}` : ''}.`)
	g.fatiguedThisTest = 0
	g.testFatigue = {}
	g.testCleared = []
	g.lastTest = null
	g.progressTo = null
	const n = Math.max(0, (diff === 'X' ? x : diff) + mist(g) - less)
	const by = g.bonus?.bold
	g.queue.unshift({ kind: 'test', ranger: r, src: it.src, test: it.test, target, aspect, approach, name, diff: by != null ? 2 * n : n, fatigued: 0, ...(by != null ? { bold: { by, n } } : g.bonus?.boost != null ? { boost: g.bonus.boost } : g.bonus ? { again: true } : {}) })
	return null
}

// ---------------------------------------------------------------- things you can add to a test

export interface TestExtra {
	key: string
	label: string
	effort: number
	dodge: number
	pay: (g: Game) => void
	/** The card being committed: it is the one shown (Alloy Recycler). */
	card?: string
	/** The card whose effect it is, tapped to use it, and the few words under it (`faced()` fills it in from the key and label). */
	face?: { id: string; side?: 'A' | 'B'; does: string }
	/** Its place in the hand: tapped there (Conductor). */
	hand?: number
	/** Conductor: the energy committed to the test counts double. */
	double?: boolean
	/** Only one extra of a group can be used. */
	group?: string
	/** The dodged cards must be among these. */
	among?: number[]
	/** Energy it costs, so the total can be checked. */
	cost?: { ranger: number; a: Aspect; n: number }
	/** Played after the test, if it succeeds: its effect. */
	after?: string
	/** What Should Never Be: draw until a +1 in the used aspect. */
	plusOne?: boolean
	/** Rod of the Clouds: the icon named before the draw. */
	names?: Sym
	/** Translocator: 1 injury if the test fails. */
	hurtOnFail?: boolean
	/** The test needs no energy (Echoes of the Estians). */
	free?: boolean
}
export interface TestOptions {
	inWay: number[]
	fatigue: number
	dodgeRole: number | null
	greaves: { uid: number; max: number } | null
	boosts: { uid: number; label: string; does: string }[]
	swap: { uid: number; to: Aspect } | null
	responses: { hand: number; id: string; label: string; cost: number; aspect: Aspect; kind: 'dodge' | 'success'; n?: number; text?: string }[]
	versatile: number[]
	/** Optional things that add effort or dodges (Stewards of the Valley cards and the like). */
	extras: TestExtra[]
	/** Automatic changes to effort (Deployed gear). */
	mods: { label: string; effort: number }[]
}
/** Stewards of the Valley: "Deployed:" gear works only while ready. */
export const isDeployed = (id: string) => /\bDeployed\b/.test(flat(id))
/** Which area a card is in (attachments share their host's area). */
export function areaOf(g: Game, uid: number): string {
	let i = g.inst[uid]
	if (i?.attachedTo != null && g.inst[i.attachedTo]) i = g.inst[i.attachedTo]
	if (!i) return '?'
	return i.zone === 'reach' ? `reach:${i.owner}` : i.zone === 'player' ? `player:${i.owner}` : i.zone
}
function takeProgress(g: Game, uids: number[], n: number) {
	for (const u of uids) {
		const k = Math.min(n, g.inst[u]?.progress ?? 0)
		if (!k) continue
		g.inst[u].progress -= k
		n -= k
		log(g, `${k} progress discarded from ${nameOf(g, u)}.`)
		if (!n) return
	}
}
/** Cards in the way of a test (Dace's second test dodges every path card). */
const inTheWay = (g: Game, pr: Extract<import('./types').Prompt, { kind: 'test' }>) => between(g, pr.ranger, pr.target).filter((u) => !(pr.again && g.inst[u].kind === 'path') && !(has(g, u, 'Obstacle') && wind(g, pr.ranger, pr.target, pr.name)))
/** An extra is shown as the card it comes from. Keys start with where that is: `u5` a card in play, `h0:2` a hand, `recall:0:<id>` a discard; `u5:0:<id>` = a moment played with that card. */
function faced(g: Game, x: TestExtra): TestExtra {
	if (x.card || x.face || x.hand != null) return x
	const [p, a, b] = x.key.split(':')
	const n = Number(p.match(/\d+$/)?.[0])
	const does = (name: string) => {
		const s = x.label.startsWith(`${name}: `) ? x.label.slice(name.length + 2) : x.label
		return s[0].toUpperCase() + s.slice(1)
	}
	if (/^h\d/.test(p)) return { ...x, face: { id: g.rangers[n].hand[Number(a)], does: x.label } }
	if (b && (p === 'recall' || /^u\d/.test(p))) return { ...x, face: { id: b, does: x.label } }
	const uid = /^(u|food)\d/.test(p) ? n : p === 'fog' ? g.weather.find((u) => x.label.startsWith(`${nameOf(g, u)}: `)) : g.location
	const i = g.inst[uid ?? g.location]
	return { ...x, face: { id: i.id, side: i.side, does: does(nameOf(g, i.uid)) } }
}
function testExtras(g: Game, pr: Extract<import('./types').Prompt, { kind: 'test' }>): Pick<TestOptions, 'extras' | 'mods'> {
	const r = pr.ranger
	const extras: TestOptions['extras'] = []
	const mods: TestOptions['mods'] = []
	if (pr.boost) mods.push({ label: 'Cooperate', effort: pr.boost })
	const tArea = pr.target != null && g.inst[pr.target] ? areaOf(g, pr.target) : null
	// Aid of the Ancestors: "Commit 1 effort to all tests that interact with this being."
	if (pr.target != null) for (const a of attachments(g, pr.target)) if (/Commit 1 effort to all tests that interact with this being/i.test(flat(a.id))) mods.push({ label: nameOf(g, a.uid), effort: 1 })
	// Stop the Rampage: "Commit 1 additional effort for every 1[per_ranger] [harm] and/or [progress] on this being."
	const shard = pr.src != null ? g.inst[pr.src] : undefined
	const bear = shard && shard.id + shard.side === '04035B' && pr.target != null ? g.inst[pr.target] : undefined
	const worn = bear ? Math.floor((bear.harm + bear.progress) / nRangers(g)) : 0
	if (worn) mods.push({ label: nameOf(g, shard!.uid), effort: worn })
	// Storm Regulator: "Commit X additional effort to this test."
	if (shard?.id === STORM_REGULATOR && typeof pr.test === 'number' && shard.tokens) mods.push({ label: nameOf(g, shard.uid), effort: shard.tokens })
	// Ghost of a Chance: "Commit additional effort to this test equal to the number of tokens on the weather."
	const sky = shard && shard.id + shard.side === GHOST + 'A' ? g.weather.reduce((n, u) => n + (g.inst[u]?.tokens ?? 0), 0) : 0
	if (sky) mods.push({ label: 'Tokens on the weather', effort: sky })
	const lt = g.inst[g.location] ? textOf(g, g.location) : ''
	// Drenching Chamber: 1 energy of any type for 1 effort; Inverted Forest: 1 effort while your token is up there
	if (pr.name === 'Traverse' && pr.target === g.location && /may spend 1 energy of any type/i.test(lt))
		for (const a of ASPECTS) if (g.rangers[r].energy[a] > (a === pr.aspect ? 1 : 0)) extras.push({ key: `wade${a}`, label: `${nameOf(g, g.location)}: spend 1 ${a} for +1 effort`, effort: 1, dodge: 0, pay: (g) => (g.rangers[r].energy[a] = Math.max(0, g.rangers[r].energy[a] - 1)) })
	if (typeof pr.test === 'string' && COMMON_TESTS.some((t) => t.key === pr.test) && g.rangers[r].token === g.location && /When you perform a common test, if your \[ranger\] is on this location, commit 1 effort/i.test(lt)) mods.push({ label: nameOf(g, g.location), effort: 1 })
	// Alloy Recycler: a card under it, for its approach icons
	for (const i of zoneCards(g, 'player'))
		if (i.id === ALLOY_RECYCLER && !i.faceDown && !i.exhausted)
			for (const a of attachments(g, i.uid)) {
				const n = a.faceDown ? iconsFor(g, r, a.id, pr.approach) : 0
				if (n) extras.push({ key: `u${i.uid}:${a.uid}`, group: `u${i.uid}`, card: a.id, label: `${nameOf(g, i.uid)}: commit ${card(a.id).name} for +${n} effort (exhaust it)`, effort: n, dodge: 0, pay: (g) => { g.inst[i.uid].exhausted = true; removeInst(g, a.uid, 'discard') } })
			}
	// Conductor: fits any test, for a token from a conduit each
	let sparks = zoneCards(g, 'player', r).reduce((n, i) => n + (isConduit(i) ? i.tokens : 0), 0)
	g.rangers[r].hand.forEach((id, h) => {
		if (id !== CONDUCTOR || sparks-- < 1) return
		extras.push({ key: `c${h}`, hand: h, double: true, label: `${card(id).name}: the energy counts double (1 token from a conduit, 1 fatigue)`, effort: 0, dodge: 0, pay: (g) => {
			const R = g.rangers[r]
			const at = R.hand.indexOf(CONDUCTOR)
			if (at < 0) return
			spendConduit(g, r, CONDUCTOR)
			R.discard.push(...R.hand.splice(at, 1))
			sufferFatigue(g, r, 1, card(CONDUCTOR).name)
		} })
	})
	const inWay = inTheWay(g, pr)
	// The Tenebrae, and the Terravore's attached feature: 1 less effort
	if (pr.target != null && g.inst[pr.target]) {
		for (const i of inPlay(g)) if (i.kind === 'path' && areaOf(g, i.uid) === tArea && /When you perform a test that interacts? with a card in the same area as this feature, reduce your effort by 1/i.test(flat(i.id))) mods.push({ label: nameOf(g, i.uid), effort: -1 })
		if (g.inst[pr.target].attachedTo === g.location && /When you perform a test that interacts with the attached feature, reduce your effort by 1/i.test(lt)) mods.push({ label: nameOf(g, g.location), effort: -1 })
		// Lutrinal Holt (Coax), Hungry Scrof: a token from an equipped food
		const tt = textOf(g, pr.target)
		if (/When you interact with this being, you may discard 1 token from an equipped food to commit 1 effort/i.test(tt) || (pr.src === pr.target && /You may discard 1 token from an equipped food to commit 1 effort/i.test(tt)))
			for (const f of zoneCards(g, 'player', r)) if (f.kind === 'ranger' && f.tokens > 0 && traitsOf(g, f.uid).includes('food')) extras.push({ key: `food${f.uid}`, group: 'food', label: `${nameOf(g, f.uid)}: discard 1 token for +1 effort`, effort: 1, dodge: 0, pay: (g) => g.inst[f.uid].tokens-- })
	}
	// The Fractured Wall, The Concordant Ziggurats, The Undergrove: "You may discard up to 2 [progress] from this location to commit an equal amount of effort."
	const steps = pr.src === g.location ? lt.match(/You may discard up to (\d+) ?\[progress\] from this location to commit an equal amount of effort/i) : null
	if (steps) for (let n = 1; n <= Math.min(Number(steps[1]), g.inst[g.location].progress); n++) extras.push({ key: `steps${n}`, group: 'steps', label: `${nameOf(g, g.location)}: discard ${n} progress for +${n} effort`, effort: n, dodge: 0, pay: (g) => (g.inst[g.location].progress -= n) })
	// Electric Fog: "When you perform an Avoid test, you may discard 1 fog to commit 1 effort. If you fail, suffer 1 injury."
	const fog = pr.name === 'Avoid' ? g.weather.find((u) => g.inst[u]?.tokens > 0 && /When you perform an Avoid test, you may .*discard 1 fog to commit 1 effort/i.test(textOf(g, u))) : undefined
	if (fog != null) extras.push({ key: 'fog', label: `${nameOf(g, fog)}: discard 1 fog for +1 effort (1 injury if you fail)`, effort: 1, dodge: 0, hurtOnFail: true, pay: (g) => g.inst[fog].tokens-- })
	// Headwaters Station: Dive
	if (pr.src === g.location && /You may discard any number of \[progress\] from this location to commit an equal amount of effort/i.test(lt))
		for (let k = 1; k <= g.inst[g.location].progress; k++) extras.push({ key: `dive${k}`, group: 'dive', label: `Discard ${k} progress from ${nameOf(g, g.location)} for +${k} effort`, effort: k, dodge: 0, pay: (g) => takeProgress(g, [g.location], k) })
	const targetIs = (w: string) => pr.target != null && !!g.inst[pr.target] && (typeOf(g, pr.target).toLowerCase() === w || traitsOf(g, pr.target).includes(w))
	const useUp = (g: Game, uid: number, exhaust: boolean, token: boolean) => {
		if (exhaust) g.inst[uid].exhausted = true
		if (!token) return
		g.inst[uid].tokens--
		usedToken(g, uid, r)
	}
	for (const i of Object.values(g.inst)) {
		if (i.faceDown || i.kind !== 'ranger') continue
		const t = flat(i.id)
		const nm = nameOf(g, i.uid)
		const key = `u${i.uid}`
		// Masterwork
		if (/When a Ranger performs a test from the attached gear, commit 1 effort/i.test(t) && pr.src != null && i.attachedTo === pr.src) mods.push({ label: nm, effort: 1 })
		// Tracked, Field Journal, Memorill Sketchpad, Harvest Crown
		const ce = t.match(/(Exhaust|Use 1 \w+): When a Ranger (performs a test|interacts with a feature|performs a Connect test that interacts with a human), commit (\d+) effort/i)
		if (ce) {
			const ex = /^exhaust/i.test(ce[1])
			const fits = /feature/i.test(ce[2]) ? targetIs('feature') : /human/i.test(ce[2]) ? pr.name === 'Connect' && targetIs('human') : true
			if (fits && (ex ? !i.exhausted : i.tokens > 0)) extras.push({ key, label: `${nm}: +${ce[3]} effort (${ex ? 'exhaust it' : ce[1].toLowerCase()})`, effort: Number(ce[3]), dodge: 0, pay: (g) => useUp(g, i.uid, ex, !ex) })
		}
		// Rebreather, Lunn's Door Opener, Repellent Spores: "Exhaust (use 1 filter): When you interact with a water card, commit 2 effort."
		const it = t.match(/Exhaust \(use 1 (\w+)\): When you interact with an? (\w+)(?: card)?, commit (\d+) effort/i)
		if (it && i.owner === r && i.zone === 'player' && !i.exhausted && i.tokens > 0 && targetIs(it[2].toLowerCase())) extras.push({ key, label: `${nm}: +${it[3]} effort (exhaust it, use 1 ${it[1]})`, effort: Number(it[3]), dodge: 0, pay: (g) => useUp(g, i.uid, true, true) })
		// Echoes of the Estians
		if (echoes(g, pr.target)?.uid === i.uid) {
			const n = Number(t.match(/commit (\d+) effort/i)![1])
			extras.push({ key, label: `${nm}: +${n} effort, and no energy needed (exhaust it)`, effort: n, dodge: 0, free: true, pay: (g) => useUp(g, i.uid, true, false) })
		}
		// Quisi's Lantern
		if (i.owner === r && i.zone === 'player' && !i.exhausted && i.tokens > 0 && /When you perform a test, dodge each card within reach/i.test(t)) {
			const among = inWay.filter((u) => areaOf(g, u) === `reach:${r}` && !has(g, u, 'Friendly') && presence(g, u, r) > 0)
			if (among.length) extras.push({ key, label: `${nm}: dodge each card within reach (exhaust it, use 1 gleam)`, effort: 0, dodge: among.length, among, pay: (g) => useUp(g, i.uid, true, true) })
		}
		// Root Snare: 1 progress from the attached feature for each card dodged in its area
		if (/they may discard 1 or more \[progress\] from the attached feature to dodge an equal number of cards in the same area/i.test(t) && i.attachedTo != null && g.inst[i.attachedTo]) {
			const h = i.attachedTo
			const among = inWay.filter((u) => u !== h && areaOf(g, u) === areaOf(g, h) && !has(g, u, 'Friendly') && presence(g, u) > 0)
			for (let k = 0; k < Math.min(among.length, g.inst[h].progress); k++) extras.push({ key: `${key}:${k}`, label: `${nm}: discard 1 progress from ${nameOf(g, h)} to dodge ${k ? 'another' : 'a'} card near it`, effort: 0, dodge: 1, among, pay: (g) => takeProgress(g, [h], 1) })
		}
		// Translocator
		if (i.owner === r && !i.exhausted && i.tokens > 0 && /When you perform a test, dodge each card in play\. If you fail that test, suffer 1 injury/i.test(t))
			extras.push({ key, label: `${nm}: dodge every card (1 injury if you fail)`, effort: 0, dodge: 99, hurtOnFail: true, pay: (g) => useUp(g, i.uid, true, true) })
		// Scuttler Tunnel
		if (g.rangers[r].token === i.uid && /if your \[ranger\] is on this feature, add 1 ?\[harm\] to it to dodge each card in the same area/i.test(t)) {
			const among = inWay.filter((u) => areaOf(g, u) === areaOf(g, i.uid))
			if (among.length) extras.push({ key, label: `${nm}: add 1 harm to it to dodge each card in its area`, effort: 0, dodge: among.length, among, pay: (g) => addTokens(g, i.uid, 'harm', 1) })
		}
		// Floral Cloak
		if (i.id === CLOAK && i.owner === r && i.zone === 'player') {
			const on = g.rangers[r].token
			if (on != null && g.inst[on] && traitsOf(g, on).includes('flora')) {
				const among = inWay.filter((u) => areaOf(g, u) === areaOf(g, on) && !has(g, u, 'Friendly') && presence(g, u) > 0)
				if (among.length) extras.push({ key, label: `${nm}: dodge each card in the same area as ${nameOf(g, on)}`, face: { id: i.id, does: `Dodge ${among.map((u) => nameOf(g, u)).join(', ')}` }, effort: 0, dodge: among.length, among, pay: () => {} })
			}
		}
		// Rod of the Clouds
		if (i.owner === r && i.zone === 'player' && /Before you draw a challenge card, name a challenge icon; if that icon is on the drawn card, add 1 vision/i.test(t))
			for (const y of ['sun', 'mountain', 'crest'] as Sym[]) extras.push({ key: `${key}:${y}`, group: key, label: `${nm}: name ${SYM_LABEL[y]} (1 vision if it's drawn)`, effort: 0, dodge: 0, names: y, pay: () => {} })
		// Deployed gear: "When you perform an Avoid test, reduce your effort by 1. When you perform a Traverse test, commit 1 effort."
		if (i.zone === 'player' && i.owner === r && !i.exhausted && isDeployed(i.id)) {
			for (const m of t.matchAll(/When you perform an? (\w+) test, (reduce your effort by|commit) (\d+)(?: effort)?/gi))
				if (m[1].toLowerCase() === pr.name.toLowerCase()) mods.push({ label: nm, effort: /reduce/i.test(m[2]) ? -Number(m[3]) : Number(m[3]) })
			const em = t.match(/Use (\d+) \w+: When a Ranger performs a test that is on a being, commit (\d+) effort/i)
			if (em && i.tokens >= Number(em[1]) && pr.src != null && g.inst[pr.src] && typeOf(g, pr.src) === 'Being')
				extras.push({ key: `u${i.uid}`, label: `${nm}: +${em[2]} effort (use ${em[1]})`, effort: Number(em[2]), dodge: 0, pay: (g) => (g.inst[i.uid].tokens -= Number(em[1])) })
		}
		// Friendly Repair Service on the human you Connect with
		if (/When a Ranger Connects with the attached human, the Ranger who played this card may discard 1 token/i.test(t) && pr.name === 'Connect' && i.attachedTo === pr.target && i.deckOf != null) {
			const gear = zoneCards(g, 'player', i.deckOf).filter((x) => x.kind === 'ranger' && x.tokens > 0)
			if (gear.length) extras.push({ key: `u${i.uid}`, label: `${nm}: discard 1 token from ${nameOf(g, gear[0].uid)} for +1 effort`, effort: 1, dodge: 0, pay: (g) => g.inst[gear[0].uid].tokens-- })
		}
		// Spirits and spiritual attachments
		if (/When a Ranger interacts with a card in the same area as this spirit, discard 2 or more \[progress\] from this spirit to commit 1 effort for every 2/i.test(t) && !i.exhausted && tArea && areaOf(g, i.uid) === tArea && i.progress >= 2) {
			const k = Math.floor(i.progress / 2)
			extras.push({ key: `u${i.uid}`, label: `Exhaust ${nm}: discard ${2 * k} progress for +${k} effort`, effort: k, dodge: 0, pay: (g) => { g.inst[i.uid].exhausted = true; g.inst[i.uid].progress -= 2 * k } })
		}
		if (/When a Ranger performs a test, they may discard 2 or more \[progress\] from the attached spirit\. Dodge a card/i.test(t) && i.attachedTo != null && (g.inst[i.attachedTo]?.progress ?? 0) >= 2) {
			const h = i.attachedTo
			const k = Math.floor(g.inst[h].progress / 2)
			extras.push({ key: `u${i.uid}`, label: `${nm}: discard ${2 * k} progress from ${nameOf(g, h)} to dodge ${k}`, effort: 0, dodge: k, pay: (g) => (g.inst[h].progress -= 2 * k) })
		}
		if (/When a Ranger interacts with a card in the same area as the attached spirit, you may exhaust that spirit to commit its approach icons/i.test(t) && i.attachedTo != null && g.inst[i.attachedTo] && !g.inst[i.attachedTo].exhausted && tArea && areaOf(g, i.attachedTo) === tArea) {
			const h = i.attachedTo
			const n = card(g.inst[h].id).icons?.[pr.approach as 'conflict'] ?? 0
			if (n) extras.push({ key: `u${i.uid}`, label: `${nm}: exhaust ${nameOf(g, h)} for +${n} effort`, effort: n, dodge: 0, pay: (g) => (g.inst[h].exhausted = true) })
		}
	}
	// Response moments in any Ranger's hand
	g.rangers.forEach((R, k) => {
		for (const src of momentSources(g, k)) {
			const { id, via, cost, a } = src
			const t = flat(id)
			const key = via === undefined ? `h${k}:${src.hand}` : `${via === 'recall' ? 'recall' : `u${via}`}:${k}:${id}`
			// one Perfect Recall / one locket plays one moment
			const group = via === undefined ? key : via === 'recall' ? `recall${k}` : `u${via}`
			const pay = (g: Game) => {
				if (!payFor(g, k, id, via)) return
				// The Cats of Elder Atma
				if (typeof via !== 'number' && /add this moment back to your hand instead/i.test(t) && g.rangers[r].fatigue.length >= 5) {
					const RR = g.rangers[k]
					const at = RR.discard.lastIndexOf(id)
					if (at >= 0) RR.hand.push(...RR.discard.splice(at, 1))
					log(g, `${card(id).name} comes back to ${RR.name}'s hand.`)
				}
			}
			const name = `Play ${card(id).name}${viaText(g, via)}${k !== r ? ` (${R.name})` : ''}`
			const price = `(${cost} ${a})`
			const base = { key, group, pay, cost: { ranger: k, a, n: cost }, effort: 0, dodge: 0 }
			if (/^Response: When a Ranger performs a test, they dodge (\d+) card/i.test(t)) {
				const n = Number(t.match(/dodge (\d+)/)![1])
				extras.push({ ...base, label: `${name}: dodge ${n} ${price}`, dodge: n })
			}
			// Local Fare
			if (/^Response: When a Ranger performs a test, they may add 1 ?\[harm\] to a flora to dodge each being in the same area as that flora/i.test(t))
				for (const f of inPlay(g).filter((x) => matches(g, x.uid, { words: ['flora'] }, null))) {
					const among = inWay.filter((u) => typeOf(g, u) === 'Being' && areaOf(g, u) === areaOf(g, f.uid) && !has(g, u, 'Friendly'))
					if (among.length) extras.push({ ...base, key: `${key}:${f.uid}`, label: `${name}: add 1 harm to ${nameOf(g, f.uid)} to dodge ${among.map((u) => nameOf(g, u)).join(', ')} ${price}`, dodge: among.length, among, pay: (g) => { pay(g); addTokens(g, f.uid, 'harm', 1) } })
				}
			// Breathe Into It
			if (k === r && /^Response: When you perform a test, discard any number of cards from your fatigue stack to commit 1 effort to that test for every 2/i.test(t))
				for (let n = 1; n <= Math.min(5, Math.floor(R.fatigue.length / 2)); n++)
					extras.push({ ...base, key: `${key}:${n}`, label: `${name}: discard ${2 * n} fatigue for +${n} effort ${price}`, effort: n, pay: (g) => { pay(g); const RR = g.rangers[r]; RR.discard.push(...RR.fatigue.splice(Math.max(0, RR.fatigue.length - 2 * n))) } })
			// Face Your Fears (cost X)
			if (/^Response: When a Ranger performs a test, commit X effort/i.test(t))
				for (let n = 1; n <= R.energy[a]; n++) extras.push({ ...base, key: `${key}:${n}`, cost: { ranger: k, a, n }, label: `${name}: +${n} effort (${n} ${a})`, effort: n, pay: (g) => { pay(g); g.rangers[k].energy[a] -= n } })
			// What Should Never Be
			if (k === r && /draw and discard challenge cards until you draw one with a \+1 in the used aspect/i.test(t)) extras.push({ ...base, label: `${name}: draw until a +1 challenge card, 1 fatigue for each card discarded ${price}`, plusOne: true })
			// moments the test screen offers from your hand (A Leaf in the Breeze, Walk With Me…), played another way
			if (k === r && via !== undefined) {
				const d = t.match(/Response: When you (\w+), dodge up to (\d+) cards/i)
				if (d && d[1].toLowerCase() === pr.name.toLowerCase()) extras.push({ ...base, label: `${name}: dodge up to ${d[2]} cards ${price}`, dodge: Number(d[2]) })
				const sc = t.match(/Response: After you succeed at an? (\w+) test, (.+?)( This is in addition.*)?$/i)
				if (sc && sc[1].toLowerCase() === pr.name.toLowerCase()) extras.push({ ...base, label: `${name} if you succeed: ${sc[2]} ${price}`, after: sc[2] })
			}
		}
		R.hand.forEach((id, h) => {
			const t = flat(id)
			const c = card(id)
			const cost = typeof c.cost === 'number' ? c.cost : 0
			const a = c.aspect ?? 'AWA'
			if (R.energy[a] < cost || k !== r) return
			if (/^When you perform a test, discard 2 or more \[progress\] from beings within reach to commit 1 effort for every 2/i.test(t)) {
				const beings = zoneCards(g, 'reach', r).filter((x) => typeOf(g, x.uid) === 'Being' && x.progress > 0).map((x) => x.uid)
				const n = Math.floor(beings.reduce((s, u) => s + g.inst[u].progress, 0) / 2)
				const pay = (g: Game) => {
					const RR = g.rangers[k]
					const at = RR.hand.indexOf(id)
					if (at < 0) return
					RR.energy[a] -= cost
					RR.discard.push(...RR.hand.splice(at, 1))
					log(g, `${RR.name} plays ${c.name}.`)
					takeProgress(g, beings, 2 * n)
				}
				if (n) extras.push({ key: `h${k}:${h}`, cost: { ranger: k, a, n: cost }, label: `Play ${c.name}: discard ${2 * n} progress from beings within reach for +${n} (${cost} ${a})`, effort: n, dodge: 0, pay })
			}
		})
	})
	return { extras: extras.map((x) => faced(g, x)), mods }
}
/** Approach icons a hand card gives this test (attributes like Vigilant count your energy). */
export function iconsFor(g: Game, r: number, id: string, approach: string, pool?: Record<Aspect, number>): number {
	const c = card(id)
	const m = flat(id).match(/The number of \[(conflict|reason|exploration|connection)\] on this attribute is equal to the number of \[(AWA|FIT|FOC|SPI)\] in your energy pool/i)
	if (m && m[1] === approach) return (pool ?? g.rangers[r].energy)[m[2] as Aspect]
	const base = c.icons?.[approach as 'conflict'] ?? 0
	// Deliberate: "While you have 6 or more other cards in your hand, this attribute gains [reason] [exploration]."
	const wh = flat(id).match(/While you have (\d+) or more other cards in your hand, this attribute gains ((?:\[\w+\] ?)+)/i)
	if (wh && g.rangers[r].hand.length - 1 >= Number(wh[1]) && wh[2].includes(approach)) return base + 1
	return base
}
export function testOptions(g: Game, pr: Extract<import('./types').Prompt, { kind: 'test' }>): TestOptions {
	const r = pr.ranger
	const R = g.rangers[r]
	const inWay = inTheWay(g, pr)
	const fatigue = inWay.filter((u) => !has(g, u, 'Friendly')).reduce((n, u) => n + presence(g, u, r), 0)
	const role = g.inst[R.roleUid]
	const dodgeRole = !role.exhausted && /When you perform a test, dodge 1 card/i.test(flat(role.id)) ? role.uid : null
	let greaves: TestOptions['greaves'] = null
	const boosts: TestOptions['boosts'] = []
	let swap: TestOptions['swap'] = null
	for (const i of zoneCards(g, 'player')) {
		const t = flat(i.id)
		if (i.owner === r && /Use X \w+: When you perform a test, suffer X fewer fatigue/i.test(t) && i.tokens > 0) greaves = { uid: i.uid, max: i.tokens }
		const b = t.match(/Exhaust \(use 1 (\w+)\): When a Ranger performs an? (\w+) test, commit 1 effort/i)
		if (b && !i.exhausted && i.tokens > 0 && b[2].toLowerCase() === pr.name.toLowerCase()) boosts.push({ uid: i.uid, label: `${nameOf(g, i.uid)} (+1, use 1 ${b[1]})`, does: `+1 effort (exhaust it, use 1 ${b[1]})` })
		const sw = t.match(/When you perform a (\w+) test, use \[?(AWA|FIT|FOC|SPI)\]? instead of \[?(AWA|FIT|FOC|SPI)\]?/i)
		if (sw && i.owner === r && !i.exhausted && (!/use 1/.test(t) || i.tokens > 0) && sw[1].toLowerCase() === pr.name.toLowerCase() && sw[3] === pr.aspect) swap = { uid: i.uid, to: sw[2] as Aspect }
	}
	// Functional Replica: any equipped gear that commits effort, as if you had used it
	for (const i of zoneCards(g, 'player', r)) {
		if (i.exhausted || i.tokens < 1 || !P(g, i.uid).abilities.some((a) => a.effect.steps.some((x) => x.k === 'replicate'))) continue
		const like = zoneCards(g, 'player').find((x) => x.uid !== i.uid && flat(x.id).match(/Exhaust \(use 1 \w+\): When a Ranger performs an? (\w+) test, commit 1 effort/i)?.[1].toLowerCase() === pr.name.toLowerCase())
		if (like) boosts.push({ uid: i.uid, label: `${nameOf(g, i.uid)} as ${nameOf(g, like.uid)} (+1, use 1 charge)`, does: `As ${nameOf(g, like.uid)}: +1 effort (exhaust it, use 1 charge)` })
	}
	const responses: TestOptions['responses'] = []
	R.hand.forEach((id, h) => {
		const c = card(id)
		if (c.type !== 'Moment') return
		const t = flat(id)
		const cost = typeof c.cost === 'number' ? c.cost : 0
		const aspect = c.aspect ?? 'AWA'
		const d = t.match(/Response: When you (\w+), dodge up to (\d+) cards/i)
		if (d && d[1].toLowerCase() === pr.name.toLowerCase()) responses.push({ hand: h, id, label: `${c.name}: dodge up to ${d[2]} cards`, cost, aspect, kind: 'dodge', n: Number(d[2]) })
		const sc = t.match(/Response: After you succeed at an? (\w+) test, (.+?)( This is in addition.*)?$/i)
		if (sc && sc[1].toLowerCase() === pr.name.toLowerCase()) responses.push({ hand: h, id, label: `${c.name} if you succeed: ${sc[2]}`, cost, aspect, kind: 'success', text: sc[2] })
	})
	const versatile: number[] = []
	R.hand.forEach((id, h) => {
		const m = flat(id).match(/Before you commit this attribute, you may suffer 1 fatigue\. If you do, this attribute gains ((?:\[\w+\] ?)+)/i)
		if (m && m[1].includes(pr.approach)) versatile.push(h)
	})
	return { inWay, fatigue, dodgeRole, greaves, boosts, swap, responses, versatile, ...testExtras(g, pr) }
}

export function tokenEffort(g: Game, r: number, target: number | null): number {
	if (target == null) return 0
	return g.rangers.filter((x, k) => k !== r && x.token === target).length
}
export function drawChallenge(g: Game): number {
	if (!g.challenge.length) reshuffleChallenge(g)
	const c = g.challenge.shift()!
	g.challengeDiscard.push(c)
	return c
}

/** The card test a test prompt is for (a path moment's own test or one printed on the card). */
export function testDef(g: Game, pr: Extract<import('./types').Prompt, { kind: 'test' }>): TestDef | undefined {
	if (pr.card) return parsedOf(pr.card).tests[pr.test as number]
	if (pr.src == null || !g.inst[pr.src] || typeof pr.test === 'string') return undefined
	const p = P(g, pr.src)
	return pr.mt != null ? p.momentTests?.[pr.mt] : p.tests[pr.test]
}
/** Group tests: energy the other Rangers can commit. */
function othersOf(g: Game, pr: Extract<import('./types').Prompt, { kind: 'test' }>, it: Extract<Intent, { t: 'commit' }>) {
	if (!pr.group) return []
	return (it.others ?? []).filter((o, k, a) => o.ranger !== pr.ranger && g.rangers[o.ranger] && a.findIndex((x) => x.ranger === o.ranger) === k)
}

// ---------------------------------------------------------------- the revealed challenge card (Throng of Life, Probability Compass)

const THRONG = /When a Ranger reveals a challenge card during a test, choose which modifier to use from that card/i
const COMPASS = /When a Ranger reveals a challenge card during a test, choose a modifier from that card\. Spend 1 energy matching/i
/** Rangers who might change the challenge card of a test. */
const revealers = (g: Game) =>
	g.rangers.filter((R, k) => [...R.hand, ...(R.hand.includes(RECALL) ? R.discard : []), ...Object.values(g.inst).filter((i) => i.owner === k && i.attachedTo != null).map((i) => i.id)].some((id) => THRONG.test(flat(id))) || zoneCards(g, 'player', k).some((i) => i.tokens > 0 && COMPASS.test(flat(i.id))))
/** What can be done with it now, after energy and cards were committed. */
function revealOptions(g: Game, ch: (typeof CHALLENGE)[number], mod: number): { id: string; label: string; mod: number; icon?: boolean; pay: (g: Game) => void }[] {
	const out: ReturnType<typeof revealOptions> = []
	const sign = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`
	g.rangers.forEach((R, k) => {
		const by = g.rangers.length > 1 ? `${R.name}: ` : ''
		for (const i of zoneCards(g, 'player', k)) {
			if (i.tokens < 1 || !COMPASS.test(flat(i.id))) continue
			for (const a of ASPECTS)
				if (ch[a] !== mod && R.energy[a] > 0)
					out.push({
						id: i.id,
						label: `${by}${nameOf(g, i.uid)}: use ${sign(ch[a])} (1 needle and 1 ${a})`,
						mod: ch[a],
						pay: (g) => {
							g.inst[i.uid].tokens--
							usedToken(g, i.uid, k)
							g.rangers[k].energy[a]--
							log(g, `${g.rangers[k].name} uses ${nameOf(g, i.uid)}: ${sign(ch[a])} (${a}) instead of ${sign(mod)}.`)
						},
					})
		}
		const seen = new Set<Via>()
		for (const x of momentSources(g, k)) {
			if (!THRONG.test(flat(x.id)) || seen.has(x.via)) continue
			seen.add(x.via)
			for (const v of [...new Set(ASPECTS.map((a) => ch[a]))].sort((a, b) => b - a))
				out.push({ id: x.id, label: `${by}Play ${card(x.id).name}${viaText(g, x.via)}: use ${sign(v)}, and resolve another icon (${x.cost} ${x.a})`, mod: v, icon: true, pay: (g) => void payFor(g, k, x.id, x.via) })
		}
	})
	return out
}

function commit(g: Game, it: Extract<Intent, { t: 'commit' }>): string | null {
	const pr = g.queue[0]
	if (pr?.kind !== 'test') return 'No test to commit to.'
	const r = pr.ranger
	const R = g.rangers[r]
	const opt = testOptions(g, pr)
	const aspect: Aspect = it.swap && opt.swap ? opt.swap.to : pr.aspect
	const others = othersOf(g, pr, it)
	const othersEnergy = others.reduce((n, o) => n + Math.max(0, Math.min(o.energy, g.rangers[o.ranger].energy[pr.aspect])), 0)
	// Group tests: at least one energy, from any Ranger. Echoes of the Estians: none.
	const minE = othersEnergy > 0 || opt.extras.some((x) => x.free && it.extras?.includes(x.key)) ? 0 : 1
	if (it.energy < minE || it.energy > R.energy[aspect]) return pr.group ? 'Commit at least 1 energy between you.' : `Commit between 1 and ${R.energy[aspect]} ${aspect} energy.`
	const jobs0 = g.jobs.length
	// Throng of Life, Probability Compass: the test may have to wait at the revealed challenge card, then start over with the answer
	const before = revealers(g).length ? clone(g) : null
	// what's added to the test: one of each group, and enough energy for all of it
	const groups = new Set<string>()
	const xs = [...new Set(it.extras ?? [])]
		.map((k) => opt.extras.find((x) => x.key === k))
		.filter((x): x is TestExtra => !!x)
		.filter((x) => !x.group || (!groups.has(x.group) && !!groups.add(x.group)))
	if (xs.some((x) => x.cost)) {
		const need: Record<string, number> = { [`${r}${aspect}`]: it.energy }
		const owe = (k: number, a: Aspect, n: number) => (need[`${k}${a}`] = (need[`${k}${a}`] ?? 0) + n)
		for (const x of xs) if (x.cost) owe(x.cost.ranger, x.cost.a, x.cost.n)
		for (const h of new Set(it.responses ?? [])) {
			const rs = opt.responses.find((x) => x.hand === h && x.kind === 'dodge')
			if (rs) owe(r, rs.aspect, rs.cost)
		}
		for (const [k, x] of g.rangers.entries()) for (const a of ASPECTS) if ((need[`${k}${a}`] ?? 0) > x.energy[a]) return `${x.name} doesn't have enough ${a} energy for all of that.`
	}
	g.chal = { asked: [], done: [] }
	if (it.swap && opt.swap) {
		const sw = g.inst[opt.swap.uid]
		sw.exhausted = true
		if (/use 1/.test(flat(sw.id))) sw.tokens--
		log(g, `${R.name} uses ${nameOf(g, sw.uid)}: ${aspect} instead of ${pr.aspect}.`)
	}
	// 1. Dodging and fatigue from cards in the way
	const dodge: number[] = between(g, r, pr.target).filter((u) => !opt.inWay.includes(u))
	const byPresence = opt.inWay.filter((u) => !has(g, u, 'Friendly')).sort((a, b) => presence(g, b, r) - presence(g, a, r))
	const responses = [...new Set(it.responses ?? [])].map((h) => opt.responses.find((x) => x.hand === h)).filter((x): x is TestOptions['responses'][number] => !!x)
	const used: number[] = []
	for (const rs of responses.filter((x) => x.kind === 'dodge')) {
		if (R.energy[rs.aspect] < rs.cost) continue
		R.energy[rs.aspect] -= rs.cost
		used.push(rs.hand)
		dodge.push(...byPresence.filter((u) => !dodge.includes(u)).slice(0, rs.n ?? 1))
		log(g, `${R.name} plays ${card(rs.id).name} and dodges.`)
	}
	if (it.dodgeRole && opt.dodgeRole != null) {
		g.inst[opt.dodgeRole].exhausted = true
		fire(g, { e: 'exhaustRole', ranger: r })
		dodge.push(...byPresence.filter((u) => !dodge.includes(u)).slice(0, 1))
		log(g, `${R.name} exhausts ${nameOf(g, opt.dodgeRole)} to dodge.`)
	}
	let xEffort = 0
	for (const x of xs) {
		xEffort += x.effort
		if (x.dodge) dodge.push(...byPresence.filter((u) => !dodge.includes(u) && (!x.among || x.among.includes(u))).slice(0, x.dodge))
		log(g, `${R.name}: ${x.label}.`)
	}
	for (const m of opt.mods) {
		xEffort += m.effort
		log(g, `${m.label}: ${m.effort > 0 ? '+' : ''}${m.effort} effort.`)
	}
	if (pr.test === 'influence') {
		// "When you perform this test, dodge all cards that share an area with a spirit."
		const area = (u: number) => `${g.inst[u].zone}:${g.inst[u].owner}`
		const spiritAreas = new Set(inPlay(g).filter((i) => isSpirit(g, i.uid)).map((i) => area(i.uid)))
		for (const u of opt.inWay) if (spiritAreas.has(area(u)) && !dodge.includes(u)) dodge.push(u)
	}
	g.dodge = dodge
	const buffers = Math.min(it.buffers ?? 0, opt.greaves?.max ?? 0)
	if (buffers && opt.greaves) g.inst[opt.greaves.uid].tokens -= buffers
	for (const u of between(g, r, pr.target)) {
		if (has(g, u, 'Friendly')) continue
		const n = Math.max(0, presence(g, u, r) - buffers)
		if (n) sufferFatigue(g, r, n, nameOf(g, u))
		if (g.ended) return null
	}
	// 2. Effort
	R.energy[aspect] -= it.energy
	let icons = 0
	const idx = [...new Set([...it.discards, ...used])].sort((a, b) => b - a)
	const committed: string[] = []
	const attrs: string[] = []
	let manifests = 0
	for (const h of idx) {
		const id = R.hand[h]
		if (!id) continue
		const isResp = used.includes(h)
		if (!isResp) {
			let n = iconsFor(g, r, id, pr.approach)
			if ((it.versatile ?? []).includes(h) && opt.versatile.includes(h)) {
				n += 1
				sufferFatigue(g, r, 1, card(id).name)
			}
			icons += n
			committed.push(card(id).name)
			if (isManifestation(id)) manifests++
			if (card(id).type === 'Attribute') attrs.push(id)
		}
		R.hand.splice(h, 1)
		R.discard.push(id)
	}
	for (const x of xs) if (!x.after) x.pay(g)
	if (g.ended) return null
	manifests += xs.filter((x) => x.double).length
	/** Conductor: "double the energy committed to this test". */
	const times = 2 ** xs.filter((x) => x.double).length
	let boost = 0
	for (const u of it.boosts ?? []) {
		const b = opt.boosts.find((x) => x.uid === u)
		if (!b) continue
		g.inst[u].exhausted = true
		g.inst[u].tokens--
		usedToken(g, u, r)
		boost++
		log(g, `${nameOf(g, u)} commits 1 effort.`)
	}
	// Resourceful Traveler: "search your Ranger deck for the next attribute that you can commit to this test and commit it"
	const fetched: string[] = []
	for (const id of attrs)
		if (/After you commit this attribute, search your Ranger deck for the next attribute that you can commit to this test and commit it/i.test(flat(id))) {
			const k = R.deck.findIndex((x) => card(x).type === 'Attribute' && iconsFor(g, r, x, pr.approach) > 0)
			if (k >= 0) {
				const [x] = R.deck.splice(k, 1)
				fetched.push(x)
				icons += iconsFor(g, r, x, pr.approach)
				log(g, `${card(id).name} finds ${card(x).name} in ${R.name}'s deck and commits it (+${iconsFor(g, r, x, pr.approach)}).`)
			}
		}
	// Group test: the other Rangers' energy and icons
	let otherEffort = 0
	const helpers: number[] = []
	for (const o of others) {
		const O = g.rangers[o.ranger]
		const e = Math.max(0, Math.min(o.energy, O.energy[pr.aspect]))
		O.energy[pr.aspect] -= e
		let ic = 0
		const names: string[] = []
		for (const h of [...new Set(o.discards)].sort((a, b) => b - a)) {
			const id = O.hand[h]
			if (!id) continue
			const n = iconsFor(g, o.ranger, id, pr.approach)
			if (!n) continue
			ic += n
			names.push(card(id).name)
			O.hand.splice(h, 1)
			O.discard.push(id)
		}
		if (e || ic) {
			helpers.push(o.ranger)
			otherEffort += e * times + ic
			log(g, `${O.name} helps with ${e} energy${ic ? ` + ${ic} icon${ic > 1 ? 's' : ''} (${names.join(', ')})` : ''}.`)
		}
	}
	const tok = tokenEffort(g, r, pr.target)
	const base = Math.max(0, it.energy * times + icons + tok + boost + (it.extra || 0) + xEffort + otherEffort)
	let ci = drawChallenge(g)
	if (xs.some((x) => x.plusOne)) {
		let n = 0
		while (CHALLENGE[ci][aspect] !== 1 && n < 40) {
			ci = drawChallenge(g)
			n++
		}
		log(g, `${n} challenge card${n === 1 ? '' : 's'} discarded to find a +1.`)
		if (n) sufferFatigue(g, r, n - (inTree(g, r) ? 1 : 0), 'What Should Never Be', true)
		if (g.ended) return null
	}
	const ch = CHALLENGE[ci]
	const named = xs.find((x) => x.names)
	const rod = named?.names === ch.symbol ? zoneCards(g, 'player', r).find((i) => named?.group === `u${i.uid}`) : undefined
	if (rod) addTokens(g, rod.uid, 'tokens', 1)
	let mod = ch[aspect]
	const diff = it.diff ?? pr.diff
	/** Challenge icons to resolve: the card's, and one more with Throng of Life. */
	const icons2: Sym[] = [ch.symbol]
	g.chal.icons = icons2
	if (before) {
		const rv = before.reveal ?? { it, picks: [] }
		const opts = revealOptions(g, ch, mod)
		const wait = (text: string, options: string[], cards?: (string | null)[]) => {
			for (const k of Object.keys(g)) delete (g as unknown as Record<string, unknown>)[k]
			Object.assign(g, before)
			g.reveal = rv
			g.queue.unshift({ kind: 'ask', title: `${pr.name}: the challenge card`, text, ranger: r, yes: options[0], options, reveal: ci, cards })
			return null
		}
		if (opts.length) {
			const sign = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`
			if (rv.picks[0] == null) return wait(`Effort ${base} against difficulty ${diff}. This card gives ${sign(mod)} (${aspect}).`, [`Keep it: ${sign(mod)}, effort ${Math.max(0, base + mod)}`, ...opts.map((o) => o.label)], [null, ...opts.map((o) => o.id)])
			const o = opts[rv.picks[0] - 1]
			if (o) {
				const more = (['sun', 'mountain', 'crest'] as Sym[]).filter((y) => y !== ch.symbol)
				if (o.icon && rv.picks[1] == null) return wait('Which other challenge icon is resolved too?', more.map((y) => `${SYM_LABEL[y]} ${y}`))
				o.pay(g)
				mod = o.mod
				if (o.icon) icons2.push(more[rv.picks[1]] ?? more[0])
			}
		}
	}
	delete g.reveal
	if (pr.mt == null) delete g.bonus
	const effort = Math.max(0, base + mod)
	const success = effort >= diff
	g.queue.shift()
	g.lastTest = { name: pr.name, ranger: r, effort, base, mod, diff, success, challenge: ci, symbol: ch.symbol }
	log(
		g,
		`${R.name} commits ${it.energy} energy${times > 1 ? ` (×${times})` : ''}${icons ? ` + ${icons} icon${icons > 1 ? 's' : ''} (${committed.join(', ')})` : ''}${tok ? ` + ${tok} from Ranger tokens` : ''}${it.extra ? ` + ${it.extra}` : ''}; challenge ${mod >= 0 ? '+' : ''}${mod} ${ch.symbol} → effort ${effort} vs ${diff}: ${success ? 'success' : 'failure'}.`,
	)
	const base0 = { ranger: r, effort, target: pr.target }
	const sway = success && pr.target != null && !!g.inst[pr.target] && typeOf(g, pr.target) === 'Being' && (attrs.includes(INFLUENTIAL) || fetched.includes(INFLUENTIAL) || xs.some((x) => x.card === INFLUENTIAL))
	// Carbonforged Drum, any Ranger's: asked before anything resolves
	for (const i of zoneCards(g, 'player')) if (i.id === DRUM && !i.faceDown && !i.exhausted && i.tokens > 0) addJob(g, { title: nameOf(g, i.uid), eff: parsedOf(DRUM).abilities[0].effect, src: i.uid, ...base0, ranger: i.owner ?? r })
	if (!success) for (const x of xs) if (x.hurtOnFail) injure(g, r, 1)
	// Dace: "If you fail either test, suffer 1 injury."
	if (!success && pr.again) injure(g, r, 1)
	if (success)
		for (const x of xs)
			if (x.after) {
				const n0 = g.log.length
				x.pay(g)
				if (g.log.length > n0) addJob(g, { title: x.label.split(' if you succeed')[0].replace(/^Play /, ''), eff: effectOf(x.after), src: null, ...base0 })
			}
	// Novice Lens
	if (manifests)
		for (const i of zoneCards(g, 'player', r))
			if (/After you perform a test in which you committed 1 or more manifestation, gain 1 \[FOC\]/i.test(flat(i.id))) {
				R.energy.FOC++
				log(g, `${nameOf(g, i.uid)}: ${R.name} gains 1 FOC.`)
			}
	// Responses played "after you succeed"
	if (success)
		for (const rs of responses.filter((x) => x.kind === 'success')) {
			const k = R.hand.indexOf(rs.id)
			if (k < 0 || R.energy[rs.aspect] < rs.cost) continue
			R.energy[rs.aspect] -= rs.cost
			R.hand.splice(k, 1)
			R.discard.push(rs.id)
			log(g, `${R.name} plays ${card(rs.id).name}.`)
			addJob(g, { title: card(rs.id).name, eff: effectOf(rs.text!), src: null, ...base0 })
		}
	// Attributes that do something after the test
	const base1 = { ranger: r, effort: 0, target: pr.target }
	for (const id of attrs) {
		const t = flat(id)
		const nm = card(id).name
		const ask = (la: string, a: Step[]) => addJob(g, { title: nm, eff: { text: t, pre: [], steps: [{ k: 'either', a, b: [], la, lb: 'No thanks' }], auto: true }, src: null, ...base1 })
		if (/After a test in which you committed this attribute, if your effort was 1 or less, you may place this attribute on top of your fatigue stack/i.test(t) && (g.lastTest?.effort ?? 9) <= 1)
			ask(`Put ${nm} on top of your fatigue stack (to soothe it back later)`, [{ k: 'discardTo', f: { words: [nm.toLowerCase()] }, to: 'fatigue' }])
		if (!success) continue
		if (/After you succeed at a test in which you committed this attribute, if your effort was 3 or more, move 1 being/i.test(t) && (g.lastTest?.effort ?? 0) >= 3) ask('Move 1 being', [...effectOf('Move a being.').steps])
		if (/After you succeed at a test in which you committed this attribute, choose a gear in your Ranger discard and place it on top of your fatigue stack/i.test(t))
			addJob(g, { title: nm, eff: { text: t, pre: [], steps: [{ k: 'discardTo', f: { words: ['gear'] }, to: (g.lastTest?.effort ?? 0) >= 3 ? 'hand' : 'fatigue', pick: true }], auto: true }, src: null, ...base1 })
		if (/you may place a card from your hand on top of your fatigue stack to add this attribute back to your hand/i.test(t))
			addJob(g, { title: nm, eff: { text: t, pre: [], steps: [{ k: 'handToFatigue', back: id }], auto: true }, src: null, ...base1 })
	}
	for (const x of fetched) (success ? R.fatigue : R.discard).push(x)
	// Attributes that do something after a success
	if (success)
		for (const id of attrs) {
			const t = flat(id)
			if (/you may suffer 1 fatigue to add it back into your hand/i.test(t))
				addJob(g, { title: card(id).name, eff: { text: '', pre: [], steps: [{ k: 'either', a: [{ k: 'fatigue', amt: { n: 1 } }, { k: 'fromDiscard', id }], b: [], la: `Suffer 1 fatigue: ${card(id).name} back to your hand`, lb: 'Leave it' }], auto: true }, src: null, ...base0 })
			const gn = t.match(/gain 1 \[?(AWA|FIT|FOC|SPI)\]?\.?$/i)
			if (gn) addJob(g, { title: card(id).name, eff: { text: '', pre: [], steps: [{ k: 'energy', n: 1, aspect: gn[1] as Aspect, gain: true }], auto: true }, src: null, ...base0 })
			if (/you may suffer 1 fatigue to gain 1 energy of any type/i.test(t))
				addJob(g, { title: card(id).name, eff: { text: '', pre: [], steps: [{ k: 'either', a: [{ k: 'fatigue', amt: { n: 1 } }, { k: 'energy', n: 1, gain: true }], b: [], la: 'Suffer 1 fatigue: gain 1 energy', lb: 'No thanks' }], auto: true }, src: null, ...base0 })
		}
	if (success) fire(g, { e: 'success', ranger: r, test: pr.name.toLowerCase(), target: pr.target, effort, src: pr.src, spirit: (pr.target != null && isSpirit(g, pr.target)) || (pr.src != null && isSpirit(g, pr.src)) })
	if (typeof pr.test === 'string') common(g, pr.test, r, pr.target, effort, success)
	else if (pr.card) {
		const t = testDef(g, pr)!
		const e = success ? t.success : t.fail
		if (e) addJob(g, { title: card(pr.card).name, eff: e, src: null, ...base0 })
	}
	else if (pr.src != null && g.inst[pr.src]) {
		const t = testDef(g, pr)!
		const name = `${nameOf(g, pr.src)}: ${t.name}`
		if (success) addJob(g, { title: name, eff: t.success, src: pr.src, ...base0 })
		else if (t.fail) addJob(g, { title: `${name} (failed)`, eff: t.fail, src: pr.src, ...base0 })
		// On the Line: this test passed opens the next one, for the rest of the day
		const line = g.inst[pr.src]
		if (success && line.id + line.side === ON_THE_LINE + 'B' && mark(g, line.uid, 'line') === pr.test && pr.test < 3) {
			line.marks = { ...line.marks, line: pr.test + 1 }
			log(g, `${nameOf(g, line.uid)}: ${t.name} is done. Next on ${card(STANCHION).name}: ${LINE_NEXT[pr.test]}.`)
		}
		if (t.always) addJob(g, { title: name, eff: t.always, src: pr.src, ...base0 })
		// Silaro's Fastidiousness: once the test's effect, and what it cleared, are done
		if (success)
			for (const a of attachments(g, pr.src))
				if (/After a Ranger succeeds at a test from the attached gear, if it cleared a being/i.test(flat(a.id)))
					addJob(g, {
						title: nameOf(g, a.uid),
						eff: { text: '', pre: [], steps: [{ k: 'scoutPath', amt: { n: 1 }, when: { c: 'testCleared', type: 'Being' } }, { k: 'addTok', what: 'progress', amt: { n: 2 }, to: { r: 'location' }, when: { c: 'testCleared', type: 'Feature' } }, { k: 'scoutRanger', amt: { n: 1 }, when: { c: 'not', x: { c: 'or', any: [{ c: 'testCleared', type: 'Being' }, { c: 'testCleared', type: 'Feature' }] } } }], auto: true },
						src: a.uid,
						ranger: a.deckOf ?? r,
					})
	}
	// Group tests: each Ranger who committed effort also resolves challenge effects within reach.
	const active = [...new Set([...activeCards(g, r, pr.target), ...helpers.flatMap((h) => activeCards(g, h, null))])]
	g.chal.order = active
	// Influential: the being's effects are asked about when its turn in the order comes
	const at = sway ? active.indexOf(pr.target!) : -1
	icons2.forEach((sym, k) => {
		if (at < 0) return challengeJobs(g, sym, active, base0)
		challengeJobs(g, sym, active.slice(0, at), base0)
		if (!k) addJob(g, { title: card(INFLUENTIAL).name, eff: { text: '', pre: [], steps: [{ k: 'sway', done: [] }], auto: true }, src: null, ...base0 })
		challengeJobs(g, sym, active.slice(at + 1), base0)
	})
	// Go Forth, Fearless Ranger
	if (pr.bold && success) {
		addJob(g, { title: card(GO_FORTH).name, eff: effectOf('Soothe 2 fatigue.'), src: null, ...base0 })
		if (pr.bold.n) addJob(g, { title: card(GO_FORTH).name, eff: { text: '', pre: [], steps: [{ k: 'record', what: 'feat', n: pr.bold.n }], auto: true }, src: null, ...base0, ranger: pr.bold.by })
	}
	// Prismatic Elk: "After you interact with this being, either move it or it fatigues you." (on success or failure, once the test is resolved)
	if (pr.target != null && g.inst[pr.target]?.id === ELK) addJob(g, { title: nameOf(g, pr.target), eff: elkResponse(), src: pr.target, ...base0 })
	addJob(g, SYS('finishTest', r, { challenge: ci, testOf: pr.src, noTurn: pr.mt != null, bold: !!pr.bold }))
	// A path moment's test resolves right away, before the rest of the moment.
	if (pr.mt != null) g.jobs.unshift(...g.jobs.splice(jobs0))
	return null
}
/** A card's challenge effects with this icon. Mycelial: those of the other mycelial cards too (the same effect counts once). */
function challengeOf(g: Game, u: number, sym: Sym): Effect[] {
	return [u, ...mycelium(g, u)].map((m) => P(g, m).challenge[sym]).filter((x, k, l): x is Effect => !!x && l.findIndex((y) => y?.text === x.text) === k)
}
/** Queues the challenge effects with this icon on these cards, in order (`only`: just the effect with this text). */
function challengeJobs(g: Game, sym: Sym, active: number[], base0: { ranger: number; effort: number; target: number | null }, only?: string) {
	for (const u of active) {
		const more = challengeOf(g, u, sym).filter((x) => only == null || x.text === only)
		const e = more.shift()
		if (!e) continue
		for (const x of more) addJob(g, { title: `${nameOf(g, u)} ${SYM_LABEL[sym]} (mycelial)`, eff: x, src: u, chal: true, cid: g.next++, ...base0 })
		// Response: "Before a <name> would resolve a challenge effect, discard N[progress] from this spirit to exhaust the <name>."
		const guard = Object.values(g.inst).find((i) => {
			const m = i.kind === 'ranger' && !i.faceDown ? flat(i.id).match(/Before an? ([\w' ]+?) would resolve a challenge effect, discard (\d+)\[progress\] from this spirit to exhaust/i) : null
			return !!m && nameOf(g, u).toLowerCase().includes(m[1].toLowerCase()) && i.progress >= Number(m[2])
		})
		if (guard) {
			const n = Number(flat(guard.id).match(/discard (\d+)\[progress\] from this spirit/i)![1])
			const sp = guard.uid
			addJob(g, {
				title: `${nameOf(g, u)} ${SYM_LABEL[sym]}`,
				eff: { text: '', pre: [], steps: [{ k: 'either', a: [{ k: 'remTok', what: 'progress', amt: { n }, to: { r: 'named', name: nameOf(g, sp) } }, { k: 'exhaust', to: { r: 'self' } }], b: [{ k: 'effect', eff: e }], la: `${nameOf(g, sp)}: discard ${n} progress to exhaust ${nameOf(g, u)} (its effect doesn't resolve)`, lb: 'Let it resolve' }], auto: true },
				src: u,
				...base0,
			})
			continue
		}
		addJob(g, { title: `${nameOf(g, u)} ${SYM_LABEL[sym]}`, eff: e, src: u, chal: true, cid: g.next++, ...base0 })
	}
}
export const SYM_LABEL: Record<Sym, string> = { sun: '☀', mountain: '⛰', crest: '⚜' }

function common(g: Game, key: string, r: number, target: number | null, effort: number, success: boolean) {
	if (key === 'traverse') {
		// Carbonforged Maze: 1 less unless your token is on it
		const maze = target === g.location && g.rangers[r].token !== target && /When you Traverse this location, reduce the amount of \[progress\] added by 1/i.test(textOf(g, target)) ? 1 : target === g.location && /When you perform a Traverse test that interacts with this location, reduce the \[progress\] added by 1/i.test(textOf(g, target)) ? 1 : 0
		if (success && target != null) addTokens(g, target, 'progress', hammock(g, r, target, effort - maze))
		// Carried by the Wind: "If you fail, prevent the injury and return this manifestation to your hand."
		const w = success ? undefined : wind(g, r, target, 'Traverse')
		if (w) {
			log(g, `${nameOf(g, w.uid)} prevents the injury and returns to ${rangerName(g, r)}'s hand.`)
			removeInst(g, w.uid, 'hand')
		} else if (!success) injure(g, r, 1)
	} else if (key === 'connect') {
		if (success && target != null) addTokens(g, target, 'progress', hammock(g, r, target, effort))
	} else if (key === 'avoid') {
		if (success && target != null) {
			g.inst[target].exhausted = true
			log(g, `${nameOf(g, target)} is exhausted.`)
		}
	} else if (key === 'influence') {
		if (success && target != null) addJob(g, { title: 'Influence', eff: effectOf('Move it.'), src: null, ranger: r, target, that: [target], effort })
	} else if (key === 'awaken') {
		if (success) addJob(g, { title: 'Awaken', eff: { text: '', pre: [], steps: [{ k: 'soothe', amt: { spirits: 'reach', plus: 1 }, who: 'choose' }], auto: true }, src: null, ranger: r, effort })
	} else if (key === 'commune') {
		if (success && target != null) addTokens(g, target, 'progress', hammock(g, r, target, 2 * effort))
	} else if (key === 'measure') {
		if (success) addJob(g, { title: 'Measure', eff: { text: '', pre: [], steps: [{ k: 'scoutPath', amt: { spirits: 'along', plus: 1 } }], auto: true }, src: null, ranger: r, effort })
	} else if (key === 'remember') {
		if (success) {
			const R = g.rangers[r]
			if (R.fatigue.length && g.rangers.some((_, k) => momentSources(g, k).some((x) => x.id === RIVERS)))
				addJob(g, { title: 'Remember', eff: { text: '', pre: [], steps: [{ k: 'scoutRanger', amt: { n: effort } }, { k: 'drawRanger', amt: { n: 1 } }], auto: true }, src: null, ranger: r, effort })
			else if (effort > 0 && R.deck.length) g.queue.push({ kind: 'scout', ranger: r, deck: 'ranger', cards: R.deck.slice(0, effort), drawAfter: 1 })
			else drawRanger(g, r, 1)
		}
	}
}

function addTokens(g: Game, uid: number, what: 'progress' | 'harm' | 'tokens', n: number) {
	const i = g.inst[uid]
	if (!i || n <= 0) return
	// Parental Bond: "Before [harm] would be added to a young, if the attached being is ready, exhaust it and add that [harm] to the attached being instead."
	const parent = what === 'harm' && !i.faceDown && traitsOf(g, uid).includes('young') ? inPlay(g).find((p) => p.uid !== uid && !p.exhausted && matches(g, p.uid, { bonded: true }, null)) : undefined
	if (parent) {
		parent.exhausted = true
		log(g, `${nameOf(g, parent.uid)} exhausts and takes the harm for ${nameOf(g, uid)}.`)
		addTokens(g, parent.uid, 'harm', n)
		return
	}
	// A Deeper Connection: "When [harm] would be added to the attached being, discard this attachment to prevent that [harm]."
	const bond = what === 'harm' ? attachments(g, uid).find((a) => a.id === DEEPER && !a.faceDown) : undefined
	if (bond) {
		log(g, `${nameOf(g, bond.uid)} prevents ${n} harm to ${nameOf(g, uid)}.`)
		discardCard(g, bond.uid)
		return
	}
	if (what === 'progress' && /maximum of 1\[progress\] per test/i.test(textOf(g, uid))) n = Math.min(n, 1)
	if (what === 'harm' && card(i.id).pack === 'Core' && /maximum of 1 ?\[harm\] per test/i.test(textOf(g, uid))) n = Math.min(n, 1)
	const lt = card(i.id).pack === 'LoA' ? textOf(g, uid) : ''
	if (what === 'progress' && lt) {
		const pass = (Object.keys(PASSAGES) as Passage[]).find((k) => PASSAGES[k].card === i.id)
		const who = g.acting ?? g.lead
		if (pass && !zoneCards(g, 'player', who).some((x) => plain(nameOf(g, x.uid)) === plain(PASSAGES[pass].gear))) {
			log(g, `${nameOf(g, uid)}: only a Ranger with the ${PASSAGES[pass].gear} equipped can add progress to it.`)
			return
		}
		if (/When 1 or more \[progress\] is added to this feature, if it is illuminated, double/i.test(lt) && illuminated(g, uid)) n *= 2
		// Shifting Rubble attached to it
		if (attachments(g, uid).some((a) => /While this feature is attached to another card, \[progress\] cannot be added/i.test(textOf(g, a.uid)))) {
			log(g, `${nameOf(g, uid)} is buried: no progress can be added.`)
			return
		}
	}
	if (what === 'harm' && /You can add a maximum of 1\[harm\] per test/i.test(lt)) n = Math.min(n, 1)
	// Trail Markers
	if (what === 'progress' && attachments(g, uid).some((a) => /When 1 or more \[progress\] is added to the attached trail, increase the number of \[progress\] added by 1/i.test(flat(a.id)))) n += 1
	// Before the Mandibles: "You can add [progress] or [harm] to the attached being only while your [ranger] is on it."
	const bus = what !== 'tokens' && g.acting != null ? mission(g, '03374B') : undefined
	if (bus && bus.attachedTo === uid && g.rangers[g.acting!].token !== uid) {
		log(g, `${rangerName(g, g.acting!)} isn't on ${nameOf(g, uid)}: no ${what} can be added (Jump first).`)
		return
	}
	if (what === 'progress' && merry(g, uid)) {
		log(g, `${nameOf(g, uid)} is having fun already: no progress can be added.`)
		return
	}
	i[what] += n
	if (what === 'progress') g.progressTo = uid
	const peak = what === 'progress' && i.id === PEAK && i.kind === 'location' ? threshold(g, uid, 'prog') : null
	if (typeof peak === 'number' && i.progress >= peak) addJob(g, { title: nameOf(g, uid), eff: P(g, uid).abilities[0].effect, src: uid, ranger: g.acting ?? g.lead })
	if (what === 'harm' && i.kind === 'path') harmed(g, uid)
	// "After a Ranger adds 1 or more [harm] to this flora, they gain 1 energy of any type."
	const giver = what === 'harm' && i.id === BRIGHTFRUIT && !i.faceDown ? harmedBy(g) : null
	if (giver != null) addJob(g, { title: nameOf(g, uid), eff: parsedOf(i.id).abilities[0].effect, src: uid, ranger: giver })
	// Kal Iver: "When there is 3 or more edge on this being, [guide] 144.7."
	const full = what === 'tokens' && i.kind === 'path' && !i.faceDown ? textOf(g, uid).match(/When there (?:is|are) (\d+) or more (\w+) on this being, ?\[guide\] ?([\d.]*\d)/i) : null
	if (full && i.tokens >= Number(full[1]) && i.tokens - n < Number(full[1])) g.queue.push({ kind: 'guide', entry: full[3], why: `${full[1]} ${full[2]} on ${nameOf(g, uid)}`, pack: card(i.id).pack })
	const label = what === 'tokens' ? ((!i.faceDown && (card(i.id).tokens?.name || MISSION_TOKENS[i.id + i.side])) || 'token').toLowerCase() : what
	log(g, `${n} ${label} added to ${nameOf(g, uid)}.`)
	if (what === 'tokens' && i.id === SHARD && i.owner != null) addJob(g, { title: nameOf(g, uid), eff: parsedOf(SHARD).abilities[2].effect, src: uid, ranger: i.owner })
	// Cloudhive: "After adding 1 or more [harm] to this feature, add 1 bee to each Cloudhive Swarm in play."
	if (what === 'harm' && i.kind === 'path' && !i.faceDown && /After adding 1 or more \[harm\] to this feature, add 1 bee to each Cloudhive Swarm/i.test(flat(i.id)))
		for (const s of inPlay(g)) if (nameOf(g, s.uid) === 'Cloudhive Swarm') addTokens(g, s.uid, 'tokens', 1)
}
/** The last token left a card that reads an entry then: "When there is no damage on this feature: [guide] 95", "Have 0 biscuits on this gear: [guide] 1.02". */
function emptied(g: Game, uid: number) {
	const m = textOf(g, uid).match(/(?:When there is no (\w+) on this \w+|Have 0 (\w+) on this gear): \[guide\] ?([\d.]+)/i)
	if (m) g.queue.push({ kind: 'guide', entry: m[3], why: `There ${m[1] ? 'is' : 'are'} no ${m[1] ?? m[2]} left on ${nameOf(g, uid)}`, pack: card(g.inst[uid].id).pack })
}

/** The Ranger who is adding harm now (null: a path card is). */
function harmedBy(g: Game): number | null {
	const job = g.jobs[0]
	const from = job?.src != null ? g.inst[job.src] : null
	if (job && (job.chal || (from && from.kind !== 'ranger'))) return null
	return job?.ranger ?? g.acting ?? g.lead
}
/** A path card got harm: Loose-Leaf Tea Kit and Static Sifter (flora), Puffercrawler Spores (from the attached gear). */
function harmed(g: Game, uid: number) {
	const i = g.inst[uid]
	const job = g.jobs[0]
	const from = job?.src != null ? g.inst[job.src] : null
	const who = harmedBy(g)
	if (who == null) return
	if (traitsOf(g, uid).includes('flora'))
		for (const x of zoneCards(g, 'player', who))
			if (/After you add 1 or more \[harm\] to a flora, you may add 1 \w+ to this gear/i.test(flat(x.id))) {
				x.tokens++
				log(g, `1 ${(card(x.id).tokens?.name ?? 'token').toLowerCase().replace(/s$/, '')} added to ${nameOf(g, x.uid)}.`)
			}
	const spores = from && typeOf(g, uid) === 'Being' ? attachments(g, from.uid).find((a) => /When you add \[harm\] to a being with the attached gear, exhaust that being and attach this card to it/i.test(flat(a.id))) : undefined
	if (!spores) return
	i.exhausted = true
	spores.attachedTo = uid
	spores.owner = i.owner
	log(g, `${nameOf(g, spores.uid)}: ${nameOf(g, uid)} is exhausted and becomes flora.`)
}
const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')

// ---------------------------------------------------------------- moving cards

function discardCard(g: Game, uid: number) {
	const i = g.inst[uid]
	if (!i) return
	if (i.kind === 'mission' || i.kind === 'weather' || i.kind === 'location' || i.kind === 'role') return
	log(g, `${nameOf(g, uid)} is discarded.`)
	removeInst(g, uid, 'discard')
}
/** The Heart, Prototype: "This feature cannot leave play except when it clears or is discarded by the campaign guide." */
function rooted(g: Game, uid: number): boolean {
	if (!(g.inst[uid]?.id in FLIPS_AT)) return false
	log(g, `${nameOf(g, uid)} cannot leave play.`)
	return true
}
function flip(g: Game, uid: number) {
	const i = g.inst[uid]
	const c = card(i.id)
	if (!c.B) return
	i.side = i.side === 'A' ? 'B' : 'A'
	log(g, `${c.name} flips to ${i.side === 'B' ? c.B.name : c.name}.`)
	if (i.kind === 'mission') missionFlipped(g, i)
	// Storm Regulator: "After the weather flips, add 1 power to this feature."
	if (i.kind === 'weather') for (const s of inPlay(g)) if (s.id === STORM_REGULATOR && !s.faceDown) addTokens(g, s.uid, 'tokens', 1)
	// Extraspatial Veil: "After the weather flips, add 1 shift to this gear."
	if (i.kind === 'weather') for (const v of zoneCards(g, 'player')) if (v.id === VEIL && !v.faceDown) addTokens(g, v.uid, 'tokens', 1)
	if (i.id in FLIPS_AT) heartFlipped(g, uid)
	// Biscuit Basket: the mission becomes a gear; "choose a Ranger to equip it"
	if (i.kind === 'mission' && c.B.type === 'Gear') {
		i.tokens = i.side === 'B' ? startTokens(g, i.id, 'B') : 0
		if (i.side === 'B') equipMission(g, uid)
		else Object.assign(i, { zone: 'surroundings', owner: null })
	}
}
function equipMission(g: Game, uid: number) {
	addJob(g, { title: `${nameOf(g, uid)}: who equips it?`, eff: { text: '', pre: [], steps: [{ k: 'asRanger', steps: [{ k: 'equipMission' }] }], auto: true }, src: uid, ranger: g.lead })
}
/** Atrox, Irix and Lutrinal Spirits: a Response on a card in play must resolve if it can, so the spirit pays its progress without asking. */
function spiritPays(g: Game, id: string, n: number, what: string): boolean {
	const s = Object.values(g.inst).find((i) => i.id === id && i.kind === 'ranger' && !i.faceDown && i.progress >= n)
	if (!s) return false
	s.progress -= n
	log(g, `${nameOf(g, s.uid)} discards ${n} progress: ${what}.`)
	return true
}
/** Lutrinal Spirit: "Before a Romping Lutrinal would move, discard 1[progress] from this spirit to prevent it." */
function staysPut(g: Game, uid: number, zone: Inst['zone'], owner: number | null): boolean {
	const i = g.inst[uid]
	if (i.faceDown || nameOf(g, uid) !== 'Romping Lutrinal' || (i.zone === zone && (zone !== 'reach' || i.owner === owner))) return false
	return spiritPays(g, '03054', 1, 'the Romping Lutrinal stays where it is')
}
/** The effect comes from a Ranger's own card: nobody is asked whether to stop that move. */
function rangersOwn(g: Game, job: Job): boolean {
	const i = job.src != null ? g.inst[job.src] : undefined
	if (i) return i.kind === 'ranger' || i.kind === 'role'
	return g.rangers.some((R) => R.discard.some((id) => card(id).name === job.title))
}
/** Essays on Shepherding: "Use 1 essay: When a being would move, it does not." True: the move waits for the answer. */
function shepherd(g: Game, uid: number, to: Extract<Step, { k: 'moveNow' }>): boolean {
	const i = g.inst[uid]
	if (i.faceDown || typeOf(g, uid) !== 'Being' || (i.zone === to.zone && (to.zone !== 'reach' || i.owner === to.owner))) return false
	const book = Object.values(g.inst).find((x) => x.id === ESSAYS && x.zone === 'player' && x.kind === 'ranger' && !x.faceDown && x.tokens > 0)
	if (!book) return false
	const name = nameOf(g, uid)
	const where = to.zone === 'reach' ? `within reach of ${rangerName(g, to.owner)}` : to.zone === 'along' ? 'along the way' : 'away'
	const a: Step[] = [{ k: 'payCard', uid: book.uid, exhaust: false, use: 1 }, { k: 'note', text: `${name} does not move.` }]
	addJob(g, { title: nameOf(g, book.uid), eff: { text: '', pre: [], steps: [{ k: 'either', a, b: [to], la: `${nameOf(g, book.uid)} (1 essay): ${name} stays where it is`, lb: `${name} moves ${where}` }], auto: true }, src: book.uid, ranger: controller(g, book) ?? 0, that: [uid] }, 'front')
	return true
}
/** All is Clay: what it can move. (A Romping Lutrinal its spirit would hold back can't trade places.) */
function clay(g: Game): number[] {
	const held = Object.values(g.inst).some((i) => i.id === '03054' && i.kind === 'ranger' && !i.faceDown && i.progress >= 1)
	return onTable(g)
		.filter((i) => !i.faceDown && i.attachedTo == null && ['along', 'reach'].includes(i.zone) && ['Being', 'Feature'].includes(typeOf(g, i.uid)) && !(held && nameOf(g, i.uid) === 'Romping Lutrinal'))
		.map((i) => i.uid)
}
/** Is there any move All is Clay could make? */
function clayFits(g: Game): boolean {
	const all = clay(g)
	return all.some((u) => g.inst[u].kind !== 'path') || new Set(all.map((u) => areaOf(g, u))).size > 1
}
/** All is Clay: path cards only trade places, so no area can send out more than the others together. */
function uneven(g: Game, uids: number[]): boolean {
	const from = uids.filter((u) => g.inst[u]?.kind === 'path').map((u) => areaOf(g, u))
	return from.some((a) => from.filter((b) => b === a).length * 2 > from.length)
}
/** Gratitude of the Valley: the gear of Ranger k that can get tokens, and the gear in their hand. */
function thanks(g: Game, k: number): { gear: number[]; hand: number[] } {
	return {
		gear: zoneCards(g, 'player', k).filter((i) => !i.faceDown && typeOf(g, i.uid) === 'Gear' && matches(g, i.uid, { hasTokens: true }, null)).map((i) => i.uid),
		hand: g.rangers[k].hand.map((id, n) => (card(id).type === 'Gear' ? n : -1)).filter((n) => n >= 0),
	}
}
function moveCard(g: Game, uid: number, zone: 'along' | 'reach' | 'surroundings' | 'player', owner: number, noAmbush = false, byHand = false, own = false) {
	if (!byHand && staysPut(g, uid, zone, owner)) return
	if (!byHand && !own && shepherd(g, uid, { k: 'moveNow', zone, owner, noAmbush })) return
	const i = g.inst[uid]
	i.zone = zone
	i.owner = zone === 'reach' || zone === 'player' ? owner : null
	i.attachedTo = null
	log(g, `${nameOf(g, uid)} moves ${zone === 'reach' ? `within reach of ${rangerName(g, owner)}` : zone === 'along' ? 'along the way' : zone}.`)
	if (zone === 'reach' && !noAmbush && has(g, uid, 'Ambush') && !i.exhausted) sufferFatigue(g, owner, presence(g, uid, owner), `${nameOf(g, uid)} (ambush)`)
}

// ---------------------------------------------------------------- clearing

/** Which token type clears this card now (null: it doesn't). */
function clearsBy(g: Game, i: Inst): 'progress' | 'harm' | 'ranger' | null {
	// Ghost of a Chance: "Nimbus Spirit cannot be cleared."
	if (i.id === NIMBUS_SPIRIT && mission(g, GHOST + 'A')) return null
	const pt = threshold(g, i.uid, 'prog')
	const ht = threshold(g, i.uid, 'harm')
	if ((pt === 'ranger' || i.id === SCULPTURE) && g.rangers.every((r) => r.token === i.uid)) return 'ranger'
	if (typeof pt === 'number' && pt > 0 && i.progress >= pt && !rescued(g, i.uid) && !(i.id === DEADFALL && mission(g, '04035B'))) return 'progress'
	if (typeof ht === 'number' && ht > 0 && i.harm >= ht) return 'harm'
	return null
}
/** A clear effect that reads the card's own entry: a mission may replace it; and it says how the card was cleared (entries differ). */
function clearEntry(g: Game, i: Inst, own: string | undefined, how: string, eff: Effect): Effect {
	if (!eff.steps.some((s) => s.k === 'guide')) return eff
	// Fun and Games: 213 only has something for humans cleared by progress; Buzzkill: 215 for progress or harm
	const party = festive(g, i.id)
	if (party && (how === 'ranger' || (how === 'harm' && party === '213'))) return { ...eff, steps: eff.steps.filter((s) => s.k !== 'guide') }
	const why = `${nameOf(g, i.uid)} was cleared by ${how === 'ranger' ? 'Ranger tokens' : how}`
	const steps = eff.steps.map((s) => {
		if (s.k !== 'guide') return s
		const e = s.entry === own ? entryFor(missionsUp(g), g.inst[g.location]?.id, i.id, s.entry, how) : null
		return e?.by ? { ...s, entry: e.entry, pack: e.pack, why: `${why} (${e.by} replaces its usual entry)` } : { ...s, why }
	})
	return { ...eff, steps }
}
/**
 * Rulebook, Clear: resolve its "Clear" effects first, then discard it if it still has enough tokens,
 * then "after it is cleared" effects.
 */
function checkClears(g: Game) {
	if (g.ended) return
	lightUp(g)
	gatherPollen(g)
	missionGoals(g)
	for (const i of Object.values(g.inst)) {
		// Crimson Guardian: "When there is no power on this being, discard it."
		if (i.tokens <= 0 && i.kind === 'path' && !i.faceDown && /When there is no power on this being, discard it/i.test(card(i.id).text ?? '')) {
			discardCard(g, i.uid)
			continue
		}
		// Spore Cloud: "When there are no spores on this attachment, discard it."
		if (i.tokens <= 0 && i.id === CLOUD && i.attachedTo != null && !i.faceDown) {
			discardCard(g, i.uid)
			continue
		}
		// Ar Tel's Vaulting Rod
		if (i.tokens <= 0 && i.zone === 'player' && /When there are no \w+ on this gear, discard it/i.test(flat(i.id)) && !g.jobs.some((j) => j.src === i.uid)) {
			discardCard(g, i.uid)
			continue
		}
		// Ren Kobo's Hat
		const hat = i.zone === 'player' && !i.faceDown && i.owner != null ? flat(i.id).match(/If you have (\d+) or less fatigue, discard this gear/i) : null
		if (hat && g.rangers[i.owner!].fatigue.length <= Number(hat[1]) && !g.jobs.some((j) => j.src === i.uid)) {
			discardCard(g, i.uid)
			continue
		}
		if (!g.inst[i.uid] || i.faceDown || i.clearing || i.kind === 'location' || i.kind === 'mission' || i.kind === 'weather' || i.kind === 'role') continue
		const how = clearsBy(g, i)
		if (!how) continue
		const p = P(g, i.uid)
		const down = i.id === THE_HEART ? heartCleared : wayOut(g, i, how)
		const own = subjectClears(g, i, how) ?? down
		const printed = own ? { on: how, effect: own } : p.clear.find((c) => c.on.includes(how))
		// Fun and Games: the villagers, whose own entry is only for harm
		// (Buzzkill's 215 also takes the place of whatever entry they would read)
		const party = own || how === 'ranger' ? undefined : festive(g, i.id)
		const instead = party && (party === '215' || (!printed && how === 'progress')) ? { k: 'guide' as const, entry: party, pack: 'SiB', why: `${nameOf(g, i.uid)} was cleared by ${how}` } : null
		const eff = instead ? { effect: { text: '', pre: [], auto: true, ...printed?.effect, steps: [...(printed?.effect.steps.filter((s) => s.k !== 'guide') ?? []), instead] } } : printed
		const name = nameOf(g, i.uid)
		log(g, `${name} clears (${how}).`)
		const r = g.acting ?? g.lead
		i.clearing = how
		const done: Job = { ...(SYS('clearDone', r, { target: i.uid }) as Job), effort: 0, that: null, stage: 'cond', i: 0, picks: {} }
		if (eff) {
			addJob(g, { title: `${name} clears`, eff: danceEntry(g, i.uid, p.guide, clearEntry(g, i, p.guide, how, eff.effect)), src: i.uid, ranger: r }, 'front')
			g.jobs.splice(1, 0, done)
		} else {
			g.jobs.unshift(done)
			// Beyond the Mist: "Response: When you clear a Deep Fog …", before it is discarded (it may go back into the path deck instead)
			const mist = i.id === DEEP_FOG && inTheMist(g) ? missionsUp(g).find((m) => m.id === MIST) : undefined
			if (mist) addJob(g, { title: nameOf(g, mist.uid), eff: CLEARED_FOG, src: i.uid, ranger: r }, 'front')
		}
	}
}
/** Beyond the Mist: the Rangers are at one of the locations printed on it. */
const inTheMist = (g: Game) => MIST_AT.includes(g.inst[g.location]?.id)
/** Dancer's Round: "After a human with your [ranger] is cleared, move your [ranger] to this feature. Read [guide] 67 instead of that human's standard entry." */
function dancersRound(g: Game, uid: number): Inst | undefined {
	if (!g.rangers.some((R) => R.token === uid) || !traitsOf(g, uid).includes('human')) return undefined
	return inPlay(g).find((i) => i.kind === 'path' && /After a human with your \[ranger\] is cleared, move your \[ranger\] to this feature/i.test(flat(i.id)))
}
function danceEntry(g: Game, uid: number, own: string | undefined, eff: Effect): Effect {
	const d = dancersRound(g, uid)
	if (!d || !own) return eff
	const steps = eff.steps.filter((s) => s.k !== 'guide')
	return { ...eff, steps: [{ k: 'guide', entry: '67', pack: card(d.id).pack, why: `${nameOf(g, uid)} was cleared at ${nameOf(g, d.uid)} (instead of their usual entry)` }, ...steps] }
}
/** The Heart cleared by harm: entry 140, then 1.125a. */
const heartCleared: Effect = { text: '', pre: [], steps: [{ k: 'guide', entry: '140', pack: 'LoA', why: 'The Heart was cleared by harm (the game writes it on the tracker and ends the day)' }, { k: 'mission', act: 'kill' }], auto: true }
/** Ways between the Valley and the arcology: clearing these lets the Rangers travel at once (guide entries 58, 78 and 121). */
function wayOut(g: Game, i: Inst, how: 'progress' | 'harm' | 'ranger'): Effect | null {
	if (!g.packs?.includes('LoA') || how === 'harm') return null
	const go = (entry: string, to: { id: string; path: string }[]): Effect => ({ text: 'You can travel right away.', pre: [], steps: [{ k: 'guide', entry, pack: 'LoA' }, { k: 'leave', to }], auto: true })
	switch (card(i.id).name) {
		case 'Arcology Threshold':
			return go('58', [{ id: CHIMNEY, path: 'ancient_ruins' }])
		case 'Arcology Sinkhole':
			if (!g.rangers.some((R) => R.token === i.uid)) return null
			return go('78', ['Drenching Chamber', 'Scuttler Network'].map((n) => ({ id: STRATA[0].find((x) => card(x).name === n)!, path: 'cave_system' })))
		case 'The Spiral Stairway':
			return go('121', [{ id: placeFor(SPIRE, g.packs), path: 'ancient_ruins' }])
	}
	return null
}
function clearDone(g: Game, uid: number) {
	const i = g.inst[uid]
	if (!i || !i.clearing) return
	const how = i.clearing
	i.clearing = undefined
	const heir = i.heir
	i.heir = undefined
	// a Clear effect may have flipped it, moved its tokens or returned it to the collection
	if (!clearsBy(g, i)) return
	const r = g.acting ?? g.lead
	g.cleared = i.progress
	fire(g, { e: 'clear', ranger: r, uid, how, host: i.attachedTo, words: [], presence: presence(g, uid) })
	// Terravore: "When the attached feature is cleared: [guide] 28.1"
	const lc = i.attachedTo === g.location ? textOf(g, g.location).match(/When the attached feature is cleared[^:]*: ?\[guide\] ?([\d.]+)/i) : null
	if (lc) g.queue.push({ kind: 'guide', entry: lc[1], why: `${nameOf(g, uid)}, attached to ${nameOf(g, g.location)}, was cleared`, pack: card(g.inst[g.location].id).pack })
	const round = dancersRound(g, uid)
	const dancers = round ? g.rangers.filter((R) => R.token === uid) : []
	g.testCleared = [...(g.testCleared ?? []), typeOf(g, uid)]
	const kept = missionsOnClear(g, i, how)
	if (heir != null && g.inst[heir] && how === 'progress' && !i.aside && !kept && i.progress) {
		g.inst[heir].progress += i.progress
		log(g, `${i.progress} progress moved from ${nameOf(g, uid)} to ${nameOf(g, heir)}.`)
		i.progress = 0
	}
	if (i.fogBack) log(g, `${nameOf(g, uid)} is shuffled into the path deck instead of being discarded.`)
	removeInst(g, uid, i.aside || kept ? 'collection' : i.fogBack ? 'shuffle' : 'discard')
	for (const R of dancers) {
		R.token = round!.uid
		log(g, `${R.name}'s Ranger token moves to ${nameOf(g, round!.uid)}.`)
	}
}

export function costOf(id: string): number | 'X' {
	const c = card(id)
	return c.cost === 'X' ? 'X' : typeof c.cost === 'number' ? c.cost : 0
}
/** 5 equip squares; 2 while you carry someone you're rescuing (facedown on your role). */
export const equipLimit = (g: Game, r: number) => (attachments(g, g.rangers[r].roleUid).some((a) => a.faceDown && rescued(g, a.uid)) ? 2 : 5)
export function equipUsed(g: Game, r: number) {
	// Pocketed Belt Pouch: "Reduce the equip value of your gear by 1 (to a minimum of 1)."
	const pouch = zoneCards(g, 'player', r).filter((i) => /Reduce the equip value of your gear by 1/i.test(flat(i.id))).length
	return zoneCards(g, 'player', r).reduce((s, i) => {
		const less = attachments(g, i.uid).reduce((n, a) => n + Number(flat(a.id).match(/Reduce the equip value of the attached gear by (\d+)/i)?.[1] ?? 0), 0)
		if (i.kind === 'mission' && i.id === '03369') return s + (i.boxes ?? 0) // Jury Rigged
		const e = Math.max(0, ((i.side === 'B' ? card(i.id).B?.equip : card(i.id).equip) ?? 0) - less)
		return s + Math.max(Math.min(1, e), e - pouch)
	}, 0)
}
export const isResponse = (id: string) => /^\s*Res?ponse:/i.test(flat(id).replace(/^(Manifestation\.|Personal Reward \([^)]*\)\.) ?/, ''))

function play(g: Game, it: Extract<Intent, { t: 'play' }>): string | null {
	const r = it.ranger
	const R = g.rangers[r]
	const id = R.hand[it.hand]
	if (!id) return 'No such card.'
	const c = card(id)
	if (c.type === 'Attribute') return 'Attributes can only be committed to tests.'
	const first = (c.text?.split('\n')[0] ?? '').replace(/<[^>]+>/g, '')
	if (AT_ITS_MOMENT.has(id)) return `${c.name} is a Response: the game offers it when its moment comes.`
	const isManifest = /\bManifestation\b/.test(first)
	let conduit: Inst | undefined
	if (isManifest) {
		conduit = zoneCards(g, 'player', r).find((i) => /\bConduit\b/.test(card(i.id).text?.split('\n')[0] ?? '') && i.tokens > 0)
		if (!conduit) return 'A manifestation needs a token on one of your equipped conduits.'
	}
	if (id === RECALL && !recallable(g, r, false).length) return `${c.name}: no moment in your discard can be played right now.`
	const own = c.type === 'Moment' ? parsedOf(id).tests[0] : undefined
	if (own && R.energy[own.aspect] - (own.aspect === c.aspect ? Number(costOf(id)) || 0 : 0) < 1) return `${c.name} needs at least 1 ${own.aspect} energy for its test.`
	let cost = id === RECALL ? 0 : costOf(id) === 'X' ? (it.x ?? 0) : (costOf(id) as number)
	const aspect = c.aspect ?? 'AWA'
	// Ironwool Cap: "Exhaust (use 1 insight): Before you play a moment, reduce its cost by 1 (to a minimum of 1)." Used when you need it.
	const cap = c.type === 'Moment' && cost > 1 && R.energy[aspect] < cost ? zoneCards(g, 'player', r).find((i) => !i.exhausted && i.tokens > 0 && /Before you play a moment, reduce its cost by 1/i.test(flat(i.id))) : undefined
	if (cap && R.energy[aspect] >= cost - 1) {
		cap.exhausted = true
		cap.tokens--
		cost -= 1
		log(g, `${R.name} uses ${nameOf(g, cap.uid)}: ${c.name} costs 1 less.`)
	}
	if (R.energy[aspect] < cost) return `${c.name} costs ${cost} ${aspect} energy.`
	const seek = flat(id).match(/^Search the path deck and discard for an? (\w+) and put (?:it|them) into play with this \w+ attached/i)
	if (c.type === 'Attachment' && it.target == null && !seek) return 'Choose the card to attach it to.'
	if (c.type === 'Attachment' && it.target != null && isSpirit(g, it.target) && !/\bSpiritual\b/.test(c.traits ?? '')) return 'Only Spiritual attachments can attach to a spirit.'
	// Trail Markers, Wonders of the Valley
	if (c.type === 'Attachment' && it.target != null && /Attach to a location or feature\./i.test(flat(id)) && !attachTargets(g, r, id).includes(it.target)) return `${c.name} attaches to a location or feature.`
	if (c.type === 'Attachment' && it.target != null && !inReachOf(g, r, id, it.target)) return `${c.name} attaches to a being within reach.`
	if (id === NO_FEAR && !candidates(g, POWERLESS, { ranger: r } as Job).length) return `${c.name}: no being in play has 0 presence.`
	if (id === GO_FORTH && !g.rangers.some((x) => ASPECTS.some((a) => x.energy[a] - (x === R && a === c.aspect ? Number(costOf(id)) || 0 : 0) > 0))) return `${c.name}: no Ranger has energy left for a test.`
	if (id === CLAY && !clayFits(g)) return `${c.name}: nothing can trade places right now.`
	if (id === VALOR && !candidates(g, NEAR_ANYONE, { ranger: r } as Job).length) return `${c.name}: there is no being within reach.`
	const response = isResponse(id)
	if (!response) {
		const err = beginTurn(g, r, it.useRole)
		if (err) return err
	}
	R.energy[aspect] -= cost
	if (conduit) {
		conduit.tokens--
		fire(g, { e: 'conduit', ranger: r, n: 1 })
	}
	R.hand.splice(it.hand, 1)
	log(g, `${R.name} plays ${c.name}${cost ? ` (${cost} ${aspect})` : ''}.`)
	// Spirit Council: "Read [guide] 1.119 … when you play a Ranger card with the Estian trait."
	if (g.dream && isEstian(id)) missionEntry(g, '1.119', `${c.name} joins the council`, false, 'LoA')
	if (c.type === 'Moment') {
		R.discard.push(id)
		resolveMoment(g, r, id, it.target ?? null, costOf(id) === 'X' ? (it.x ?? 0) : 0)
	} else if (c.type === 'Gear') {
		if (/\bUnique\b/.test(first)) for (const o of zoneCards(g, 'player', r)) if (o.id === id) removeInst(g, o.uid, 'discard')
		const uid = addInst(g, id, 'player', r, 'ranger')
		g.inst[uid].deckOf = r
		gearPlayed(g, r, uid)
	} else if (c.type === 'Attachment') {
		let host = it.target ?? null
		if (seek) {
			const want = seek[1].toLowerCase()
			for (const pool of [g.pathDeck, g.pathDiscard]) {
				const k = pool.findIndex((x) => fakeMatch(x, { words: [want] }))
				if (k < 0) continue
				const [pid] = pool.splice(k, 1)
				g.pathDeck = shuffle(g.pathDeck, g.rng)
				host = putPathInPlay(g, pid, r, 'finds')
				if (!g.inst[host]) host = null
				break
			}
		}
		if (host == null) {
			R.discard.push(id)
			log(g, `${c.name} finds nothing to attach to.`)
		} else {
			attachRangerCard(g, r, id, host)
		}
	} else if (c.type === 'Being' || c.type === 'Feature') {
		if (/\bUnique\b/.test(first)) for (const o of Object.values(g.inst)) if (o.id === id && o.deckOf === r) removeInst(g, o.uid, 'discard')
		const uid = addInst(g, id, 'reach', r, 'ranger')
		g.inst[uid].deckOf = r
	} else R.discard.push(id)
	if (c.type === 'Attachment') fire(g, { e: 'play', ranger: r, type: c.type.toLowerCase(), target: it.target ?? null, id })
	if (!response) addJob(g, SYS('endTurn', r))
	return null
}

/** Reverb Locket: playing the attached moment takes a turn, and you pay for it. */
function playFromLocket(g: Game, it: Extract<Intent, { t: 'ability' }>, i: Inst): string | null {
	const m = attachments(g, i.uid).find((a) => card(a.id).type === 'Moment')
	if (!m) return `${nameOf(g, i.uid)} has no moment attached.`
	const c = card(m.id)
	const R = g.rangers[it.ranger]
	const a = c.aspect ?? 'AWA'
	if (isResponse(m.id)) return `${c.name} is a Response: the game offers it when its moment comes.`
	if (typeof c.cost !== 'number') return `${c.name} can't be played this way: its cost is X.`
	if (R.energy[a] < c.cost) return `${c.name} costs ${c.cost} ${a} energy.`
	if (conduitFor(g, it.ranger, m.id) === null) return 'A manifestation needs a token on one of your equipped conduits.'
	const err = beginTurn(g, it.ranger, it.useRole)
	if (err) return err
	R.energy[a] -= c.cost
	i.exhausted = true
	i.tokens--
	usedToken(g, i.uid, it.ranger)
	log(g, `${R.name} plays ${c.name} from ${nameOf(g, i.uid)}${c.cost ? ` (${c.cost} ${a})` : ''}.`)
	spendConduit(g, it.ranger, m.id)
	resolveMoment(g, it.ranger, m.id)
	addJob(g, SYS('endTurn', it.ranger))
	return null
}
/** Another Ranger's gear, role, or an attachment on them: only that Ranger can use it (their cards within reach are open to everyone). */
export function othersCard(g: Game, r: number, uid: number): boolean {
	const i = g.inst[uid]
	const at = i?.attachedTo != null ? g.inst[i.attachedTo] : i
	return !!at && i.kind !== 'path' && at.zone === 'player' && at.owner != null && at.owner !== r
}
function ability(g: Game, it: Extract<Intent, { t: 'ability' }>): string | null {
	const i = g.inst[it.uid]
	if (!i) return 'That card is gone.'
	const ab = P(g, it.uid).abilities[it.line]
	if (!ab) return 'No such ability.'
	if (othersCard(g, it.ranger, it.uid)) return `Only the Ranger it belongs to can use ${nameOf(g, it.uid)}.`
	if (g.queue.length && g.queue[0].kind !== 'test') return 'Finish the current step first.'
	if (ab.kind === 'exhaust') {
		if (i.exhausted) return `${nameOf(g, it.uid)} is already exhausted.`
		// a price it can't pay (Pokodo, Stripe), nothing to change back from (The Shapeshifter)
		const price = ab.effect.pre.find((s) => s.k === 'remTok' && s.to.r === 'self' && 'n' in s.amt)
		if (price?.k === 'remTok' && 'n' in price.amt && i[price.what] < price.amt.n) return `${nameOf(g, it.uid)} needs ${price.amt.n} ${price.what} on it (it has ${i[price.what]}).`
		if (ab.effect.steps.some((s) => s.k === 'dropShape') && !shapeOf(g, it.uid)) return `${nameOf(g, it.uid)} has no being attached: take a shape first.`
		const col = ab.effect.steps.find((s) => s.k === 'collect')
		if (col?.k === 'collect' && !collectable(g, it.uid, !!col.twin).length) return col.twin ? 'No being in the path discard has the name of a being in play that is not attached yet.' : 'There is no non-human being in the path discard.'
		if (i.id === OCARINA && !onTable(g).some((x) => matches(g, x.uid, { exhausted: true, tale: true }, null))) return 'No attachment, and no card with a tale attached, is exhausted.'
		if (!i.progress && ab.effect.steps.some((s) => s.k === 'number' && 'progressSelf' in s.max)) return `${nameOf(g, it.uid)} has no progress on it.`
		if (i.id === CELL_RECYCLER) {
			const tech = onTable(g).filter((x) => matches(g, x.uid, { words: ['tech'], equipped: true, hasTokens: true }, null))
			const from = tech.filter((x) => x.owner === it.ranger && x.tokens >= 2)
			if (it.line === 0 && !from.length) return 'None of your equipped tech has 2 tokens to discard.'
			if (it.line === 1 && !g.rangers[it.ranger].hand.some((id) => fakeMatch(id, { words: ['tech'] }))) return 'You have no tech in your hand to discard.'
			if (it.line === 0 ? tech.length < 2 : !tech.length) return `No ${it.line ? '' : 'other '}equipped tech can hold tokens.`
		}
		if (ab.use && i.tokens < ab.use) return `${nameOf(g, it.uid)} has no tokens left.`
		// "use X": the effect asks how many
		const x = ab.effect.steps.some((s) => s.k === 'spendX' || (s.k === 'chooseSome' && s.f.presenceWithinTokens))
		if (ab.effect.steps.some((s) => s.k === 'playAttached')) return playFromLocket(g, it, i)
		i.exhausted = true
		if (ab.use && !x) {
			i.tokens -= ab.use
			usedToken(g, it.uid, it.ranger)
		}
		log(g, `${rangerName(g, it.ranger)} exhausts ${nameOf(g, it.uid)}.`)
		if (i.kind === 'role') fire(g, { e: 'exhaustRole', ranger: it.ranger })
	}
	addJob(g, { title: nameOf(g, it.uid), eff: ab.effect, src: it.uid, ranger: it.ranger })
	return null
}

/** "After you use a token from the attached gear, soothe 1 fatigue." */
function usedToken(g: Game, uid: number, r: number) {
	for (const a of attachments(g, uid)) if (/After you use a token from the attached gear, soothe 1 fatigue/i.test(flat(a.id))) soothe(g, r, 1)
}

function rest(g: Game, r: number): string | null {
	if (g.phase !== 'turns') return 'You can only rest during Ranger turns.'
	if (g.queue.length || g.jobs.length) return 'Finish the current step first.'
	const R = g.rangers[r]
	if (R.rested) return `${R.name} has already rested.`
	R.rested = true
	if (g.bonus?.ranger === r || g.bonus?.bold != null) delete g.bonus
	log(g, `${R.name} rests.`)
	fire(g, { e: 'rest', ranger: r })
	for (const i of [...zoneCards(g, 'player', r), ...zoneCards(g, 'reach', r), ...zoneCards(g, 'along'), ...attachments(g, R.roleUid)]) {
		if (i.exhausted) continue
		const kw = P(g, i.uid).keywords.find((k) => k.startsWith('Fatiguing')) ?? /^Fatiguing( \d+)?/.exec((card(i.id).text || '').replace(/<[^>]+>/g, ''))?.[0]
		if (!kw) continue
		const n = Number(kw.split(' ')[1] ?? presence(g, i.uid, r))
		sufferFatigue(g, r, n, `${nameOf(g, i.uid)} (fatiguing)`)
	}
	g.lastTurn = r
	delete g.dim
	if (g.endAfterTurn && !g.ended) endDay(g, g.endAfterTurn)
	if (!g.ended && g.rangers.every((x) => x.rested)) startTravelPhase(g)
	return null
}

// ---------------------------------------------------------------- travel

export function canTravel(g: Game): string | null {
	const loc = g.inst[g.location]
	const spirits = g.dream ? inPlay(g).filter((i) => isEstian(i.id)).length : 3
	if (spirits < 3) return `You cannot travel until 3 Estian spirits are in play (${spirits} so far).`
	if (loc.tokens > 0 && /there (?:is|are) (?:1|one) or more debris on this location, you cannot travel/i.test(textOf(g, g.location))) return `There is still debris on ${nameOf(g, g.location)} (${loc.tokens}): you cannot travel.`
	const t = threshold(g, g.location, 'prog')
	if (t === null) return `${nameOf(g, g.location)} has no progress threshold; a card or the campaign guide tells you when you can leave.`
	// The Fractured Wall, The Concordant Ziggurats, The Undergrove: every Ranger's token has to be there
	const off = t === 'ranger' && !g.bus ? g.rangers.filter((R) => R.token !== g.location) : []
	if (off.length) return `${nameOf(g, g.location)}: every Ranger’s token has to be here before you can travel (its own test puts it there). Still missing: ${off.map((R) => R.name).join(', ')}.`
	if (typeof t === 'number' && loc.progress < t && !g.bus) return `${nameOf(g, g.location)} needs ${t} progress to travel (has ${loc.progress}).`
	const ob = onTable(g).find((i) => !i.exhausted && has(g, i.uid, 'Obstacle'))
	if (ob) return `${nameOf(g, ob.uid)} (obstacle) prevents travel.`
	return null
}
const HEART = '01308'
const MARSH = '01408'
const BUS = '02220'
export interface Way {
	to: string
	path: string
	/** Why this path can't be taken now. */
	why?: string
	/** The card that offers it, when it isn't a path on the map. */
	via?: string
}
/** Something in play lets the Rangers use river paths. */
const hasBoat = (g: Game) => inPlay(g).some((i) => /travel on river paths/i.test(card(i.id).text || ''))
/** Everywhere the Rangers could travel from here: the map's paths, and what cards add. */
export function travelWays(g: Game): Way[] {
	const here = g.inst[g.location].id
	const boat = hasBoat(g)
	const blocked = (from: string, l: { to: string; path: string }) => {
		if (l.path === 'river' && !boat) return 'You cannot travel along river paths until a card lets you.'
		const k = lockOn(from, l.to)
		return k && !g.open?.includes(k) ? `Locked: clear the ${PASSAGES[k].name} here first (it takes the ${PASSAGES[k].gear}).` : undefined
	}
	// (the other boxes' places, only in a campaign that uses them)
	const inUse = (id: string) => onMap(id, g.packs)
	const out: Way[] = (card(here).links ?? []).filter((l) => inUse(l.to)).map((l) => ({ to: l.to, path: l.path, why: blocked(here, l) }))
	const all = (re: RegExp) => inPlay(g).find((i) => re.test(textOf(g, i.uid)) && g.rangers.every((R) => R.token === i.uid))
	// Elevated Passage (guide entry 155): one stratum up, or out onto the Valley map
	const up = g.packs?.includes('LoA') ? all(/When you travel, if each Ranger has their \[ranger\] on this ruin/i) : undefined
	const s = stratumOf(here)
	if (up && s) {
		const to = s > 1 ? STRATA[s - 2] : Object.values(CARDS).filter((c) => c.type === 'Location' && c.pack === 'Core' && c.name !== 'Headwaters Station').map((c) => placeFor(c.id, g.packs))
		for (const id of to) if (!out.some((w) => w.to === id && !w.why)) out.push({ to: id, path: 'cave_system', via: nameOf(g, up.uid) })
	}
	// Kinetic Transfer Pods: up to two paths away, on the second path's terrain
	const pods = all(/there is more power than \[ranger\], you may travel to a location up to two paths away/i)
	if (pods && pods.tokens > nRangers(g))
		for (const l of card(here).links ?? []) {
			if (blocked(here, l) || !inUse(l.to)) continue
			for (const m of card(l.to).links ?? []) if (m.to !== here && inUse(m.to) && !blocked(l.to, m) && !out.some((w) => w.to === m.to && !w.why)) out.push({ to: m.to, path: m.path, via: nameOf(g, pods.uid) })
		}
	const add = (to: string, path: string, via: string) => {
		if (to !== here && inUse(to) && !out.some((w) => w.to === to && w.path === path && !w.why)) out.push({ to, path, via })
	}
	// Spiderline Stanchion, The Plummet (every Ranger's token on it), Hidden Trail (attached to the location): up to two paths away, on the second path's terrain
	const far = all(/When you travel, if all \[ranger\] are on this \w+, you may travel to a location up to (?:2|two) paths away/i) ?? attachments(g, g.location).find((a) => !a.faceDown && /When you travel, if this trail is attached to the location, travel to a location up to two paths away/i.test(flat(a.id)))
	if (far || g.bus === 2)
		for (const l of card(here).links ?? []) {
			if (blocked(here, l) || !inUse(l.to)) continue
			for (const m of card(l.to).links ?? []) if (!blocked(l.to, m)) add(m.to, m.path, far ? nameOf(g, far.uid) : card(BUS).name)
		}
	// Marsh of Rebirth: "When you travel, travel to any location connected to a swamp path."
	if (/When you travel, travel to any location connected to a swamp path/i.test(textOf(g, g.location)))
		for (const c of Object.values(CARDS)) if (c.type === 'Location' && c.links?.some((l) => l.path === 'swamp')) add(c.id, 'swamp', nameOf(g, g.location))
	// Silverfin Docks: "if all [ranger] are on this location, you may travel by River to …" (no vehicle needed)
	if (here === DOCKS && g.rangers.every((R) => R.token === g.location))
		for (const to of BOATS_TO) {
			const w = out.find((x) => x.to === to && x.path === 'river')
			if (w) delete w.why
			else add(to, 'river', nameOf(g, g.location))
		}
	// Heart of the Swamp, set aside
	if (g.marsh) add(MARSH, 'swamp', card(HEART).name)
	return out
}
function startTravelPhase(g: Game) {
	g.phase = 'travel'
	g.acting = null
	delete g.bus
	// Remi's Treehouse: "When the travel phase begins, if all [ranger] are on this feature, you may spend a comfortable night" (whether you could travel or not)
	if (g.rangers.every((_, k) => inTree(g, k))) {
		const src = g.rangers[0].token
		const name = card(TREEHOUSE).name
		const night: Step[] = [{ k: 'guide', entry: '245.1' }, { k: 'endDay', reason: `You spend the night in ${name}.`, camp: { id: g.inst[g.location].id, terrain: g.terrain } }]
		addJob(g, { title: name, eff: { text: '', pre: [], steps: [{ k: 'options', opts: [{ label: `Spend a comfortable night in ${name}: the day ends`, steps: night }, { label: 'Not now', steps: [{ k: 'travelOn' }] }], each: false }], auto: true }, src, ranger: g.lead })
		return
	}
	travelPhase(g)
}
function travelPhase(g: Game) {
	// Call the Scuttlebus: "Before you decide to travel, if there is 2[per_ranger] or more [progress] on the location, you may travel regardless of the location's [progress] threshold."
	const at = g.inst[g.location].progress
	const bus: 0 | 1 | 2 = at >= 5 * nRangers(g) ? 2 : at >= 2 * nRangers(g) ? 1 : 0
	const why = canTravel(g)
	const could = !!bus && !canTravel({ ...g, bus })
	const from = could && (why || bus === 2) ? g.rangers.flatMap((_, k) => momentSources(g, k).filter((x) => x.id === BUS).map((x) => ({ ...x, k }))) : []
	if (from.length) {
		const what = bus === 2 ? 'travel up to two paths away' : 'travel right now, whatever the progress'
		const opts: { label: string; steps: Step[] }[] = from.map((x) => ({ label: `${rangerName(g, x.k)} plays ${card(BUS).name}${viaText(g, x.via)}: ${what} (${x.cost} ${x.a})`, steps: [{ k: 'payMoment', id: BUS, ranger: x.k, via: x.via }, { k: 'decideTravel', bus }] }))
		addJob(g, { title: 'All Rangers have rested', eff: { text: '', pre: [], steps: [{ k: 'options', opts: [...opts, { label: 'Not now', steps: [{ k: 'decideTravel', bus: 0 }] }], each: false }], auto: true }, src: null, ranger: g.lead })
		return
	}
	decideTravel(g)
}
function decideTravel(g: Game) {
	if (canTravel(g)) {
		log(g, `All Rangers have rested. ${canTravel(g)}`)
		refresh(g)
		return
	}
	const council = g.dream && mission(g, '03368B')
	if (council) {
		addJob(g, { title: nameOf(g, council.uid), eff: { text: '', pre: [], steps: [{ k: 'guide', entry: '1.120', pack: 'LoA', why: `${nameOf(g, council.uid)}: you travel with the three Estian spirits (the game brings you back and completes the mission)` }, { k: 'mission', act: 'wake' }], auto: true }, src: council.uid, ranger: g.lead })
		return
	}
	g.queue.push({ kind: 'travel' })
	log(g, 'All Rangers have rested. Travel phase.')
}
/** Path cards out of their sets for the rest of the campaign: the mulcher once beaten (1.41), Aell and Kasende once lost (1.22, 1.28), and the predators of finished Lures (1.43, 1.44). */
function goneForGood(g: Game): string[] {
	const wrote = written(g).map((e) => e.toLowerCase())
	const lost = [['01368', 'aell lost'], ['01371', 'kasende lost']].flatMap(([id, t]) => (wrote.some((e) => e.includes(t)) ? [id] : []))
	const dealt = SUBJECTS['01428'].filter((id) => (['A', 'B'] as const).some((s) => wrote.some((e) => e.startsWith(`completed: ${missionTitle('01428', s, id)}`.toLowerCase()))))
	// Intervention: the Caustic Mulcher (1.41)
	const beaten = wrote.some((e) => e.startsWith(`completed: ${missionTitle('01418', 'B')}`.toLowerCase())) ? ['01265'] : []
	// Stop the Rampage: Deadfall (1.219, 1.220)
	const calmed = wrote.some((e) => (['A', 'B'] as const).some((s) => e.startsWith(`completed: ${missionTitle('04035', s)}`.toLowerCase()))) ? [DEADFALL] : []
	return [...lost, ...dealt, ...beaten, ...calmed, ...effigies(g)]
}
const straight = (t: string) => t.toLowerCase().replace(/’/g, "'")
/** Beings recorded as effigies on the campaign tracker ("Effigy: Umbra"), by the game or by hand. */
export const effigies = (g: Game): string[] => {
	const wrote = written(g).map(straight)
	return EFFIGIES.map((x) => x.id).filter((id) => wrote.some((e) => e.startsWith(`effigy: ${straight(card(id).name)}`)))
}
/** Entry 235.1: the subjects of completed missions, not effigies yet. */
function canBeEffigy(g: Game): string[] {
	const wrote = written(g).map(straight)
	const done = (x: (typeof EFFIGIES)[number]) => (['A', 'B'] as const).some((s) => wrote.some((e) => e.startsWith(straight(`Completed: ${missionTitle(x.mission, s, x.subject ? x.id : undefined)}`))))
	const had = effigies(g)
	return EFFIGIES.filter((x) => done(x) && !had.includes(x.id)).map((x) => x.id)
}
/** The effigies attached to the location. */
const standing = (g: Game) => attachments(g, g.location).filter((i) => i.kind === 'effigy')
/** At Terra Lodge, each recorded effigy that isn't there yet is attached to it. */
function raiseEffigies(g: Game) {
	if (g.inst[g.location]?.id !== LODGE) return
	for (const id of effigies(g)) {
		if (standing(g).some((i) => i.id === id)) continue
		g.inst[addInst(g, id, 'attached', null, 'effigy')].attachedTo = g.location
		log(g, `${card(id).name} is attached to ${card(LODGE).name} as an effigy.`)
	}
}
/** Every copy of a set in every pack in play (expansions add cards to The Valley, General, Lone Tree Station…). */
export function setAll(g: Game, name: string): string[] {
	const packs = g.packs ?? ['Core']
	// "Permanently remove the Crimson Guardian" (entry 1.128)
	const calm = g.events?.some((e) => /saved the heart/i.test(e))
	const lost = goneForGood(g)
	const all = (n: string) => packs.flatMap((p) => setCards(p, n)).filter((id) => (!calm || id !== GUARDIAN) && !lost.includes(id))
	const found = all(name)
	let out = found.length ? found : all(name.replace(/^The /, '')).length ? all(name.replace(/^The /, '')) : all(`The ${name}`)
	// "Permanently move Olyv to the Valley set" (entry 209.4)
	if (packs.includes('SiB') && written(g).some((e) => /^olyv earned her cloak/i.test(e))) out = [...out.filter((id) => id !== OLYV), ...(/^(The )?Valley$/.test(name) ? [OLYV] : [])]
	// "Permanently move Tala to the Tumbledown set" (entry 84.11)
	if (!written(g).some((e) => /^found tala a home/i.test(e))) return out
	return [...out.filter((id) => id !== '01322'), ...(name === 'Tumbledown' ? ['01322'] : [])]
}
const PDA_SETS: Record<string, string> = { 'Old Growth': 'Old-Growth', Othrwoods: 'The Othrwoods', Otherwoods: 'The Othrwoods' }
const NUM_WORD: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }
/** "2 Cloudhive Swarms and 1 Cloudhive", "an Icy Path", "two Strong Currents" → [name, count]. */
function itemList(t: string): [string, number][] {
	return t
		.split(/,\s*(?:and\s+)?|\s+and\s+/)
		.map((x) => x.trim().replace(/^the\s+/i, ''))
		.filter(Boolean)
		.map((x) => {
			const m = x.match(/^(\d+|a|an|one|two|three|four|five|six)\s+(.+)$/i)
			return m ? ([m[2], /^\d+$/.test(m[1]) ? Number(m[1]) : NUM_WORD[m[1].toLowerCase()]] as [string, number]) : ([x, 1] as [string, number])
		})
}
/** Path cards by name (plural or not) from a set, or from every path card of the packs in use. */
function pathCardsNamed(g: Game, set: string | null, name: string, n: number): string[] {
	const k = name.toLowerCase().replace(/^the /, '').replace(/s$/, '')
	const pool = set ? setAll(g, PDA_SETS[set] ?? set) : (g.packs ?? ['Core']).flatMap((p) => Object.values(CARDS).filter((c) => c.pack === p && c.back === 'path').flatMap((c) => Array<string>(c.qty ?? 1).fill(c.id)))
	return pool.filter((id) => card(id).name.toLowerCase().replace(/^the /, '').replace(/s$/, '') === k).slice(0, n)
}
/**
 * "Path Deck Assembly:" on the weather and missions (rulebook, Build the Path Deck: other path cards).
 * Returns what to change; anything not understood is left for the players to do by hand.
 */
function otherAssembly(g: Game, loc: CardDef, terrain: string) {
	const out = { terrain: null as string | null, cards: [] as string[], valley: [] as string[], sure: [] as string[], manual: [] as string[] }
	for (const u of [...g.weather, ...g.missions]) {
		const i = g.inst[u]
		if (!i) continue
		const c = card(i.id)
		if (i.id === '03363' && i.side === 'A') {
			if (!stratumOf(loc.id)) out.sure.push(SINKHOLE)
			continue
		}
		if (i.id === '03364') {
			if (stratumOf(loc.id)) out.cards.push(...pathCardsNamed(g, 'General', 'Shifting Rubble', 4))
			continue
		}
		if (i.id === '01426') {
			// Invasion; Into the Nest's entry at the Alluvial Ruins says what to add instead
			if (loc.id === '01410' && mission(g, '01422B')) continue
			const n = invasion(i.side, daysSince(g, i), loc.traits ?? '')
			out.cards.push(...pathCardsNamed(g, 'General', 'Reclaimer Seeker', n.seekers), ...pathCardsNamed(g, 'General', 'Reclaimer Polyp', n.polyps))
			if (n.seekers) log(g, `${nameOf(g, u)}: ${n.seekers} Reclaimer Seeker${n.seekers > 1 ? 's' : ''}${n.polyps ? ' and a Reclaimer Polyp' : ''} join${n.seekers + n.polyps > 1 ? '' : 's'} the path deck.`)
			continue
		}
		const text = ((i.side === 'B' && c.B ? c.B.text : c.text) ?? '').replace(/<[^>]+>/g, '')
		const pda = text.match(/Path Deck Assembly:?\s*([^\n]+)/i)?.[1]?.trim()
		if (!pda) continue
		let t = pda
		let m: RegExpMatchArray | null
		let ok = true
		if ((m = t.match(/^If you are (not )?arriving at (?!a non-pivotal)([\w' ]+?), (.+)$/i))) {
			ok = (loc.name.toLowerCase() === m[2].toLowerCase()) !== !!m[1]
			t = m[3]
		} else if ((m = t.match(/^(?:If you are arriving at a non-pivotal location|At any non-pivotal location), (.+)$/i))) {
			ok = !loc.pivotal
			t = m[1]
		} else if ((m = t.match(/^If your current terrain is (\w+), (.+)$/i))) {
			ok = terrain === m[1].toLowerCase()
			t = m[2]
		} else if (/^(If|Based on)\b/i.test(t)) {
			out.manual.push(`${c.name}: ${pda}`)
			continue
		}
		if (!ok) continue
		t = t.replace(/\.$/, '')
		if ((m = t.match(/^use the (\w[\w-]*) terrain set$/i))) out.terrain = m[1].toLowerCase().replace(/-/g, '_')
		else if ((m = t.match(/^search the ([\w' -]+?) set for (.+?) and shuffle them into the Valley set before adding those cards to the path deck$/i)))
			for (const [nm, n] of itemList(m[2])) out.valley.push(...pathCardsNamed(g, m[1], nm, n))
		else if ((m = t.match(/^search the ([\w' -]+?) set for (.+?),? and shuffle (?:it|them) into the path deck$/i)))
			for (const [nm, n] of itemList(m[2])) out.cards.push(...pathCardsNamed(g, m[1], nm, n))
		else if ((m = t.match(/^(?:add|shuffle) (.+?) (?:to|into) the path deck$/i))) for (const [nm, n] of itemList(m[1])) out.cards.push(...pathCardsNamed(g, null, nm, n))
		else out.manual.push(`${c.name}: ${pda}`)
	}
	return out
}
/** The list less one copy of each of these. */
function without(list: string[], out: string[] = []): string[] {
	const l = list.slice()
	for (const id of out) if (l.includes(id)) l.splice(l.indexOf(id), 1)
	return l
}
export function buildPathDeck(g: Game, locId: string, terrain: string) {
	const loc = card(locId)
	const pda = loc.pda ?? ''
	let m: RegExpMatchArray | null
	const other = otherAssembly(g, loc, terrain)
	const t2 = (m = pda.match(/Use the (\w[\w-]*) terrain/i)) ? m[1].toLowerCase().replace(/-/g, '_') : (other.terrain ?? terrain)
	const terrainSet = TERRAINS[t2]
	const cards: string[] = terrainSet ? setAll(g, terrainSet) : []
	const notes: string[] = []
	const under = stratumOf(locId) > 0
	g.decks = {}
	if (loc.pivotal) {
		const own = without(setAll(g, PDA_SETS[loc.name] ?? loc.name), g.waiting)
		// "Do not add the Spire set to the path deck. Shuffle it separately … This is the Spire deck."
		if ((m = pda.match(/Do not add the ([\w' -]+?) set to the path deck\. Shuffle it separately.*?This is the ([\w' -]+?) deck/i))) {
			g.decks[m[2]] = shuffle(own, g.rng)
			notes.push(`${m[2]} deck`)
		} else cards.push(...own)
	} else if (!/Do not add cards from the Valley set/i.test(pda)) {
		// under the Valley the Arcology set takes the Valley set's place
		const valley = shuffle([...without(under ? setAll(g, 'Arcology') : setAll(g, 'The Valley'), [...(g.waiting ?? []), ...other.sure]), ...other.valley], g.rng)
		const must = pda.match(/1 of the 3 cards added from the Valley set must be ([\w' -]+?)\./i)?.[1]
		const forced = must ? valley.find((id) => card(id).name.toLowerCase() === must.toLowerCase()) : undefined
		const pick = forced ? [forced, ...valley.filter((id) => id !== forced).slice(0, 2)] : valley.slice(0, 3)
		cards.push(...pick)
	}
	// "Search the General set for a Backalley Shortcut and shuffle it into the path deck."
	for (const mm of pda.matchAll(/Search the ([\w' -]+?) set for an? ([\w' -]+?)(?: and (\d+) ([\w' -]+?))?,? and (?:shuffle it into|add them to) the path deck/gi)) {
		const set = setAll(g, mm[1])
		const want: [string, number][] = [[mm[2], 1], ...(mm[3] ? ([[mm[4], Number(mm[3])]] as [string, number][]) : [])]
		for (const [nm, n] of want) {
			const k = nm.toLowerCase().replace(/s$/, '')
			const found = set.filter((id) => card(id).name.toLowerCase().replace(/s$/, '') === k).slice(0, n)
			cards.push(...found)
		}
	}
	// "Add 3 random cards from the Woods set to the path deck."
	for (const mm of pda.matchAll(/Add (\d+) random cards from the ([\w' -]+?) set to the path deck/gi)) cards.push(...shuffle(without(setAll(g, mm[2]), g.waiting), g.rng).slice(0, Number(mm[1])))
	// "Randomly choose and shuffle only 2 cards from the Artery set into the path deck." / "Randomly shuffle 3 cards from the Woods set into the path deck."
	for (const mm of pda.matchAll(/Randomly (?:choose and )?shuffle (?:only )?(\d+) cards? from the ([\w' -]+?) set into the path deck/gi)) cards.push(...shuffle(without(setAll(g, mm[2]), g.waiting), g.rng).slice(0, Number(mm[1])))
	// "Do not add X and Y to the path deck. Shuffle them together with 6 random cards from the Ravine set and 6 … This is the Otherworld deck."
	if ((m = pda.match(/Do not add (.+?) to the path deck\. Shuffle them together with (.+?), then set them next to the path deck\. This is the ([\w' -]+?) deck/i))) {
		const names = m[1].split(/,\s*| and /).map((x) => x.trim().toLowerCase())
		const side: string[] = []
		for (const nm of names) {
			const k = cards.findIndex((id) => card(id).name.toLowerCase() === nm)
			if (k >= 0) side.push(...cards.splice(k, 1))
		}
		for (const mm of m[2].matchAll(/(\d+) random cards from the ([\w' -]+?) set(?: \(other than ([^)]+)\))?/gi)) {
			const not = (mm[3] ?? '').toLowerCase()
			side.push(...shuffle(setAll(g, mm[2]).filter((id) => !not.includes(card(id).name.toLowerCase())), g.rng).slice(0, Number(mm[1])))
		}
		g.decks[m[3]] = shuffle(side, g.rng)
		notes.push(`${m[3]} deck`)
	}
	// "Shuffle the Grassland, Lakeshore, and Old-Growth sets together and set them next to the path deck. This is the detritus deck."
	if ((m = pda.match(/Shuffle the (.+?) sets together and set them next to the path deck\. This is the ([\w' -]+?) deck/i))) {
		const sets = m[1].split(/,\s*(?:and\s+)?|\s+and\s+/).map((x) => x.trim()).filter(Boolean)
		g.decks[m[2]] = shuffle(sets.flatMap((x) => setAll(g, x)), g.rng)
		notes.push(`${m[2]} deck`)
	}
	cards.push(...other.cards, ...other.sure)
	for (const t of other.manual) g.queue.push({ kind: 'manual', title: 'Path deck assembly', text: t, ranger: g.lead })
	raiseEffigies(g)
	// cards already on the table (persistent), set aside or attached to a mission aren't in their set
	const out = [...Object.values(g.inst).filter((i) => i.kind === 'path').map((i) => i.id), ...heldAside(g)]
	const seen: Record<string, number> = {}
	const free = cards.filter((id) => (seen[id] = (seen[id] ?? 0) + 1) <= (card(id).qty || 1) - out.filter((x) => x === id).length)
	g.pathDeck = shuffle(free, g.rng)
	g.pathDiscard = []
	log(g, `Path deck: ${terrainSet ?? t2} set${loc.pivotal ? ` + ${loc.name} set` : /Do not add cards from the Valley set/i.test(pda) ? '' : ` + 3 ${under ? 'Arcology' : 'Valley'} cards`} (${g.pathDeck.length} cards)${notes.length ? `; ${notes.join(', ')} beside it` : ''}.`)
}
function arrive(g: Game, locId: string, travelled = false) {
	const c = card(locId)
	missionSites(g, locId, travelled)
	// Rulebook, Travel step 5: missions to "arrive at" this location resolve now
	if (travelled)
		for (const i of missionsUp(g)) {
			const a = arrivalEntry(i.side === 'B' ? card(i.id).B?.text : card(i.id).text, locId)
			missionsOnArrive(g, i, c)
			const met = arrivedWith(g, i)
			if (met === false) continue
			if (a) g.queue.push({ kind: 'guide', entry: a.entry, why: `${nameOf(g, i.uid)}: you arrived at ${c.name}${a.when ? (met ? ` ${a.when}` : ` (only if you did so ${a.when})`) : ''}`, pack: card(i.id).pack })
		}
	const pB = parsedOf(locId, 'B')
	const pb = pB.arrival.length || pB.guide ? pB : parsedOf(locId, 'A')
	if (pb.guide) readEntry(g, locId, pb.guide, `Arriving at ${c.name}${heartNote(g, locId)}`)
	let who = g.lead
	let first = true
	for (const a of pb.arrival) {
		if (a.who === 'next') {
			who = (who + 1) % nRangers(g)
			if (who === g.lead && !first) continue
		}
		if (a.who) first = false
		const rangers = a.who === 'each' ? g.rangers.map((_, k) => k) : [a.who ? who : g.lead]
		for (const r of rangers) addJob(g, { title: `Arrival at ${c.name}`, eff: a.effect, src: g.location, ranger: r })
	}
	addJob(g, SYS('moments', g.lead))
	// what an entry read before the starting hands leaves for after arrival setup (1.21)
	if (g.afterArrival?.length) g.jobs.push(afterSetup(g, g.afterArrival))
	delete g.afterArrival
}
/** Moments on the Path / in the Valley: which moments set this location uses. */
export function momentSet(g: Game, locId: string | undefined): string[] {
	const packs = g.packs ?? []
	if (locId && stratumOf(locId) && packs.includes('MoP')) return setCards('MoP', 'Arcology Moments')
	const lp = locId ? card(locId).pack : 'Core'
	const mov = ({ SiB: 'Spire in Bloom Moments', SoS: 'Shadow of the Storm Moments' } as Record<string, string>)[lp]
	if (mov && packs.includes('MoV')) return setCards('MoV', mov)
	if (packs.includes('MoP')) return setCards('MoP', 'Valley Moments')
	return []
}
/** Rulebook, Path Moments: after Arrival Setup, shuffle 1 moment per Ranger into the path deck. */
function addMoments(g: Game, locId: string | undefined) {
	const set = momentSet(g, locId).filter((id) => !g.pathDeck.includes(id) && !g.pathDiscard.includes(id))
	if (!set.length) return
	const pick = shuffle(set, g.rng).slice(0, nRangers(g))
	g.pathDeck = shuffle([...g.pathDeck, ...pick], g.rng)
	log(g, `${pick.length} path moment${pick.length > 1 ? 's are' : ' is'} shuffled into the path deck.`)
}
function travel(g: Game, to: string, camp: boolean, path?: string): string | null {
	if (g.phase !== 'travel') return 'You can only travel in the travel phase.'
	const why = canTravel(g)
	if (why) return why
	const from = card(g.inst[g.location].id)
	const ways = travelWays(g).filter((l) => l.to === to && (!path || l.path === path))
	const link = ways.find((l) => !l.why) ?? ways[0]
	if (!link) return `${card(to).name} isn't connected to ${from.name}.`
	if (link.why) return link.why
	g.queue.shift()
	goTo(g, to, link.path, camp)
	return null
}
/** Clear the table (rulebook, Travel), then arrive at the new location. */
function goTo(g: Game, to: string, path: string, camp: boolean) {
	to = placeFor(to, g.packs)
	// Terra Lodge: "Once per day, when you travel, each Ranger chooses and shuffles 1 card from their discard pile into their deck for each effigy"
	const n = standing(g).length
	if (n && !camp && !g.onceToday?.includes(LODGE)) {
		g.onceToday = [...(g.onceToday ?? []), LODGE]
		addJob(g, { title: card(LODGE).name, eff: { text: '', pre: [], steps: [{ k: 'eachRanger', steps: [{ k: 'recycle', n }] }], auto: true }, src: null, ranger: g.lead })
		addJob(g, { title: card(LODGE).name, eff: { text: '', pre: [], steps: [{ k: 'goOn', to, path }], auto: true }, src: null, ranger: g.lead })
		return
	}
	// Mount Nim, Evergreen Hall, The Hearty Brew, Cryptic Wayfinder, Decrepit Station Platform: the facedown cards that will enter play over there
	const waiting = attachments(g, g.location).filter((a) => a.waiting && (!a.waiting.to || a.waiting.to === to)).map((a) => ({ id: a.id, draws: a.waiting!.draws }))
	g.waiting = waiting.map((w) => w.id)
	missionsOnLeave(g, camp)
	delete g.marsh
	delete g.bonus
	// Mound of the Navigator: "When you travel, add 2[progress] to your destination for each route on this location."
	const routes = /When you travel, add 2 ?\[progress\] to your destination for each route on this location/i.test(textOf(g, g.location)) ? g.inst[g.location].tokens : 0
	// Irix Spirit: "When you travel, discard 2[progress] from this spirit to treat all Circling Irix as if they did not have persistent."
	const irix = (u: number) => !g.inst[u].faceDown && nameOf(g, u) === 'Circling Irix'
	const shaken = Object.values(g.inst).some((i) => irix(i.uid) && has(g, i.uid, 'Persistent')) && spiritPays(g, '03050', 2, 'no Circling Irix follows you')
	const follows = (u: number) => has(g, u, 'Persistent') && !(shaken && irix(u))
	for (const i of Object.values(g.inst)) {
		if (!g.inst[i.uid]) continue
		if (i.kind === 'role' || i.kind === 'weather' || i.kind === 'mission' || i.kind === 'location') continue
		if (i.zone === 'player') continue
		if (i.attachedTo != null) {
			const host = g.inst[i.attachedTo]
			if (host && (host.kind === 'role' || host.zone === 'player' || host.kind === 'mission' || host.kind === 'weather')) continue
			if (host && follows(host.uid)) continue
		}
		if (follows(i.uid) && !i.faceDown && i.attachedTo !== g.location) continue
		removeInst(g, i.uid, i.kind === 'path' ? 'collection' : 'discard')
	}
	const from = g.inst[g.location].id
	for (const m of missionsUp(g)) if (m.attachedTo === g.location) removeInst(g, m.uid, 'discard')
	for (const R of g.rangers) if (R.token === g.location) R.token = null
	delete g.inst[g.location]
	g.from = from
	g.open = []
	g.lit = []
	// crossing between the Valley map and the arcology maps: the other map's weather comes into play
	const sky = g.skies && stratumOf(from) > 0 !== stratumOf(to) > 0 ? g.skies[stratumOf(to) ? 'under' : 'valley'] : null
	if (sky) {
		for (const u of g.weather) delete g.inst[u]
		g.weather = [addInst(g, sky.id, 'surroundings', null, 'weather', sky.side)]
		log(g, `${stratumOf(to) ? 'Under the Valley' : 'Back in the Valley'}, the weather is ${nameOf(g, g.weather[0])}.`)
	}
	g.location = addInst(g, to, 'surroundings', null, 'location')
	g.terrain = path
	log(g, `The Rangers travel along the ${TERRAINS[path] ?? path} path to ${card(to).name}.`)
	addTokens(g, g.location, 'progress', 2 * routes)
	missionsOnRoad(g, path)
	if (camp) {
		endDay(g, `You make camp at ${card(to).name}.`, true)
		return
	}
	localWeather(g)
	fire(g, { e: 'travel', ranger: g.lead })
	buildPathDeck(g, to, path)
	arrive(g, to, true)
	delete g.waiting
	for (const { id, draws } of waiting) addJob(g, { title: `After you travel: ${card(id).name}`, eff: { text: '', pre: [], steps: [{ k: 'putCard', id, draws }], auto: true }, src: null, ranger: g.lead })
	fire(g, { e: 'arrive', ranger: g.lead })
	refresh(g)
}

// ---------------------------------------------------------------- refresh and rounds

function refresh(g: Game) {
	if (g.ended) return
	delete g.bus
	g.phase = 'refresh'
	log(g, `— Refresh (end of round ${g.round}) —`)
	for (let r = 0; r < nRangers(g) && !g.ended; r++) {
		const R = g.rangers[r]
		if (R.injuries) sufferFatigue(g, r, R.injuries, 'injuries')
		if (g.ended) break
		if (!drawRanger(g, r, 1)) break
		for (const a of ASPECTS) R.energy[a] = R.aspects[a]
	}
	if (g.ended) return
	for (const R of g.rangers) {
		if (R.spiritspeak) log(g, `${R.name} stops spiritspeaking.`)
		R.spiritspeak = false
		R.spiritOnce = false
	}
	for (const u of [...g.weather, g.location, ...g.missions, ...inPlay(g).filter((i) => i.zone !== 'surroundings').map((i) => i.uid)]) {
		if (!g.inst[u]) continue
		const rf = P(g, u).refresh
		if (rf) addJob(g, { title: `${nameOf(g, u)} (refresh)`, eff: rf, src: u, ranger: g.lead })
	}
	// Rulebook, Phase 4: resolve Refresh effects, then ready all cards in play.
	addJob(g, SYS('readyAll', g.lead))
	addJob(g, SYS('newRound', g.lead))
}
function readyAll(g: Game) {
	log(g, 'Every card in play readies.')
	const hold = g.hold
	delete g.hold
	for (const i of Object.values(g.inst)) {
		if (i.uid === hold) continue
		if (i.attachedTo != null && /attached to this \w+ do not ready/i.test(card(g.inst[i.attachedTo]?.id ?? i.id).text || '')) continue
		if (i.exhausted && !i.faceDown && /(?:This gear|It) does not ready during the refresh phase/i.test(flat(i.id))) continue
		if (i.exhausted) {
			// "Use 1 hum: When the attached being would ready, it remains exhausted." (Hush Little Critter, Slow Time)
			const hold = attachments(g, i.uid).find((a) => /Use 1 \w+: When the attached (?:card|being|predator) would ready, it remains exhausted/i.test(flat(a.id)) && a.tokens > 0)
			if (hold) {
				hold.tokens--
				log(g, `${nameOf(g, hold.uid)} keeps ${nameOf(g, i.uid)} exhausted.`)
				if (/If its presence is 2 or more, the Ranger who played this attachment suffers 1 fatigue/i.test(flat(hold.id)) && presence(g, i.uid) >= 2 && hold.deckOf != null) sufferFatigue(g, hold.deckOf, 1, nameOf(g, hold.uid))
				continue
			}
			const drop = attachments(g, i.uid).find((a) => /When the attached being readies, discard this attachment/i.test(flat(a.id)))
			if (drop) removeInst(g, drop.uid, 'discard')
		}
		i.exhausted = false
	}
}
function newRound(g: Game) {
	if (g.ended) return
	g.round++
	g.phase = 'path'
	delete g.bonus
	g.lastTurn = null
	for (const R of g.rangers) R.rested = false
	log(g, `— Round ${g.round}: path cards —`)
	const extra = g.extraPath ?? 0
	g.extraPath = 0
	const draws = g.noDraw ? [] : [...g.rangers.map((_, k) => (g.lead + k) % nRangers(g)), ...Array<number>(extra).fill(g.lead)]
	delete g.noDraw
	for (let k = 0; k < draws.length && !g.ended; k++) {
		const q0 = g.queue.length
		const j0 = g.jobs.length
		drawPathCard(g, draws[k])
		// Rulebook, Phase 1: fully resolve each card (guide entry, "enters play", a path moment) before drawing the next.
		if (g.moment != null || g.queue.length > q0 || g.jobs.length > j0) {
			for (const d of draws.slice(k + 1)) addJob(g, SYS('drawPath', d))
			break
		}
	}
	if (g.ended) return
	g.phase = 'turns'
	// what a guide entry leaves for after the new round's path cards (1.05)
	if (g.afterDraw?.length) addJob(g, { title: 'Campaign guide', eff: { text: '', pre: [], steps: g.afterDraw.map((d) => ({ k: 'guideDo' as const, d })), auto: true }, src: null, ranger: g.lead })
	delete g.afterDraw
}

function settle(g: Game) {
	for (let k = 0; k < 50; k++) {
		checkClears(g)
		runJobs(g)
		if (g.ended) {
			g.queue = [{ kind: 'dayOver', reason: g.ended.reason }]
			return
		}
		if (g.queue.length || g.jobs.length) return
		if (g.phase === 'setup') {
			g.round = 0
			newRound(g)
			continue
		}
		return
	}
}

// ---------------------------------------------------------------- new day

export interface DaySetup {
	seed: number
	day: number
	rangers: { name: string; role: string; aspect: string; deck: string[] }[]
	location: string
	terrain: string
	weather: string
	weatherSide?: 'A' | 'B'
	missions: { id: string; side?: 'A' | 'B'; subject?: string; /** the day it was received */ day?: number; boxes?: number; checked?: string[]; place?: string }[]
	rewards?: string[]
	lead?: number
	/** Expansions in play (pack codes): their path cards join the Valley, General and terrain sets. */
	packs?: string[]
	/** Campaign guide entries above today on the tracker (read in step 6 of setup). */
	entries?: string[]
	/** Legacy of the Ancestors: the weather on the arcology maps today. */
	under?: { id: string; side?: 'A' | 'B' }
	/** Notable events on the campaign tracker. */
	events?: string[]
	/** Entries written above the next day. */
	tomorrow?: string[]
	/** 'LoA': the Legacy of the Ancestors campaign (its guide's version of an entry comes first). */
	story?: string
}
export function newDay(s0: DaySetup): Game {
	// a campaign standing at the other box's Spire
	const s = { ...s0, location: placeFor(s0.location, s0.packs) }
	const g: Game = {
		v: 1,
		rng: { seed: s.seed },
		day: s.day,
		rangers: [],
		inst: {},
		next: 1,
		pathDeck: [],
		pathDiscard: [],
		challenge: [],
		challengeDiscard: [],
		round: 0,
		phase: 'setup',
		lead: s.lead ?? 0,
		lastTurn: null,
		acting: null,
		location: 0,
		terrain: s.terrain,
		weather: [],
		missions: [],
		queue: [],
		log: [],
		rewards: s.rewards ?? [],
		lingering: [],
		jobs: [],
		lastTest: null,
		packs: ['Core', ...(s.packs ?? []).filter((p) => p !== 'Core')],
	}
	if (s.story) g.story = s.story
	if (s.tomorrow?.length) g.tomorrow = s.tomorrow.slice()
	if (s.events?.length) g.events = s.events.slice()
	if (s.under) g.skies = { valley: { id: s.weather, side: s.weatherSide ?? 'A' }, under: { id: s.under.id, side: s.under.side ?? 'A' } }
	const sky = g.skies?.[stratumOf(s.location) ? 'under' : 'valley'] ?? { id: s.weather, side: s.weatherSide ?? ('A' as const) }
	s.rangers.forEach((rs, r) => {
		const aspects = card(rs.aspect).aspects!
		const R: Ranger = {
			name: rs.name,
			role: rs.role,
			roleUid: 0,
			aspectCard: rs.aspect,
			aspects: { ...aspects },
			deck: shuffle(rs.deck, g.rng),
			hand: [],
			discard: [],
			fatigue: [],
			energy: { ...aspects },
			injuries: 0,
			rested: false,
			token: null,
			deckList: rs.deck.slice(),
		}
		g.rangers.push(R)
		R.roleUid = addInst(g, rs.role, 'player', r, 'role')
		R.hand = R.deck.splice(0, 6)
		for (const id of R.hand.slice())
			if (/When you draw this card, attach it to your role/i.test(card(id).text || '')) {
				R.hand.splice(R.hand.indexOf(id), 1)
				const uid = addInst(g, id, 'attached', r, 'ranger')
				g.inst[uid].attachedTo = R.roleUid
				g.inst[uid].deckOf = r
				if (R.deck.length) R.hand.push(R.deck.shift()!)
			}
	})
	g.challenge = shuffle(CHALLENGE.map((_, k) => k), g.rng)
	g.location = addInst(g, s.location, 'surroundings', null, 'location')
	g.weather = [addInst(g, sky.id, 'surroundings', null, 'weather', sky.side)]
	for (const m of s.missions) {
		const u = addInst(g, m.id, 'surroundings', null, 'mission', m.side ?? 'A')
		Object.assign(g.inst[u], { since: m.day ?? s.day, boxes: m.boxes ?? 0, ...(m.subject ? { subject: m.subject } : {}), ...(m.checked ? { checked: m.checked } : {}), ...(m.place ? { place: m.place } : {}) })
		g.missions.push(u)
	}
	log(g, `Day ${s.day} begins at ${card(s.location).name}. Weather: ${nameOf(g, g.weather[0])}.`)
	// Entry 1.129: the Heart is still, and the Cage comes down
	const flee = !!s.entries?.includes('1.129') && !s.missions.some((m) => m.id === '03372')
	// Rulebook, Setup step 6: read the entries listed above the current day
	for (const e of s.entries ?? []) g.queue.push({ kind: 'guide', entry: e, ...(guideOf(e) && s.packs?.includes(guideOf(e)!) ? { pack: guideOf(e) } : {}), why: e === '1' && s.day === 1 ? 'The start of the campaign' : `Listed above day ${s.day} on the campaign tracker${flee && e === '1.129' ? ' (the game adds the mission and leaves the Heart out)' : ''}` })
	if (flee) gainMission(g, '03372')
	localWeather(g)
	buildPathDeck(g, s.location, s.terrain)
	g.rangers.forEach((_, r) => g.queue.push({ kind: 'mulligan', ranger: r }))
	return g
}
function afterMulligans(g: Game) {
	arrive(g, g.inst[g.location].id)
	for (const u of g.missions) if (g.inst[u].side === 'B' && card(g.inst[u].id).B?.type === 'Gear') equipMission(g, u)
	for (const u of g.weather) for (const a of P(g, u).arrival) addJob(g, { title: `${nameOf(g, u)}: setup`, eff: a.effect, src: u, ranger: g.lead })
	for (const u of [...g.weather, ...g.missions]) {
		const sd = P(g, u).startOfDay
		if (sd) addJob(g, { title: `${nameOf(g, u)}: start of day`, eff: sd, src: u, ranger: g.lead })
	}
	const brewing = missionsUp(g).find((i) => i.id === BREWING)
	if (brewing && daysSince(g, brewing) >= 10) missionEntry(g, '246.2', `${nameOf(g, brewing.uid)}: start of the day (${shortDays(g, brewing)})`, false, 'SoS')
	legacyMorning(g)
	// Rescue: "Start of the Day: [guide] 1.47": the person enters play with the mission attached
	const m = mission(g, '01429B')
	if (m) addJob(g, { title: nameOf(g, m.uid), eff: { text: '', pre: [], steps: [{ k: 'guide', entry: '1.47', pack: 'Core', why: `${nameOf(g, m.uid)}: start of the day (${shortDays(g, m)}; the game puts them into play)` }, { k: 'mission', act: 'bringAttach' }], auto: true }, src: m.uid, ranger: g.lead })
}

// ---------------------------------------------------------------- manual fixes

function manual(g: Game, m: ManualOp): string | null {
	switch (m.op) {
		case 'tokens': {
			const i = g.inst[m.uid]
			if (!i) return 'Gone.'
			i[m.what] = Math.max(0, i[m.what] + m.delta)
			log(g, `(by hand) ${nameOf(g, m.uid)}: ${m.what} ${m.delta > 0 ? '+' : ''}${m.delta}.`)
			return null
		}
		case 'exhaust':
			g.inst[m.uid].exhausted = !g.inst[m.uid].exhausted
			log(g, `(by hand) ${nameOf(g, m.uid)} ${g.inst[m.uid].exhausted ? 'exhausted' : 'readied'}.`)
			return null
		case 'ready':
			g.inst[m.uid].exhausted = false
			return null
		case 'move':
			moveCard(g, m.uid, m.zone, m.owner ?? g.acting ?? g.lead, false, true)
			return null
		case 'discard':
			discardCard(g, m.uid)
			return null
		case 'flip':
			flip(g, m.uid)
			return null
		case 'attach': {
			const i = g.inst[m.uid]
			i.attachedTo = m.to
			i.zone = 'attached'
			i.faceDown = !!m.faceDown
			log(g, `${nameOf(g, m.uid)} is attached to ${nameOf(g, m.to)}.`)
			return null
		}
		case 'toHand': {
			const i = g.inst[m.uid]
			if (i.kind !== 'ranger') return 'Only Ranger cards go back to a hand.'
			log(g, `${nameOf(g, m.uid)} returns to hand.`)
			removeInst(g, m.uid, 'hand')
			return null
		}
		case 'shuffleIn': {
			const i = g.inst[m.uid]
			if (i.kind !== 'path') return 'Only path cards go into the path deck.'
			log(g, `${nameOf(g, m.uid)} is shuffled into the path deck.`)
			removeInst(g, m.uid, 'shuffle')
			return null
		}
		case 'rangerToken':
			g.rangers[m.ranger].token = m.to
			log(g, `${rangerName(g, m.ranger)}'s Ranger token moves to ${m.to == null ? 'their role' : nameOf(g, m.to)}.`)
			return null
		case 'fatigue':
			sufferFatigue(g, m.ranger, m.n)
			return null
		case 'soothe':
			soothe(g, m.ranger, m.n)
			return null
		case 'injure':
			injure(g, m.ranger, m.n)
			return null
		case 'heal':
			heal(g, m.ranger, m.n)
			return null
		case 'drawRanger':
			drawRanger(g, m.ranger, m.n)
			return null
		case 'drawPath':
			for (let k = 0; k < m.n; k++) drawPathCard(g, m.ranger, 'draws', false, true)
			return null
		case 'scoutPath':
			g.queue.unshift({ kind: 'scout', ranger: m.ranger, deck: 'path', cards: g.pathDeck.slice(0, m.n) })
			return null
		case 'scoutRanger':
			g.queue.unshift({ kind: 'scout', ranger: m.ranger, deck: 'ranger', cards: g.rangers[m.ranger].deck.slice(0, m.n) })
			return null
		case 'energy': {
			const R = g.rangers[m.ranger]
			R.energy[m.aspect] = Math.max(0, R.energy[m.aspect] + m.delta)
			return null
		}
		case 'discardHand': {
			const R = g.rangers[m.ranger]
			const [id] = R.hand.splice(m.index, 1)
			if (id) {
				R.discard.push(id)
				log(g, `${R.name} discards ${card(id).name}.`)
			}
			return null
		}
		case 'search': {
			const R = g.rangers[m.ranger]
			const take = (arr: string[]) => {
				const k = arr.indexOf(m.id)
				if (k < 0) return false
				arr.splice(k, 1)
				return true
			}
			const c = card(m.id)
			let ok = true
			if (m.from === 'pathDeck') ok = take(g.pathDeck)
			else if (m.from === 'pathDiscard') ok = take(g.pathDiscard)
			else if (m.from === 'rangerDeck') ok = take(R.deck)
			else if (m.from === 'rangerDiscard') ok = take(R.discard)
			if (!ok) return `${c.name} isn't there.`
			if (m.from === 'pathDeck') g.pathDeck = shuffle(g.pathDeck, g.rng)
			if (m.from === 'rangerDeck') R.deck = shuffle(R.deck, g.rng)
			const isPath = c.back === 'path'
			if (m.place === 'hand') R.hand.push(m.id)
			else if (m.place === 'discard') (isPath ? g.pathDiscard : R.discard).push(m.id)
			else if (m.place === 'shuffle') g.pathDeck = shuffle([...g.pathDeck, m.id], g.rng)
			else if (m.place === 'top') g.pathDeck.unshift(m.id)
			else if (isPath) putPathInPlay(g, m.id, m.ranger, 'finds', m.place === 'along' ? 'along' : m.place === 'reach' ? 'reach' : undefined, undefined, false, true)
			else {
				const uid = addInst(g, m.id, c.type === 'Gear' ? 'player' : 'reach', m.ranger, 'ranger')
				g.inst[uid].deckOf = m.ranger
			}
			log(g, `${R.name} finds ${c.name}.`)
			return null
		}
		case 'mission': {
			const had = missionsUp(g).find((x) => x.gained && x.id === m.id && x.side === (m.side ?? 'A') && x.subject === m.subject)
			if (had) {
				log(g, `${nameOf(g, had.uid)} is already in play: the game added it.`)
				return null
			}
			const uid = addInst(g, m.id, 'surroundings', null, 'mission', m.side ?? 'A')
			g.missions.push(uid)
			Object.assign(g.inst[uid], { since: g.day, boxes: 0, ...(m.subject ? { subject: m.subject } : {}) })
			log(g, `New mission: ${nameOf(g, uid)}.`)
			missionGained(g, g.inst[uid])
			return null
		}
		case 'removeMission': {
			g.missions = g.missions.filter((u) => u !== m.uid)
			log(g, `Mission complete: ${nameOf(g, m.uid)}.`)
			const { id, side, subject } = g.inst[m.uid]
			g.completed = [...(g.completed ?? []), { id, side, ...(subject ? { subject } : {}) }]
			for (const R of g.rangers) if (R.token === m.uid) R.token = null
			if (id === '03368') wakeUp(g)
			// Return to Base Camp: Silaro is shuffled into the path deck
			if (id === '03361' && side === 'B') for (const i of Object.values(g.inst)) if (i.id === '03309') removeInst(g, i.uid, 'shuffle')
			// Rescue: the person goes back to the collection
			if (id === '01429' && side === 'B') for (const i of Object.values(g.inst)) if (i.id === subject) removeInst(g, i.uid, 'collection')
			delete g.inst[m.uid]
			return null
		}
		case 'weather': {
			for (const u of g.weather) delete g.inst[u]
			g.weather = [addInst(g, m.id, 'surroundings', null, 'weather')]
			log(g, `Weather: ${card(m.id).name}.`)
			return null
		}
		case 'note':
			log(g, m.text)
			return null
	}
}

// ---------------------------------------------------------------- apply

export class RuleError extends Error {}
const KINDS = ['pickHand', 'mulligan', 'test', 'choose', 'ask', 'manual', 'aspect', 'guide', 'scout', 'equip', 'travel', 'dayOver']
/** Older saves: drop prompts this version doesn't know. */
export function migrate(g: Game) {
	g.jobs ??= []
	g.lastTest ??= null
	g.queue = g.queue.filter((p) => KINDS.includes(p.kind))
}
export function apply(state: Game, it: Intent): Game {
	const g = clone(state)
	migrate(g)
	const err = step(g, it)
	if (err) throw new RuleError(err)
	settle(g)
	// an entry that only sends you to one of its parts: that part opens at once, whichever fits by now
	const head = g.queue[0]
	if (head?.kind === 'guide') head.entry = partOf(head.entry, head.pack, g.story, guideTest(g, head.of))
	if (head?.kind === 'guide' && DRAWS[head.entry] && (head.pack ?? 'Core') === 'Core' && !head.drawn) head.drawn = Array.from({ length: DRAWS[head.entry] }, () => drawChallenge(g))
	return g
}
export function tryApply(state: Game, it: Intent): { g: Game; err: string | null } {
	try {
		return { g: apply(state, it), err: null }
	} catch (e) {
		if (e instanceof RuleError) return { g: state, err: e.message }
		throw e
	}
}

function step(g: Game, it: Intent): string | null {
	if (g.ended && it.t !== 'manual') return 'The day is over.'
	const head = g.queue[0]
	switch (it.t) {
		case 'keep': {
			if (head?.kind !== 'mulligan' || head.ranger !== it.ranger) return 'Not now.'
			const R = g.rangers[it.ranger]
			if (it.mulligan?.length) {
				const idx = [...new Set(it.mulligan)].sort((a, b) => b - a)
				const aside = idx.map((k) => R.hand.splice(k, 1)[0]).filter(Boolean)
				R.hand.push(...R.deck.splice(0, aside.length))
				R.deck = shuffle([...R.deck, ...aside], g.rng)
				log(g, `${R.name} mulligans ${aside.length} card${aside.length === 1 ? '' : 's'}.`)
			}
			if (it.setup) {
				const k = R.deck.indexOf(it.setup)
				if (k >= 0) {
					R.deck.splice(k, 1)
					R.deck = shuffle(R.deck, g.rng)
					const c = card(it.setup)
					const uid = addInst(g, it.setup, c.type === 'Gear' ? 'player' : 'reach', it.ranger, 'ranger')
					g.inst[uid].deckOf = it.ranger
					log(g, `${R.name} puts ${c.name} into play (setup).`)
				}
			}
			g.queue.shift()
			if (!g.queue.some((p) => p.kind === 'mulligan')) afterMulligans(g)
			return null
		}
		case 'test':
			return startTest(g, it)
		case 'commit':
			return commit(g, it)
		case 'cancelTest': {
			if (head?.kind !== 'test') return 'No test.'
			if (head.mt != null) return 'This test comes from a path moment: it has to be performed.'
			if (head.fatigued) return 'You already suffered fatigue for this test; commit at least 1 energy.'
			g.queue.shift()
			g.acting = null
			return null
		}
		case 'choose': {
			if (head?.kind !== 'choose') return 'Nothing to choose.'
			if (it.uids.length < head.min || it.uids.length > head.max || it.uids.some((u) => !head.options.includes(u))) return `Choose ${head.min === head.max ? head.min : `${head.min}–${head.max}`}.`
			if (head.even && uneven(g, it.uids)) return 'Path cards trade places: pick as many in one area as in the others.'
			const job = g.jobs[0]
			if (job) job.picks[head.key] = it.uids
			g.queue.shift()
			return null
		}
		case 'pickHand': {
			if (head?.kind !== 'pickHand') return 'Nothing to pick.'
			if (it.index == null ? !head.optional : !head.options.includes(it.index)) return 'Pick one of those cards.'
			if (g.jobs[0]) g.jobs[0].picks[head.key] = [it.index ?? -1]
			g.queue.shift()
			return null
		}
		case 'answer': {
			if (head?.kind !== 'ask') return 'No question.'
			if (head.reveal != null && g.reveal) {
				g.reveal.picks.push(it.pick ?? (it.yes ? 0 : 1))
				g.queue.shift()
				return commit(g, g.reveal.it)
			}
			if (g.jobs[0]) {
				g.jobs[0].asked = it.yes
				if (it.pick != null) g.jobs[0].option = it.pick
			}
			g.queue.shift()
			return null
		}
		case 'aspect': {
			if (head?.kind !== 'aspect') return 'Nothing to choose.'
			const k = ASPECTS.indexOf(it.a)
			if (!head.options.includes(it.a)) return 'Not that one.'
			if (g.jobs[0]) g.jobs[0].picks[head.key] = [k]
			g.queue.shift()
			return null
		}
		case 'manualDone':
			if (head?.kind !== 'manual') return 'Nothing to do.'
			g.queue.shift()
			return null
		case 'guideRead':
			if (head?.kind !== 'guide') return 'No entry to read.'
			readGuide(g, head)
			return null
		case 'scouted': {
			if (head?.kind !== 'scout') return 'Nothing to scout.'
			if (head.deck === 'fatigue') {
				// the top of the stack is the end of the list
				const f = g.rangers[head.ranger].fatigue
				f.splice(f.length - head.cards.length)
				f.push(...it.top.slice().reverse())
				f.unshift(...it.bottom.slice().reverse())
				log(g, `${rangerName(g, head.ranger)} scouts ${head.cards.length} from their fatigue stack.`)
				g.queue.shift()
				return null
			}
			const deck = head.deck === 'path' ? g.pathDeck : head.deck.startsWith('side:') ? (sideDeck(g, head.deck.slice(5)) ?? g.pathDeck) : g.rangers[head.ranger].deck
			deck.splice(0, head.cards.length)
			deck.unshift(...it.top)
			deck.push(...it.bottom)
			log(g, `${rangerName(g, head.ranger)} scouts ${head.cards.length} ${head.deck} card${head.cards.length === 1 ? '' : 's'}.`)
			g.queue.shift()
			if (head.drawAfter) drawRanger(g, head.ranger, head.drawAfter)
			return null
		}
		case 'play':
			return play(g, it)
		case 'ability':
			return ability(g, it)
		case 'rest':
			return rest(g, it.ranger)
		case 'travel':
			return travel(g, it.to, it.camp, it.path)
		case 'stay':
			if (head?.kind !== 'travel') return 'Not the travel phase.'
			g.queue.shift()
			log(g, 'The Rangers stay where they are.')
			refresh(g)
			return null
		case 'endDay':
			endDay(g, it.reason, false)
			return null
		case 'manual':
			if (head?.kind === 'equip' && it.op.op === 'discard') {
				const r = head.ranger
				const e = manual(g, it.op)
				if (equipUsed(g, r) <= equipLimit(g, r)) g.queue.shift()
				return e
			}
			return manual(g, it.op)
	}
}

export { CARDS }
