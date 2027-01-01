// The table in words, for the Ask window (AskGemini.tsx). Pure: it reads the game and changes nothing.
// Only what the player can see goes in: never a facedown card's name, a deck's cards or order, the RNG,
// or (online) a friend's hand. The log and prompts are cleaned of those names too (`cleaner`).
import { ASPECTS, card, CHALLENGE, onMap, TERRAINS, type CardDef } from '../data/data'
import { attachments, baseTests, canTravel, keywords, nameOf, presence, textOf, threshold, traitsOf, travelWays, typeOf, veiled } from '../engine/engine'
import { MOMENT_TEXT } from '../engine/scripts'
import type { Game, Inst, Prompt } from '../engine/types'

export interface SnapshotOptions {
	/** The Ranger on screen. */
	me: number
	/** Online: the Rangers played on this device; null = all of them. */
	seat?: number[] | null
	/** Log lines to send. */
	lines?: number
}

const HIDDEN = 'a hidden card'
const plain = (s?: string) => (s ?? '').replace(/<f>[\s\S]*?<\/f>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const PHASE: Record<Game['phase'], string> = { setup: 'setting up', path: 'drawing path cards', turns: 'Ranger turns', travel: 'travel', refresh: 'refresh', over: 'the day is over' }

const theirs = (p: Prompt, seat?: number[] | null) => !!seat && 'ranger' in p && !seat.includes(p.ranger)

/** Takes the names the player can't know out of a line of the log or a prompt. */
function cleaner(g: Game, seat?: number[] | null) {
	const names = (ids: Iterable<string>) => [...ids].flatMap((id) => [card(id).name, card(id).B?.name ?? ''])
	const insts = Object.values(g.inst)
	const friends = g.rangers.filter((_, r) => seat && !seat.includes(r)).flatMap((R) => R.hand)
	const secret = new Set(
		names([
			...insts.filter((i) => i.faceDown).map((i) => i.id),
			...insts.flatMap((i) => i.prey ?? []),
			...g.pathDeck,
			...Object.values(g.decks ?? {}).flat(),
			...g.rangers.flatMap((R) => [...R.deck, ...R.fatigue]),
			...(g.waiting ?? []),
			...friends,
		]),
	)
	const open = new Set([
		...insts.filter((i) => !i.faceDown).flatMap((i) => [nameOf(g, i.uid), ...names([i.id])]),
		...names([...g.pathDiscard, ...g.rangers.flatMap((R, r) => [...R.discard, ...(seat && !seat.includes(r) ? [] : R.hand)])]),
	])
	const finder = (list: string[]) => {
		const l = [...new Set(list)].filter(Boolean).sort((a, b) => b.length - a.length)
		return l.length ? new RegExp(`(?<!\\w)(?:${l.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?!\\w)`, 'g') : null
	}
	const some = finder([...secret].filter((n) => !open.has(n)))
	const all = finder([...secret])
	/** A line about hidden places loses every secret name, even one that is also faceup somewhere. */
	return (s: string, about = /facedown/i) => {
		const line = plain(s).replace(/(looks at the top challenge cards?):.*/, '$1.')
		const re = about.test(line) ? all : some
		return re ? line.replace(re, HIDDEN) : line
	}
}
const HIDING = /facedown|\bdeck\b|\bhand\b|fatigue stack|scout|on top|bottom/i

const limit = (t: CardDef['prog']) => (!t ? '' : t.ranger ? '[ranger]' : t.x || t.n == null ? 'X' : `${t.n}${t.per ? ' per Ranger' : ''}`)

/** A card that isn't in play: a hand card, or one the player is being shown. */
function idLine(id: string): string {
	const c = card(id)
	const icons = Object.entries(c.icons ?? {}).map(([k, n]) => `${n} ${k}`)
	const bits = [
		c.type,
		c.traits,
		c.cost != null && `cost ${c.cost} ${c.aspect ?? ''}`,
		c.level != null && c.aspect && `needs ${c.level} ${c.aspect}`,
		c.presence != null && `presence ${c.presence}`,
		c.prog && `progress threshold ${limit(c.prog)}`,
		c.harm && `harm threshold ${limit(c.harm)}`,
		c.equip && `equip ${c.equip}`,
		icons.length && `approach icons: ${icons.join(', ')}`,
	]
	return `${c.name} (${bits.filter(Boolean).join('; ')}). Text: ${plain(MOMENT_TEXT[id] ?? c.text) || 'none'}`
}

export function snapshot(g: Game, { me, seat = null, lines = 25 }: SnapshotOptions): string {
	const clean = cleaner(g, seat)
	const own = (r: number) => !seat || seat.includes(r)
	const who = (r: number) => g.rangers[r]?.name ?? 'a Ranger'
	const out: string[] = []
	const facedown = (i: Inst) => !!i.faceDown

	const nameIn = (uid: number) => {
		const i = g.inst[uid]
		return !i ? 'a card that left' : facedown(i) ? `Facedown card #${uid}` : `${nameOf(g, uid)} #${uid}`
	}
	const counts = (i: Inst) =>
		[
			i.exhausted ? 'exhausted' : 'ready',
			i.progress && `${i.progress} progress`,
			i.harm && `${i.harm} harm`,
			i.tokens && `${i.tokens} ${(!facedown(i) && card(i.id).tokens?.name) || 'tokens'}`,
			...(['vines', 'trails', 'pollen', 'mucus', 'biscuits'] as const).map((k) => i[k] && `${i[k]} ${k}`),
			...Object.entries(i.marks ?? {}).map(([k, n]) => n && `${n} ${k}`),
			i.boxes && `${i.boxes} boxes checked`,
			i.clearing && 'being cleared',
		].filter(Boolean)
	const show = (uid: number, deep = 0) => {
		const i = g.inst[uid]
		if (!i) return
		const pad = '  '.repeat(deep) + '- '
		if (facedown(i)) {
			const v = veiled(g, uid)
			out.push(`${pad}${v === 'shimmer' ? 'Shimmer' : 'Facedown card'} #${uid} (identity unknown to the player${v ? `; counts as a feature, presence ${presence(g, uid, me)}${v === 'garden' ? ', obstacle, can be tested with Identify (AWA + reason)' : v === 'shimmer' ? ', the top card of a Ranger deck; can be tested with Follow (FOC + exploration, 2) to set it aside for True Colors' : ''}` : ''}; ${counts(i).join(', ')})`)
		} else {
			const lim = (['prog', 'harm'] as const).map((k) => {
				const n = threshold(g, uid, k)
				return n != null && `${k === 'prog' ? 'progress' : 'harm'} threshold ${n === 'ranger' ? '[ranger]' : n}`
			})
			const tr = traitsOf(g, uid)
			const kw = [...new Set(keywords(g, uid))]
			const bits = [typeOf(g, uid), tr.length && `traits ${tr.join('/')}`, kw.length && `keywords ${kw.join(', ')}`, i.kind === 'path' && `presence ${presence(g, uid, me)}`, ...lim, ...counts(i)]
			out.push(`${pad}${nameIn(uid)} (${bits.filter(Boolean).join('; ')}). Text: ${plain(card(i.id).back === 'path' && MOMENT_TEXT[i.id] ? MOMENT_TEXT[i.id] : textOf(g, uid)) || 'none'}`)
		}
		for (const a of attachments(g, uid)) {
			out.push(`${'  '.repeat(deep + 1)}Attached to it:`)
			show(a.uid, deep + 1)
		}
	}
	const section = (title: string, uids: number[]) => {
		out.push('', `${title}:`)
		if (uids.length) uids.forEach((u) => show(u))
		else out.push('- none')
	}
	const at = (f: (i: Inst) => boolean) => Object.values(g.inst).filter((i) => i.attachedTo == null && i.kind !== 'location' && i.kind !== 'weather' && i.kind !== 'mission' && f(i)).map((i) => i.uid)

	const turn = g.phase === 'over' ? 'nobody: the day is over' : g.acting != null ? who(g.acting) : g.phase === 'turns' ? `any Ranger who hasn't rested: ${g.rangers.filter((R) => !R.rested).map((R) => R.name).join(', ') || 'nobody'}` : 'nobody right now'
	out.push(
		`Day ${g.day}, round ${g.round}. Phase: ${PHASE[g.phase]}. Turn: ${turn}. Lead Ranger: ${who(g.lead)}.`,
		`Terrain: ${TERRAINS[g.terrain] ?? g.terrain}. The player is looking at ${who(me)}${own(me) ? '' : ' (played by a friend)'}.`,
		`Cards left: path deck ${g.pathDeck.length}, path discard ${g.pathDiscard.length}, challenge deck ${g.challenge.length}.`,
	)
	section('Location', [g.location])
	const loc = g.inst[g.location]
	if (loc && !loc.faceDown && card(loc.id).links?.length) out.push(`  Paths from here: ${card(loc.id).links!.filter((l) => onMap(l.to, g.packs)).map((l) => `${card(l.to).name} (${l.path})`).join(', ')}`)
	section('Weather', g.weather)
	section('Missions', g.missions)
	section('In the surroundings', at((i) => i.zone === 'surroundings'))
	section('Along the way', at((i) => i.zone === 'along'))

	g.rangers.forEach((R, r) => {
		out.push(
			'',
			`Ranger ${R.name}${own(r) ? (seat || g.rangers.length === 1 ? ' (the player)' : '') : ' (a friend plays this Ranger)'}: role ${card(R.role).name}. ` +
				`Energy left / aspect: ${ASPECTS.map((a) => `${a} ${R.energy[a]}/${R.aspects[a]}`).join(', ')}. Injuries ${R.injuries}. ` +
				`${R.rested ? 'Rested' : 'Not rested'}. Deck ${R.deck.length} cards, fatigue stack ${R.fatigue.length}, discard ${R.discard.length}.` +
				`${R.token != null && g.inst[R.token] ? ` Ranger token on ${nameIn(R.token)}.` : ''}`,
		)
		section(`${R.name}'s role, gear and other cards`, at((i) => i.zone === 'player' && i.owner === r))
		section(`Within reach of ${R.name}`, at((i) => i.zone === 'reach' && i.owner === r))
		out.push('', `${R.name}'s hand (${R.hand.length}):`)
		if (own(r)) R.hand.forEach((id) => out.push(`- ${idLine(id)}`))
		else out.push('- not visible to the player')
		if (R.discard.length) out.push(`${R.name}'s discard, oldest first: ${R.discard.map((id) => card(id).name).join(', ')}`)
	})
	if (g.pathDiscard.length) out.push('', `Path discard, oldest first: ${g.pathDiscard.map((id) => card(id).name).join(', ')}`)
	out.push('', `Tests anyone can take: ${baseTests(g, me).map((t) => `${t.name} (${t.aspect})`).join(', ')}`)
	if (g.lastTest) {
		const t = g.lastTest
		out.push(`Last test: ${who(t.ranger)}, ${t.name}: effort ${t.base} ${t.mod < 0 ? '-' : '+'} ${Math.abs(t.mod)} = ${t.effort} against difficulty ${t.diff}, ${t.success ? 'success' : 'failed'}; symbol ${CHALLENGE[t.challenge]?.symbol ?? t.symbol}`)
	}

	out.push('', 'The choice the game is waiting for:')
	const p = g.queue[0]
	if (!p) out.push(g.phase === 'turns' ? '- none: a Ranger may take a turn (test, play a card, use a card, or rest)' : '- none')
	else if (theirs(p, seat)) out.push(`- ${who((p as { ranger: number }).ranger)}, a friend, is choosing`)
	else out.push(...pending(g, p, clean, nameIn, who))

	out.push('', 'Recent log, oldest first:', ...g.log.slice(-lines).map((l) => `- ${clean(l, HIDING)}`))
	return out.join('\n')
}

function pending(g: Game, p: Prompt, clean: (s: string) => string, nameIn: (uid: number) => string, who: (r: number) => string): string[] {
	const out = [`- ${'ranger' in p ? `${who(p.ranger)}: ` : ''}${'title' in p ? `${clean(p.title)}. ` : ''}${'text' in p ? clean(p.text) : ''}`]
	const opt = (s: string) => out.push(`  option: ${s}`)
	switch (p.kind) {
		case 'mulligan':
			out.push('  Keep the starting hand, or swap any of its cards for new ones.')
			break
		case 'test':
			out.push(`  Committing to the test ${clean(p.name)}: ${p.aspect} + ${p.approach}, difficulty ${p.diff}${p.target != null ? `, on ${nameIn(p.target)}` : ''}${p.src != null ? `, from ${nameIn(p.src)}` : ''}. Choose energy and cards with matching icons.`)
			break
		case 'choose':
			out.push(`  Choose ${p.min === p.max ? p.min : `${p.min} to ${p.max}`} of these cards:`)
			p.options.forEach((u) => opt(nameIn(u)))
			break
		case 'pickHand': {
			const R = g.rangers[p.ranger]
			const from = p.from === 'list' ? (p.cards ?? []) : p.from === 'hand' ? R.hand : R.discard
			p.options.forEach((k) => from[k] && opt(idLine(from[k])))
			if (p.optional) opt('none')
			break
		}
		case 'ask':
			if (p.options) p.options.forEach((o, k) => opt(clean(o) + (p.cards?.[k] ? ` [${idLine(p.cards[k]!)}]` : '')))
			else {
				opt(clean(p.yes ?? 'Yes'))
				opt(clean(p.no ?? 'No'))
			}
			if (p.reveal != null) out.push(`  Challenge card just revealed: ${ASPECTS.map((a) => `${a} ${CHALLENGE[p.reveal!][a]}`).join(', ')}, symbol ${CHALLENGE[p.reveal].symbol}`)
			break
		case 'manual':
			out.push('  The player does this by hand with the card tools, then taps Done.')
			break
		case 'aspect':
			p.options.forEach(opt)
			break
		case 'guide':
			out.push(`  Read campaign guide entry ${p.entry} (${clean(p.why)}). Its text is not available here.`)
			break
		case 'scout':
			// he is looking at these cards right now; the order they are in, and the rest of the deck, stay out
			out.push(`  Scouting: the player sees these cards now and puts each on the top or bottom of the ${p.deck.replace('side:', '')} deck:`)
			;[...p.cards].sort().forEach((id) => opt(idLine(id)))
			break
		case 'equip':
			out.push('  Too much gear is equipped: choose what to discard.')
			break
		case 'travel': {
			const why = canTravel(g)
			if (why) out.push(`  Travel is not possible: ${clean(why)}`)
			else travelWays(g).forEach((w) => opt(`${card(w.to).name}${w.path ? ` by ${w.path}` : ''}${w.why ? ` (not possible: ${clean(w.why)})` : ''}`))
			opt('stay here')
			break
		}
		case 'dayOver':
			out.push(`  The day is over: ${clean(p.reason)}`)
	}
	return out
}
