// The Earthborne Rangers rules engine: one day of play. Pure: apply() clones the state.
// Rules source: the Earthborne Rangers rulebook (core set). Card text overrides rules.
// Card text is read by text.ts / dsl.ts into effects; runJobs() carries them out and only
// stops to ask when there is a real choice.
import { ASPECTS, card, CARDS, CHALLENGE, setCards, TERRAINS, type Aspect, type CardDef } from '../data/data'
import { isArcology, LOA_VALLEY, LOCK_ICON, LOCK_NAME, routeLock, SPIRE, STRATA, THE_CHIMNEY, type Lock } from '../data/arcology'
import type { Amount, Cond, Effect, Filter, Ref, Step, Via } from './dsl'
import { effect as effectOf } from './dsl'
import { pick, shuffle } from './rng'
import { MOMENT_TEXT, scriptFor } from './scripts'
import { COMMON_TESTS, parse, parseMoment, SPIRIT_TESTS, type Ability, type Parsed, type Sym, type TestDef } from './text'
import { readTiming, type Ev, type On } from './triggers'
import type { CommitIntent, Game, Inst, Intent, Job, ManualOp, Ranger, RevealOption, RevealPick } from './types'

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
export const P = (g: Game, uid: number) => parsedOf(g.inst[uid].id, g.inst[uid].side, g.rangers.length)
export const def = (g: Game, uid: number): CardDef => card(g.inst[uid].id)
export function nameOf(g: Game, uid: number): string {
	const i = g.inst[uid]
	if (!i) return 'a card'
	const c = card(i.id)
	return i.side === 'B' && c.B ? c.B.name : c.name
}
export function traitsOf(g: Game, uid: number): string[] {
	const i = g.inst[uid]
	const c = card(i.id)
	let tr = ((i.side === 'B' && c.B?.traits) || c.traits || '')
		.toLowerCase()
		.split('/')
		.map((t) => t.trim())
		.filter(Boolean)
	// Mycelial: "gains the traits, keywords, and challenge effects of each other card in play with the Mycelial keyword"
	if ((g.packs ?? []).includes('LoA') && P(g, uid).keywords.includes('Mycelial') && !g.mycelialOff)
		for (const o of inPlay(g)) if (o.uid !== uid && o.kind === 'path' && P(g, o.uid).keywords.includes('Mycelial')) tr = [...tr, ...(card(o.id).traits ?? '').toLowerCase().split('/').map((t) => t.trim()).filter(Boolean)]
	tr = [...new Set(tr)]
	for (const a of attachments(g, uid)) {
		if (a.faceDown) continue
		const t = flat(a.id)
		const gain = t.match(/The attached card gains the (\w+) trait/i)
		if (gain) tr = [...tr, gain[1].toLowerCase()]
		const lose = t.match(/Attached card loses the (\w+) trait/i)
		if (lose) tr = tr.filter((x) => x !== lose[1].toLowerCase())
	}
	return tr
}
export function typeOf(g: Game, uid: number): string {
	const i = g.inst[uid]
	const c = card(i.id)
	return (i.side === 'B' && c.B?.type) || c.type
}
export function presence(g: Game, uid: number): number {
	const i = g.inst[uid]
	if (!i) return 0
	if (g.zeroPresence?.includes(uid) || g.flatUntil?.uids.includes(uid)) return 0
	const c = card(i.id)
	const p = i.side === 'B' && c.B?.presence != null ? c.B.presence : c.presence
	let n = typeof p === 'number' ? p : p === 'X' && /number of \[harm\]/.test(c.text || '') ? i.harm : 0
	// Surveyed Land: "Reduce the attached feature's presence by 1 for each marker"
	for (const a of attachments(g, uid)) {
		if (/Reduce the attached \w+'s presence by 1 for each/i.test(flat(a.id))) n -= a.tokens
		// A Little Lost: "Attach this moment to the location. Increase its presence by 1."
		const up = isPathMoment(a.id) && flat(a.id).match(/Attach this moment to [\w ]+?\. Increase its presence by (\d+)/i)
		if (up) n += Number(up[1])
	}
	return Math.max(0, n)
}
const capWord = (w: string) => w[0].toUpperCase() + w.slice(1).toLowerCase()
export function keywords(g: Game, uid: number): string[] {
	let out = P(g, uid).keywords.map((k) => k.split(' ')[0])
	// "The attached being gains friendly." (That Which Connects Us)
	for (const a of attachments(g, uid)) {
		const m = flat(a.id).match(/The attached \w+ gains (friendly|persistent|obstacle)\./i)
		if (m) out.push(capWord(m[1]))
	}
	if (!g.inst[uid] || (g.packs ?? []).includes('LoA')) out = loaKeywords(g, uid, out)
	return [...new Set(out)]
}

// ---------------------------------------------------------------- Legacy of the Ancestors

/** Lines on a card that change other cards' keywords ("All Snapping Maws gain Persistent."). */
const grantCache = new Map<string, { words: string[]; kw: string; when?: 'dark' | 'noProgress' }[]>()
function grantsOf(id: string) {
	let out = grantCache.get(id)
	if (out) return out
	out = []
	const t = flat(id)
	for (const m of t.matchAll(/All ([A-Z][\w' ]+?) gain (\w+)\./g)) out.push({ words: [m[1].toLowerCase().replace(/s$/, '')], kw: capWord(m[2]) })
	for (const m of t.matchAll(/Each (\w+)(?: and (\w+))?(?: in play)? (that is not illuminated|with no \[progress\]) gains (\w+)\./gi))
		out.push({ words: [m[1], m[2]].filter(Boolean).map((w) => w.toLowerCase()), kw: capWord(m[4]), when: /illuminated/.test(m[3]) ? 'dark' : 'noProgress' })
	grantCache.set(id, out)
	return out
}
function loaKeywords(g: Game, uid: number, kws: string[]): string[] {
	const i = g.inst[uid]
	if (!i) return kws
	let out = [...kws]
	if (glows(g, uid)) out.push('Illumination')
	if (g.mycelialOff) out = out.filter((k) => k !== 'Mycelial')
	// Mycelial: gains the keywords of each other Mycelial card in play
	if (out.includes('Mycelial')) for (const o of inPlay(g)) if (o.uid !== uid && o.kind === 'path' && P(g, o.uid).keywords.includes('Mycelial')) out.push(...P(g, o.uid).keywords.map((k) => k.split(' ')[0]))
	// "If this predator is illuminated, it loses Ambush." / "… it loses Obstacle and gains the following test"
	const lose = flat(i.id).match(/If this \w+ is illuminated, it loses (\w+)/i)
	if (lose && illuminated(g, uid)) out = out.filter((k) => k.toLowerCase() !== lose[1].toLowerCase().replace(/-/g, ''))
	for (const o of inPlay(g)) {
		if (o.uid === uid || o.kind === 'role') continue
		for (const gr of grantsOf(o.id)) {
			if (!gr.words.some((w) => wordMatch(g, uid, w))) continue
			if (gr.when === 'dark' && illuminated(g, uid)) continue
			if (gr.when === 'noProgress' && i.progress > 0) continue
			out.push(gr.kw)
		}
	}
	return out
}
/** "Powered [N]:" — the card has N or more power (N = 0: one per Ranger). */
export const powered = (g: Game, uid: number, n: number) => (g.inst[uid]?.tokens ?? 0) >= (n || nRangers(g))
/** Has the Illumination keyword: printed, or "Powered [N]: This machine gains Illumination." */
export function glows(g: Game, uid: number): boolean {
	const i = g.inst[uid]
	if (!i || i.faceDown) return false
	if (P(g, uid).keywords.some((k) => k === 'Illumination')) return true
	if (g.litCards?.includes(uid)) return true
	for (const m of flat(i.id).matchAll(/Powered \[(\d+|ranger|per_ranger)\]: This (?:\w+) (?:gains|loses [\w ,]+? and gains)[\w, ]*?\b(?:Illumination|illumination)\b/g))
		if (powered(g, uid, /^\d+$/.test(m[1]) ? Number(m[1]) : 0)) return true
	return false
}
/** Is an area ('along', 'reach:0', 'surroundings', 'player:1') illuminated? */
export function areaLit(g: Game, area: string): boolean {
	if (g.allLit) return true
	const loc = g.inst[g.location]
	// Oasis of Sunlight: "All areas are illuminated unless a Ranger has fewer than 10 cards remaining in their Ranger deck."
	if (loc && /All areas are illuminated unless a Ranger has fewer than (\d+) cards/i.test(flat(loc.id))) {
		const n = Number(flat(loc.id).match(/fewer than (\d+) cards/i)![1])
		if (g.rangers.every((r) => r.deck.length >= n)) return true
	}
	// Quisi's Lantern: "While this card has at least 1 gleam remaining, within reach is illuminated."
	if (area.startsWith('reach:')) {
		const r = Number(area.slice(6))
		if (zoneCards(g, 'player', r).some((x) => x.tokens > 0 && /While this card has at least 1 \w+ remaining, within reach is illuminated/i.test(flat(x.id)))) return true
	}
	// Shimmering Runoff: "Along the way is illuminated."
	for (const w of g.weather) {
		const wi = g.inst[w]
		const t = wi ? normalizedSide(wi) : ''
		if (area === 'along' && /^Along the way is illuminated\.?$/im.test(t)) return true
	}
	return Object.values(g.inst).some((o) => !o.faceDown && o.kind !== 'role' && areaOf(g, o.uid) === area && glows(g, o.uid))
}
const normalizedSide = (i: Inst) => {
	const c = card(i.id)
	return ((i.side === 'B' && c.B ? c.B.text : c.text) ?? '').replace(/<f>[\s\S]*?<\/f>/g, '').replace(/<[^>]+>/g, '')
}
/** A card is illuminated when a card with Illumination is in its area (itself included). */
export function illuminated(g: Game, uid: number): boolean {
	if (!g.inst[uid]) return false
	return areaLit(g, areaOf(g, uid))
}
export const has = (g: Game, uid: number, kw: string) => keywords(g, uid).includes(kw)
const nRangers = (g: Game) => g.rangers.length
export function threshold(g: Game, uid: number, what: 'prog' | 'harm'): number | 'ranger' | null {
	const i = g.inst[uid]
	const c = card(i.id)
	const t = (i.side === 'B' && c.B?.[what]) || c[what]
	if (!t) return null
	if (t.ranger) return 'ranger'
	if (t.n == null) return null
	let n = t.per ? t.n * nRangers(g) : t.n
	// Washed Out!: "Attach this moment to a feature … Increase its [progress] threshold by 2[per_ranger]."
	if (what === 'prog')
		for (const a of attachments(g, uid)) {
			const up = isPathMoment(a.id) && flat(a.id).match(/Increase its \[progress\] threshold by (\d+)(\[per_ranger\])?/i)
			if (up) n += Number(up[1]) * (up[2] ? nRangers(g) : 1)
		}
	return n
}

// ---------------------------------------------------------------- state helpers

const clone = <T>(x: T): T => structuredClone(x)
export function log(g: Game, s: string) {
	g.log.push(s)
	if (g.log.length > 400) g.log.splice(0, g.log.length - 400)
}
const rangerName = (g: Game, r: number) => g.rangers[r]?.name ?? 'Ranger'
function addInst(g: Game, id: string, zone: Inst['zone'], owner: number | null, kind: Inst['kind'], side: 'A' | 'B' = 'A'): number {
	const uid = g.next++
	const c = card(id)
	g.inst[uid] = {
		uid,
		id,
		side,
		exhausted: false,
		progress: 0,
		harm: 0,
		tokens: c.tokens ? c.tokens.n * (c.tokens.per ? nRangers(g) : 1) : 0,
		zone,
		owner,
		attachedTo: null,
		kind,
	}
	return uid
}
export const inPlay = (g: Game) => Object.values(g.inst).filter((i) => !i.faceDown)
export const zoneCards = (g: Game, zone: Inst['zone'], owner: number | null = null) =>
	Object.values(g.inst).filter((i) => i.zone === zone && (owner == null || i.owner === owner) && i.attachedTo == null)
export const attachments = (g: Game, uid: number) => Object.values(g.inst).filter((i) => i.attachedTo === uid)

function removeInst(g: Game, uid: number, to: 'discard' | 'collection' | 'hand' | 'pathTop' | 'shuffle') {
	const i = g.inst[uid]
	if (!i) return
	for (const a of attachments(g, uid)) removeInst(g, a.uid, 'discard')
	for (const r of g.rangers) if (r.token === uid) r.token = null
	delete g.inst[uid]
	if (i.kind === 'path') {
		if (to === 'pathTop') g.pathDeck.unshift(i.id)
		else if (to === 'shuffle') g.pathDeck = shuffle([...g.pathDeck, i.id], g.rng)
		else if (to !== 'collection') g.pathDiscard.push(i.id)
	} else if (i.kind === 'ranger' && i.deckOf != null) {
		const r = g.rangers[i.deckOf]
		if (to === 'hand') r.hand.push(i.id)
		else if (to !== 'collection') r.discard.push(i.id)
	}
}

// ---------------------------------------------------------------- Ranger resources

/** `path`: it comes from a path card (cloaks prevent only that). `skip`: preventions already turned down. */
export function sufferFatigue(g: Game, r: number, n: number, why = '', raw = false, path = false, skip?: string[]) {
	if (n <= 0 || g.ended) return
	if (!raw && offerPrevention(g, { e: 'wouldFatigue', ranger: r, n, path }, { k: 'hurt', what: 'fatigue', n, why, path, skip })) return
	const R = g.rangers[r]
	if (R.deck.length < n) {
		R.fatigue.push(...R.deck.splice(0))
		endDay(g, `${R.name} is too fatigued to go on${why ? ` (${why})` : ''}.`)
		return
	}
	R.fatigue.push(...R.deck.splice(0, n))
	g.fatiguedThisTest = (g.fatiguedThisTest ?? 0) + n
	log(g, `${R.name} suffers ${n} fatigue${why ? ` from ${why}` : ''}.`)
	fire(g, { e: 'fatigue', ranger: r, n })
}
export function soothe(g: Game, r: number, n: number) {
	const R = g.rangers[r]
	const k = Math.min(n, R.fatigue.length)
	if (!k) return
	R.hand.push(...R.fatigue.splice(R.fatigue.length - k, k))
	log(g, `${R.name} soothes ${k} fatigue.`)
}
export function injure(g: Game, r: number, n = 1, raw = false, skip?: string[]) {
	const R = g.rangers[r]
	for (let k = 0; k < n; k++) {
		if (!raw && offerPrevention(g, { e: 'wouldInjury', ranger: r }, { k: 'hurt', what: 'injury', n: 1, why: '', skip })) continue
		R.injuries++
		log(g, `${R.name} suffers an injury (${R.injuries}).`)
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
const fromPath = (g: Game, uid: number | null) => uid != null && g.inst[uid]?.kind === 'path'
export function heal(g: Game, r: number, n = 1) {
	const R = g.rangers[r]
	const k = Math.min(n, R.injuries)
	if (!k) return
	R.injuries -= k
	log(g, `${R.name} heals ${k} injur${k > 1 ? 'ies' : 'y'}.`)
}
export function drawRanger(g: Game, r: number, n = 1): boolean {
	const R = g.rangers[r]
	for (let k = 0; k < n; k++) {
		const c = R.deck.shift()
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
function endDay(g: Game, reason: string, camp = false) {
	if (g.ended) return
	g.ended = { reason, camp }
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
function drawPathCard(g: Game, r: number, why = 'draws') {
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
	if (!g.pathDeck.length) {
		if (!g.pathDiscard.length) {
			log(g, 'The path deck and discard are empty.')
			return
		}
		g.pathDeck = shuffle(g.pathDiscard.splice(0), g.rng)
		log(g, 'The path discard is shuffled into a new path deck.')
	}
	const id = g.pathDeck.shift()!
	putPathInPlay(g, id, r, why)
}
export function putPathInPlay(g: Game, id: string, r: number, why = 'draws', area?: 'reach' | 'along'): number {
	const c = card(id)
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
	const zone = area ?? c.area ?? 'along'
	const uid = addInst(g, id, zone === 'reach' ? 'reach' : 'along', zone === 'reach' ? r : null, 'path')
	log(g, `${rangerName(g, r)} ${why} ${c.name} (${zone === 'reach' ? 'within reach' : 'along the way'}).`)
	const p = parsedOf(id)
	if (p.guide) g.queue.push({ kind: 'guide', entry: p.guide, why: `${c.name} entered play`, pack: c.pack })
	if (zone === 'reach' && p.keywords.includes('Ambush')) sufferFatigue(g, r, presence(g, uid), `${c.name} (ambush)`, false, true)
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
	// The Chimney: "Response: When you interact with this location, dodge all illuminated cards."
	const chimneyDodge = tz.kind === 'location' && /When you interact with this location, dodge all illuminated cards/i.test(flat(tz.id))
	return out.filter((u) => u !== target && u !== tz.uid && !g.inst[u].exhausted && !g.inst[u].faceDown && !(g.dodge ?? []).includes(u) && !(chimneyDodge && illuminated(g, u)))
}
export function blockedBy(g: Game, r: number, target: number | null): number | null {
	for (const u of between(g, r, target)) if (has(g, u, 'Obstacle')) return u
	return null
}
function interactFatigue(g: Game, r: number, target: number | null): number {
	let total = 0
	for (const u of between(g, r, target)) {
		if (has(g, u, 'Friendly')) continue
		const n = presence(g, u)
		if (n > 0) {
			sufferFatigue(g, r, n, nameOf(g, u), false, fromPath(g, u))
			dangerous(g, r, u)
			total += n
		}
	}
	return total
}

/** Legacy of the Ancestors, Dangerous: "After a card with the dangerous keyword fatigues you, suffer 1 injury." */
function dangerous(g: Game, r: number, u: number) {
	if (g.inst[u] && has(g, u, 'Dangerous')) {
		log(g, `${nameOf(g, u)} is dangerous.`)
		if (isPredator(g, u) && whistleFor(g) != null) addJob(g, { title: nameOf(g, u), eff: { text: '', pre: [], steps: [{ k: 'injury', amt: { n: 1 } }], auto: true }, src: u, ranger: r }, 'front')
		else injure(g, r, 1)
	}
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
	return [...new Set(withAtt.filter((i) => !i.faceDown && (!i.exhausted || i.kind === 'weather' || i.kind === 'mission' || i.kind === 'location')).map((i) => i.uid))]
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
	// a keyword, not a trait ("exhaust an obstacle")
	if (w === 'obstacle') return has(g, uid, 'Obstacle')
	if (nm.includes(w)) return true
	const parts = w
		.split(' ')
		.map((x) => x.replace(/s$/, ''))
		.filter((x) => x !== 'card')
	return parts.every((p) => tr.some((t) => t === p || t.replace(/s$/, '') === p) || ty === p || (p === 'path' && c.back === 'path'))
}
export function matches(g: Game, uid: number, f: Filter, job: Pick<Job, 'src' | 'ranger' | 'target' | 'that'> | null, scope?: number[]): boolean {
	const i = g.inst[uid]
	if (!i || i.faceDown) return false
	if (i.kind === 'role' || i.kind === 'weather' || i.kind === 'mission') return false
	if (i.kind === 'location' && !f.loc && !(f.words ?? []).some((w) => /location/.test(w))) return false
	if (f.prog && i.progress < f.prog) return false
	if (f.room) {
		const ht = threshold(g, uid, 'harm')
		if (typeof ht === 'number' && i.harm >= ht) return false
	}
	if (f.notFriendly && has(g, uid, 'Friendly')) return false
	if (f.notSelf && job && uid === job.src) return false
	if (f.notThat && job?.that?.includes(uid)) return false
	if (f.words?.length && !f.words.some((w) => wordMatch(g, uid, w))) return false
	if (f.exhausted && !i.exhausted) return false
	if ((f.ready || f.active) && i.exhausted) return false
	if (f.active && scope && !scope.includes(uid)) return false
	if (f.myReach && (i.zone !== 'reach' || i.owner !== job?.ranger)) return false
	if (f.chal && !SYMS.some((y) => challengeEffects(g, uid, y).length)) return false
	if (f.zone === 'reach' && i.zone !== 'reach') return false
	if (f.zone === 'along' && i.zone !== 'along') return false
	if (f.harm && i.harm < f.harm) return false
	if (f.path && i.kind !== 'path') return false
	if (f.trait && !traitsOf(g, uid).includes(f.trait)) return false
	if (f.tokened && !card(i.id).tokens) return false
	if (f.attachedToSelf && (job?.src == null || i.attachedTo !== job.src)) return false
	if (f.maxPresence != null && presence(g, uid) > f.maxPresence) return false
	if (f.mine && (i.zone !== 'player' || i.owner !== job?.ranger)) return false
	if (f.otherArea && job?.src != null && g.inst[job.src] && areaOf(g, uid) === areaOf(g, job.src)) return false
	// path moments don't enter play (unless one stays in the surroundings or attached)
	if (i.kind === 'path' && !i.kept && i.attachedTo == null && isPathMoment(i.id)) return false
	return true
}
function candidates(g: Game, f: Filter, job: Job): number[] {
	const scope = f.active ? activeCards(g, job.ranger, job.target) : undefined
	return inPlay(g)
		.map((i) => i.uid)
		.filter((u) => matches(g, u, f, job, scope))
}

// ---------------------------------------------------------------- running effects

export type NewJob = Pick<Job, 'title' | 'eff' | 'src' | 'ranger'> & Partial<Pick<Job, 'effort' | 'target' | 'that' | 'sys' | 'challenge' | 'chal' | 'mine'>>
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
	if ('more' in a) return a.n + (to != null && matches(g, to, a.f, job) ? a.more : 0)
	if ('overHarm' in a) {
		const u = job.that?.[0]
		const t = u != null && g.inst[u] ? threshold(g, u, 'harm') : null
		return typeof t === 'number' ? Math.max(0, g.inst[u!].harm - t) : 0
	}
	if ('n' in a) return a.n
	if ('effort' in a) return Math.floor(Math.max(0, job.effort) / (a.per ?? 1)) * (a.mult ?? 1)
	if ('presence' in a) {
		const u = a.presence === 'self' ? job.src : (job.that?.[0] ?? job.target)
		return u != null ? presence(g, u) : 0
	}
	if ('aspect' in a) return g.rangers[job.ranger].aspects[a.aspect]
	if ('energy' in a) return g.rangers[job.ranger].energy[a.energy]
	if ('tokens' in a) return job.src != null ? (g.inst[job.src]?.tokens ?? 0) : 0
	if ('all' in a) return to != null && g.inst[to] ? 999 : 0
	if ('same' in a) return job.lastAmt ?? 0
	if ('count' in a) return candidates(g, a.count, job).length * a.mult
	if ('sumPresence' in a) return candidates(g, a.sumPresence, job).reduce((n, u) => n + presence(g, u), 0)
	if ('atLeast' in a) return Math.max(a.atLeast, amount(g, a.of, job, to))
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
		case 'host': {
			const h = job.src != null ? g.inst[job.src]?.attachedTo : null
			return h != null && g.inst[h] ? [h] : []
		}
		case 'otherRanger': {
			const others = g.rangers.map((R, k) => (k !== job.ranger ? R.roleUid : -1)).filter((u) => u >= 0)
			if (others.length <= 1) return others
			return choose(g, job, key, others, 1, `${title}: which Ranger?`)
		}
		case 'mostTok':
		case 'leastTok': {
			const c = candidates(g, ref.f, job)
			if (!c.length) return []
			const vs = c.map((u) => g.inst[u][ref.what])
			const best = ref.r === 'mostTok' ? Math.max(...vs) : Math.min(...vs)
			const tied = c.filter((u) => g.inst[u][ref.what] === best)
			if (tied.length === 1) return tied
			return choose(g, job, key, tied, 1, `${title} (tied for the ${ref.r === 'mostTok' ? 'most' : 'least'} ${ref.what === 'tokens' ? 'tokens' : ref.what})`)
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
			if (ref.opt) {
				if (c.length && !job.picks[key]) {
					const max = Math.min(ref.n ?? 1, c.length)
					g.queue.unshift({ kind: 'choose', title: job.title, text: `${title}${max > 1 ? ' (any number, or none)' : ' (or none)'}`, options: c, min: 0, max, key, ranger: job.ranger })
					return null
				}
				return (job.that = (job.picks[key] ?? []).filter((u) => g.inst[u]))
			}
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
					const p = choose(g, job, 'cond', found, 1, `${job.title}: which ${c.f.words?.join(' or ') ?? 'card'}?`)
					if (!p) return null
					job.that = p
				}
			}
			return ok
		}
		case 'selfZone': {
			const i = job.src != null ? g.inst[job.src] : null
			const z = i ? (i.attachedTo != null ? g.inst[i.attachedTo]?.zone : i.zone) : null
			const ok = z === c.zone
			return c.negate ? !ok : ok
		}
		case 'selfTok': {
			const i = job.src != null ? g.inst[job.src] : null
			const v = i ? i[c.what] : 0
			if (c.odd) return v % 2 === 1
			return (c.min == null || v >= c.min) && (c.max == null || v <= c.max)
		}
		case 'youFatigue':
			return g.rangers[job.ranger].fatigue.length >= c.min
		case 'injured':
			return g.rangers.some((r) => r.injuries > 0)
		case 'tokenOnSelf': {
			const on = g.rangers.some((r) => r.token === job.src)
			return c.negate ? !on : on
		}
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
			return (job.lastAmt ?? 0) <= c.max
		case 'terrain':
			return (g.terrain === c.name) !== !!c.negate
		case 'pathDiscard':
			return (c.min == null || g.pathDiscard.length >= c.min) && (c.max == null || g.pathDiscard.length <= c.max)
		case 'not': {
			const v = evalCond(g, c.x, job)
			return v === null ? null : !v
		}
		case 'lit': {
			let ok: boolean
			if (c.area) ok = areaLit(g, c.area === 'reach' ? `reach:${whoseReach(g, job)[0]}` : 'along')
			else {
				const u = c.who === 'that' ? (job.that?.[0] ?? job.target) : c.who === 'host' ? (job.src != null ? g.inst[job.src]?.attachedTo : null) : job.src
				ok = u != null && illuminated(g, u)
			}
			return c.negate ? !ok : ok
		}
		case 'powered':
			return job.src != null && powered(g, job.src, c.n)
		case 'cameFrom': {
			const ok = (g.cameFrom ?? '').toLowerCase() === c.name.toLowerCase()
			return c.negate ? !ok : ok
		}
		case 'hostIs': {
			const h = job.src != null ? g.inst[job.src]?.attachedTo : null
			return h != null && matches(g, h, c.f, job)
		}
		case 'faceDownOnSelf':
			return job.src != null && attachments(g, job.src).filter((a) => a.faceDown).length >= c.min
		case 'thatNotCleared': {
			const i = job.that?.[0] != null ? g.inst[job.that[0]] : null
			return !!i && clearsBy(g, i) == null
		}
		case 'locProg': {
			const v = g.inst[g.location]?.progress ?? 0
			return (c.min == null || v >= c.min) && (c.max == null || v <= c.max)
		}
		case 'lastAmtMin':
			return (job.lastAmt ?? 0) >= c.min
		case 'energyMin':
			return g.rangers[job.ranger].energy[c.aspect] >= c.min
		case 'energyBelowPresence':
			return job.src != null && g.rangers[job.ranger].energy[c.aspect] < presence(g, job.src)
		case 'hasAttached':
			return job.src != null && attachments(g, job.src).some((a) => matches(g, a.uid, c.f, job))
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
	if (!f.words?.length) return true
	const tr = (c.traits ?? '').toLowerCase().split('/').map((t) => t.trim())
	const nm = c.name.toLowerCase()
	return f.words.some((w) => w === 'card' || nm.includes(w) || w.split(' ').every((p) => tr.some((t) => t.replace(/s$/, '') === p) || c.type.toLowerCase() === p))
}

/** Phonoscopic Headset: "Exhaust: When a Ranger scouts, increase the number of cards scouted by 1." (or a Functional Replica copying one) */
function headsets(g: Game): Inst[] {
	const hs = gearInPlay(g).filter((i) => /When a Ranger scouts, increase the number of cards scouted by 1/i.test(flat(i.id)))
	return hs.length ? [...hs.filter((i) => !i.exhausted), ...replicas(g)] : []
}
/** Scout the top n cards of a deck, first offering anything that adds to the number. */
function scout(g: Game, job: Job, key: string, deck: Extract<import('./types').Prompt, { kind: 'scout' }>['deck'], cards: string[], n: number, drawAfter?: number): 'ok' | 'wait' | 'pause' {
	if (n <= 0 || !cards.length) return 'ok'
	const more = (job.picks[`${key}m`] ??= [0])
	const asked = (job.picks[`${key}h`] ??= [])
	if (asked.length && job.asked !== undefined) {
		const h = g.inst[asked.at(-1)!]
		if (job.asked && h && !h.exhausted) {
			h.exhausted = true
			if (h.id === REPLICA) {
				h.tokens--
				usedToken(g, h.uid, h.owner ?? job.ranger)
			}
			more[0]++
			log(g, `${rangerName(g, h.owner ?? job.ranger)} uses ${nameOf(g, h.uid)}: 1 more card scouted.`)
		}
		job.asked = undefined
	}
	const total = n + more[0]
	const next = total < cards.length ? headsets(g).find((h) => !asked.includes(h.uid)) : undefined
	if (next) {
		asked.push(next.uid)
		job.asked = undefined
		g.queue.unshift({ kind: 'ask', title: nameOf(g, next.uid), text: `${job.title}: ${rangerName(g, job.ranger)} is about to scout ${total} card${total === 1 ? '' : 's'}.`, ranger: next.owner ?? job.ranger, yes: `Exhaust ${nameOf(g, next.uid)}: scout ${total + 1}`, no: `Scout ${total}` })
		return 'wait'
	}
	g.queue.unshift({ kind: 'scout', ranger: job.ranger, deck, cards: cards.slice(0, total), drawAfter })
	return 'pause'
}
/** Can the cost at the start of these steps still be paid? */
function payable(g: Game, steps: Step[], r: number): boolean {
	const p = steps[0]
	if (p?.k === 'payCard') {
		const i = g.inst[p.uid]
		return !!i && !(p.exhaust && i.exhausted) && i.tokens >= p.use
	}
	if (p?.k === 'payMoment') return momentSources(g, p.ranger ?? r).some((m) => m.id === p.id && m.via?.v === p.via?.v)
	return true
}

const SYMS: Sym[] = ['sun', 'mountain', 'crest']
const LINGERING = '01240'
/** Ask for one of several labelled choices inside a step: its index, or null while the question is open. */
function askNumber(g: Game, job: Job, key: string, text: string, options: string[]): number | null {
	const p = job.picks[key]
	if (p && p[0] >= 0) return p[0]
	if (p) {
		const k = job.option ?? (job.asked === false ? 1 : 0)
		job.option = undefined
		job.asked = undefined
		job.picks[key] = [Math.min(options.length - 1, k)]
		return job.picks[key][0]
	}
	if (options.length < 2) return 0
	job.picks[key] = [-1]
	job.option = undefined
	job.asked = undefined
	g.queue.unshift({ kind: 'ask', title: job.title, text, ranger: job.ranger, yes: options[0], no: options[1], options })
	return null
}
const equippedGear = (g: Game, k: number) => zoneCards(g, 'player', k).filter((i) => i.kind === 'ranger' && card(i.id).type === 'Gear').map((i) => i.uid)
/** "Search the path deck and discard for a flora and put it into play with this skill attached." */
const seeks = (id: string) => flat(id).match(/^Search the path deck and discard for an? (\w+) and put (?:it|them) into play with this \w+ attached/i)
/** Cards an attachment could go on now. */
function attachHosts(g: Game, r: number, id: string): number[] {
	const t = flat(id)
	if (/\bAttach to your role\./i.test(t)) return [g.rangers[r].roleUid]
	return inPlay(g)
		.filter((i) => i.attachedTo == null && !['role', 'weather', 'mission'].includes(i.kind) && (i.kind !== 'location' || /\bAttach to [^.]*location/i.test(t)) && !isPathMoment(i.id))
		.filter((i) => !(isSpirit(g, i.uid) && !/\bSpiritual\b/.test(card(id).traits ?? '')) && attachProblem(g, id, i.uid, r) == null)
		.map((i) => i.uid)
}
/** Attachments in a Ranger's discard they could play now. */
function attachable(g: Game, r: number): number[] {
	const R = g.rangers[r]
	return R.discard.map((_, k) => k).filter((k) => {
		const id = R.discard[k]
		const c = card(id)
		const cost = costOf(id)
		return c.type === 'Attachment' && id !== LINGERING && cost !== 'X' && R.energy[c.aspect ?? 'AWA'] >= cost && (!isManifestation(id) || !!conduitFor(g, r)) && (!!seeks(id) || attachHosts(g, r, id).length > 0)
	})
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
		case 'addTok': {
			let spared = false
			if (s.what === 'harm' && !byRanger(g, job) && safeguards(g, 0) >= 0) {
				const us = refs(g, s.to, job, key, `${title}: choose a card to add harm to`)
				if (us === null) return 'wait'
				const beings = us.filter((u) => g.inst[u] && typeOf(g, u) === 'Being')
				if (beings.length && amount(g, s.amt, job, beings[0]) > 0) {
					const v = offerSafeguard(g, job, key, `${title}: harm would be added to ${beings.map((u) => nameOf(g, u)).join(', ')}.`)
					if (v === 'wait') return 'wait'
					spared = v === 'cancel'
				}
			}
			if (!spared && s.what === 'harm' && harmByPredator(g, s, job)) {
				const us = refs(g, s.to, job, key, `${title}: choose a card to add harm to`)
				if (us === null) return 'wait'
				if (us.some((u) => typeOf(g, u) === 'Being')) {
					const w = offerWhistle(g, job, key, `${title}: harm would be added to ${us.map((u) => nameOf(g, u)).join(', ')} by a predator.`)
					if (w === 'wait') return 'wait'
					spared = w === 'cancel'
				}
			}
			let total = 0
			return each(
				s.to,
				(u) => {
					if (spared && typeOf(g, u) === 'Being') {
						job.lastAmt = 0
						return
					}
					const n = amount(g, s.amt, job, u)
					job.lastAmt = total += n
					addTokens(g, u, s.what, n, byRanger(g, job) ? job.ranger : undefined)
				},
				s.what === 'tokens' ? 'a card' : `a card to add ${s.what} to`,
			)
		}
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
					if (n) log(g, `${n} ${s.what === 'tokens' ? (card(i.id).tokens?.name ?? 'token').toLowerCase() : s.what} removed from ${nameOf(g, u)}.`)
				},
				'a card',
			)
		case 'exhaust':
		case 'ready':
			// "the number of obstacles exhausted this way"
			if (s.k === 'exhaust' && s.to.r === 'each') job.lastAmt = 0
			return each(
				s.to,
				(u) => {
					if (s.k === 'exhaust' && s.to.r === 'each' && !g.inst[u].exhausted) job.lastAmt = (job.lastAmt ?? 0) + 1
					if (s.k === 'exhaust' && g.inst[u].exhausted && job.stage === 'pre') job.failed = true
					g.inst[u].exhausted = s.k === 'exhaust'
					log(g, `${nameOf(g, u)} is ${s.k === 'exhaust' ? 'exhausted' : 'readied'}.`)
					if (s.k === 'ready') endSpiritspeak(g, u)
				},
				`a card to ${s.k}`,
			)
		case 'discard':
			return each(s.to, (u) => discardCard(g, u), 'a card to discard')
		case 'flip':
			return each(s.to, (u) => flip(g, u), 'a card to flip')
		case 'shuffleIn':
			return each(
				s.to,
				(u) => {
					if (g.inst[u].kind !== 'path') return
					log(g, `${nameOf(g, u)} is shuffled into the path deck.`)
					removeInst(g, u, 'shuffle')
				},
				'a card',
			)
		case 'topOfPath':
			return each(
				s.to,
				(u) => {
					log(g, `${nameOf(g, u)} goes on top of the path deck.`)
					removeInst(g, u, 'pathTop')
				},
				'a card',
			)
		case 'faceDown':
			return each(s.to, (u) => (g.inst[u].faceDown = true), 'a card')
		case 'move': {
			// Rulebook, Move: when no destination is given, it goes to another area of your choice (along the way, or within reach of any Ranger)
			const dest: Record<number, { zone: 'reach' | 'along'; owner: number }> = {}
			if (!s.ranger && (!s.area || s.area === 'other') && nRangers(g) > 1) {
				const us = refs(g, s.to, job, key, `${title}: choose a card to move`)
				if (us === null) return 'wait'
				for (const u of us) {
					const i = g.inst[u]
					if (!i || (i.zone !== 'reach' && i.zone !== 'along')) continue
					const to: { zone: 'reach' | 'along'; owner: number }[] = []
					if (i.zone === 'reach') to.push({ zone: 'along', owner: r })
					for (let n = 0; n < nRangers(g); n++) {
						const k = (r + n) % nRangers(g)
						if (i.zone !== 'reach' || i.owner !== k) to.push({ zone: 'reach', owner: k })
					}
					const k = askNumber(g, job, `${key}d${u}`, `Move ${nameOf(g, u)} where?`, to.map((t) => (t.zone === 'along' ? 'Along the way' : `Within reach of ${rangerName(g, t.owner)}`)))
					if (k === null) return 'wait'
					dest[u] = to[k]
				}
			}
			return each(
				s.to,
				(u) => {
					const i = g.inst[u]
					let area = s.area
					if (area === 'sameAsThat') {
						const t = job.that?.[0] != null ? g.inst[job.that[0]] : null
						if (t) {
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
						moveCard(g, u, 'reach', R >= 0 ? R : others[0])
						return
					}
					if (dest[u]) {
						moveCard(g, u, dest[u].zone, dest[u].owner, s.noAmbush)
						return
					}
					if (!area || area === 'other') area = i.zone === 'reach' ? 'along' : 'reach'
					moveCard(g, u, area, i.zone === 'reach' && area === 'reach' ? (i.owner ?? r) : r, s.noAmbush)
				},
				'a card to move',
			)
		}
		case 'fatigue':
		case 'injury':
		case 'soothe':
		case 'heal':
		case 'drawRanger': {
			let who: number[] = s.who === 'each' ? g.rangers.map((_, k) => k) : s.who === 'that' ? whoseReach(g, job) : [r]
			if (s.who === 'onSelf') who = g.rangers.map((R, k) => (R.token != null && R.token === job.src ? k : -1)).filter((k) => k >= 0)
			if (s.who === 'choose' && g.rangers.length > 1) {
				const can = g.rangers.filter((R) => s.k !== 'heal' || R.injuries > 0).map((R) => R.roleUid)
				if (!can.length) return 'ok'
				const p = choose(g, job, key, can, 1, `${title}: which Ranger?`)
				if (!p) return 'wait'
				who = [g.rangers.findIndex((R) => R.roleUid === p[0])]
			}
			if (s.k === 'injury' && job.src != null && isPredator(g, job.src))
				for (const k of who.slice()) {
					const w = offerWhistle(g, job, `${key}/${k}`, `${rangerName(g, k)} would suffer an injury from ${nameOf(g, job.src)}.`)
					if (w === 'wait') return 'wait'
					if (w === 'cancel') who = who.filter((x) => x !== k)
				}
			for (const k of who) {
				const n = 'energy' in s.amt ? g.rangers[k].energy[s.amt.energy] : amount(g, s.amt, job, 'spirits' in s.amt || 'tale' in s.amt ? k : undefined)
				if (s.k === 'fatigue') sufferFatigue(g, k, n, job.title, false, fromPath(g, job.src))
				else if (s.k === 'injury') injure(g, k, n)
				else if (s.k === 'soothe') soothe(g, k, n)
				else if (s.k === 'heal') heal(g, k, n)
				else drawRanger(g, k, n)
			}
			return 'ok'
		}
		case 'drawPath':
			for (let k = 0; k < amount(g, s.amt, job); k++) drawPathCard(g, r)
			return 'ok'
		case 'scoutPath':
			return scout(g, job, key, 'path', g.pathDeck, amount(g, s.amt, job))
		case 'scoutRanger': {
			const v = scout(g, job, key, 'ranger', g.rangers[r].deck, amount(g, s.amt, job), s.drawAfter)
			if (v === 'ok' && s.drawAfter) drawRanger(g, r, s.drawAfter)
			return v
		}
		case 'scoutChallenge':
			if (!g.challenge.length) shuffleChallenge(g)
			return scout(g, job, key, 'challenge', g.challenge.map((c) => CHALLENGE[c].id), amount(g, s.amt, job))
		case 'fatiguesYou':
			return each(
				s.from,
				(u) => {
					if (!g.inst[u].exhausted) {
						sufferFatigue(g, r, presence(g, u), nameOf(g, u), false, fromPath(g, u))
						dangerous(g, r, u)
					}
				},
				'a card',
			)
		case 'rangerToken': {
			if (s.to.r === 'roleToken') {
				g.rangers[r].token = null
				log(g, `${rangerName(g, r)}'s Ranger token returns to their role.`)
				return 'ok'
			}
			return each(
				s.to,
				(u) => {
					for (const k of s.each ? g.rangers.map((_, k) => k) : [r]) {
						g.rangers[k].token = u
						log(g, `${rangerName(g, k)} moves their Ranger token to ${nameOf(g, u)}.`)
					}
				},
				'a card for your Ranger token',
			)
		}
		case 'guide':
			g.queue.unshift({ kind: 'guide', entry: s.entry, why: job.src != null && g.inst[job.src] ? nameOf(g, job.src) : job.title, pack: job.src != null && g.inst[job.src] ? card(g.inst[job.src].id).pack : undefined })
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
				} else putPathInPlay(g, id, r, 'finds')
				return 'ok'
			}
			log(g, `No ${s.f.words?.join(' or ') ?? 'card'} to find.`)
			return 'ok'
		}
		case 'searchSet': {
			const set = s.set.replace(/^the /i, '')
			const pool = s.random ? shuffle(setAll(g, set), g.rng) : setAll(g, set)
			// copies of each card already in use (path deck, discard, in play)
			const used = new Map<string, number>()
			for (const x of [...g.pathDeck, ...g.pathDiscard, ...Object.values(g.inst).map((i) => i.id)]) used.set(x, (used.get(x) ?? 0) + 1)
			const inUse = { has: (x: string) => (used.get(x) ?? 0) >= pool.filter((y) => y === x).length, add: (x: string) => used.set(x, (used.get(x) ?? 0) + 1) }
			for (let k = 0; k < (s.n ?? 1); k++) {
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
					job.that = [u]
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
				// Hidden Trail: "Clear [progress]: Attach this trail to the location." (instead of being discarded)
				if (i.clearing) {
					i.clearing = undefined
					i.progress = 0
					i.harm = 0
				}
				if (s.faceDown) {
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
			const gear = zoneCards(g, 'player', r).filter((i) => i.kind === 'ranger')
			if (!gear.length) return 'ok'
			const p = gear.length === 1 ? [gear[0].uid] : choose(g, job, key, gear.map((i) => i.uid), 1, `${title}: discard one of your gear`)
			if (!p) return 'wait'
			job.lastAmt = g.inst[p[0]].tokens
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
			endDay(g, s.reason)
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
			for (const sym of ['sun', 'mountain', 'crest'] as Sym[]) if (p.challenge[sym]) add.push({ ...job, title: `${nameOf(g, w)} ${SYM_LABEL[sym]}`, src: w, eff: p.challenge[sym]!, stage: 'cond', i: 0, picks: {} })
			g.jobs.splice(1, 0, ...add)
			return 'ok'
		}
		case 'clearTokens':
			for (const R of g.rangers) R.token = null
			log(g, 'All Ranger tokens are removed from the cards in play.')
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
			const inclement = g.weather.some((u) => g.inst[u] && traitsOf(g, u).includes('inclement'))
			const diff = td.inclement != null && inclement ? td.inclement : td.diff === 'X' ? 1 : td.diff
			const who = s.group ? (g.rangers[r].energy[td.aspect] > 0 ? r : g.rangers.findIndex((R) => R.energy[td.aspect] > 0)) : g.rangers[r].energy[td.aspect] > 0 ? r : -1
			if (who < 0) {
				log(g, `${s.group ? 'No Ranger has' : `${rangerName(g, r)} has no`} ${td.aspect} energy for ${td.name}: the test fails.`)
				if (td.fail) g.jobs.splice(1, 0, { ...job, eff: td.fail, stage: 'cond', i: 0, picks: {} })
				return 'ok'
			}
			g.fatiguedThisTest = 0
			g.lastTest = null
			g.progressTo = null
			log(g, `${nameOf(g, src!)}: ${s.group ? 'group test' : 'test'} ${td.name} (${td.aspect} + ${td.approach}), difficulty ${diff}.`)
			g.queue.unshift({ kind: 'test', ranger: who, src, test: s.i, target: null, aspect: td.aspect, approach: td.approach, name: td.name, diff, fatigued: 0, mt: s.i, group: s.group })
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
			// it was offered, but by now its card is exhausted, out of tokens or gone
			const aOk = !s.aIf || evalCond(g, s.aIf, job)
			const bOk = !s.bIf || evalCond(g, s.bIf, job)
			if (!ans && (!payable(g, s.a, r) || !aOk || !bOk)) {
				g.jobs.splice(1, 0, { ...job, eff: { text: '', pre: [], steps: payable(g, s.a, r) && aOk ? s.a : bOk ? s.b : [], auto: true }, stage: 'pre', i: 0, picks: {} })
				return 'ok'
			}
			if (!ans) {
				job.asked = undefined
				g.queue.unshift({ kind: 'ask', title: job.title, text: 'Choose one:', ranger: r, yes: s.la, no: s.lb })
				job.picks[key] = [-1]
				return 'wait'
			}
			const steps = job.asked === false ? s.b : s.a
			job.asked = undefined
			g.jobs.splice(1, 0, { ...job, title: job.title, eff: { text: '', pre: [], steps, auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'pickAspect': {
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'aspect', title, text: 'Choose an aspect.', ranger: r, options: ASPECTS.slice(), key })
				return 'wait'
			}
			if (job.src != null && g.inst[job.src]) g.inst[job.src].aspect = ASPECTS[p[0]]
			log(g, `${title}: ${ASPECTS[p[0]]} is chosen.`)
			return 'ok'
		}
		case 'useX': {
			const i = job.src != null ? g.inst[job.src] : null
			if (!i || i.tokens < 1) return 'stop'
			const pk = `${key}n`
			const what = (card(i.id).tokens?.name ?? 'tokens').toLowerCase()
			if (i.tokens > 1 && !job.picks[pk]) {
				job.picks[pk] = [-1]
				job.option = undefined
				const labels = Array.from({ length: i.tokens }, (_, k) => String(k + 1))
				g.queue.unshift({ kind: 'ask', title, text: `Use how many ${what}? (${job.eff.text})`, ranger: r, yes: labels[0], no: labels[1], options: labels })
				return 'wait'
			}
			const n = i.tokens > 1 ? Math.min(i.tokens, (job.option ?? 0) + 1) : 1
			job.option = undefined
			job.asked = undefined
			i.tokens -= n
			job.lastAmt = n
			usedToken(g, i.uid, r)
			log(g, `${n} ${what} used.`)
			return 'ok'
		}
		case 'exhaustUpTo': {
			const opts = inPlay(g).filter((i) => matches(g, i.uid, { words: ['being'], ready: true }, job)).map((i) => i.uid)
			const max = Math.min(opts.length, g.rangers[r].energy[s.aspect])
			if (!max) return 'ok'
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'choose', title, text: `Exhaust up to ${max} being${max > 1 ? 's' : ''}.`, options: opts, min: 0, max, key, ranger: r })
				return 'wait'
			}
			for (const u of p)
				if (g.inst[u]) {
					g.inst[u].exhausted = true
					log(g, `${nameOf(g, u)} is exhausted.`)
				}
			return 'ok'
		}
		case 'zeroPresence':
			return each(
				s.to,
				(u) => {
					g.zeroPresence = [...(g.zeroPresence ?? []), u]
					log(g, `${nameOf(g, u)}'s presence is 0 until the end of the turn.`)
				},
				'a being',
			)
		case 'spread': {
			const left = (job.picks[`${key}L`] ??= [job.effort])
			const turn = (job.picks[`${key}K`] ??= [0])
			while (left[0] > 0) {
				const opts = candidates(g, { words: ['being'] }, job).filter((u) => u !== job.target)
				const ck = `${key}c${turn[0]}`
				const nk = `${key}n${turn[0]}`
				if (!opts.length) break
				const c = job.picks[ck]
				if (!c) {
					g.queue.unshift({ kind: 'choose', title, text: `Move progress to which being? (${left[0]} left)`, options: opts, min: 0, max: 1, key: ck, ranger: r })
					return 'wait'
				}
				if (!c.length || !g.inst[c[0]]) break
				if (left[0] > 1 && !job.picks[nk]) {
					job.picks[nk] = [-1]
					job.option = undefined
					const labels = Array.from({ length: left[0] }, (_, k) => String(k + 1))
					g.queue.unshift({ kind: 'ask', title, text: `Move how much progress to ${nameOf(g, c[0])}?`, ranger: r, yes: labels[0], no: labels[1], options: labels })
					return 'wait'
				}
				const n = left[0] > 1 ? Math.min(left[0], (job.option ?? 0) + 1) : 1
				job.option = undefined
				job.asked = undefined
				addTokens(g, c[0], 'progress', n)
				left[0] -= n
				turn[0]++
			}
			return 'ok'
		}
		case 'energy': {
			let k = r
			if (s.who === 'choose' && nRangers(g) > 1) {
				const p = choose(g, job, `${key}w`, g.rangers.map((x) => x.roleUid), 1, `${title}: which Ranger?`)
				if (!p) return 'wait'
				k = g.rangers.findIndex((x) => x.roleUid === p[0])
			}
			const R = g.rangers[k]
			let a = s.aspect ?? (s.chosen && job.src != null ? g.inst[job.src]?.aspect : undefined)
			if (!a) {
				const opts = ASPECTS.filter((x) => s.gain || R.energy[x] > 0)
				if (!opts.length) {
					job.failed = true
					return 'stop'
				}
				const pick = job.picks[key]
				if (!pick) {
					g.queue.unshift({ kind: 'aspect', title: job.title, text: s.gain ? `Gain ${s.n} energy of which type?` : `Spend ${s.n} energy of which type?`, ranger: k, options: opts, key })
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
			// "from one machine to another": the second card can't be the first
			const that0 = job.that
			if (s.to.r === 'choose' && s.to.f.notThat) job.that = from
			const to = refs(g, s.to, job, key + 't', `${title}: move it to which card?`)
			job.that = that0
			if (to === null) return 'wait'
			if (!from.length || !to.length) return 'ok'
			if (s.what === 'progress' && progressBlocked(g, to[0])) {
				log(g, progressBlocked(g, to[0])!)
				return 'ok'
			}
			const n = Math.min(g.inst[from[0]][s.what], s.n ?? 999)
			g.inst[from[0]][s.what] -= n
			g.inst[to[0]][s.what] += n
			log(g, `${n} ${s.what} moved from ${nameOf(g, from[0])} to ${nameOf(g, to[0])}.`)
			return 'ok'
		}
		case 'extraPath':
			g.extraPath = (g.extraPath ?? 0) + s.n
			return 'ok'
		case 'unlock': {
			const lock = LOCK_ICON[s.icon]
			if (lock && !(g.unlocked ?? []).includes(lock)) g.unlocked = [...(g.unlocked ?? []), lock]
			if (lock) log(g, `Routes locked by the ${LOCK_NAME[lock]} icon can be traveled from ${nameOf(g, g.location)} today.`)
			return 'ok'
		}
		case 'exitNow': {
			if (g.story !== 'loa') return 'ok'
			const where = s.to.map((id) => card(id).name).join(' or ')
			if (job.asked == null) {
				g.queue.unshift({ kind: 'ask', title: s.why, text: `If the entry lets you, travel to ${where} right now (even past obstacles, using the ${TERRAINS[s.terrain] ?? s.terrain} terrain set)? The rest of this test isn't resolved.`, ranger: job.ranger, yes: `Travel to ${where}`, no: 'Stay and finish the test' })
				return 'wait'
			}
			if (!job.asked) return 'ok'
			// the remainder of this test isn't resolved: straight to the travel phase
			g.jobs = []
			g.queue = []
			g.dodge = []
			g.zeroPresence = []
			g.allLit = false
			for (const R of g.rangers) R.rested = true
			g.exits = [{ to: s.to, terrain: s.terrain, why: s.why, now: true, ignoreObstacles: true }]
			g.phase = 'travel'
			g.acting = null
			g.queue.push({ kind: 'travel' })
			log(g, `The Rangers can travel to ${where} now.`)
			return 'wait'
		}
		case 'glowUntil':
			return each(
				s.to,
				(u) => {
					g.litCards = [...(g.litCards ?? []), u]
					log(g, `${nameOf(g, u)} gains illumination until the end of the turn.`)
				},
				'a path card',
			)
		case 'sideShuffleIn': {
			const d = g.decks?.[s.deck]
			if (!d?.length) return 'ok'
			const mixed = shuffle(d, g.rng)
			const got = mixed.slice(0, s.n)
			g.decks![s.deck] = mixed.slice(s.n)
			g.pathDeck = shuffle([...g.pathDeck, ...got], g.rng)
			log(g, `${got.map((id) => card(id).name).join(', ')} ${got.length > 1 ? 'are' : 'is'} shuffled into the path deck.`)
			return 'ok'
		}
		case 'allLit':
			g.allLit = true
			log(g, 'All areas count as illuminated for the rest of this test.')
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
			const k = R.deck.findIndex((id) => fakeMatch(id, s.f))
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
		case 'stowMoment': {
			// Reverb Locket: "When you play this gear, attach a moment to it from your hand."
			const R = g.rangers[r]
			const opts = R.hand.map((_, k) => k).filter((k) => card(R.hand[k]).type === 'Moment')
			if (!opts.length || job.src == null || !g.inst[job.src]) return 'ok'
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title, text: 'Attach a moment from your hand.', ranger: r, key, from: 'hand', options: opts, optional: false })
				return 'wait'
			}
			const [id] = R.hand.splice(p[0], 1)
			const u = addInst(g, id, 'attached', r, 'ranger')
			g.inst[u].deckOf = r
			g.inst[u].attachedTo = job.src
			log(g, `${card(id).name} is attached to ${title}.`)
			return 'ok'
		}
		case 'takeAny': {
			const from = refs(g, { r: 'choose', f: s.f }, job, key, `${title}: discard ${s.what} from which card?`)
			if (from === null) return 'wait'
			if (!from.length) return 'stop'
			const i = g.inst[from[0]]
			const max = i[s.what]
			const pk = `${key}n`
			if (max > 1 && !job.picks[pk]) {
				job.picks[pk] = [-1]
				job.option = undefined
				const labels = Array.from({ length: max }, (_, k) => String(k + 1))
				g.queue.unshift({ kind: 'ask', title, text: `Discard how many ${s.what} from ${nameOf(g, i.uid)}?`, ranger: r, yes: labels[0], no: labels[1], options: labels })
				return 'wait'
			}
			const n = max > 1 ? Math.min(max, (job.option ?? 0) + 1) : max
			job.option = undefined
			job.asked = undefined
			i[s.what] -= n
			job.lastAmt = n
			log(g, `${n} ${s.what} removed from ${nameOf(g, i.uid)}.`)
			return 'ok'
		}
		case 'cardTest': {
			const t = parsedOf(s.id).tests[s.i]
			const opts = cardTestTargets(g, r, s.id, s.i)
			if (g.rangers[r].energy[t.aspect] < 1 || (opts && !opts.length)) {
				log(g, `${title}: the test can't be performed.`)
				return 'ok'
			}
			let target: number | null = null
			if (opts) {
				const p = opts.length === 1 ? opts : choose(g, job, key, opts, 1, `${title}: ${t.name} which card?`)
				if (!p) return 'wait'
				target = p[0]
			}
			const base = t.diff === 'X' ? (target != null ? Math.max(1, presence(g, target)) : 1) : t.diff
			log(g, `${rangerName(g, r)} performs ${t.name}${target != null ? ` on ${nameOf(g, target)}` : ''}.`)
			g.fatiguedThisTest = 0
			g.lastTest = null
			g.progressTo = null
			g.queue.unshift({ kind: 'test', ranger: r, src: null, test: s.i, target, aspect: t.aspect, approach: t.approach, name: t.name, diff: Math.max(0, base - easier(g, t.raw)), fatigued: 0, card: s.id })
			return 'pause'
		}
		case 'recall': {
			const R = g.rangers[r]
			const opts = recallable(g, r)
			if (!opts.length) {
				log(g, `${R.name} has no moment in their discard they can play.`)
				return 'ok'
			}
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title, text: 'Play which moment from your discard? You pay its cost in FOC.', ranger: r, key, from: 'discard', options: opts, optional: false })
				return 'wait'
			}
			const id = R.discard[p[0]]
			const cost = costOf(id) as number
			R.energy.FOC -= cost
			if (isManifestation(id)) payConduit(g, r)
			log(g, `${R.name} plays ${card(id).name} from their discard${cost ? ` (${cost} FOC)` : ''}.`)
			// what it does comes right after this step, before the turn ends
			const n0 = g.jobs.length
			playMoment(g, r, id)
			g.jobs.splice(1, 0, ...g.jobs.splice(n0))
			return 'ok'
		}
		case 'replicate': {
			const gear = replicable(g)
			if (!gear.length) return 'ok'
			const p = gear.length === 1 ? gear : choose(g, job, key, gear, 1, `${title}: copy which gear?`)
			if (!p) return 'wait'
			const abs = copyable(g, p[0])
			const pk = `${key}a`
			if (abs.length > 1 && !job.picks[pk]) {
				job.picks[pk] = [-1]
				job.option = undefined
				const labels = abs.map((a) => a.effect.text)
				g.queue.unshift({ kind: 'ask', title: `${title}: ${nameOf(g, p[0])}`, text: 'Which effect?', ranger: r, yes: labels[0], no: labels[1], options: labels })
				return 'wait'
			}
			const a = abs[job.option ?? (job.asked === false ? 1 : 0)] ?? abs[0]
			job.option = undefined
			job.asked = undefined
			log(g, `${nameOf(g, job.src!)} copies ${nameOf(g, p[0])}.`)
			g.jobs.splice(1, 0, { ...job, title: `${title}: ${nameOf(g, p[0])}`, src: p[0], eff: a.effect, that: null, stage: 'cond', i: 0, picks: {} })
			return 'ok'
		}
		case 'hurt':
			// turned down one prevention: any other one can still be offered
			if (s.what === 'fatigue') sufferFatigue(g, s.ranger ?? r, s.n, s.why, !s.skip, !!s.path, s.skip)
			else injure(g, s.ranger ?? r, s.n, !s.skip, s.skip)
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
			return scout(g, job, key, sideDeck(g, s.deck) ? `side:${s.deck}` : 'path', d, n)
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
			const n = Math.min(s.effort ? Math.max(0, job.effort) : s.n, R.fatigue.length)
			if (!n) return 'ok'
			R.deck = shuffle([...R.deck, ...R.fatigue.splice(R.fatigue.length - n, n)], g.rng)
			log(g, `${R.name} shuffles ${n} card${n > 1 ? 's' : ''} from their fatigue stack into their deck.`)
			return 'ok'
		}
		case 'stackDiscards': {
			// Rulebook: a moment is discarded after its instructions, so the one being resolved can't be chosen
			const skip = (R: Ranger, k: number) => R === g.rangers[r] && (k === R.discard.lastIndexOf(s.not) || (R.discard.at(-1) === RECALL && k === R.discard.length - 1))
			let left = s.n
			const order = g.rangers.map((_, k) => (r + k) % nRangers(g))
			for (const k of order) {
				const R = g.rangers[k]
				const opts = R.discard.map((_, j) => j).filter((j) => s.types.includes(card(R.discard[j]).type) && !skip(R, j))
				const pk = `${key}/${k}`
				if (!left || !opts.length) continue
				if (!job.picks[pk]) {
					g.queue.unshift({ kind: 'pickHand', title, text: `Choose up to ${Math.min(left, opts.length)} from ${nRangers(g) > 1 ? `${R.name}'s` : 'your'} discard for ${nRangers(g) > 1 ? 'their' : 'your'} fatigue stack. The first one you tap ends up on top.`, ranger: r, of: k, key: pk, from: 'discard', options: opts, optional: true, max: Math.min(left, opts.length) })
					return 'wait'
				}
				left -= job.picks[pk].length
			}
			for (const k of order) {
				const R = g.rangers[k]
				const p = (job.picks[`${key}/${k}`] ?? []).filter((j) => j >= 0)
				if (!p.length) continue
				const ids = p.map((j) => R.discard[j])
				R.discard = R.discard.filter((_, j) => !p.includes(j))
				R.fatigue.push(...ids.reverse())
				log(g, `${ids.map((id) => card(id).name).join(', ')} go${ids.length > 1 ? '' : 'es'} from ${R.name}'s discard on top of their fatigue stack.`)
			}
			return 'ok'
		}
		case 'deckToFatigue': {
			const R = g.rangers[r]
			if (!R.deck.length) return 'ok'
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title, text: 'Choose any number of cards from your deck for your fatigue stack. The first one you tap ends up on top.', ranger: r, key, from: 'deck', options: R.deck.map((_, k) => k), optional: true, max: R.deck.length })
				return 'wait'
			}
			const got = p.filter((k) => k >= 0)
			const ids = got.map((k) => R.deck[k])
			R.deck = shuffle(R.deck.filter((_, k) => !got.includes(k)), g.rng)
			R.fatigue.push(...ids.reverse())
			log(g, `${R.name} places ${ids.length} card${ids.length === 1 ? '' : 's'} from their deck on top of their fatigue stack and shuffles the rest.`)
			return 'ok'
		}
		case 'asRanger': {
			const can = g.rangers.map((_, k) => k).filter((k) => (s.need === 'gear' ? equippedGear(g, k).length : attachable(g, k).length) > 0)
			if (!can.length) return 'ok'
			const p = can.length === 1 ? [g.rangers[can[0]].roleUid] : choose(g, job, key, can.map((k) => g.rangers[k].roleUid), 1, `${title}: which Ranger?`)
			if (!p) return 'wait'
			const k = g.rangers.findIndex((x) => x.roleUid === p[0])
			g.jobs.splice(1, 0, { ...job, ranger: k, eff: { text: '', pre: [], steps: s.steps, auto: true }, stage: 'pre', i: 0, picks: {} })
			return 'ok'
		}
		case 'swapGear': {
			const R = g.rangers[r]
			const gone = job.picks[`${key}x`]
			if (!gone) {
				const p = job.picks[key]
				if (!p) {
					g.queue.unshift({ kind: 'choose', title, text: `${R.name}: discard which gear to find another one in your deck? (or none)`, options: equippedGear(g, r), min: 0, max: 1, key, ranger: r })
					return 'wait'
				}
				if (!p.length) return 'ok'
				discardCard(g, p[0])
				job.picks[`${key}x`] = [1]
			}
			const opts = R.deck.map((_, k) => k).filter((k) => card(R.deck[k]).type === 'Gear')
			const q = job.picks[`${key}g`]
			if (opts.length && !q) {
				g.queue.unshift({ kind: 'pickHand', title, text: `${R.name}: equip which gear from your deck?`, ranger: r, key: `${key}g`, from: 'deck', options: opts, optional: false })
				return 'wait'
			}
			if (q) {
				const [id] = R.deck.splice(q[0], 1)
				if (/\bUnique\b/.test((card(id).text?.split('\n')[0] ?? '').replace(/<[^>]+>/g, ''))) for (const o of zoneCards(g, 'player', r)) if (o.id === id) removeInst(g, o.uid, 'discard')
				g.inst[addInst(g, id, 'player', r, 'ranger')].deckOf = r
				log(g, `${R.name} finds ${card(id).name} in their deck and equips it.`)
			} else log(g, `${R.name} finds no gear in their deck.`)
			R.deck = shuffle(R.deck, g.rng)
			if (equipUsed(g, r) > 5) {
				g.queue.unshift({ kind: 'equip', ranger: r })
				return 'pause'
			}
			return 'ok'
		}
		case 'playAttachment': {
			const R = g.rangers[r]
			const opts = attachable(g, r)
			const p = job.picks[key]
			if (!p) {
				if (!opts.length) return 'ok'
				g.queue.unshift({ kind: 'pickHand', title, text: `${R.name}: play which attachment from your discard? You pay its cost.`, ranger: r, key, from: 'discard', options: opts, optional: true })
				return 'wait'
			}
			if (p[0] == null || p[0] < 0) return 'ok'
			const id = R.discard[p[0]]
			const c = card(id)
			const seek = seeks(id)
			let target: number | null = null
			if (!seek) {
				const hosts = attachHosts(g, r, id)
				const t = hosts.length === 1 ? hosts : choose(g, job, `${key}t`, hosts, 1, `Attach ${c.name} to which card?`)
				if (!t) return 'wait'
				target = t[0]
			}
			const cost = costOf(id) as number
			R.energy[c.aspect ?? 'AWA'] -= cost
			if (isManifestation(id)) payConduit(g, r)
			R.discard.splice(p[0], 1)
			log(g, `${R.name} plays ${c.name} from their discard${cost ? ` (${cost} ${c.aspect})` : ''}.`)
			layAttachment(g, r, id, target)
			return 'ok'
		}
		case 'spreadOne': {
			const from = refs(g, { r: 'choose', f: { words: ['being'], prog: 1 } }, job, key, `${title}: move progress from which being?`)
			if (from === null) return 'wait'
			if (!from.length) return 'stop'
			const b = g.inst[from[0]]
			const opts = inPlay(g)
				.filter((i) => i.uid !== b.uid && (i.kind === 'location' || (threshold(g, i.uid, 'prog') ?? 0) !== 0) && !(isPathMoment(i.id) && i.attachedTo == null) && progressBlocked(g, i.uid) == null)
				.map((i) => i.uid)
			const p = job.picks[`${key}s`]
			if (opts.length && !p) {
				const max = Math.min(b.progress, opts.length)
				g.queue.unshift({ kind: 'choose', title, text: `Move 1 progress from ${nameOf(g, b.uid)} to each of which cards?`, options: opts, min: 0, max, key: `${key}s`, ranger: r })
				return 'wait'
			}
			for (const u of p ?? []) {
				if (!g.inst[u] || b.progress < 1) continue
				b.progress--
				g.inst[u].progress++
				log(g, `1 progress moved from ${nameOf(g, b.uid)} to ${nameOf(g, u)}.`)
			}
			return 'ok'
		}
		case 'resolveChal': {
			let u = job.that?.[0]
			if (!s.all) {
				const c = refs(g, { r: 'choose', f: { words: ['being'], chal: true } }, job, key, `${title}: resolve a challenge effect on which being?`)
				if (c === null) return 'wait'
				u = c[0]
			}
			if (u == null || !g.inst[u] || (s.done && clearsBy(g, g.inst[u]) != null)) return 'ok'
			const effs = SYMS.flatMap((y) => challengeEffects(g, u!, y).map((e, n) => ({ y, e, id: `${y}${n}` }))).filter((x) => !s.done?.includes(x.id))
			if (!effs.length) return 'ok'
			const k = effs.length === 1 ? 0 : askNumber(g, job, `${key}e`, `Resolve which of ${nameOf(g, u)}'s challenge effects${s.all ? ' first' : ''}?`, effs.map((x) => `[${x.y}] ${x.e.text}`))
			if (k === null) return 'wait'
			const x = effs[k]
			const next: Job[] = [{ ...job, title: `${nameOf(g, u)} ${SYM_LABEL[x.y]}`, src: u, that: null, target: null, eff: x.e, chal: true, forced: true, stage: 'cond', i: 0, picks: {} }]
			if (s.all && effs.length > 1) next.push({ ...job, that: [u], eff: { text: '', pre: [], steps: [{ ...s, when: undefined, done: [...(s.done ?? []), x.id] }], auto: true }, stage: 'pre', i: 0, picks: {} })
			g.jobs.splice(1, 0, ...next)
			return 'ok'
		}
		case 'divideSoothe': {
			const t = refs(g, { r: 'choose', f: { words: ['trail'], prog: 1, loc: true } }, job, key, `${title}: which trail?`)
			if (t === null) return 'wait'
			if (!t.length) return 'ok'
			let left = g.inst[t[0]].progress
			const who = g.rangers.map((_, k) => (r + k) % nRangers(g)).filter((k) => g.rangers[k].fatigue.length)
			const share: number[] = []
			for (const [n, k] of who.entries()) {
				const F = g.rangers[k].fatigue.length
				const others = who.slice(n + 1).reduce((x, j) => x + g.rangers[j].fatigue.length, 0)
				// everything that can be soothed is; the choice is who gets it
				const lo = Math.max(0, Math.min(F, left - others))
				const hi = Math.min(F, left)
				const v = lo === hi ? lo : askNumber(g, job, `${key}/${k}`, `${rangerName(g, k)} soothes how much? (${left} to divide)`, Array.from({ length: hi - lo + 1 }, (_, j) => String(hi - j)))
				if (v === null) return 'wait'
				share[k] = lo === hi ? lo : hi - v
				left -= share[k]
			}
			for (const k of who) soothe(g, k, share[k])
			return 'ok'
		}
		case 'usePresence': {
			const i = job.src != null ? g.inst[job.src] : null
			if (!i) return 'stop'
			const u = refs(g, { r: 'choose', f: { path: true, ready: true, maxPresence: i.tokens } }, job, key, `${title}: exhaust which card? (it costs its presence)`)
			if (u === null) return 'wait'
			if (!u.length) return 'stop'
			const n = presence(g, u[0])
			i.tokens -= n
			if (n) usedToken(g, i.uid, r)
			log(g, `${n} ${(card(i.id).tokens?.name ?? 'tokens').toLowerCase()} used.`)
			job.that = u
			return 'ok'
		}
		case 'allFlat':
			g.flatUntil = { uids: inPlay(g).map((i) => i.uid), turns: 2 }
			log(g, 'Every card in play has presence 0 until the end of the next turn.')
			return 'ok'
		case 'redistribute': {
			const turn = (job.picks[`${key}K`] ??= [0])
			for (;;) {
				const all = candidates(g, s.f, job)
				const from = all.filter((u) => g.inst[u].progress > 0)
				if (!from.length || all.length < 2) return 'ok'
				const k = `${key}/${turn[0]}`
				const a = job.picks[`${k}a`]
				if (!a) {
					g.queue.unshift({ kind: 'choose', title, text: 'Move progress from which card? (or stop)', options: from, min: 0, max: 1, key: `${k}a`, ranger: r })
					return 'wait'
				}
				if (!a.length) return 'ok'
				const to = all.filter((u) => u !== a[0] && progressBlocked(g, u) == null)
				if (!to.length) return 'ok'
				const b = choose(g, job, `${k}b`, to, 1, `Move progress from ${nameOf(g, a[0])} to which card?`)
				if (!b) return 'wait'
				const n = askNumber(g, job, `${k}n`, `Move how much progress from ${nameOf(g, a[0])} to ${nameOf(g, b[0])}?`, Array.from({ length: g.inst[a[0]].progress }, (_, j) => String(j + 1)))
				if (n === null) return 'wait'
				g.inst[a[0]].progress -= n + 1
				g.inst[b[0]].progress += n + 1
				log(g, `${n + 1} progress moved from ${nameOf(g, a[0])} to ${nameOf(g, b[0])}.`)
				turn[0]++
			}
		}
		case 'pickPath': {
			const pile = [...g.pathDeck, ...g.pathDiscard]
			const opts = pile.map((_, k) => k).filter((k) => !isPathMoment(pile[k]) && fakeMatch(pile[k], s.f))
			if (!opts.length) {
				log(g, `No ${s.f.words?.join(' or ') ?? 'card'} to find.`)
				return 'ok'
			}
			const p = job.picks[key]
			if (!p) {
				g.queue.unshift({ kind: 'pickHand', title, text: `Put which ${s.f.words?.join(' or ') ?? 'card'} into play?`, ranger: r, key, from: 'path', options: opts, optional: false })
				return 'wait'
			}
			const id = pile[p[0]]
			if (p[0] < g.pathDeck.length) g.pathDeck.splice(p[0], 1)
			else g.pathDiscard.splice(p[0] - g.pathDeck.length, 1)
			g.pathDeck = shuffle(g.pathDeck, g.rng)
			putPathInPlay(g, id, r, 'finds')
			return 'ok'
		}
		case 'toCollection': {
			const i = job.src != null ? g.inst[job.src] : null
			if (!i) return 'ok'
			const k = i.deckOf ?? r
			log(g, `${nameOf(g, i.uid)} returns to ${rangerName(g, k)}'s collection.`)
			if (i.id === LINGERING) g.treated = [...(g.treated ?? []), k]
			removeInst(g, i.uid, 'collection')
			return 'ok'
		}
		case 'playFound': {
			// play the card a search just added to your hand (Call Upon the Spirits)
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
			return 'ok'
		}
		case 'manual':
			if (!s.text.trim()) return 'ok'
			g.queue.unshift({ kind: 'manual', title: job.title, text: s.text, ranger: r })
			return 'pause'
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
			if (job.chal && (!si || (!job.forced && si.exhausted && (si.kind === 'path' || si.kind === 'ranger')))) {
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
			job.stage = 'pre'
			job.i = 0
		}
		if (job.chal && job.stage === 'pre' && job.i === 0) {
			// Calming Presence: "Before a challenge effect on the attached card would resolve, you may discard 2[progress] from it to cancel the effect."
			const v = offerCancel(g, job)
			if (v === 'wait') return
			if (v === 'cancel') {
				g.jobs.shift()
				continue
			}
		}
		const list = job.stage === 'pre' ? job.eff.pre : job.eff.steps
		if (job.i >= list.length) {
			if (job.stage === 'pre') {
				if (job.failed) {
					log(g, `${job.title}: that couldn't be done, so nothing more happens.`)
					g.jobs.shift()
					continue
				}
				job.stage = 'steps'
				job.i = 0
				if (job.chal) {
					g.chalResolved = (g.chalResolved ?? 0) + 1
					harmonize(g, job)
				}
				continue
			}
			g.jobs.shift()
			checkClears(g)
			continue
		}
		const key = `${job.stage}:${job.i}`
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

