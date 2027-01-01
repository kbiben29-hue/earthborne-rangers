import { card, CARDS, CHALLENGE, IMG_BASE, type CardDef } from '../data/data'
import { MISSION_TOKENS } from '../engine/loamissions'
import { RIFT } from '../engine/storm'
import type { Game, Inst } from '../engine/types'
import { illuminated, nameOf, shines, SYM_LABEL, threshold } from '../engine/engine'

export const imgUrl = (file: string) => IMG_BASE + file
export const cardImg = (id: string, side: 'A' | 'B' = 'A') => {
	const c = card(id)
	return imgUrl(side === 'B' && c.B ? c.B.img : c.img)
}

/** A card picture with its tokens. */
/** What a card's tokens are called when the card itself doesn't have any (missions, the ziggurats). */
const tokenWord = (i: Inst) => {
	const name = MISSION_TOKENS[i.id + i.side]
	return name ? { name } : undefined
}
export function CardTile({
	g,
	inst,
	onClick,
	selected,
	pickable,
	small,
}: {
	g: Game
	inst: Inst
	onClick?: (e: React.MouseEvent) => void
	selected?: boolean
	pickable?: boolean
	small?: boolean
}) {
	const pt = threshold(g, inst.uid, 'prog')
	const ht = threshold(g, inst.uid, 'harm')
	const tokens = g.rangers.map((r, k) => (r.token === inst.uid ? k : -1)).filter((k) => k >= 0)
	const c = card(inst.id)
	const landscape = c.type === 'Location'
	const kind = inst.faceDown ? undefined : (inst.side === 'B' && c.B?.tokens) || c.tokens || tokenWord(inst)
	// Legacy of the Ancestors: what gives light, and what stands in it
	const lit = !inst.faceDown && (inst.zone === 'reach' || inst.zone === 'along' || inst.kind === 'location') && illuminated(g, inst.uid)
	const lamp = lit && shines(g, inst.uid)
	return (
		<button
			className={`tile ${small ? 'small' : ''} ${inst.exhausted ? 'exhausted' : ''} ${selected ? 'selected' : ''} ${pickable ? 'pickable' : ''} ${landscape ? 'land' : ''} ${lit ? 'lit' : ''}`}
			onClick={onClick}
			title={shownName(g, inst)}
			data-uid={inst.uid}
		>
			<img src={inst.faceDown ? imgUrl(c.back === 'path' ? 'back-path.jpg' : 'back-player.jpg') : cardImg(inst.id, inst.side)} alt={shownName(g, inst)} loading="lazy" draggable={false} />
			<span className="tile-name">{shownName(g, inst)}</span>
			<span className="badges">
				{(inst.progress > 0 || (typeof pt === 'number' && inst.kind === 'location')) && (
					<span className="badge prog" title="Progress">
						<Icon k="progress" />
						{inst.progress}
						{typeof pt === 'number' ? `/${pt}` : ''}
					</span>
				)}
				{inst.harm > 0 && (
					<span className="badge harm" title="Harm">
						<Icon k="harm" />
						{inst.harm}
						{typeof ht === 'number' ? `/${ht}` : ''}
					</span>
				)}
				{inst.tokens > 0 && (
					<span className="badge tok" title={kind?.name ?? 'Tokens'}>
						{inst.tokens} {kind?.name === 'Biscuit' ? '🍪' : (kind?.name?.toLowerCase().slice(0, 7) ?? '')}
					</span>
				)}
				{!!inst.biscuits && (
					<span className="badge tok" title="Biscuits">
						{inst.biscuits > 1 ? inst.biscuits : ''}🍪
					</span>
				)}
				{!!inst.beats?.length && (
					<span className="badge tok" title={`${inst.beats.length} challenge card${inst.beats.length > 1 ? 's' : ''} attached${inst.id === RIFT ? ' facedown' : ': resolved when it flips'}`}>
						{inst.id === RIFT ? `${inst.beats.length} card${inst.beats.length > 1 ? 's' : ''}` : inst.beats.map((c) => SYM_LABEL[CHALLENGE[c].symbol]).join(' ')}
					</span>
				)}
				{!!inst.vines && (
					<span className="badge tok" title="Vine tokens (a mission’s)">
						{inst.vines} vine
					</span>
				)}
				{!!inst.pollen && (
					<span className="badge tok" title="Pollen (Wild Growth)">
						{inst.pollen} pollen
					</span>
				)}
				{!!inst.trails && (
					<span className="badge tok" title="Trail tokens (Search)">
						{inst.trails} trail
					</span>
				)}
				{Object.entries(inst.marks ?? {}).map(([k, n]) =>
					n ? (
						<span key={k} className="badge tok" title={`${k[0].toUpperCase()}${k.slice(1)} (a mission’s tokens)`}>
							{k === 'voice' ? '🗣 voice' : k === 'line' ? `${n}/4` : `${n} ${k}`}
						</span>
					) : null,
				)}
				{!!inst.mucus && (
					<span className="badge tok" title="Mucus (3 bring a Reclaimer Polyp)">
						{inst.mucus} mucus
					</span>
				)}
				{!!inst.prey?.length && (
					<span className="badge tok" title={inst.id === '04109' ? 'Shimmers set aside' : `Set aside: ${inst.prey.map((id) => card(id).name).join(', ')}`}>
						{inst.id === '04109' ? `${inst.prey.length}/${2 * g.rangers.length}` : inst.id === '04035' ? `${inst.prey.length}/2` : inst.id === '03365' ? `${inst.prey.length}/3 tested` : inst.id === '03370' ? `${inst.prey.length}/4 released` : `${inst.id === '03374' ? '🌿' : '🦌'}${inst.prey.reduce((n, id) => n + (Number(card(id).presence) || 0), 0)}/5`}
					</span>
				)}
				{!!inst.saved?.length && (
					<span className="badge tok" title={`Saved: ${inst.saved.map((id) => card(id).name).join(', ')}`}>
						{inst.saved.length}/3 saved
					</span>
				)}
				{inst.kind === 'mission' && !!inst.boxes && (
					<span className="badge tok" title={`Bubbles checked off on the campaign tracker${inst.checked?.length ? `: ${inst.checked.map((x) => CARDS[x]?.name ?? x).join(', ')}` : ''}`}>
						{'◆'.repeat(inst.boxes)}
					</span>
				)}
				{lamp && (
					<span className="badge lamp" title="Illumination: it lights up its whole area">
						💡
					</span>
				)}
				{tokens.map((k) => (
					<span key={k} className={`badge ranger r${k}`} title={`${g.rangers[k].name}'s Ranger token`}>
						{g.rangers[k].name.slice(0, 1)}
					</span>
				))}
			</span>
		</button>
	)
}