/** Calming Presence (2 progress from the card) and Nidocyte Sentinel (1 alarm): ask before the challenge effect resolves. */
function offerCancel(g: Game, job: Job): 'wait' | 'cancel' | 'go' {
	const h = job.src != null ? g.inst[job.src] : null
	if (!h) return 'go'
	const need = (a: Inst) => Number(flat(a.id).match(/Before a challenge effect on the attached card would resolve, you may discard (\d+)\[progress\] from it to cancel the effect/i)?.[1] ?? 0)
	const alarm = (a: Inst) => /Use 1 \w+: When a challenge effect on the attached being would resolve, cancel that effect/i.test(flat(a.id))
	const can = (a: Inst) => (need(a) > 0 && h.progress >= need(a)) || (alarm(a) && a.tokens > 0)
	const cost = (a: Inst) => (alarm(a) ? `use 1 ${(card(a.id).tokens?.name ?? 'token').toLowerCase().replace(/s$/, '')}` : `discard ${need(a)} progress`)
	if (job.guardAsked) {
		job.guardAsked = false
		const yes = job.asked !== false
		job.asked = undefined
		const a = g.inst[job.guards!.at(-1)!]
		if (yes && a && can(a)) {
			if (alarm(a)) {
				a.tokens--
				log(g, `${nameOf(g, a.uid)} (${cost(a)}) cancels the effect.`)
			} else {
				h.progress -= need(a)
				log(g, `${need(a)} progress discarded from ${nameOf(g, h.uid)}: ${nameOf(g, a.uid)} cancels the effect.`)
			}
			return 'cancel'
		}
	}
	const next = attachments(g, h.uid).find((a) => !a.faceDown && !job.guards?.includes(a.uid) && can(a))
	if (!next) return 'go'
	job.guards = [...(job.guards ?? []), next.uid]
	job.guardAsked = true
	job.asked = undefined
	g.queue.unshift({ kind: 'ask', title: job.title, text: job.eff.text, ranger: next.deckOf ?? job.ranger, yes: `${nameOf(g, next.uid)}: ${cost(next)} to cancel this`, no: 'Let it resolve' })
	return 'wait'
}
/** Harmonize: "After a challenge effect on the attached being resolves, the Ranger that played this card gains 1 energy of any type." */
function harmonize(g: Game, job: Job) {
	if (job.src == null) return
	// Tracked: "After a challenge effect on the attached being resolves, add 1 track."
	for (const a of attachments(g, job.src)) if (!a.faceDown && /After a challenge effect on the attached being resolves, add 1 track/i.test(flat(a.id))) addTokens(g, a.uid, 'tokens', 1)
	for (const a of attachments(g, job.src))
		if (!a.faceDown && a.deckOf != null && /After a challenge effect on the attached being resolves, the Ranger that played this card gains 1 energy of any type/i.test(flat(a.id)))
			g.jobs.splice(1, 0, { ...job, title: nameOf(g, a.uid), src: null, ranger: a.deckOf, chal: undefined, guards: undefined, that: null, eff: { text: '', pre: [], steps: [{ k: 'energy', n: 1, gain: true }], auto: true }, stage: 'pre', i: 0, picks: {} })
}