/** A facedown card keeps its name to itself. */
/** A facedown card under a Ranger's own card (Zoological Recorder, Alloy Recycler): they put it there, so they may look at it. */
export const known = (g: Game, inst: Inst) => !!inst.faceDown && (inst.kind === 'path' || inst.kind === 'ranger') && inst.attachedTo != null && g.inst[inst.attachedTo]?.zone === 'player'
export const shownName = (g: Game, inst: Inst) => (inst.faceDown && !inst.shimmer ? 'Facedown card' : nameOf(g, inst.uid))

/** Card in hand (not in play). */
export function HandCard({ id, onClick, selected, dim, note }: { id: string; onClick?: () => void; selected?: boolean; dim?: boolean; note?: string }) {
	const c: CardDef = card(id)
	return (
		<button className={`hand-card ${c.type === 'Location' ? 'land' : ''} ${selected ? 'selected' : ''} ${dim ? 'dim' : ''}`} onClick={onClick} title={c.name} data-look={id}>
			<img src={cardImg(id)} alt={c.name} loading="lazy" draggable={false} />
			{note && <span className="hand-note">{note}</span>}
		</button>
	)
}

const ICON: Record<string, string> = {
	conflict: '⚔',
	reason: '△',
	exploration: '🧭',
	connection: '♥',
	progress: '▲',
	harm: '✖',
	sun: '☀',
	mountain: '⛰',
	crest: '⚜',
	conditional: '⏩',
	ranger: '◉',
	perranger: '/Ranger',
	guide: '📖',
	AWA: 'AWA',
	FIT: 'FIT',
	FOC: 'FOC',
	SPI: 'SPI',
}
/** Card text with icons, as React nodes. */
/** Symbols cut out of the card pictures (scripts/cut-icons.py → public/icons). */
export const ICON_IMG = new Set(['conflict', 'reason', 'exploration', 'connection', 'progress', 'harm', 'sun', 'mountain', 'crest', 'conditional', 'ranger', 'guide'])
const ALIAS: Record<string, string> = { right_arrow: 'conditional', cnf: 'conflict', rea: 'reason', exl: 'exploration', con: 'connection', per_ranger: 'perranger', prorgess: 'progress', awa: 'AWA', fit: 'FIT', foc: 'FOC', spi: 'SPI' }
export const iconSrc = (k: string) => `./icons/${k}.png`
export const iconHtml = (k0: string) => {
	const k = ALIAS[k0.toLowerCase()] ?? k0
	if (ICON_IMG.has(k)) return `<img class="ic-img icimg-${k}" src="${iconSrc(k)}" alt="${k}" draggable="false"/>`
	return ICON[k] ? `<span class="ic ic-${k}">${ICON[k]}</span>` : null
}
/** A card symbol as a picture, for use in JSX. */
export function Icon({ k, title }: { k: string; title?: string }) {
	const key = ALIAS[k.toLowerCase()] ?? k
	if (!ICON_IMG.has(key)) return <span className={`ic ic-${key}`}>{ICON[key] ?? k}</span>
	return <img className={`ic-img icimg-${key}`} src={iconSrc(key)} alt={key} title={title ?? key} draggable={false} />
}
/** Plain text (log lines) with the challenge symbols shown as their pictures. */
export function IconText({ text }: { text: string }) {
	const html = text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/☀/g, iconHtml('sun')!)
		.replace(/⛰/g, iconHtml('mountain')!)
		.replace(/⚜/g, iconHtml('crest')!)
		.replace(/\[(\w+)\]/g, (m, k) => iconHtml(k) ?? m)
	return <span dangerouslySetInnerHTML={{ __html: html }} />
}

export function RulesText({ text }: { text?: string }) {
	if (!text) return null
	const html = text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/&lt;(\/?)(b|i|f)&gt;/g, (_, s, t) => `<${s}${t === 'f' ? 'i' : t}>`)
		.replace(/&lt;\/?hr\s*\/?&gt;/g, '<br/>')
		.replace(/&lt;[^&]*&gt;/g, '')
		.replace(/\[(\w+)\]/g, (m, k) => iconHtml(k) ?? m)
		.replace(/\n/g, '<br/>')
	return <div className="rules" dangerouslySetInnerHTML={{ __html: html }} />
}