// ---------------------------------------------------------------- Paratrepsis Whistle, Functional Replica

const LOCKET = '01005'
const RECALL = '01006'
const REPLICA = '01013'
const WHISTLE = '01023'
const gearInPlay = (g: Game) => Object.values(g.inst).filter((i) => i.kind === 'ranger' && i.zone === 'player' && !i.faceDown && i.attachedTo == null)
const isPredator = (g: Game, u: number) => !!g.inst[u] && traitsOf(g, u).includes('predator')
/** Functional Replicas that can be used now. */
const replicas = (g: Game) => gearInPlay(g).filter((i) => i.id === REPLICA && !i.exhausted && i.tokens > 0)
/** A whistle that can be blown now (or a Functional Replica copying one). */
function whistleFor(g: Game): number | null {
	const ws = gearInPlay(g).filter((i) => i.id === WHISTLE)
	if (!ws.length) return null
	return ws.find((i) => !i.exhausted && i.tokens > 0)?.uid ?? replicas(g)[0]?.uid ?? null
}
const SAFEGUARD = '01074'
/** Is this the doing of a Ranger (their card or the result of their test), not of a path card? */
const byRanger = (g: Game, job: Job) => !!job.mine || job.src == null || ['ranger', 'role'].includes(g.inst[job.src]?.kind ?? '')
/** The first Ranger from `from` on who can play Safeguard now (-1: nobody). */
const safeguards = (g: Game, from: number) => g.rangers.findIndex((_, k) => k >= from && momentSources(g, k).some((m) => m.id === SAFEGUARD))
/** Safeguard: "When … [harm] would be added to a being, cancel that effect. Suffer 1 injury." */
function offerSafeguard(g: Game, job: Job, key: string, what: string): 'wait' | 'cancel' | 'go' {
	const ks = `${key}s`
	let p = job.picks[ks]
	if (p && p[1] == null) {
		const yes = job.asked !== false
		job.asked = undefined
		const m = yes ? momentSources(g, p[0]).find((x) => x.id === SAFEGUARD) : undefined
		p[1] = m && payFor(g, p[0], m.id, m.via) ? 1 : 0
		if (p[1]) {
			log(g, `${nameOf(g, job.src!)}: the harm is canceled.`)
			g.jobs.splice(1, 0, { ...job, title: card(SAFEGUARD).name, src: null, ranger: p[0], chal: undefined, that: null, eff: { text: 'Suffer 1 injury.', pre: [], steps: [{ k: 'injury', amt: { n: 1 } }], auto: true }, stage: 'pre', i: 0, picks: {} })
		}
	}
	if (p?.[1]) return 'cancel'
	const k = safeguards(g, p ? p[0] + 1 : 0)
	if (k < 0) return 'go'
	p = job.picks[ks] = [k]
	job.asked = undefined
	g.queue.unshift({ kind: 'ask', title: card(SAFEGUARD).name, text: what, ranger: k, yes: `${rangerName(g, k)} plays ${card(SAFEGUARD).name}: cancel that, suffer 1 injury`, no: 'Let it happen' })
	return 'wait'
}
/** Harm added by a predator: its own effect, or "add [harm] to this being equal to that predator's presence". */
function harmByPredator(g: Game, s: Extract<Step, { k: 'addTok' | 'remTok' }>, job: Job): boolean {
	if (job.src == null) return false
	if (g.inst[job.src]?.kind === 'path' && isPredator(g, job.src)) return true
	return 'presence' in s.amt && s.amt.presence === 'that' && !!job.that?.some((u) => isPredator(g, u))
}
/** "When a Ranger would suffer an injury from a predator or [harm] would be added to a being by a predator, cancel that effect." */
function offerWhistle(g: Game, job: Job, key: string, what: string): 'wait' | 'cancel' | 'go' {
	const k = `${key}w`
	const p = job.picks[k]
	if (!p) {
		const w = whistleFor(g)
		if (w == null) return 'go'
		job.picks[k] = [w]
		job.asked = undefined
		g.queue.unshift({ kind: 'ask', title: nameOf(g, w), text: what, ranger: g.inst[w].owner ?? job.ranger, yes: `Use ${nameOf(g, w)}: cancel that`, no: 'Let it happen' })
		return 'wait'
	}
	if (p[1] == null) {
		const w = g.inst[p[0]]
		const yes = job.asked !== false && !!w && !w.exhausted && w.tokens > 0
		job.asked = undefined
		p[1] = yes ? 1 : 0
		if (yes) {
			w.exhausted = true
			w.tokens--
			usedToken(g, w.uid, w.owner ?? job.ranger)
			log(g, `${rangerName(g, w.owner ?? job.ranger)} uses ${nameOf(g, w.uid)}: that is canceled.`)
		}
	}
	return p[1] ? 'cancel' : 'go'
}
/** Abilities of a gear a Functional Replica can resolve at any time. */
const copyable = (g: Game, uid: number) => P(g, uid).abilities.filter((a) => (a.kind === 'exhaust' || a.kind === 'use') && !a.timing && !/\(use X\b|^Use X\b/i.test(a.text))
const replicable = (g: Game) => gearInPlay(g).filter((i) => i.id !== REPLICA && i.id !== LOCKET && copyable(g, i.uid).length).map((i) => i.uid)

// ---------------------------------------------------------------- moments: from hand, from the discard (Perfect Recall), from a Reverb Locket

export const isManifestation = (id: string) => /\bManifestation\b/.test(flat(id).split('.')[0])
const conduitFor = (g: Game, r: number) => zoneCards(g, 'player', r).find((i) => /\bConduit\b/.test(card(i.id).text?.split('\n')[0] ?? '') && i.tokens > 0)
function payConduit(g: Game, r: number) {
	const c = conduitFor(g, r)
	if (!c) return
	c.tokens--
	fire(g, { e: 'conduit', ranger: r, n: 1 })
}
/** Does playing this card ask how much to pay? (Perfect Recall's X is the cost of the moment you choose.) */
export const asksX = (id: string) => costOf(id) === 'X' && id !== RECALL

interface MomentSrc {
	id: string
	/** Unique name for this way of playing it. */
	key: string
	/** Only one of the ways that share a group can be used. */
	group: string
	cost: number
	aspect: Aspect
	via?: Via
	label: string
}
/** Every moment a Ranger could play in response to something, and where from. */
function momentSources(g: Game, k: number): MomentSrc[] {
	const R = g.rangers[k]
	const out: MomentSrc[] = []
	const num = (id: string) => (typeof card(id).cost === 'number' ? (card(id).cost as number) : 0)
	R.hand.forEach((id, h) => {
		if (card(id).type === 'Moment') out.push({ id, key: `h${k}:${h}`, group: `h${k}:${h}`, cost: num(id), aspect: card(id).aspect ?? 'AWA', label: card(id).name })
	})
	if (R.hand.includes(RECALL))
		for (const id of new Set(R.discard)) if (card(id).type === 'Moment' && id !== RECALL && costOf(id) !== 'X') out.push({ id, key: `r${k}:${id}`, group: `r${k}`, cost: num(id), aspect: 'FOC', via: { v: 'recall' }, label: `${card(id).name} (${card(RECALL).name})` })
	for (const i of gearInPlay(g))
		if (i.id === LOCKET && i.owner === k && !i.exhausted && i.tokens > 0)
			for (const a of attachments(g, i.uid)) if (card(a.id).type === 'Moment' && a.id !== RECALL) out.push({ id: a.id, key: `l${i.uid}`, group: `l${i.uid}`, cost: num(a.id), aspect: card(a.id).aspect ?? 'AWA', via: { v: 'locket', uid: i.uid }, label: `${card(a.id).name} (${card(LOCKET).name})` })
	return out.filter((m) => R.energy[m.aspect] >= m.cost && (!isManifestation(m.id) || !!conduitFor(g, k)))
}
/** Pay for a moment and put it where it goes (false: it can't be played any more). */
function payFor(g: Game, k: number, id: string, via?: Via, x = 0): boolean {
	const R = g.rangers[k]
	const cost = costOf(id) === 'X' ? x : (costOf(id) as number)
	const a = via?.v === 'recall' ? 'FOC' : (card(id).aspect ?? 'AWA')
	if (R.energy[a] < cost || (isManifestation(id) && !conduitFor(g, k))) return false
	if (via?.v === 'locket') {
		const l = g.inst[via.uid]
		if (!l || l.exhausted || l.tokens < 1) return false
		l.exhausted = true
		l.tokens--
		usedToken(g, l.uid, k)
	} else {
		const play = via ? RECALL : id
		const at = R.hand.indexOf(play)
		if (at < 0 || (via && !R.discard.includes(id))) return false
		R.hand.splice(at, 1)
		R.discard.push(play)
	}
	R.energy[a] -= cost
	if (isManifestation(id)) payConduit(g, k)
	log(g, `${R.name} plays ${card(id).name}${via ? ` with ${card(via.v === 'locket' ? LOCKET : RECALL).name}` : ''}${cost ? ` (${cost} ${a})` : ''}.`)
	return true
}
/** Cards a moment's own test can interact with (null: it doesn't need one). Weapons can't affect friendly cards. */
function cardTestTargets(g: Game, r: number, id: string, i: number): number[] | null {
	const to = parsedOf(id).tests[i].success.steps.flatMap((s) => (s.k === 'addTok' && s.to.r === 'choose' ? [s.to] : []))[0]
	if (!to || to.r !== 'choose') return null
	const weapon = /\bWeapon\b/.test(card(id).traits ?? '')
	return inPlay(g)
		.map((x) => x.uid)
		.filter((u) => matches(g, u, to.f, null) && !(weapon && has(g, u, 'Friendly')) && blockedBy(g, r, u) == null)
}
/** "Reduce the difficulty of this test by 1 for each flora in play." */
function easier(g: Game, raw: string): number {
	const m = raw.match(/Reduce the difficulty of this test by 1 for each (\w+) in play/i)
	return m ? inPlay(g).filter((i) => matches(g, i.uid, { words: [m[1].toLowerCase()] }, null)).length : 0
}
/** Why a moment can't be played now, once `cost` of `aspect` is paid (null: it can). */
function momentProblem(g: Game, r: number, id: string, cost: number, aspect: Aspect): string | null {
	const R = g.rangers[r]
	const nm = card(id).name
	if (isManifestation(id) && !conduitFor(g, r)) return 'A manifestation needs a token on one of your equipped conduits.'
	const tests = parsedOf(id).tests
	for (let i = 0; i < tests.length; i++) {
		const t = tests[i]
		if (R.energy[t.aspect] - (t.aspect === aspect ? cost : 0) < 1) return `${nm}'s test needs at least 1 ${t.aspect} energy.`
		if (cardTestTargets(g, r, id, i)?.length === 0) return `There is nothing to use ${nm} on.`
	}
	const some = (f: Filter) => inPlay(g).some((i) => matches(g, i.uid, f, null))
	if (id === RECALL && !recallable(g, r).length) return 'There is no moment in your discard you can play now.'
	if (id === '01015' && !zoneCards(g, 'player', r).some((i) => i.kind === 'ranger')) return `${nm} needs one of your equipped gear.`
	if (id === '01044' && !some({ words: ['trail'], prog: 1, loc: true })) return `${nm} needs a trail with progress on it.`
	if ((id === '01015' || id === '01044') && !some({ words: ['being'], notFriendly: true })) return `There is no being to use ${nm} on.`
	const being = { words: ['being'] }
	const type = (k: number, ts: string[], own = false) => g.rangers[k].discard.some((x, j) => ts.includes(card(x).type) && !(own && j === g.rangers[k].discard.lastIndexOf(id)))
	const none: Record<string, () => string | false> = {
		'01002': () => !g.rangers.some((_, k) => type(k, ['Moment', 'Attribute'], k === r && !R.hand.includes(id))) && 'There are no moments or attributes in any discard.',
		'01010': () => !g.rangers.some((_, k) => equippedGear(g, k).length) && `${nm} needs an equipped gear to discard.`,
		'01014': () => !g.rangers.some((_, k) => attachable(g, k).length) && 'No Ranger has an attachment in their discard they can play now.',
		'01021': () => !some({ ...being, zone: 'reach' }) && `${nm} needs a being within reach.`,
		'01024': () => !some({ ...being, prog: 1 }) && `${nm} needs a being with progress on it.`,
		'01025': () => !some({ ...being, harm: 1 }) && !g.rangers.some((x) => x.injuries > 0) && 'No being has harm on it and no Ranger is injured.',
		'01041': () => !some({ words: ['obstacle'], ready: true }) && 'There is no ready obstacle in play.',
		'01050': () => !some({ words: ['trail'], prog: 1, loc: true }) && `${nm} needs a trail with progress on it.`,
		'01076': () => !some({ ...being, ready: true }) && `${nm} needs a ready being.`,
		'01091': () => !some({ ...being, path: true }) && 'There is no being in play.',
		'01215': () => !some({ words: ['flora'] }) && `${nm} needs a flora in play.`,
		'01214': () => (!equippedGear(g, r).some((u) => traitsOf(g, u).includes('weapon')) ? `${nm} needs an equipped weapon.` : !some({ ...being, notFriendly: true }) && `There is no being to use ${nm} on.`),
		'01216': () => !some({ words: ['trail'], loc: true }) && 'There is no trail in play.',
		'01217': () => !some(being) && 'There is no being in play.',
		'01225': () => !some(being) && 'There is no being in play.',
		'01230': () => !g.rangers.some((x) => x.fatigue.length) && 'No Ranger has any fatigue.',
	}
	const no = none[id]?.()
	if (no) return no
	if (id === '01035' && !some({ words: ['flora'], room: true })) return `${nm} needs a flora that can take harm.`
	return null
}
/** Moments in the discard that Perfect Recall can play on your turn (responses are offered at their own time). */
function recallable(g: Game, r: number): number[] {
	const R = g.rangers[r]
	return R.discard.map((_, k) => k).filter((k) => {
		const id = R.discard[k]
		const cost = costOf(id)
		return card(id).type === 'Moment' && id !== RECALL && cost !== 'X' && !isResponse(id) && R.energy.FOC >= cost && momentProblem(g, r, id, cost, 'FOC') == null
	})
}
/** Carry out a moment that has been paid for. */
function playMoment(g: Game, r: number, id: string) {
	const c = card(id)
	for (const i of zoneCards(g, 'player', r))
		if (/After you play a moment, soothe 1 fatigue/i.test(flat(i.id))) addJob(g, { title: nameOf(g, i.uid), eff: effectOf('Soothe 1 fatigue.'), src: i.uid, ranger: r })
	if (id === RECALL) addJob(g, { title: c.name, eff: { text: '', pre: [], steps: [{ k: 'recall' }], auto: true }, src: null, ranger: r })
	else {
		const p = parsedOf(id)
		const effs: Effect[] = p.choice
			? [p.choice]
			: [...p.abilities.filter((a) => a.kind !== 'other').map((a) => a.effect), ...p.other.filter((l) => !/^(Manifestation|Choose one|Objective)\b/i.test(l)).map((l) => effectOf(l.replace(/^Response:\s*When [^,]+,\s*/i, '')))]
		for (const e of effs) addJob(g, { title: c.name, eff: e, src: null, ranger: r })
		p.tests.forEach((_, i) => addJob(g, { title: c.name, eff: { text: '', pre: [], steps: [{ k: 'cardTest', id, i }], auto: true }, src: null, ranger: r }))
	}
	fire(g, { e: 'play', ranger: r, type: 'moment', target: null })
}
/** Reverb Locket: "Play the attached moment as if it were in your hand." */
function playLocket(g: Game, r: number, uid: number, useRole?: boolean): string | null {
	const l = g.inst[uid]
	if (l.exhausted) return `${nameOf(g, uid)} is already exhausted.`
	if (l.tokens < 1) return `${nameOf(g, uid)} has no tokens left.`
	const a = attachments(g, uid).find((x) => card(x.id).type === 'Moment')
	if (!a) return `No moment is attached to ${nameOf(g, uid)}.`
	const c = card(a.id)
	if (isResponse(a.id)) return `${c.name} is a response: the game offers it when its moment comes.`
	const cost = costOf(a.id) === 'X' ? 0 : (costOf(a.id) as number)
	const aspect = c.aspect ?? 'AWA'
	if (g.rangers[r].energy[aspect] < cost) return `${c.name} costs ${cost} ${aspect} energy.`
	const no = momentProblem(g, r, a.id, cost, aspect)
	if (no) return no
	const err = beginTurn(g, r, useRole)
	if (err) return err
	payFor(g, r, a.id, { v: 'locket', uid })
	playMoment(g, r, a.id)
	addJob(g, SYS('endTurn', r))
	return null
}

function sysJob(g: Game, job: Job) {
	switch (job.sys) {
		case 'finishTest':
			if (job.challenge != null && CHALLENGE[job.challenge].reshuffle) {
				shuffleChallenge(g)
				log(g, 'The challenge deck is reshuffled.')
			}
			// Scepter of Harmony: "After you perform a test in which no challenge effects were resolved, add 1 song to this conduit."
			if (!g.chalResolved)
				for (const i of zoneCards(g, 'player', job.ranger)) if (/After you perform a test in which no challenge effects were resolved, add 1 \w+ to this conduit/i.test(flat(i.id))) addTokens(g, i.uid, 'tokens', 1)
			g.dodge = []
			g.testing = false
			if (!job.noTurn) g.zeroPresence = []
			g.fatiguedThisTest = 0
			g.allLit = false
			if (!job.noTurn) endTurn(g, job.ranger)
			return
		case 'restEnd':
		case 'restDone':
			// whatever happens "when you rest" comes first
			if (g.jobs.length) addJob(g, job)
			else if (job.sys === 'restEnd') restEnd(g, job.ranger)
			else restDone(g, job.ranger)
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
			const n0 = g.jobs.length
			drawPathCard(g, job.ranger)
			g.jobs.unshift(...g.jobs.splice(n0))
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
			if (on.fromPath && !(ev.e === 'wouldFatigue' && ev.path)) return false
			return !on.minN || ev.n >= on.minN
		case 'wouldInjury':
			return !on.other || ev.ranger !== ctl
		case 'clear':
			if (on.by && on.by !== ev.how) return false
			if (on.path && g.inst[ev.uid]?.kind !== 'path') return false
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
type Offer = { src: number | null; id: string; ctl: number; a: Ability; moment: boolean; /** Pays for it instead of the card itself (Functional Replica). */ pay?: number; via?: Via }
function offers(g: Game, ev: Ev): Offer[] {
	const out: Offer[] = []
	for (const i of Object.values(g.inst)) {
		// a moment attached to a Reverb Locket isn't in play itself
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
			if ((a.kind === 'exhaust' || a.kind === 'use') && a.use && i.tokens < a.use) continue
			out.push({ src: i.uid, id: i.id, ctl, a, moment: false })
		}
	}
	// Functional Replica: the timed abilities of any equipped gear, paid with the replica
	for (const rep of replicas(g))
		for (const i of gearInPlay(g)) {
			if (i.id === REPLICA || isDeployed(i.id) || rep.owner == null) continue
			for (const a of P(g, i.uid).abilities) {
				if ((a.kind !== 'exhaust' && a.kind !== 'use') || !a.timing || /\(use X\b|^Use X\b/i.test(a.text)) continue
				if (timingOf(a.timing)?.some((on) => onMatches(g, on, ev, i.uid, rep.owner!))) out.push({ src: i.uid, id: i.id, ctl: rep.owner, a: { ...a, kind: 'exhaust', use: 1 }, moment: false, pay: rep.uid })
			}
		}
	g.rangers.forEach((_, k) => {
		const seen = new Set<string>()
		for (const m of momentSources(g, k)) {
			const one = m.id + (m.via?.v ?? '')
			if (!isResponse(m.id) || seen.has(one)) continue
			seen.add(one)
			if (ev.e === 'success' && SUCCESS_RESPONSE.test(flat(m.id))) continue
			for (const a of parsedOf(m.id).abilities) {
				if (a.kind !== 'response' || !a.timing) continue
				if (timingOf(a.timing)?.some((on) => onMatches(g, on, ev, null, k))) out.push({ src: null, id: m.id, ctl: k, a, moment: true, via: m.via })
			}
		}
	})
	return out
}
function offerJob(g: Game, o: Offer, ev: Ev, prefix: Step[] = [], declineTo: Step[] = []): NewJob {
	const pay: Step[] = o.moment ? [{ k: 'payMoment', id: o.id, ranger: o.ctl, via: o.via }] : o.a.kind === 'exhaust' || o.a.kind === 'use' ? [{ k: 'payCard', uid: o.pay ?? o.src!, exhaust: o.a.kind === 'exhaust', use: o.a.use ?? 0 }] : []
	const body = [...pay, ...prefix, ...o.a.effect.pre, ...o.a.effect.steps]
	// Rulebook, Response: responses on cards in play must resolve if possible (unless they say "may"); moments from hand and costs are a choice
	const optional = o.moment || o.a.kind === 'exhaust' || o.a.kind === 'use' || /\byou may\b/i.test(o.a.text) || declineTo.length > 0
	const name = o.pay != null ? `${nameOf(g, o.pay)} as ${card(o.id).name}` : o.via ? `${card(o.id).name} (${card(o.via.v === 'locket' ? LOCKET : RECALL).name})` : card(o.id).name
	const short = o.a.effect.text.length > 90 ? o.a.effect.text.slice(0, 88) + '…' : o.a.effect.text
	const steps: Step[] = optional ? [{ k: 'either', a: body, b: declineTo, la: `${o.moment ? 'Play' : 'Use'} ${name}: ${short}`, lb: declineTo.length ? 'Take it' : 'Not now' }] : body
	const target = 'target' in ev ? ev.target : 'uid' in ev ? ev.uid : null
	const theirs = /^(they|that ranger)\b/i.test(o.a.effect.text) ? ev.ranger : o.ctl
	const effort = 'effort' in ev ? ev.effort : 'n' in ev ? ev.n : 0
	return { title: name, eff: { text: o.a.text, cond: o.a.effect.cond, pre: [], steps, auto: true }, src: o.src, ranger: theirs, effort, target, that: target != null && g.inst[target] ? [target] : null }
}
/** Something happened: offer each Ranger card that responds to it. */
export function fire(g: Game, ev: Ev) {
	if (g.ended) return
	for (const o of offers(g, ev)) addJob(g, offerJob(g, o, ev))
}
/** "When you would suffer …, … to prevent it": offer the prevention before it happens. */
function offerPrevention(g: Game, ev: Ev, hurt0: Extract<Step, { k: 'hurt' }>): boolean {
	const nameKey = (o: Offer) => `${o.src ?? o.id}:${o.ctl}:${o.pay ?? o.via?.v ?? ''}`
	const all = offers(g, ev).filter((o) => !hurt0.skip?.includes(nameKey(o)))
	/** What happens if this one is turned down: the same, without offering it again. */
	const without = (o: Offer): typeof hurt0 => ({ ...hurt0, ranger: ev.ranger, skip: [...(hurt0.skip ?? []), nameKey(o)] })
	if (ev.e === 'wouldFatigue') {
		const R = g.rangers[ev.ranger]
		for (const o of all) {
			const hurt = without(o)
			const t = o.a.text
			const pay: Step[] = o.a.kind === 'exhaust' || o.a.kind === 'use' ? [{ k: 'payCard', uid: o.pay ?? o.src!, exhaust: o.a.kind === 'exhaust', use: o.a.use ?? 0 }] : []
			const nm = card(o.id).name
			// Songweave Mantle
			if (/discard a card from your hand\. If you do, either prevent 1 of that fatigue or, if you have 5 or more fatigue, prevent all of it/i.test(t) && R.hand.length) {
				const left = R.fatigue.length >= 5 ? 0 : ev.n - 1
				const a: Step[] = [...pay, { k: 'handToFatigue', to: 'discard' }, { k: 'note', text: `${nm} prevents ${left ? 1 : 'all of the'} fatigue.` }, ...(left ? [{ ...hurt, n: left } as Step] : [])]
				addJob(g, { title: nm, eff: { text: t, pre: [], steps: [{ k: 'either', a, b: [hurt], la: `Use ${nm}: discard a card to prevent ${left ? '1' : 'all'} of ${ev.n} fatigue`, lb: 'Take it' }], auto: true }, src: o.src, ranger: o.ctl }, 'front')
				return true
			}
			// Thoroughly Prepared: "When a Ranger would suffer 1 or more fatigue, they soothe that amount of fatigue instead."
			if (o.moment && /they soothe that amount of fatigue instead/i.test(t)) {
				const who = ev.ranger === o.ctl ? 'you soothe' : `${R.name} soothes`
				const a: Step[] = [{ k: 'payMoment', id: o.id, ranger: o.ctl, via: o.via }, { k: 'soothe', amt: { n: ev.n } }]
				const src = momentSources(g, o.ctl).find((m) => m.id === o.id && m.via?.v === o.via?.v)
				addJob(g, { title: nm, eff: { text: t, pre: [], steps: [{ k: 'either', a, b: [hurt], la: `${rangerName(g, o.ctl)} plays ${nm} (${src?.cost ?? 1} ${src?.aspect ?? 'SPI'}): ${who} ${ev.n} fatigue instead`, lb: `Suffer ${ev.n} fatigue` }], auto: true }, src: null, ranger: ev.ranger }, 'front')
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
	const os = all.filter((o) => /\bto prevent (it|that)|^cancel that effect/i.test(o.a.effect.text) || /\bprevent (it|that)|reduce the (?:amount of )?fatigue suffered to 0/i.test(o.a.text))
	if (!os.length) return false
	const o = os[0]
	const hurt = without(o)
	// the cost is whatever comes before "to prevent"; the effect is the prevention itself
	const cost = o.a.effect.text
		.replace(/^cancel that effect\.\s*/i, '')
		.replace(/^reduce the (?:amount of )?fatigue suffered to 0\.?$/i, '')
		.replace(/,?\s*(?:to )?prevent (?:it|that [^.]*|all of it)\.?.*$/i, '')
		.trim()
	const steps = cost ? effectOf(cost).steps : []
	if (steps.some((x) => x.k === 'manual')) return false
	for (const x of steps)
		if (x.k === 'remTok' && 'n' in x.amt) {
			const need = x.amt.n
			const pool = x.to.r === 'self' ? [o.src!] : x.to.r === 'choose' ? inPlay(g).filter((i) => matches(g, i.uid, (x.to as { f: Filter }).f, null)).map((i) => i.uid) : []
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

export function canTakeTurn(g: Game, r: number): string | null {
	if (g.phase !== 'turns') return 'It is not the Ranger turns phase.'
	if (g.queue.length || g.jobs.length) return 'Finish the current step first.'
	if (g.rangers[r].rested) return `${rangerName(g, r)} has rested this round.`
	const others = g.rangers.filter((x, k) => k !== r && !x.rested).length
	if (g.lastTurn === r && others > 0 && !g.inst[g.rangers[r].roleUid].exhausted) return 'role'
	if (g.lastTurn === r && others > 0) return `Another Ranger must take a turn first (${rangerName(g, r)}'s role is already exhausted).`
	return null
}
function beginTurn(g: Game, r: number, useRole?: boolean): string | null {
	const why = canTakeTurn(g, r)
	if (why === 'role') {
		if (!useRole) return 'Exhaust your role to take a second turn in a row.'
		g.inst[g.rangers[r].roleUid].exhausted = true
		log(g, `${rangerName(g, r)} exhausts their role to take another turn.`)
		fire(g, { e: 'exhaustRole', ranger: r })
	} else if (why) return why
	g.acting = r
	return null
}
function endTurn(g: Game, r: number) {
	g.lastTurn = r
	g.acting = null
	g.litCards = []
	g.zeroPresence = []
	if (g.flatUntil && --g.flatUntil.turns <= 0) g.flatUntil = undefined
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
	for (const i of inPlay(g)) {
		if (g.rangers[r].spiritspeak && !isSpirit(g, i.uid)) continue
		if (i.zone === 'player' && i.owner !== r) continue
		if (i.zone === 'attached' && i.attachedTo != null && g.inst[i.attachedTo]?.zone === 'player' && g.inst[i.attachedTo]?.owner !== r) continue
		P(g, i.uid).tests.forEach((t, k) => {
			if (t.gate && !gateOpen(g, i.uid, r, t.gate)) return
			out.push({ src: i.uid, test: k, name: t.name, aspect: t.aspect, approach: t.approach, diff: t.diff, needsTarget: aimAt(g, r, i.uid, k) ? 'card' : null })
		})
	}
	return out
}
/** Legacy of the Ancestors: is a test that a card only "gains" available now? */
export function gateOpen(g: Game, uid: number, r: number, gate: string): boolean {
	if (/is illuminated/i.test(gate)) return illuminated(g, uid)
	if (/While your \[ranger\] is on this/i.test(gate)) return g.rangers[r].token === uid
	const rec = gate.match(/If (?:the )?([A-Z][A-Z' ]+[A-Z])\b/)
	if (rec) return (g.events ?? []).some((e) => e.toUpperCase() === rec[1].toUpperCase() || e.toUpperCase() === `THE ${rec[1].toUpperCase()}`)
	return true
}
export function commonTargetOk(g: Game, key: string, uid: number): boolean {
	if (!g.inst[uid]) return false
	const ty = typeOf(g, uid)
	if (key === 'influence') return ty === 'Feature' || ty === 'Being'
	if (key === 'commune') return isSpirit(g, uid)
	// Stewards of the Valley: common tests can't interact with spirits
	if (isSpirit(g, uid)) return false
	// Legacy of the Ancestors: Untraversable (Rift in the Artery, The Ferrymen) — unless your token is on it
	if (key === 'traverse') return (ty === 'Feature' || ty === 'Location') && !(has(g, uid, 'Untraversable') && !g.rangers.some((R) => R.token === uid))
	if (key === 'connect') {
		if (ty === 'Being') return !has(g, uid, 'Disconnected')
		// The Ferrymen: "Rangers can Connect with features that have the Mycelial keyword." Ghost in the Mycelia: "You can Connect with flora features."
		if (ty !== 'Feature') return false
		const texts = inPlay(g).map((i) => normalizedSide(i))
		if (has(g, uid, 'Mycelial') && texts.some((t) => /Rangers can Connect with features that have the Mycelial keyword/i.test(t))) return true
		return traitsOf(g, uid).includes('flora') && texts.some((t) => /You can Connect with flora features/i.test(t))
	}
	if (key === 'avoid') return ty === 'Being'
	return false
}

/** What a gear's own test interacts with (null: nothing in play). Rulebook: a test on a card in your player area interacts with the card it affects. */
function gearAim(g: Game, src: number, t: TestDef): Filter | null {
	if (g.inst[src]?.zone !== 'player' || g.inst[src].kind !== 'ranger') return null
	if (t.target) return t.target
	const s = t.success.steps.find((x) => (x.k === 'addTok' || x.k === 'remTok' || x.k === 'exhaust') && x.to.r === 'choose')
	const f = s && 'to' in s && (s.to as Ref).r === 'choose' ? (s.to as Extract<Ref, { r: 'choose' }>).f : null
	return f && !f.mine && f.words?.length && f.words.every((w) => w.split(' ').length <= 2) ? f : null
}
/** Cards a gear's test can be aimed at (null: it isn't aimed at a card). */
export function aimAt(g: Game, r: number, src: number, i: number): number[] | null {
	const t = P(g, src).tests[i]
	const f = t ? gearAim(g, src, t) : null
	if (!f) return null
	const weapon = traitsOf(g, src).includes('weapon')
	return inPlay(g).map((x) => x.uid).filter((u) => matches(g, u, f, { src, ranger: r, target: null, that: null }) && !(weapon && has(g, u, 'Friendly')) && (dodgesAll(t) || blocked(g, r, u, src, i) == null))
}
/** Wrist-mounted Darter: "Whether you succeed or fail, dodge all cards between you and that being." */
const dodgesAll = (t: TestDef) => /dodge all cards between you and that \w+/i.test(t.raw)
/** The obstacle that stops this test, unless there are enough ways to dodge (rulebook: a dodged obstacle doesn't block). */
function blocked(g: Game, r: number, target: number | null, src: number | null, test: number | string): number | null {
	const obs = between(g, r, target).filter((u) => has(g, u, 'Obstacle'))
	if (!obs.length) return null
	const t = typeof test === 'string' ? baseTests(g, r).find((x) => x.key === test) : src != null ? P(g, src).tests[test] : undefined
	if (!t) return obs[0]
	const o = testOptions(g, { kind: 'test', ranger: r, src, test, target, aspect: t.aspect, approach: t.approach, name: t.name, diff: 0, fatigued: 0 })
	const any = (o.dodgeRole != null ? 1 : 0) + o.responses.reduce((n, x) => n + (x.kind === 'dodge' && g.rangers[r].energy[x.aspect] - (x.aspect === t.aspect ? 1 : 0) >= x.cost ? (x.n ?? 1) : 0), 0) + o.extras.reduce((n, x) => n + (x.among ? 0 : x.dodge), 0)
	const area = new Set(o.extras.flatMap((x) => (x.dodge && x.among) || []))
	return obs.filter((u) => !area.has(u)).length <= any ? null : obs[0]
}

function startTest(g: Game, it: Extract<Intent, { t: 'test' }>): string | null {
	const r = it.ranger
	let aspect: Aspect, approach: string, name: string, diff: number | 'X'
	let target = it.target ?? null
	if (typeof it.test === 'string') {
		const t = baseTests(g, r).find((x) => x.key === it.test)
		if (!t) return g.rangers[r].spiritspeak ? 'While spiritspeaking you can only perform Spirit Speaker tests.' : 'Unknown test.'
		;({ aspect, approach, name, diff } = t)
		if (t.targets && target == null) return `Choose a ${t.targets} first.`
		if (t.targets && !commonTargetOk(g, t.key, target!)) return `${name} needs a ${t.targets}.`
	} else {
		if (it.src == null || !g.inst[it.src]) return 'That card is no longer in play.'
		const si = g.inst[it.src]
		// Rulebook, Tests: any card in play except cards in other Rangers' player areas
		if (si.zone === 'player' && si.owner != null && si.owner !== r) return `${nameOf(g, it.src)} is in ${rangerName(g, si.owner)}'s player area.`
		const t = P(g, it.src).tests[it.test]
		if (!t) return 'Unknown test.'
		;({ aspect, approach, name, diff } = t)
		if (t.needs && !inPlay(g).some((i) => matches(g, i.uid, t.needs!.f, null))) return t.needs.why
		if (target == null && g.inst[it.src].zone !== 'player') target = it.src
		if (target == null) {
			const at = aimAt(g, r, it.src, it.test)
			if (at && !at.length) return `There is nothing you can use ${name} on.`
			if (at && at.length > 1) return `Choose the card to use ${name} on.`
			if (at) target = at[0]
		} else if (target !== it.src) {
			const f = gearAim(g, it.src, t)
			if (f && !matches(g, target, f, { src: it.src, ranger: r, target: null, that: null })) return `${name} can't be used on ${nameOf(g, target)}.`
		}
		if (t.use && g.inst[it.src].tokens < t.use) return `${nameOf(g, it.src)} has no tokens left to use.`
	}
	if (g.rangers[r].energy[aspect] < 1) return `${rangerName(g, r)} needs at least 1 ${aspect} energy.`
	// Rulebook, Friendly: a weapon can't affect a friendly card
	if (typeof it.test === 'number' && it.src != null && target != null && target !== it.src && traitsOf(g, it.src).includes('weapon') && has(g, target, 'Friendly')) return `${nameOf(g, it.src)} is a weapon: it can't affect ${nameOf(g, target)} (friendly).`
	const all = typeof it.test === 'number' && it.src != null && target !== it.src && dodgesAll(P(g, it.src).tests[it.test])
	const free = all ? between(g, r, target) : undefined
	const ob = all ? null : blocked(g, r, target, it.src, it.test)
	if (ob != null) return `${nameOf(g, ob)} (obstacle) is in the way.`
	const err = beginTurn(g, r, it.useRole)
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
	// "Reduce the difficulty of this test by 1 for each flora in play." (The Brilliant Gardener)
	let less = 0
	if (typeof it.test === 'number' && it.src != null) {
		less = easier(g, P(g, it.src).tests[it.test].raw)
		// The Spiral Stairway: "If this feature is illuminated, decrease the difficulty of this test by 2."
		const lit = P(g, it.src).tests[it.test].raw.match(/If this \w+ is illuminated, decrease the difficulty of this test by (\d+)/i)
		if (lit && illuminated(g, it.src)) less += Number(lit[1])
	}
	log(g, `${rangerName(g, r)} performs ${name}${target != null ? ` on ${nameOf(g, target)}` : ''}.`)
	g.fatiguedThisTest = 0
	g.lastTest = null
	g.progressTo = null
	g.queue.unshift({ kind: 'test', ranger: r, src: it.src, test: it.test, target, aspect, approach, name, diff: Math.max(0, (diff === 'X' ? x : diff) - less), fatigued: 0, ...(free?.length ? { free } : {}) })
	return null
}

// ---------------------------------------------------------------- things you can add to a test

export interface TestOptions {
	inWay: number[]
	fatigue: number
	dodgeRole: number | null
	greaves: { uid: number; max: number } | null
	boosts: { uid: number; label: string }[]
	swap: { uid: number; to: Aspect } | null
	responses: { hand: number; id: string; label: string; cost: number; aspect: Aspect; kind: 'dodge' | 'success'; n?: number; text?: string }[]
	versatile: number[]
	/** Optional things that add effort or dodges (Stewards of the Valley cards and the like). */
	extras: {
		key: string
		label: string
		effort: number
		dodge: number
		pay: (g: Game) => void
		/** Only one extra of a group can be used. */
		group?: string
		/** Energy it costs (it can't also be committed). */
		cost?: { ranger: number; aspect: Aspect; n: number }
		/** It can only dodge these cards. */
		among?: number[]
		/** Hand card it uses up (it can't also be committed). */
		hand?: { ranger: number; id: string }
		/** Happens only if the test succeeds. */
		won?: (g: Game) => void
		/** Happens only if the test fails (Translocator). */
		lost?: (g: Game) => void
		/** For each challenge card drawn (Rod of the Clouds). */
		drawn?: (g: Game, c: (typeof CHALLENGE)[number]) => void
		/** What Should Never Be: keep drawing until there is a +1 in the used aspect. */
		redraw?: boolean
	}[]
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
/** Cards worth dodging, in the order dodges go to them: obstacles first (the test can't go past one that isn't dodged), then by presence. */
export function dodgeOrder(g: Game, cards: number[]): number[] {
	const ob = (u: number) => (has(g, u, 'Obstacle') ? 1 : 0)
	return cards.filter((u) => !has(g, u, 'Friendly') || ob(u)).sort((a, b) => ob(b) - ob(a) || presence(g, b) - presence(g, a))
}
/** Cards dodged by extras that only dodge in one area (Local Fare, Root Snare). */
export function areaDodges(cards: number[], xs: TestOptions['extras']): number[] {
	const out: number[] = []
	for (const x of xs) if (x.among) out.push(...cards.filter((u) => x.among!.includes(u) && !out.includes(u)).slice(0, x.dodge))
	return out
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
function testExtras(g: Game, pr: Extract<import('./types').Prompt, { kind: 'test' }>): Pick<TestOptions, 'extras' | 'mods'> {
	const r = pr.ranger
	const extras: TestOptions['extras'] = []
	const mods: TestOptions['mods'] = []
	const tArea = pr.target != null && g.inst[pr.target] ? areaOf(g, pr.target) : null
	// Aid of the Ancestors: "Commit 1 effort to all tests that interact with this being."
	if (pr.target != null) for (const a of attachments(g, pr.target)) if (/Commit 1 effort to all tests that interact with this being/i.test(flat(a.id))) mods.push({ label: nameOf(g, a.uid), effort: 1 })
	// Legacy of the Ancestors locations
	const loc = g.inst[g.location]
	if (loc) {
		const lt = flat(loc.id)
		const lname = nameOf(g, g.location)
		const isCommon = typeof pr.test === 'string'
		// Inverted Forest: "When you perform a common test, if your [ranger] is on this location, commit 1 effort."
		if (isCommon && /When you perform a common test, if your \[ranger\] is on this location, commit 1 effort/i.test(lt) && g.rangers[r].token === g.location) mods.push({ label: lname, effort: 1 })
		// Drenching Chamber: "When a ranger performs a Traverse test on this location, they may spend 1 energy of any type … to commit 1 effort."
		if (pr.test === 'traverse' && pr.target === g.location && /performs a Traverse test on this location, they may spend 1 energy of any type/i.test(lt)) {
			const R = g.rangers[r]
			const a = ASPECTS.filter((x) => x !== pr.aspect).sort((x, y) => R.energy[y] - R.energy[x])[0]
			if (R.energy[a] > 0) extras.push({ key: `loc${g.location}`, label: `${lname}: spend 1 ${a} for +1 effort`, effort: 1, dodge: 0, pay: (g) => (g.rangers[r].energy[a] -= 1) })
		}
	}
	const hurting = between(g, r, pr.target).filter((u) => !pr.free?.includes(u) && ((!has(g, u, 'Friendly') && presence(g, u) > 0) || has(g, u, 'Obstacle'))).sort((a, b) => presence(g, b) - presence(g, a))
	const reps = replicas(g)
	for (const i of Object.values(g.inst)) {
		if (i.faceDown || i.kind !== 'ranger' || card(i.id).type === 'Moment') continue
		const t = flat(i.id)
		const nm = nameOf(g, i.uid)
		// Deployed gear: "When you perform an Avoid test, reduce your effort by 1. When you perform a Traverse test, commit 1 effort."
		if (i.zone === 'player' && i.owner === r && !i.exhausted && isDeployed(i.id)) {
			for (const m of t.matchAll(/When you perform an? (\w+) test, (reduce your effort by|commit) (\d+)(?: effort)?/gi))
				if (m[1].toLowerCase() === pr.name.toLowerCase()) mods.push({ label: nm, effort: /reduce/i.test(m[2]) ? -Number(m[3]) : Number(m[3]) })
			const em = t.match(/Use (\d+) \w+: When a Ranger performs a test that is on a being, commit (\d+) effort/i)
			if (em && i.tokens >= Number(em[1]) && pr.src != null && g.inst[pr.src] && typeOf(g, pr.src) === 'Being')
				extras.push({ key: `u${i.uid}`, label: `${nm}: +${em[2]} effort (use ${em[1]})`, effort: Number(em[2]), dodge: 0, pay: (g) => (g.inst[i.uid].tokens -= Number(em[1])) })
		}
		// Masterwork: "When a Ranger performs a test from the attached gear, commit 1 effort."
		if (i.attachedTo != null && pr.src === i.attachedTo && /When a Ranger performs a test from the attached gear, commit 1 effort/i.test(t)) mods.push({ label: nm, effort: 1 })
		// Effects paid with a token and/or by exhausting the card, or with a Functional Replica's charge if it is a gear
		const paid = (exhaust: boolean, use: number, x: { what: string; effort?: number; dodge?: number; lost?: (g: Game) => void }) => {
			const own = !(exhaust && i.exhausted) && i.tokens >= use ? [i.uid] : []
			const cost = use ? ` (use 1 ${(card(i.id).tokens?.name ?? 'token').toLowerCase().replace(/s$/, '')})` : ''
			for (const u of [...own, ...(i.zone === 'player' ? reps.filter((q) => i.owner !== r || q.owner === r || !x.dodge).map((q) => q.uid) : [])])
				extras.push({
					key: `u${i.uid}/${u}`,
					// this effect once per test, and each card pays once
					group: u === i.uid ? `u${i.uid}` : `u${u}`,
					label: u === i.uid ? `${nm}: ${x.what}${cost}` : `${nameOf(g, u)} as ${nm}: ${x.what} (use 1 charge)`,
					effort: x.effort ?? 0,
					dodge: x.dodge ?? 0,
					pay: (g) => {
						const c = g.inst[u]
						if (exhaust || u !== i.uid) c.exhausted = true
						if (use || u !== i.uid) {
							c.tokens--
							usedToken(g, u, c.owner ?? r)
						}
					},
					lost: x.lost,
				})
		}
		// Tracked; Field Journal, Memorill Sketchpad; Harvest Crown
		if (/Use 1 \w+: When a Ranger performs a test, commit 1 effort/i.test(t)) paid(false, 1, { what: '+1 effort', effort: 1 })
		if (/Use 1 \w+: When a Ranger interacts with a feature, commit 1 effort/i.test(t) && pr.target != null && g.inst[pr.target] && typeOf(g, pr.target) === 'Feature') paid(false, 1, { what: '+1 effort', effort: 1 })
		if (/Exhaust: When a Ranger performs a Connect test that interacts with a human, commit 2 effort/i.test(t) && pr.name === 'Connect' && pr.target != null && g.inst[pr.target] && traitsOf(g, pr.target).includes('human')) paid(true, 0, { what: '+2 effort', effort: 2 })
		// Translocator
		if (i.owner === r && hurting.length && /When you perform a test, dodge each card in play\. If you fail that test, suffer 1 injury/i.test(t))
			paid(true, 1, { what: 'dodge every card; 1 injury if you fail', dodge: 99, lost: (g) => addJob(g, { title: nm, eff: effectOf('Suffer 1 injury.'), src: null, ranger: r }) })
		// Scuttler Tunnel
		if (i.deckOf === r && g.rangers[r].token === i.uid && /if your \[ranger\] is on this feature, add 1 ?\[harm\] to it to dodge each card in the same area/i.test(t)) {
			const among = hurting.filter((u) => areaOf(g, u) === areaOf(g, i.uid))
			if (among.length) extras.push({ key: `u${i.uid}`, label: `${nm}: 1 harm on it to dodge ${among.map((u) => nameOf(g, u)).join(', ')}`, effort: 0, dodge: among.length, among, pay: (g) => addTokens(g, i.uid, 'harm', 1, r) })
		}
		// Rod of the Clouds
		if (i.zone === 'player' && i.owner === r && /Before you draw a challenge card, name a challenge icon; if that icon is on the drawn card, add 1 \w+ to this conduit/i.test(t))
			for (const sym of ['sun', 'mountain', 'crest'] as Sym[])
				extras.push({ key: `u${i.uid}:${sym}`, group: `u${i.uid}`, label: `${nm}: name ${SYM_LABEL[sym]} ${sym} (1 vision if it is drawn)`, effort: 0, dodge: 0, pay: () => {}, drawn: (g, c) => c.symbol === sym && addTokens(g, i.uid, 'tokens', 1) })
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
	// Root Snare: "they may discard 1 or more [progress] from the attached feature to dodge an equal number of cards in the same area"
	for (const i of Object.values(g.inst)) {
		const h = i.attachedTo != null ? g.inst[i.attachedTo] : null
		if (!h || i.faceDown || !/they may discard 1 or more \[progress\] from the attached feature to dodge an equal number of cards in the same area/i.test(flat(i.id))) continue
		const among = hurting.filter((u) => areaOf(g, u) === areaOf(g, h.uid))
		for (let n = 1; n <= Math.min(among.length, h.progress); n++)
			extras.push({ key: `u${i.uid}:${n}`, group: `u${i.uid}`, label: `${nameOf(g, i.uid)}: discard ${n} progress from ${nameOf(g, h.uid)} to dodge ${among.slice(0, n).map((u) => nameOf(g, u)).join(', ')}`, effort: 0, dodge: n, among, pay: (g) => takeProgress(g, [h.uid], n) })
	}
	// Response moments in any Ranger's hand (or played with Perfect Recall / a Reverb Locket)
	g.rangers.forEach((R, k) => {
		momentSources(g, k).forEach((ms) => {
			const { id, cost, aspect: a, via } = ms
			const t = flat(id)
			const c = { name: ms.label }
			const use = { key: ms.key, group: ms.group, cost: { ranger: k, aspect: a, n: cost }, hand: via?.v === 'locket' ? undefined : { ranger: k, id: via ? RECALL : id } }
			const by = k !== r ? ` (${R.name})` : ''
			const pay = (g: Game) => {
				if (!payFor(g, k, id, via)) return
				const RR = g.rangers[k]
				if (via?.v !== 'locket' && /add this moment back to your hand instead/i.test(t) && g.rangers[r].fatigue.length >= 5) {
					RR.discard.splice(RR.discard.lastIndexOf(id), 1)
					RR.hand.push(id)
					log(g, `${card(id).name} comes back to ${RR.name}'s hand.`)
				}
			}
			// Local Fare
			if (/^Response: When a Ranger performs a test, they may add 1\[harm\] to a flora to dodge each being in the same area as that flora/i.test(t))
				for (const f of inPlay(g).filter((x) => matches(g, x.uid, { words: ['flora'] }, null))) {
					const among = hurting.filter((u) => typeOf(g, u) === 'Being' && areaOf(g, u) === areaOf(g, f.uid))
					if (among.length) extras.push({ ...use, key: `${ms.key}:${f.uid}`, label: `Play ${c.name}${by}: 1 harm on ${nameOf(g, f.uid)} to dodge ${among.map((u) => nameOf(g, u)).join(', ')} (${cost} ${a})`, effort: 0, dodge: among.length, among, pay: (g) => { pay(g); addTokens(g, f.uid, 'harm', 1, k) } })
				}
			// Breathe Into It
			if (k === r && /^Response: When you perform a test, discard any number of cards from your fatigue stack to commit 1 effort to that test for every 2/i.test(t))
				for (let n = 1; n <= Math.floor(R.fatigue.length / 2); n++)
					extras.push({ ...use, key: `${ms.key}:${n}`, label: `Play ${c.name}: discard ${2 * n} cards from your fatigue stack for +${n} (${cost} ${a})`, effort: n, dodge: 0, pay: (g) => {
						pay(g)
						const RR = g.rangers[k]
						RR.discard.push(...RR.fatigue.splice(Math.max(0, RR.fatigue.length - 2 * n)))
					} })
			// Face Your Fears
			if (/^Response: When a Ranger performs a test, commit X effort/i.test(t))
				for (let n = 1; n <= R.energy[a]; n++)
					extras.push({ ...use, key: `${ms.key}:${n}`, cost: { ranger: k, aspect: a, n }, label: `Play ${c.name}${by}: +${n} (${n} ${a})`, effort: n, dodge: 0, pay: (g) => payFor(g, k, id, via, n) })
			// What Should Never Be
			if (k === r && /^Manifestation\.\s*Response: When drawing challenge cards during a test, draw and discard challenge cards until you draw one with a \+1/i.test(t))
				extras.push({ ...use, group: 'redraw', label: `Play ${c.name}: draw until there is a +1 (${cost} ${a}, 1 token from a conduit; 1 fatigue for each card discarded)`, effort: 0, dodge: 0, pay, redraw: true })
			// "When you Traverse, dodge up to 2 cards" / "After you succeed at a Traverse test, …" (from hand they are in `responses`)
			if (via && k === r) {
				const d = t.match(/Response: When you (\w+), dodge up to (\d+) cards/i)
				if (d && d[1].toLowerCase() === pr.name.toLowerCase()) extras.push({ ...use, label: `Play ${c.name}: dodge up to ${d[2]} cards (${cost} ${a})`, effort: 0, dodge: Number(d[2]), pay })
				const sc = t.match(/Response: After you succeed at an? (\w+) test, (.+?)( This is in addition.*)?$/i)
				if (sc && sc[1].toLowerCase() === pr.name.toLowerCase())
					extras.push({ ...use, label: `Play ${c.name} if you succeed: ${sc[2]} (${cost} ${a})`, effort: 0, dodge: 0, pay: () => {}, won: (g) => {
						if (payFor(g, k, id, via)) addJob(g, { title: card(id).name, eff: effectOf(sc[2]), src: null, ranger: r, effort: g.lastTest?.effort ?? 0, target: pr.target })
					} })
			}
			if (/^Response: When a Ranger performs a test, they dodge (\d+) card/i.test(t)) {
				const n = Number(t.match(/dodge (\d+)/)![1])
				extras.push({ ...use, label: `Play ${c.name}${by}: dodge ${n} (${cost} ${a})`, effort: 0, dodge: n, pay })
			}
			if (k === r && /^When you perform a test, discard 2 or more \[progress\] from beings within reach to commit 1 effort for every 2/i.test(t)) {
				const beings = zoneCards(g, 'reach', r).filter((x) => typeOf(g, x.uid) === 'Being' && x.progress > 0).map((x) => x.uid)
				const tot = beings.reduce((s, u) => s + g.inst[u].progress, 0)
				const n = Math.floor(tot / 2)
				if (n) extras.push({ ...use, label: `Play ${c.name}: discard ${2 * n} progress from beings within reach for +${n} (${cost} ${a})`, effort: n, dodge: 0, pay: (g) => { pay(g); takeProgress(g, beings, 2 * n) } })
			}
		})
	})
	return { extras, mods }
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
	const inWay = between(g, r, pr.target).filter((u) => !pr.free?.includes(u))
	const fatigue = inWay.filter((u) => !has(g, u, 'Friendly')).reduce((n, u) => n + presence(g, u), 0)
	const role = g.inst[R.roleUid]
	const dodgeRole = !role.exhausted && /When you perform a test, dodge 1 card/i.test(flat(role.id)) ? role.uid : null
	let greaves: TestOptions['greaves'] = null
	const boosts: TestOptions['boosts'] = []
	let swap: TestOptions['swap'] = null
	const copy: { boost?: string; swap?: Aspect } = {}
	for (const i of zoneCards(g, 'player')) {
		const t = flat(i.id)
		if (i.owner === r && /Use X \w+: When you perform a test, suffer X fewer fatigue/i.test(t) && i.tokens > 0) greaves = { uid: i.uid, max: i.tokens }
		const b = t.match(/Exhaust \(use 1 (\w+)\): When a Ranger performs an? (\w+) test, commit 1 effort/i)
		if (b && b[2].toLowerCase() === pr.name.toLowerCase()) copy.boost = nameOf(g, i.uid)
		if (b && !i.exhausted && i.tokens > 0 && b[2].toLowerCase() === pr.name.toLowerCase()) boosts.push({ uid: i.uid, label: `${nameOf(g, i.uid)} (+1, use 1 ${b[1]})` })
		const sw = t.match(/When you perform a (\w+) test, use \[?(AWA|FIT|FOC|SPI)\]? instead of \[?(AWA|FIT|FOC|SPI)\]?/i)
		if (sw && sw[1].toLowerCase() === pr.name.toLowerCase() && sw[3] === pr.aspect) copy.swap = sw[2] as Aspect
		if (sw && i.owner === r && !i.exhausted && (!/use 1/.test(t) || i.tokens > 0) && sw[1].toLowerCase() === pr.name.toLowerCase() && sw[3] === pr.aspect) swap = { uid: i.uid, to: sw[2] as Aspect }
	}
	// Functional Replica: use one of those effects with a charge from the replica instead
	for (const rep of replicas(g)) {
		if (!swap && copy.swap && rep.owner === r) swap = { uid: rep.uid, to: copy.swap }
		else if (copy.boost) boosts.push({ uid: rep.uid, label: `${nameOf(g, rep.uid)} as ${copy.boost} (+1, use 1 charge)` })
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
/** Shuffle the challenge discard back into the deck. Stave of the Sun: "After the challenge deck is shuffled, add 1 glint to this conduit." */
function shuffleChallenge(g: Game) {
	g.challenge = shuffle([...g.challenge, ...g.challengeDiscard.splice(0)], g.rng)
	for (const i of gearInPlay(g)) if (/After the challenge deck is shuffled, add 1 \w+ to this conduit/i.test(flat(i.id))) addTokens(g, i.uid, 'tokens', 1)
}
export function drawChallenge(g: Game): number {
	if (!g.challenge.length) shuffleChallenge(g)
	const c = g.challenge.shift()!
	g.challengeDiscard.push(c)
	return c
}

/** The card test a test prompt is for (a path moment's own test or one printed on the card). */
export function testDef(g: Game, pr: Extract<import('./types').Prompt, { kind: 'test' }>): TestDef | undefined {
	if (pr.card && typeof pr.test === 'number') return parsedOf(pr.card).tests[pr.test]
	if (pr.src == null || !g.inst[pr.src] || typeof pr.test === 'string') return undefined
	const p = P(g, pr.src)
	return pr.mt != null ? p.momentTests?.[pr.mt] : p.tests[pr.test]
}
/** Group tests: energy the other Rangers can commit. */
function othersOf(g: Game, pr: Extract<import('./types').Prompt, { kind: 'test' }>, it: Extract<Intent, { t: 'commit' }>) {
	if (!pr.group) return []
	return (it.others ?? []).filter((o, k, a) => o.ranger !== pr.ranger && g.rangers[o.ranger] && a.findIndex((x) => x.ranger === o.ranger) === k)
}

// ---------------------------------------------------------------- after a challenge card is revealed (Probability Compass, Throng of Life)

const isCompass = (id: string) => /When a Ranger reveals a challenge card during a test, choose a modifier from that card\. Spend 1 energy matching that modifier's aspect/i.test(flat(id))
const isThrong = (id: string) => /When a Ranger reveals a challenge card during a test, choose which modifier to use from that card/i.test(flat(id))
/** Probability Compasses that can be used now, and Functional Replicas copying one. */
const compasses = (g: Game) => {
	const cs = gearInPlay(g).filter((i) => isCompass(i.id))
	return cs.length ? [...cs.filter((i) => i.tokens > 0), ...replicas(g)] : []
}
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')
/**
 * What can be done with the challenge card this test would draw. The test is tried on a copy of the game (the deck and
 * the dice are the same), so nothing has happened yet when the question is asked. null: nothing to choose; string: the
 * test can't be committed like this.
 */
function revealPrompt(g: Game, it: CommitIntent, picks: RevealPick[]): Extract<import('./types').Prompt, { kind: 'reveal' }> | string | null {
	const t = clone(g)
	const err = resolveTest(t, { ...it, reveal: picks })
	if (err) return err
	const lt = t.lastTest
	if (!lt || t.ended) return null
	const ch = CHALLENGE[lt.challenge]
	const options: RevealOption[] = []
	let text = `${lt.name}: ${SYM_LABEL[ch.symbol]} ${ch.symbol} and ${signed(lt.mod)}, so your effort is ${lt.effort} against ${lt.diff} (${lt.success ? 'success' : 'failure'}).`
	const last = picks.at(-1)
	if (last?.k === 'throng' && !last.icon) {
		const rest = picks.slice(0, -1)
		if (!last.aspect) {
			text = 'Which modifier do you use?'
			for (const a of ASPECTS) options.push({ label: `${a} ${signed(ch[a])}`, card: ch.id, picks: [...rest, { ...last, aspect: a }] })
		} else {
			text = 'Which additional icon do you resolve?'
			for (const y of ['sun', 'mountain', 'crest'] as Sym[]) if (y !== ch.symbol) options.push({ label: `${SYM_LABEL[y]} ${y}`, card: ch.id, picks: [...rest, { ...last, icon: y }] })
		}
	} else {
		options.push({ label: `Keep ${signed(lt.mod)}`, card: ch.id, picks, done: true })
		for (const c of compasses(t)) {
			if (picks.some((p) => p.k === 'compass' && p.uid === c.uid)) continue
			for (const a of ASPECTS) if (ch[a] > lt.mod && t.rangers[c.owner!].energy[a] > 0) options.push({ label: `Use ${a} ${signed(ch[a])}: ${rangerName(t, c.owner!)} spends 1 ${a}`, card: c.id, picks: [...picks, { k: 'compass', uid: c.uid, aspect: a }] })
		}
		if (!picks.some((p) => p.k === 'throng'))
			t.rangers.forEach((_, k) => {
				const m = momentSources(t, k).find((x) => isThrong(x.id))
				if (m) options.push({ label: `${rangerName(t, k)} plays ${card(m.id).name} (${m.cost} ${m.aspect}, 1 token from a conduit): choose the modifier and one more icon`, card: m.id, picks: [...picks, { k: 'throng', ranger: k, id: m.id, via: m.via }] })
			})
		if (options.length === 1) return null
	}
	return { kind: 'reveal', ranger: lt.ranger, challenge: lt.challenge, title: 'Challenge card revealed', text, commit: it, options }
}
function commit(g: Game, it: CommitIntent): string | null {
	if (g.queue[0]?.kind !== 'test') return 'No test to commit to.'
	const { reveal: _, ...plain } = it
	if (compasses(g).length || g.rangers.some((_, k) => momentSources(g, k).some((m) => isThrong(m.id)))) {
		const q = revealPrompt(g, plain, [])
		if (typeof q === 'string') return q
		if (q) {
			g.queue.unshift(q)
			return null
		}
	}
	return resolveTest(g, plain)
}
/** An option of the reveal prompt was chosen. */
function revealed(g: Game, index: number): string | null {
	const head = g.queue[0]
	if (head?.kind !== 'reveal') return 'No challenge card to change.'
	const o = head.options[index]
	if (!o) return 'Pick one of those.'
	g.queue.shift()
	const q = o.done ? null : revealPrompt(g, head.commit, o.picks)
	if (typeof q === 'string') return q
	if (q) g.queue.unshift(q)
	else return resolveTest(g, { ...head.commit, reveal: o.picks })
	return null
}
function resolveTest(g: Game, it: CommitIntent): string | null {
	const pr = g.queue[0]
	if (pr?.kind !== 'test') return 'No test to commit to.'
	const r = pr.ranger
	const R = g.rangers[r]
	const opt = testOptions(g, pr)
	const aspect: Aspect = it.swap && opt.swap ? opt.swap.to : pr.aspect
	const others = othersOf(g, pr, it)
	const othersEnergy = others.reduce((n, o) => n + Math.max(0, Math.min(o.energy, g.rangers[o.ranger].energy[pr.aspect])), 0)
	// Group tests: at least one energy, from any Ranger.
	const minE = othersEnergy > 0 ? 0 : 1
	if (it.energy < minE || it.energy > R.energy[aspect]) return pr.group ? 'Commit at least 1 energy between you.' : `Commit between 1 and ${R.energy[aspect]} ${aspect} energy.`
	const jobs0 = g.jobs.length
	g.chalResolved = 0
	g.testing = true
	// extras: one per group, not with a card that is also committed, and only with energy that isn't committed
	const xs: TestOptions['extras'] = []
	for (const k of new Set(it.extras ?? [])) {
		const x = opt.extras.find((y) => y.key === k)
		if (!x || (x.group && xs.some((y) => y.group === x.group))) continue
		if (x.hand) {
			const h = x.hand
			const copies = g.rangers[h.ranger].hand.filter((id) => id === h.id).length
			const used = (h.ranger === r ? it.discards : (it.others?.find((o) => o.ranger === h.ranger)?.discards ?? [])).filter((i) => g.rangers[h.ranger].hand[i] === h.id).length
			if (copies - used - xs.filter((y) => y.hand?.ranger === h.ranger && y.hand.id === h.id).length < 1) return `${card(h.id).name} can't be both played and committed.`
		}
		xs.push(x)
	}
	const dodgers = [...new Set(it.responses ?? [])].map((h) => opt.responses.find((x) => x.hand === h && x.kind === 'dodge')).filter((x) => !!x)
	if (dodgers.length && dodgers.reduce((n, x) => n + (x.aspect === aspect ? x.cost : 0), it.energy) > R.energy[aspect]) return `Not enough ${aspect} energy left to play ${card(dodgers[0].id).name} too: commit less.`
	for (const x of xs) {
		if (!x.cost) continue
		const { ranger: k, aspect: a } = x.cost
		const need = xs.reduce((n, y) => n + (y.cost?.ranger === k && y.cost.aspect === a ? y.cost.n : 0), k === r ? dodgers.reduce((n, y) => n + (y.aspect === a ? y.cost : 0), 0) : 0)
		const spent = k === r ? (a === aspect ? it.energy : 0) : a === pr.aspect ? Math.max(0, others.find((o) => o.ranger === k)?.energy ?? 0) : 0
		if (need + spent > g.rangers[k].energy[a]) return `Not enough ${a} energy left to play ${x.label.replace(/^Play ([^:]+):.*$/, '$1')} too: commit less.`
	}
	if (it.swap && opt.swap) {
		const sw = g.inst[opt.swap.uid]
		sw.exhausted = true
		if (/use 1/.test(flat(sw.id))) sw.tokens--
		log(g, `${R.name} uses ${nameOf(g, sw.uid)}: ${aspect} instead of ${pr.aspect}.`)
	}
	// 1. Dodging and fatigue from cards in the way
	const byPresence = dodgeOrder(g, opt.inWay)
	const dodge: number[] = [...(pr.free ?? []), ...areaDodges(byPresence, xs)]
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
		if (x.dodge && !x.among) dodge.push(...byPresence.filter((u) => !dodge.includes(u)).slice(0, x.dodge))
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
	// (a path moment's test, or one on a moment that is being played, checked this before it was offered)
	const wall = pr.mt == null && !pr.card ? blockedBy(g, r, pr.target) : null
	if (wall != null) return `${nameOf(g, wall)} (obstacle) is in the way: dodge it to go on, or cancel the test.`
	const buffers = Math.min(it.buffers ?? 0, opt.greaves?.max ?? 0)
	if (buffers && opt.greaves) g.inst[opt.greaves.uid].tokens -= buffers
	for (const u of between(g, r, pr.target)) {
		if (has(g, u, 'Friendly')) continue
		const n = Math.max(0, presence(g, u) - buffers)
		if (n) sufferFatigue(g, r, n, nameOf(g, u), false, fromPath(g, u))
		if (g.ended) return null
	}
	// 2. Effort
	R.energy[aspect] -= it.energy
	let icons = 0
	const idx = [...new Set([...it.discards, ...used])].sort((a, b) => b - a)
	const committed: string[] = []
	let manifested = false
	const attrs: string[] = []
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
			if (isManifestation(id)) manifested = true
			if (card(id).type === 'Attribute') attrs.push(id)
		}
		R.hand.splice(h, 1)
		R.discard.push(id)
	}
	for (const x of xs) x.pay(g)
	let boost = 0
	for (const u of it.boosts ?? []) {
		const b = opt.boosts.find((x) => x.uid === u)
		if (!b || g.inst[u].exhausted) continue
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
			otherEffort += e + ic
			log(g, `${O.name} helps with ${e} energy${ic ? ` + ${ic} icon${ic > 1 ? 's' : ''} (${names.join(', ')})` : ''}.`)
		}
	}
	const tok = tokenEffort(g, r, pr.target)
	const base = Math.max(0, it.energy + icons + tok + boost + (it.extra || 0) + xEffort + otherEffort)
	let ci = drawChallenge(g)
	const drawn = [ci]
	const again = xs.find((x) => x.redraw)
	if (again) {
		while (CHALLENGE[ci][aspect] !== 1 && drawn.length < 60) drawn.push((ci = drawChallenge(g)))
		log(g, `${drawn.length - 1} challenge card${drawn.length === 2 ? '' : 's'} discarded until there is a +1 in ${aspect}.`)
	}
	for (const x of xs) for (const c of drawn) x.drawn?.(g, CHALLENGE[c])
	const ch = CHALLENGE[ci]
	let mod = ch[aspect]
	const syms: Sym[] = [ch.symbol]
	for (const p of it.reveal ?? []) {
		if (p.k === 'compass') {
			const c = g.inst[p.uid]
			const O = c?.owner != null ? g.rangers[c.owner] : null
			if (!O || !compasses(g).includes(c) || O.energy[p.aspect] < 1) continue
			O.energy[p.aspect]--
			c.tokens--
			if (c.id === REPLICA) c.exhausted = true
			usedToken(g, c.uid, c.owner!)
			mod = ch[p.aspect]
			log(g, `${O.name} uses ${nameOf(g, c.uid)} and 1 ${p.aspect}: the modifier is ${signed(mod)}.`)
		} else if (p.aspect && p.icon && payFor(g, p.ranger, p.id, p.via)) {
			mod = ch[p.aspect]
			if (!syms.includes(p.icon)) syms.push(p.icon)
			log(g, `The modifier is ${signed(mod)}, and ${SYM_LABEL[p.icon]} ${p.icon} effects resolve too.`)
		}
	}
	if (again && drawn.length > 1) sufferFatigue(g, r, drawn.length - 1, 'What Should Never Be')
	if (g.ended) return null
	const effort = Math.max(0, base + mod)
	const diff = it.diff ?? pr.diff
	const success = effort >= diff
	g.queue.shift()
	g.lastTest = { name: pr.name, ranger: r, effort, base, mod, diff, success, challenge: ci, symbol: ch.symbol }
	log(
		g,
		`${R.name} commits ${it.energy} energy${icons ? ` + ${icons} icon${icons > 1 ? 's' : ''} (${committed.join(', ')})` : ''}${tok ? ` + ${tok} from Ranger tokens` : ''}${it.extra ? ` + ${it.extra}` : ''}; challenge ${mod >= 0 ? '+' : ''}${mod} ${ch.symbol} → effort ${effort} vs ${diff}: ${success ? 'success' : 'failure'}.`,
	)
	const base0 = { ranger: r, effort, target: pr.target }
	// Responses played "after you succeed"
	for (const x of xs) (success ? x.won : x.lost)?.(g)
	// Novice Lens: "After you perform a test in which you committed 1 or more manifestation, gain 1 [FOC]."
	if (manifested) for (const i of zoneCards(g, 'player', r)) if (/After you perform a test in which you committed 1 or more manifestation, gain 1 \[FOC\]/i.test(flat(i.id))) addJob(g, { title: nameOf(g, i.uid), eff: effectOf('Gain 1 [FOC].'), src: i.uid, ranger: r })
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
		// a moment's own test: the card it interacts with was chosen before the test
		const t = testDef(g, pr)!
		let done = pr.target == null
		const steps = t.success.steps.map((s) => {
			if (done || s.k !== 'addTok' || s.to.r !== 'choose') return s
			done = true
			return { ...s, to: { r: 'target' } } as typeof s
		})
		const name = `${card(pr.card).name}: ${t.name}`
		if (success) addJob(g, { title: name, eff: { ...t.success, steps }, src: null, mine: true, ...base0 })
		else if (t.fail) addJob(g, { title: `${name} (failed)`, eff: t.fail, src: null, ...base0 })
		if (t.always) addJob(g, { title: name, eff: t.always, src: null, ...base0 })
	} else if (pr.src != null && g.inst[pr.src]) {
		const t = testDef(g, pr)!
		const name = `${nameOf(g, pr.src)}: ${t.name}`
		// a gear's test: its card was chosen before the test
		let done = pr.target == null || pr.target === pr.src || !gearAim(g, pr.src, t)
		const steps = t.success.steps.map((s) => {
			if (done || !(s.k === 'addTok' || s.k === 'remTok' || s.k === 'exhaust') || s.to.r !== 'choose') return s
			done = true
			return { ...s, to: { r: 'target' } } as typeof s
		})
		if (success) addJob(g, { title: name, eff: { ...t.success, steps }, src: pr.src, mine: true, ...base0 })
		else if (t.fail) addJob(g, { title: `${name} (failed)`, eff: t.fail, src: pr.src, ...base0 })
		if (t.always) addJob(g, { title: name, eff: t.always, src: pr.src, ...base0 })
	}
	// Group tests: each Ranger who committed effort also resolves challenge effects within reach.
	const active = [...new Set([...activeCards(g, r, pr.target), ...helpers.flatMap((h) => activeCards(g, h, null))])]
	for (const sym of syms)
		for (const u of active) {
			const effs = challengeEffects(g, u, sym)
			const e = effs[0]
			if (!e) continue
			// Mycelial: the other Mycelial cards' challenge effects resolve on this card too (each one once)
			for (const x of effs.slice(1)) addJob(g, { title: `${nameOf(g, u)} ${SYM_LABEL[sym]} (Mycelial)`, eff: x, src: u, chal: true, ...base0 })
			// Response: "Before a <name> would resolve a challenge effect, discard N[progress] from this spirit to exhaust the <name>."
			const guard = Object.values(g.inst).find((i) => {
				const m = i.kind === 'ranger' && !i.faceDown ? flat(i.id).match(/Before an? ([\w' ]+?) would resolve a challenge effect, discard (\d+)\[progress\] from this spirit to exhaust/i) : null
				return !!m && nameOf(g, u).toLowerCase().includes(m[1].toLowerCase()) && i.progress >= Number(m[2])
			})
			if (guard) {
				const n = Number(flat(guard.id).match(/discard (\d+)\[progress\] from this spirit/i)![1])
				const sp = guard.uid
				g.chalResolved = (g.chalResolved ?? 0) + 1
				addJob(g, {
					title: `${nameOf(g, u)} ${SYM_LABEL[sym]}`,
					eff: { text: '', pre: [], steps: [{ k: 'either', a: [{ k: 'remTok', what: 'progress', amt: { n }, to: { r: 'named', name: nameOf(g, sp) } }, { k: 'exhaust', to: { r: 'self' } }], b: [{ k: 'effect', eff: e }], la: `${nameOf(g, sp)}: discard ${n} progress to exhaust ${nameOf(g, u)} (its effect doesn't resolve)`, lb: 'Let it resolve' }], auto: true },
					src: u,
					...base0,
				})
				continue
			}
			addJob(g, { title: `${nameOf(g, u)} ${SYM_LABEL[sym]}`, eff: e, src: u, chal: true, ...base0 })
		}
	addJob(g, SYS('finishTest', r, { challenge: drawn.find((c) => CHALLENGE[c].reshuffle) ?? ci, noTurn: pr.mt != null || !!pr.card }))
	// A moment's test resolves right away, before the rest of the moment (and before the turn it was played in ends).
	if (pr.mt != null || pr.card) g.jobs.unshift(...g.jobs.splice(jobs0))
	return null
}
export const SYM_LABEL: Record<Sym, string> = { sun: '☀', mountain: '⛰', crest: '⚜' }
/** A card's challenge effects for an icon: its own, plus (Mycelial) those of each other Mycelial card in play, each once. */
export function challengeEffects(g: Game, uid: number, sym: Sym): Effect[] {
	const own = P(g, uid).challenge[sym]
	const out: Effect[] = own ? [own] : []
	if (!(g.packs ?? []).includes('LoA') || !P(g, uid).keywords.includes('Mycelial') || !has(g, uid, 'Mycelial')) return out
	for (const o of inPlay(g)) {
		if (o.uid === uid || o.kind !== 'path' || !has(g, o.uid, 'Mycelial')) continue
		const e = P(g, o.uid).challenge[sym]
		if (e && !out.some((x) => x.text === e.text)) out.push(e)
	}
	return out
}

function common(g: Game, key: string, r: number, target: number | null, effort: number, success: boolean) {
	if (key === 'traverse') {
		// Carbonforged Maze: "When you Traverse this location, reduce the amount of [progress] added by 1 unless your [ranger] is on this location."
		const maze = target === g.location && /When you Traverse this location, reduce the amount of \[progress\] added by 1 unless your \[ranger\] is on this location/i.test(flat(g.inst[g.location].id)) && g.rangers[r].token !== g.location
		if (success && target != null) addTokens(g, target, 'progress', maze ? effort - 1 : effort)
		if (!success) injure(g, r, 1)
	} else if (key === 'connect') {
		if (success && target != null) addTokens(g, target, 'progress', effort)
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
		if (success && target != null) addTokens(g, target, 'progress', 2 * effort)
	} else if (key === 'measure') {
		if (success) addJob(g, { title: 'Measure', eff: { text: '', pre: [], steps: [{ k: 'scoutPath', amt: { spirits: 'along', plus: 1 } }], auto: true }, src: null, ranger: r, effort })
	} else if (key === 'remember') {
		if (success) {
			const R = g.rangers[r]
			if (effort > 0 && R.deck.length && headsets(g).length) addJob(g, { title: 'Remember', eff: { text: '', pre: [], steps: [{ k: 'scoutRanger', amt: { n: effort }, drawAfter: 1 }], auto: true }, src: null, ranger: r })
			else if (effort > 0 && R.deck.length) g.queue.push({ kind: 'scout', ranger: r, deck: 'ranger', cards: R.deck.slice(0, effort), drawAfter: 1 })
			else drawRanger(g, r, 1)
		}
	}
}

/** Legacy of the Ancestors: why progress can't go on this card right now (passages, Shifting Rubble, Trail of Ooze). */
export function progressBlocked(g: Game, uid: number): string | null {
	const i = g.inst[uid]
	if (!i) return null
	const t = flat(i.id)
	const eq = t.match(/\[progress\] cannot be added or moved to this \w+ except by a Ranger with an equipped ([\w' ]+?)\./i)
	if (eq) {
		const r = g.acting
		const has = r != null && zoneCards(g, 'player', r).some((x) => card(x.id).name.toLowerCase().replace(/[’']/g, "'") === eq[1].toLowerCase().replace(/[’']/g, "'"))
		if (!has) return `Only a Ranger with ${eq[1]} equipped can add progress to ${nameOf(g, uid)}.`
	}
	if (/\[progress\] cannot be added or moved to this clue/i.test(t) && i.attachedTo != null) return `No progress can be added to ${nameOf(g, uid)} while it is attached.`
	for (const a of attachments(g, uid)) if (!a.faceDown && /While this feature is attached to another card, \[progress\] cannot be added or moved to that card/i.test(flat(a.id))) return `${nameOf(g, a.uid)} is attached to ${nameOf(g, uid)}: no progress can be added to it.`
	return null
}
/** `by`: the Ranger adding it (their test, moment or gear), if it is one. */
function addTokens(g: Game, uid: number, what: 'progress' | 'harm' | 'tokens', n: number, by?: number) {
	const i = g.inst[uid]
	if (!i || n <= 0) return
	if (g.testing && what === 'progress' && /maximum of 1\[progress\] per test/i.test(card(i.id).text || '')) n = Math.min(n, 1)
	if (what === 'progress') {
		const no = progressBlocked(g, uid)
		if (no) {
			log(g, no)
			return
		}
		// Trail Markers: "When 1 or more [progress] is added to the attached trail, increase the number of [progress] added by 1."
		for (const a of attachments(g, uid))
			if (!a.faceDown && /When 1 or more \[progress\] is added to the attached \w+, increase the number of \[progress\] added by 1/i.test(flat(a.id))) {
				n += 1
				log(g, `${nameOf(g, a.uid)}: 1 more progress.`)
			}
		// The Plinth, Pitch Black Passage: "When 1 or more [progress] is added to this feature, if it is illuminated, double that [progress]."
		if (/When 1 or more \[progress\] is added to this \w+, if it is illuminated, double that \[progress\]/i.test(flat(i.id)) && illuminated(g, uid)) {
			n *= 2
			log(g, `${nameOf(g, uid)} is illuminated: the progress is doubled.`)
		}
	}
	i[what] += n
	if (what === 'progress') g.progressTo = uid
	const label = what === 'tokens' ? (card(i.id).tokens?.name ?? 'token').toLowerCase() : what
	log(g, `${n} ${label} added to ${nameOf(g, uid)}.`)
	// Loose-Leaf Tea Kit, Static Sifter: "After you add 1 or more [harm] to a flora, you may add 1 herb to this gear." (nothing to lose, so it just happens)
	if (what === 'harm' && by != null && traitsOf(g, uid).includes('flora'))
		for (const x of gearInPlay(g))
			if (controller(g, x) === by && /After you add 1 or more \[harm\] to a flora, you may add 1 \w+ to this gear/i.test(flat(x.id))) addTokens(g, x.uid, 'tokens', 1)
}

// ---------------------------------------------------------------- moving cards

function discardCard(g: Game, uid: number) {
	const i = g.inst[uid]
	if (!i) return
	if (i.kind === 'mission' || i.kind === 'weather' || i.kind === 'location' || i.kind === 'role') return
	log(g, `${nameOf(g, uid)} is discarded.`)
	removeInst(g, uid, 'discard')
}
function flip(g: Game, uid: number) {
	const i = g.inst[uid]
	const c = card(i.id)
	if (!c.B) return
	i.side = i.side === 'A' ? 'B' : 'A'
	log(g, `${c.name} flips to ${i.side === 'B' ? c.B.name : c.name}.`)
}
function moveCard(g: Game, uid: number, zone: 'along' | 'reach' | 'surroundings' | 'player', owner: number, noAmbush = false) {
	const i = g.inst[uid]
	i.zone = zone
	i.owner = zone === 'reach' || zone === 'player' ? owner : null
	i.attachedTo = null
	log(g, `${nameOf(g, uid)} moves ${zone === 'reach' ? `within reach of ${rangerName(g, owner)}` : zone === 'along' ? 'along the way' : zone}.`)
	if (zone === 'reach' && !noAmbush && has(g, uid, 'Ambush') && !i.exhausted) sufferFatigue(g, owner, presence(g, uid), `${nameOf(g, uid)} (ambush)`, false, fromPath(g, uid))
}

// ---------------------------------------------------------------- clearing

/** Which token type clears this card now (null: it doesn't). */
function clearsBy(g: Game, i: Inst): 'progress' | 'harm' | 'ranger' | null {
	const pt = threshold(g, i.uid, 'prog')
	const ht = threshold(g, i.uid, 'harm')
	if (pt === 'ranger' && g.rangers.every((r) => r.token === i.uid)) return 'ranger'
	if (typeof pt === 'number' && pt > 0 && i.progress >= pt) return 'progress'
	if (typeof ht === 'number' && ht > 0 && i.harm >= ht) return 'harm'
	return null
}
/**
 * Rulebook, Clear: resolve its "Clear" effects first, then discard it if it still has enough tokens,
 * then "after it is cleared" effects.
 */
function checkClears(g: Game) {
	if (g.ended) return
	for (const i of Object.values(g.inst)) {
		if (!g.inst[i.uid] || i.faceDown || i.clearing || i.kind === 'location' || i.kind === 'mission' || i.kind === 'weather' || i.kind === 'role') continue
		const how = clearsBy(g, i)
		if (!how) continue
		const p = P(g, i.uid)
		const eff = p.clear.find((c) => c.on.includes(how)) ?? p.clear[0]
		const name = nameOf(g, i.uid)
		log(g, `${name} clears (${how}).`)
		// a Ranger's own feature or being: "you" is the Ranger who played it (Scuttler Tunnel)
		const r = i.kind === 'ranger' && i.deckOf != null ? i.deckOf : (g.acting ?? g.lead)
		i.clearing = how
		const done: Job = { ...(SYS('clearDone', r, { target: i.uid }) as Job), effort: 0, that: null, stage: 'cond', i: 0, picks: {} }
		if (eff) {
			addJob(g, { title: `${name} clears`, eff: eff.effect, src: i.uid, ranger: r }, 'front')
			g.jobs.splice(1, 0, done)
		} else g.jobs.unshift(done)
	}
}
function clearDone(g: Game, uid: number) {
	const i = g.inst[uid]
	if (!i || !i.clearing) return
	const how = i.clearing
	i.clearing = undefined
	// a Clear effect may have flipped it, moved its tokens or returned it to the collection
	if (!clearsBy(g, i)) return
	const r = g.acting ?? g.lead
	fire(g, { e: 'clear', ranger: r, uid, how, host: i.attachedTo, words: [], presence: presence(g, uid), n: i.progress })
	removeInst(g, uid, 'discard')
}

export function costOf(id: string): number | 'X' {
	const c = card(id)
	return c.cost === 'X' ? 'X' : typeof c.cost === 'number' ? c.cost : 0
}
export function equipUsed(g: Game, r: number) {
	return zoneCards(g, 'player', r).reduce((s, i) => {
		const less = attachments(g, i.uid).reduce((n, a) => n + Number(flat(a.id).match(/Reduce the equip value of the attached gear by (\d+)/i)?.[1] ?? 0), 0)
		return s + Math.max(0, (card(i.id).equip ?? 0) - less)
	}, 0)
}
export const isResponse = (id: string) => /^\s*(<b>)?Response:/i.test(card(id).text || '')

/** Moments offered by the test panel, or when a challenge card is revealed. */
const DURING_TEST = /^(?:Manifestation\.\s*)?Response: When (?:a Ranger performs a test, (?:they may add 1\[harm\] to a flora|commit X effort)|you perform a test, discard any number|drawing challenge cards|a Ranger reveals a challenge card)/i
/** Moments the game offers when they can be played, so they aren't played from hand (Local Fare, Safeguard, One Eye Open…). */
export const testOnly = (id: string) => DURING_TEST.test(flat(id)) || /^Response: (?:When (?:a Ranger would suffer (?:an injury|1 or more fatigue)|you rest, exhaust up to|you \w+, dodge up to)|After you succeed at an? \w+ test,)/i.test(flat(id))
/** Why an attachment can't go on this card ("Attach to a predator." …; null: it can, or the text is too unusual to check). */
export function attachProblem(g: Game, id: string, uid: number, r?: number): string | null {
	const t = flat(id)
	const at = g.inst[uid]
	const nm = card(id).name
	if (at && /\bAttach to a Ranger[’']s equipped gear\./i.test(t)) return at.zone === 'player' && at.kind === 'ranger' && card(at.id).type === 'Gear' ? null : `${nm} attaches to an equipped gear.`
	const eq = t.match(/\bAttach to (one of your|any Ranger[’']s|a Ranger[’']s) equipped (gear|tech)\./i)
	if (at && eq) {
		const ok = at.zone === 'player' && at.kind === 'ranger' && card(at.id).type === 'Gear' && (eq[2].toLowerCase() === 'gear' || traitsOf(g, uid).includes('tech')) && (!/your/i.test(eq[1]) || r == null || at.owner === r)
		return ok ? null : `${nm} attaches to ${eq[1].toLowerCase().replace('ranger', 'Ranger')} equipped ${eq[2].toLowerCase()}.`
	}
	if (at && /\bAttach to a path card\./i.test(t)) return at.kind === 'path' ? null : `${nm} attaches to a path card.`
	if (at && /\bAttach to a location or feature\./i.test(t)) return at.kind === 'location' || matches(g, uid, { words: ['feature'] }, null) ? null : `${nm} attaches to a location or feature.`
	if (at && /\bAttach to your role\./i.test(t)) return at.kind === 'role' ? null : `${nm} attaches to your role.`
	const m = t.match(/\bAttach to an? (predator|feature|being|flora|human)( within reach of any Ranger| within reach)?(?:\.|, and\b)/i)
	if (!m) return null
	const i = g.inst[uid]
	if (!i) return 'That card is gone.'
	if (!matches(g, uid, { words: [m[1].toLowerCase()] }, null)) return `${card(id).name} attaches to a ${m[1].toLowerCase()}.`
	if (m[2] && i.zone !== 'reach') return `${card(id).name} attaches to a ${m[1].toLowerCase()}${m[2].toLowerCase()}.`
	return null
}

/** Put a paid-for attachment on its card (finding that card first, if that is what it does). */
function layAttachment(g: Game, r: number, id: string, target: number | null) {
	const R = g.rangers[r]
	const c = card(id)
	const seek = seeks(id)
	let host = target
	if (seek) {
		const want = seek[1].toLowerCase()
		for (const pool of [g.pathDeck, g.pathDiscard]) {
			const k = pool.findIndex((x) => fakeMatch(x, { words: [want] }))
			if (k < 0) continue
			const [pid] = pool.splice(k, 1)
			g.pathDeck = shuffle(g.pathDeck, g.rng)
			host = putPathInPlay(g, pid, r, 'finds')
			break
		}
	}
	if (host == null) {
		R.discard.push(id)
		log(g, `${c.name} finds nothing to attach to.`)
	} else {
		const uid = addInst(g, id, 'attached', null, 'ranger')
		g.inst[uid].deckOf = r
		g.inst[uid].attachedTo = host
		g.inst[uid].owner = g.inst[host]?.owner ?? null
		log(g, `${c.name} is attached to ${nameOf(g, host)}.`)
		// Root Snare: "Attach to a feature, and add 2[progress] to it."
		const ap = flat(id).match(/\bAttach to an? [\w ]+, and add (\d+)\[progress\] to it\./i)
		if (ap) addTokens(g, host, 'progress', Number(ap[1]))
		const wp = flat(id).match(/When you play this attachment, (.+?\.)/i)
		if (wp) addJob(g, { title: c.name, eff: effectOf(wp[1]), src: uid, ranger: r })
	}
	fire(g, { e: 'play', ranger: r, type: 'attachment', target })
}
function play(g: Game, it: Extract<Intent, { t: 'play' }>): string | null {
	const r = it.ranger
	const R = g.rangers[r]
	const id = R.hand[it.hand]
	if (!id) return 'No such card.'
	const c = card(id)
	if (c.type === 'Attribute') return 'Attributes can only be committed to tests.'
	const first = (c.text?.split('\n')[0] ?? '').replace(/<[^>]+>/g, '')
	const isManifest = /\bManifestation\b/.test(first)
	if (isManifest && !conduitFor(g, r)) return 'A manifestation needs a token on one of your equipped conduits.'
	// Perfect Recall: the cost is paid when the moment is chosen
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
	const seek = seeks(id)
	if (c.type === 'Attachment' && /\bAttach to your role\./i.test(flat(id))) it = { ...it, target: R.roleUid }
	if (c.type === 'Attachment' && it.target == null && !seek) return 'Choose the card to attach it to.'
	if (c.type === 'Attachment' && it.target != null && isSpirit(g, it.target) && !/\bSpiritual\b/.test(c.traits ?? '')) return 'Only Spiritual attachments can attach to a spirit.'
	const cant = c.type === 'Attachment' && it.target != null ? attachProblem(g, id, it.target, r) : null
	if (cant) return cant
	const response = isResponse(id)
	if (testOnly(id)) return DURING_TEST.test(flat(id)) ? `${c.name} is offered during a test, when it can do something.` : `The game offers ${c.name} when its moment comes.`
	if (c.type === 'Moment' && !response) {
		const no = momentProblem(g, r, id, cost, aspect)
		if (no) return no
	}
	if (!response) {
		const err = beginTurn(g, r, it.useRole)
		if (err) return err
	}
	R.energy[aspect] -= cost
	if (isManifest) payConduit(g, r)
	R.hand.splice(it.hand, 1)
	log(g, `${R.name} plays ${c.name}${cost ? ` (${cost} ${aspect})` : ''}.`)
	if (c.type === 'Moment') {
		R.discard.push(id)
		playMoment(g, r, id)
	} else if (c.type === 'Gear') {
		if (/\bUnique\b/.test(first)) for (const o of zoneCards(g, 'player', r)) if (o.id === id) removeInst(g, o.uid, 'discard')
		const uid = addInst(g, id, 'player', r, 'ranger')
		g.inst[uid].deckOf = r
		if (id === LOCKET) addJob(g, { title: c.name, eff: { text: '', pre: [], steps: [{ k: 'stowMoment' }], auto: true }, src: uid, ranger: r })
		if (/When you play this gear, choose an aspect/i.test(flat(id))) addJob(g, { title: c.name, eff: { text: '', pre: [], steps: [{ k: 'pickAspect' }], auto: true }, src: uid, ranger: r })
		if (equipUsed(g, r) > 5) g.queue.unshift({ kind: 'equip', ranger: r })
	} else if (c.type === 'Attachment') {
		layAttachment(g, r, id, it.target ?? null)
	} else if (c.type === 'Being' || c.type === 'Feature') {
		if (/\bUnique\b/.test(first)) for (const o of Object.values(g.inst)) if (o.id === id && o.deckOf === r) removeInst(g, o.uid, 'discard')
		const uid = addInst(g, id, 'reach', r, 'ranger')
		g.inst[uid].deckOf = r
	} else R.discard.push(id)
	if (!response) addJob(g, SYS('endTurn', r))
	return null
}

function ability(g: Game, it: Extract<Intent, { t: 'ability' }>): string | null {
	const i = g.inst[it.uid]
	if (!i) return 'That card is gone.'
	const ab = P(g, it.uid).abilities[it.line]
	if (!ab) return 'No such ability.'
	if (g.queue.length && g.queue[0].kind !== 'test') return 'Finish the current step first.'
	if (i.id === LOCKET) return playLocket(g, it.ranger, it.uid, it.useRole)
	if (i.id === REPLICA && !replicable(g).length) return 'No equipped gear has an effect to copy now (effects used during tests or in response are offered when they come up).'
	if (ab.kind === 'exhaust') {
		if (i.exhausted) return `${nameOf(g, it.uid)} is already exhausted.`
		if (ab.use && i.tokens < ab.use) return `${nameOf(g, it.uid)} has no tokens left.`
		const no = i.kind === 'ranger' || i.kind === 'role' ? idle(g, it.uid, ab.effect, it.ranger) : null
		if (no) return no
		i.exhausted = true
		// "use X": how many is asked next
		if (ab.use && !['useX', 'usePresence'].includes(ab.effect.pre[0]?.k)) {
			i.tokens -= ab.use
			usedToken(g, it.uid, it.ranger)
		}
		log(g, `${rangerName(g, it.ranger)} exhausts ${nameOf(g, it.uid)}.`)
		if (i.kind === 'role') fire(g, { e: 'exhaustRole', ranger: it.ranger })
	}
	addJob(g, { title: nameOf(g, it.uid), eff: ab.effect, src: it.uid, ranger: ab.effect.steps[0]?.k === 'ready' ? (i.deckOf ?? it.ranger) : it.ranger })
	return null
}
/** Why a Ranger card's effect would do nothing now, so it isn't exhausted for nothing (null: it does something). */
function idle(g: Game, uid: number, e: Effect, r: number): string | null {
	const nm = nameOf(g, uid)
	const owner = g.inst[uid].deckOf ?? r
	for (const p of e.pre) if (p.k === 'remTok' && p.to.r === 'self' && 'n' in p.amt && g.inst[uid][p.what] < p.amt.n) return `${nm} needs ${p.amt.n} ${p.what} on it.`
	if (e.pre[0]?.k === 'usePresence' && !inPlay(g).some((i) => matches(g, i.uid, { path: true, ready: true, maxPresence: g.inst[uid].tokens }, null))) return `No ready path card has a presence of ${g.inst[uid].tokens} or less.`
	const s = e.steps[0]
	if (s?.k === 'discardTo' && s.pick && !g.rangers[r].discard.some((id) => fakeMatch(id, s.f))) return `There is no ${s.f.words?.join(' or ')} in your discard.`
	if (s?.k === 'ready' && s.to.r === 'role' && !g.inst[g.rangers[owner].roleUid].exhausted) return 'Your role is already ready.'
	const refsOf = e.steps.map((x) => ('to' in x && x.to && typeof x.to === 'object' && 'r' in x.to ? x.to : null))
	const picks = refsOf.filter((x) => x?.r === 'choose') as Extract<Ref, { r: 'choose' }>[]
	const probe = { src: uid, ranger: r, target: null, that: null } as Job
	if (picks.length && refsOf.every((x) => x?.r === 'choose' || x?.r === 'that') && !picks.some((x) => candidates(g, x.f, probe).length)) return `There is nothing to use ${nm} on.`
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
	log(g, `${R.name} rests.`)
	fire(g, { e: 'rest', ranger: r })
	addJob(g, SYS('restEnd', r))
	return null
}
/** Fatiguing cards, once the "when you rest" effects are done (One Eye Open can exhaust them first). */
function restEnd(g: Game, r: number) {
	const R = g.rangers[r]
	for (const i of [...zoneCards(g, 'player', r), ...zoneCards(g, 'reach', r), ...zoneCards(g, 'along'), ...attachments(g, R.roleUid)]) {
		if (i.exhausted) continue
		const kw = P(g, i.uid).keywords.find((k) => k.startsWith('Fatiguing')) ?? /^Fatiguing( \d+)?/.exec((card(i.id).text || '').replace(/<[^>]+>/g, ''))?.[0]
		if (!kw) continue
		const n = Number(kw.split(' ')[1] ?? presence(g, i.uid))
		sufferFatigue(g, r, n, `${nameOf(g, i.uid)} (fatiguing)`, false, fromPath(g, i.uid))
	}
	if (!g.ended) addJob(g, SYS('restDone', r))
}
function restDone(g: Game, r: number) {
	endTurn(g, r)
	if (!g.ended && g.rangers.every((x) => x.rested)) startTravelPhase(g)
}

// ---------------------------------------------------------------- travel

export function canTravel(g: Game): string | null {
	const loc = g.inst[g.location]
	const t = threshold(g, g.location, 'prog')
	if (t === null) return `${nameOf(g, g.location)} has no progress threshold; a card or the campaign guide tells you when you can leave.`
	if (typeof t === 'number' && loc.progress < t) return `${nameOf(g, g.location)} needs ${t} progress to travel (has ${loc.progress}).`
	const ob = inPlay(g).find((i) => !i.exhausted && has(g, i.uid, 'Obstacle'))
	if (ob) return `${nameOf(g, ob.uid)} (obstacle) prevents travel.`
	// Talpid's Squeeze: "If there are 1 or more debris on this location, you cannot travel."
	const db = flat(loc.id).match(/If there (?:are|is) 1 or more (\w+) on this location, you cannot travel/i)
	if (db && loc.tokens > 0) return `There ${loc.tokens === 1 ? 'is' : 'are'} still ${loc.tokens} ${db[1]} on ${nameOf(g, g.location)}: you cannot travel.`
	return null
}
function startTravelPhase(g: Game) {
	g.phase = 'travel'
	g.acting = null
	if (canTravel(g)) {
		log(g, `All Rangers have rested. ${canTravel(g)}`)
		refresh(g)
		return
	}
	g.queue.push({ kind: 'travel' })
	log(g, 'All Rangers have rested. Travel phase.')
}
/** Every copy of a set in every pack in play (expansions add cards to The Valley, General, Lone Tree Station…). */
export function setAll(g: Game, name: string): string[] {
	const packs = g.packs ?? ['Core']
	const all = (n: string) => packs.flatMap((p) => setCards(p, n))
	const out = all(name)
	return out.length ? out : all(name.replace(/^The /, '')).length ? all(name.replace(/^The /, '')) : all(`The ${name}`)
}
const PDA_SETS: Record<string, string> = { Othrwoods: 'The Othrwoods', Otherwoods: 'The Othrwoods', 'Severed Artery': 'Artery', 'Branching Artery': 'Artery', 'Terminal Artery': 'Artery' }
/** Legacy of the Ancestors: cards set aside from a set at path deck assembly (Terminal Artery). */
const ASIDE = (set: string) => `${set} (set aside)`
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
	const pool = set ? setAll(g, set) : (g.packs ?? ['Core']).flatMap((p) => Object.values(CARDS).filter((c) => c.pack === p && c.back === 'path').flatMap((c) => Array<string>(c.qty ?? 1).fill(c.id)))
	return pool.filter((id) => card(id).name.toLowerCase().replace(/^the /, '').replace(/s$/, '') === k).slice(0, n)
}
/**
 * "Path Deck Assembly:" on the weather and missions (rulebook, Build the Path Deck: other path cards).
 * Returns what to change; anything not understood is left for the players to do by hand.
 */
function otherAssembly(g: Game, loc: CardDef, terrain: string) {
	const out = { terrain: null as string | null, cards: [] as string[], valley: [] as string[], manual: [] as string[] }
	for (const u of [...g.weather, ...g.missions]) {
		const i = g.inst[u]
		if (!i) continue
		const c = card(i.id)
		const text = ((i.side === 'B' && c.B ? c.B.text : c.text) ?? '').replace(/<[^>]+>/g, '')
		const pda = text.match(/Path Deck Assembly:?\s*([^\n]+)/i)?.[1]?.trim()
		if (!pda) continue
		let t = pda
		let m: RegExpMatchArray | null
		let ok = true
		if ((m = t.match(/^(?:At each Valley location|If the location is in the arcology), (.+)$/i))) {
			ok = /arcology/i.test(t) === isArcology(loc.id)
			t = m[1]
		} else if ((m = t.match(/^If you are (not )?arriving at (?!a non-pivotal)([\w' ]+?), (.+)$/i))) {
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
		else if ((m = t.match(/^search the ([\w' -]+?) set for (.+?),? and (?:shuffle (?:it|them) into|add (?:it|them) to) the path deck$/i)))
			for (const [nm, n] of itemList(m[2])) out.cards.push(...pathCardsNamed(g, m[1], nm, n))
		else if ((m = t.match(/^(?:add|shuffle) (.+?) (?:to|into) the path deck$/i))) for (const [nm, n] of itemList(m[1])) out.cards.push(...pathCardsNamed(g, null, nm, n))
		else out.manual.push(`${c.name}: ${pda}`)
	}
	return out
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
	g.decks = {}
	if (loc.pivotal) {
		const ownSet = PDA_SETS[loc.name] ?? loc.name
		let own = setAll(g, ownSet)
		// Legacy of the Ancestors: "Randomly choose and shuffle only 2 cards from the Artery set into the path deck." (Terminal Artery: "Set the others aside.")
		const only = pda.match(/Randomly choose and shuffle only (\d+) cards? from the ([\w' -]+?) set into the path deck/i)
		if (only) {
			const mixed = shuffle(own, g.rng)
			own = mixed.slice(0, Number(only[1]))
			// Terminal Artery: "Set the others aside." (its Refresh brings back "1 of the set aside / remaining cards from the Artery set")
			if (new RegExp(`Set the others aside|(?:set aside|remaining) cards? from the ${only[2]} set`, 'i').test(`${pda} ${loc.text ?? ''} ${loc.B?.text ?? ''}`)) {
				g.decks[ASIDE(only[2])] = mixed.slice(Number(only[1]))
				notes.push(`${mixed.length - own.length} ${only[2]} cards set aside`)
			}
		}
		// "Do not add the Spire set to the path deck. Shuffle it separately … This is the Spire deck."
		if ((m = pda.match(/Do not add the ([\w' -]+?) set to the path deck\. Shuffle it separately.*?This is the ([\w' -]+?) deck/i))) {
			g.decks[m[2]] = shuffle(own, g.rng)
			notes.push(`${m[2]} deck`)
		} else cards.push(...own)
	} else if (!/Do not add cards from the Valley set/i.test(pda)) {
		// Legacy of the Ancestors: below the Valley the Arcology set takes the Valley set's place
		const valley = shuffle([...(isArcology(locId) ? setAll(g, 'Arcology') : setAll(g, 'The Valley')), ...other.valley], g.rng)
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
	// "Add 3 random cards from the Woods set to the path deck." / "Randomly shuffle 3 cards from the Woods set into the path deck."
	for (const mm of pda.matchAll(/(?:Add (\d+) random cards from the ([\w' -]+?) set to the path deck|Randomly shuffle (\d+) cards from the ([\w' -]+?) set into the path deck)/gi))
		cards.push(...shuffle(setAll(g, mm[2] ?? mm[4]), g.rng).slice(0, Number(mm[1] ?? mm[3])))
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
	cards.push(...other.cards)
	for (const t of other.manual) g.queue.push({ kind: 'manual', title: 'Path deck assembly', text: t, ranger: g.lead })
	if (pda && /effigies/i.test(pda)) g.queue.push({ kind: 'manual', title: loc.name, text: `Path deck assembly: ${pda} Attach any effigies you have recorded with the card tools.`, ranger: g.lead })
	g.pathDeck = shuffle(cards, g.rng)
	g.pathDiscard = []
	log(g, `Path deck: ${terrainSet ?? t2} set${loc.pivotal ? ` + ${PDA_SETS[loc.name] ?? loc.name} set` : /Do not add cards from the Valley set/i.test(pda) ? '' : isArcology(locId) ? ' + 3 Arcology cards' : ' + 3 Valley cards'} (${g.pathDeck.length} cards)${notes.length ? `; ${notes.join(', ')}` : ''}.`)
}
function arrive(g: Game, locId: string) {
	const c = card(locId)
	const pB = parsedOf(locId, 'B')
	const pb = pB.arrival.length || pB.guide ? pB : parsedOf(locId, 'A')
	if (pb.guide) g.queue.push({ kind: 'guide', entry: pb.guide, why: `Arriving at ${c.name}`, pack: c.pack })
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
}
/** Moments on the Path / in the Valley: which moments set this location uses. */
export function momentSet(g: Game, locId: string | undefined): string[] {
	const packs = g.packs ?? []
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
export interface TravelOption {
	to: string
	path: string
	/** Why this route can't be taken now (locked passage, river…). */
	blocked?: string
	lock?: Lock
	/** A way out that isn't a route on the map (Arcology Threshold, Arcology Sinkhole, Elevated Passage…). */
	exit?: string
	/** Two paths away by Hidden Trail: the location in between. */
	trail?: string
	/** Guide entry to read when you take it. */
	entry?: string
}
/** The map's routes from a location. */
function routesFrom(g: Game, id: string): TravelOption[] {
	const packs = g.packs ?? ['Core']
	const river = inPlay(g).some((i) => /travel on river paths/i.test(card(i.id).text || ''))
	const out: TravelOption[] = []
	for (const l of card(id).links ?? []) {
		const tc = card(l.to)
		if (!packs.includes(tc.pack) && !(tc.pack === 'LoA' && g.story === 'loa')) continue
		// Legacy of the Ancestors campaign: only its part of the Valley, plus the arcology
		if (g.story === 'loa' ? !isArcology(l.to) && !LOA_VALLEY.includes(l.to) : isArcology(l.to)) continue
		const o: TravelOption = { to: l.to, path: l.path }
		const lock = routeLock(id, l.to)
		if (lock) {
			o.lock = lock
			// a passage cleared here opens the routes from here only
			if (id !== g.inst[g.location]?.id || !(g.unlocked ?? []).includes(lock)) o.blocked = `The route is locked: clear a ${LOCK_NAME[lock]} here first.`
		}
		if (l.path === 'river' && !river) o.blocked = 'You cannot travel along river paths yet.'
		out.push(o)
	}
	return out
}
/** Where the Rangers can go from here: the map's routes (for the packs and campaign in use) and any special exits. */
export function travelOptions(g: Game): TravelOption[] {
	const loc = g.inst[g.location]
	if (!loc) return []
	const here = card(loc.id)
	const out = routesFrom(g, here.id)
	// Hidden Trail: "When you travel, if this trail is attached to the location, travel to a location up to two paths away. Use the terrain of the second path when building the path deck."
	if (attachments(g, g.location).some((a) => !a.faceDown && /if this trail is attached to the location, travel to a location up to two paths away/i.test(flat(a.id))))
		for (const a of out.filter((o) => !o.blocked))
			for (const b of routesFrom(g, a.to))
				if (!b.blocked && b.to !== here.id && !out.some((o) => o.to === b.to && o.path === b.path && !o.blocked)) out.push({ ...b, trail: a.to })
	for (const x of g.exits ?? []) for (const to of x.to) if (!out.some((o) => o.to === to && o.exit)) out.push({ to, path: x.terrain, exit: x.why })
	// Elevated Passage: "When you travel, if each Ranger has their [ranger] on this ruin, [guide] 155.1" — up one stratum, or to the Valley
	const ep = inPlay(g).find((i) => /if each Ranger has their \[ranger\] on this ruin/i.test(flat(i.id)))
	if (g.story === 'loa' && ep && g.rangers.every((R) => R.token === ep.uid) && STRATA[here.id]) {
		const up = STRATA[here.id] - 1
		const dest = up === 0 ? LOA_VALLEY.filter((id) => id !== '01396') : Object.keys(STRATA).filter((id) => STRATA[id] === up)
		for (const to of dest) out.push({ to, path: 'cave_system', exit: nameOf(g, ep.uid), entry: '155.1' })
	}
	return out
}
function travel(g: Game, to: string, camp: boolean, trail?: string): string | null {
	if (g.phase !== 'travel') return 'You can only travel in the travel phase.'
	const from = card(g.inst[g.location].id)
	const all = travelOptions(g).filter((o) => o.to === to)
	const far = all.find((o) => o.trail && o.path === trail)
	const opts = trail ? all.filter((o) => o === far) : all.filter((o) => !o.trail)
	const exit = opts.find((o) => o.exit)
	const nowExit = exit && (g.exits ?? []).some((x) => x.now && x.to.includes(to))
	const why = nowExit ? null : canTravel(g)
	if (why) return why
	const link = exit ?? opts.find((o) => !o.blocked) ?? opts[0]
	if (!link) return `${card(to).name} isn't connected to ${from.name}.`
	if (link.blocked) return link.blocked
	if (link.entry) g.queue.push({ kind: 'guide', entry: link.entry, why: `Traveling by the ${link.exit}`, pack: 'LoA' })
	g.cameFrom = from.name
	g.exits = []
	g.unlocked = []
	for (const i of Object.values(g.inst)) {
		if (!g.inst[i.uid]) continue
		if (i.kind === 'role' || i.kind === 'weather' || i.kind === 'mission' || i.kind === 'location') continue
		if (i.zone === 'player') continue
		if (i.attachedTo != null) {
			const host = g.inst[i.attachedTo]
			if (host && (host.kind === 'role' || host.zone === 'player' || host.kind === 'mission' || host.kind === 'weather')) continue
			if (host && has(g, host.uid, 'Persistent')) continue
		}
		if (has(g, i.uid, 'Persistent')) continue
		removeInst(g, i.uid, i.kind === 'path' ? 'collection' : 'discard')
	}
	g.queue.splice(g.queue.findIndex((q) => q.kind === 'travel'), 1)
	delete g.inst[g.location]
	g.location = addInst(g, to, 'surroundings', null, 'location')
	g.terrain = link.path
	if (link.trail) log(g, `The Hidden Trail leads past ${card(link.trail).name}.`)
	log(g, `The Rangers travel along the ${TERRAINS[link.path] ?? link.path} path to ${card(to).name}.`)
	if (camp) {
		endDay(g, `You make camp at ${card(to).name}.`, true)
		return null
	}
	fire(g, { e: 'travel', ranger: g.lead })
	// Legacy of the Ancestors: "When traveling between the two maps, return the old weather to the collection and put the new one into play."
	if (g.dayWeather && isArcology(from.id) !== isArcology(to)) {
		const w = isArcology(to) ? g.dayWeather.arcology : g.dayWeather.valley
		for (const u of g.weather) delete g.inst[u]
		const u = addInst(g, w.id, 'surroundings', null, 'weather', w.side)
		g.weather = [u]
		log(g, `${isArcology(to) ? 'Below the Valley' : 'Back on the surface'}, the weather is ${nameOf(g, u)}.`)
		for (const a of P(g, u).arrival) addJob(g, { title: `${nameOf(g, u)}: setup`, eff: a.effect, src: u, ranger: g.lead })
	}
	buildPathDeck(g, to, link.path)
	arrive(g, to)
	fire(g, { e: 'arrive', ranger: g.lead })
	refresh(g)
	return null
}

// ---------------------------------------------------------------- refresh and rounds

function refresh(g: Game) {
	if (g.ended) return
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
	for (const i of Object.values(g.inst)) {
		if (i.attachedTo != null && /attached to this \w+ do not ready/i.test(card(g.inst[i.attachedTo]?.id ?? i.id).text || '')) continue
		if (i.exhausted && /This gear does not ready during the refresh phase/i.test(flat(i.id))) continue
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
	g.lastTurn = null
	for (const R of g.rangers) R.rested = false
	log(g, `— Round ${g.round}: path cards —`)
	const extra = g.extraPath ?? 0
	g.extraPath = 0
	const draws = [...g.rangers.map((_, k) => (g.lead + k) % nRangers(g)), ...Array<number>(extra).fill(g.lead)]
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
	if (!g.ended) g.phase = 'turns'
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
		// Ar Tel's Vaulting Rod: "When there are no vaults on this gear, discard it."
		for (const i of gearInPlay(g)) if (i.tokens <= 0 && /When there are no \w+ on this gear, discard it/i.test(flat(i.id))) discardCard(g, i.uid)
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
	missions: { id: string; side?: 'A' | 'B' }[]
	rewards?: string[]
	lead?: number
	/** Expansions in play (pack codes): their path cards join the Valley, General and terrain sets. */
	packs?: string[]
	/** Campaign guide entries above today on the tracker (read in step 6 of setup). */
	entries?: string[]
	/** Which campaign: 'loa' = Legacy of the Ancestors (its own map and two weathers a day). */
	story?: 'lotv' | 'loa'
	/** Legacy of the Ancestors: today's weather on the Valley map and on the arcology maps. */
	dayWeather?: Game['dayWeather']
	/** Notable events written on the campaign tracker (cards check some of them: "If the CHIMNEY IS SETTLED"). */
	events?: string[]
}
export function newDay(s: DaySetup): Game {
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
	if (s.story) g.story = s.story
	if (s.events?.length) g.events = s.events.slice()
	if (s.dayWeather) g.dayWeather = s.dayWeather
	g.location = addInst(g, s.location, 'surroundings', null, 'location')
	g.weather = [addInst(g, s.weather, 'surroundings', null, 'weather', s.weatherSide ?? 'A')]
	for (const m of s.missions) g.missions.push(addInst(g, m.id, 'surroundings', null, 'mission', m.side ?? 'A'))
	log(g, `Day ${s.day} begins at ${card(s.location).name}. Weather: ${card(s.weather).name}.`)
	// Rulebook, Setup step 6: read the entries listed above the current day
	for (const e of s.entries ?? []) g.queue.push({ kind: 'guide', entry: e, why: `Listed above day ${s.day} on the campaign tracker` })
	buildPathDeck(g, s.location, s.terrain)
	g.rangers.forEach((_, r) => g.queue.push({ kind: 'mulligan', ranger: r }))
	return g
}
function afterMulligans(g: Game) {
	arrive(g, g.inst[g.location].id)
	for (const u of g.weather) for (const a of P(g, u).arrival) addJob(g, { title: `${nameOf(g, u)}: setup`, eff: a.effect, src: u, ranger: g.lead })
	for (const u of [...g.weather, ...g.missions]) {
		const sd = P(g, u).startOfDay
		if (sd) addJob(g, { title: `${nameOf(g, u)}: start of day`, eff: sd, src: u, ranger: g.lead })
	}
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
			moveCard(g, m.uid, m.zone, m.owner ?? g.acting ?? g.lead)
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
			for (let k = 0; k < m.n; k++) drawPathCard(g, m.ranger)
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
			else if (isPath) putPathInPlay(g, m.id, m.ranger, 'finds', m.place === 'along' ? 'along' : m.place === 'reach' ? 'reach' : undefined)
			else {
				const uid = addInst(g, m.id, c.type === 'Gear' ? 'player' : 'reach', m.ranger, 'ranger')
				g.inst[uid].deckOf = m.ranger
			}
			log(g, `${R.name} finds ${c.name}.`)
			return null
		}
		case 'mission': {
			const uid = addInst(g, m.id, 'surroundings', null, 'mission', m.side ?? 'A')
			g.missions.push(uid)
			log(g, `New mission: ${card(m.id).name}.`)
			return null
		}
		case 'removeMission':
			g.missions = g.missions.filter((u) => u !== m.uid)
			log(g, `Mission complete: ${nameOf(g, m.uid)}.`)
			delete g.inst[m.uid]
			return null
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
const KINDS = ['reveal', 'pickHand', 'mulligan', 'test', 'choose', 'ask', 'manual', 'aspect', 'guide', 'scout', 'equip', 'travel', 'dayOver']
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
		case 'reveal':
			return revealed(g, it.index)
		case 'cancelTest': {
			if (head?.kind !== 'test') return 'No test.'
			if (head.mt != null) return 'This test comes from a path moment: it has to be performed.'
			if (head.card) return `${card(head.card).name} has been played: its test has to be performed.`
			if (head.fatigued) return 'You already suffered fatigue for this test; commit at least 1 energy.'
			// nothing has happened yet: the gear keeps its token
			const own = typeof head.test === 'number' && head.src != null && g.inst[head.src] ? P(g, head.src).tests[head.test] : undefined
			if (own?.use) g.inst[head.src!].tokens += own.use
			g.queue.shift()
			g.acting = null
			return null
		}
		case 'choose': {
			if (head?.kind !== 'choose') return 'Nothing to choose.'
			if (it.uids.length < head.min || it.uids.length > head.max || it.uids.some((u) => !head.options.includes(u))) return `Choose ${head.min === head.max ? head.min : `${head.min}–${head.max}`}.`
			const job = g.jobs[0]
			if (job) job.picks[head.key] = it.uids
			g.queue.shift()
			return null
		}
		case 'pickHand': {
			if (head?.kind !== 'pickHand') return 'Nothing to pick.'
			if (head.max != null) {
				const p = it.picks ?? (it.index == null ? [] : [it.index])
				if (p.length > head.max || new Set(p).size !== p.length || p.some((k) => !head.options.includes(k)) || (!p.length && !head.optional)) return `Pick up to ${head.max} of those cards.`
				if (g.jobs[0]) g.jobs[0].picks[head.key] = p
				g.queue.shift()
				return null
			}
			if (it.index == null ? !head.optional : !head.options.includes(it.index)) return 'Pick one of those cards.'
			if (g.jobs[0]) g.jobs[0].picks[head.key] = [it.index ?? -1]
			g.queue.shift()
			return null
		}
		case 'answer': {
			if (head?.kind !== 'ask') return 'No question.'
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
			g.queue.shift()
			return null
		case 'scouted': {
			if (head?.kind !== 'scout') return 'Nothing to scout.'
			if (head.deck === 'challenge') {
				const at = (id: string) => CHALLENGE.findIndex((c) => c.id === id)
				g.challenge.splice(0, head.cards.length)
				g.challenge = [...it.top.map(at), ...g.challenge, ...it.bottom.map(at)]
				log(g, `${rangerName(g, head.ranger)} scouts ${head.cards.length} challenge card${head.cards.length === 1 ? '' : 's'}.`)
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
			return travel(g, it.to, it.camp, it.trail)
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
				if (equipUsed(g, r) <= 5) g.queue.shift()
				return e
			}
			return manual(g, it.op)
	}
}

export { CARDS }
