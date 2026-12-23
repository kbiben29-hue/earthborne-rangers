// Community decks (RangersDB): suggestions for 1–4 Rangers, the whole list, and a link or a pasted card list.
import { useEffect, useMemo, useState } from 'react'
import { ASPECTS, card, CARDS } from '../data/data'
import type { CampaignRanger } from '../campaign/campaign'
import { roles } from '../campaign/campaign'
import { aspectsThatFit, checkDeck, deckNumber, deckUrl, distinct, draftOf, kindOf, loadDecks, ORDER, rangerName, readList, suggest, toRanger, usesStewards, type CommunityDeck, type DeckList, type DraftDeck, type Suggestion } from '../campaign/decks'
import { STEWARDS_BY_HAND } from '../engine/rangercards'
import { cardImg, HandCard } from './Card'

const Aspects = ({ of }: { of: number[] }) => (
	<span className="deck-asp">
		{ORDER.map((a, i) => (
			<b key={a} className={`asp-${a}`}>
				{of[i]}
			</b>
		))}
	</span>
)
const kindText = (d: Pick<DraftDeck, 'cards' | 'role'>) => {
	const k = kindOf(d)
	return [k.background, k.specialty].filter(Boolean).join(' · ')
}

/** A deck as its role card: tap it to open the deck. */
function DeckTile({ d, open }: { d: CommunityDeck; open: (d: CommunityDeck) => void }) {
	return (
		<button className="deck-tile" onClick={() => open(d)}>
			<img src={cardImg(d.role)} alt={card(d.role).name} loading="lazy" draggable={false} />
			<b>{d.name}</b>
			<small>{kindText(d)}</small>
			<span className="deck-meta">
				<Aspects of={d.aspects} />
				<small>♥ {d.likes}</small>
			</span>
		</button>
	)
}

/** `room`: how many more Rangers fit (4 at most). `add` gets the Rangers chosen. */
export function DeckBrowser({ room, have, add, back }: { room: number; have: number; add: (r: CampaignRanger[]) => void; back: () => void }) {
	const [list, setList] = useState<DeckList | null>(null)
	const [failed, setFailed] = useState(false)
	const [tab, setTab] = useState<'for' | 'all' | 'own'>('for')
	const [size, setSize] = useState(1)
	const [sov, setSov] = useState(false)
	const [open, setOpen] = useState<DraftDeck | null>(null)
	useEffect(() => {
		let on = true
		loadDecks().then(
			(l) => on && setList({ ...l, decks: l.decks.filter((d) => CARDS[d.role]?.type === 'Role') }),
			() => on && setFailed(true),
		)
		return () => {
			on = false
		}
	}, [])
	const show = (d: CommunityDeck) => setOpen(draftOf(d))
	const ideas = useMemo(() => (list && tab === 'for' ? suggest(list.decks, size, sov) : []), [list, tab, size, sov])
	const takeTeam = (t: Suggestion) => add(t.decks.map((d, k) => toRanger(draftOf(d), rangerName(d.name, have + k + 1))))
	return (
		<div className="screen decks">
			<div className="row-between">
				<button onClick={back}>← Back</button>
				<h2>Community decks</h2>
			</div>
			<div className="deck-tabs" role="tablist">
				{(
					[
						['for', 'For you'],
						['all', 'All decks'],
						['own', 'Link or list'],
					] as const
				).map(([k, l]) => (
					<button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
						{l}
					</button>
				))}
			</div>
			{failed && <p className="warn">The deck list couldn’t be loaded. Check your connection and open this page again. You can still paste a card list.</p>}
			{!list && !failed && <p className="empty">Loading decks…</p>}

			{list && tab === 'for' && (
				<>
					<h4>How many Rangers will you play?</h4>
					<div className="deck-tabs sizes">
						{[
							[1, 'Solo'],
							[2, 'Two'],
							[3, 'Three'],
							[4, 'Four'],
						].map(([n, l]) => (
							<button key={n} className={size === n ? 'on' : ''} aria-pressed={size === n} onClick={() => setSize(n as number)}>
								<b>{n}</b>
								<small>{l}</small>
							</button>
						))}
					</div>
					<Stewards on={sov} set={setSov} />
					{size === 1 ? (
						<>
							<p className="sub">Decks their authors made or played solo, most liked first. Tap one to see its cards.</p>
							<div className="deck-grid">
								{ideas.map((t) => (
									<DeckTile key={t.decks[0].id} d={t.decks[0]} open={show} />
								))}
							</div>
						</>
					) : (
						<>
							<p className="sub">
								For {size === 2 ? 'playing two-handed or with a friend' : `${size} Rangers, with friends or on your own`}. “Made as a team” is the authors’ own set. The others are well-liked decks the game matched: different specialties, few shared cards, strong in different aspects.
							</p>
							{ideas.map((t) => (
								<div key={t.decks.map((d) => d.id).join()} className="panel deck-team">
									<div className="row-between">
										<h3>{t.title}</h3>
										{t.team && <span className="deck-badge">Made as a team</span>}
									</div>
									<p className="sub">{t.why}</p>
									<div className={`deck-grid n${size}`}>
										{t.decks.map((d) => (
											<DeckTile key={d.id} d={d} open={show} />
										))}
									</div>
									<button className="primary" disabled={room < size} onClick={() => takeTeam(t)}>
										{room < size ? `Only ${room} more Ranger${room === 1 ? '' : 's'} can join` : `Play these ${size} Rangers`}
									</button>
								</div>
							))}
						</>
					)}
				</>
			)}
			{list && tab === 'all' && <AllDecks list={list} sov={sov} setSov={setSov} open={show} />}
			{tab === 'own' && <OwnDeck list={list} open={setOpen} />}

			{list && (
				<p className="fine">
					{list.decks.length} published decks from <a href="https://rangersdb.com" target="_blank" rel="noreferrer">RangersDB</a>, as of {list.updated} (refreshed weekly). Each deck belongs to its author.
				</p>
			)}
			{open && (
				<DeckSheet
					key={open.id ?? open.name}
					deck={open}
					n={have + 1}
					room={room}
					close={() => setOpen(null)}
					add={(r) => {
						setOpen(null)
						add([r])
					}}
				/>
			)}
		</div>
	)
}

const Stewards = ({ on, set }: { on: boolean; set: (b: boolean) => void }) => (
	<label className="check">
		<input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /> Include decks with Stewards of the Valley cards
	</label>
)

function AllDecks({ list, sov, setSov, open }: { list: DeckList; sov: boolean; setSov: (b: boolean) => void; open: (d: CommunityDeck) => void }) {
	const [q, setQ] = useState('')
	const [bg, setBg] = useState('')
	const [sp, setSp] = useState('')
	const [n, setN] = useState(24)
	const all = useMemo(() => distinct(list.decks).map((d) => ({ d, k: kindOf(d), sov: usesStewards(draftOf(d)), text: `${d.name} ${d.by} ${card(d.role).name} ${Object.keys(d.cards).map((id) => CARDS[id]?.name).join(' ')}`.toLowerCase() })), [list])
	const words = q.toLowerCase().split(/\s+/).filter(Boolean)
	const got = all.filter((x) => (sov || !x.sov) && (!bg || x.k.background === bg) && (!sp || x.k.specialty === sp) && words.every((w) => x.text.includes(w)))
	const kinds = (f: 'background' | 'specialty') => [...new Set(all.map((x) => x.k[f]).filter((x): x is string => !!x))].sort()
	return (
		<>
			<div className="row-input">
				<input placeholder="Deck, author or card name" value={q} onChange={(e) => (setQ(e.target.value), setN(24))} />
			</div>
			<div className="row-input">
				<select aria-label="Background" value={bg} onChange={(e) => (setBg(e.target.value), setN(24))}>
					<option value="">Any background</option>
					{kinds('background').map((x) => (
						<option key={x}>{x}</option>
					))}
				</select>
				<select aria-label="Specialty" value={sp} onChange={(e) => (setSp(e.target.value), setN(24))}>
					<option value="">Any specialty</option>
					{kinds('specialty').map((x) => (
						<option key={x}>{x}</option>
					))}
				</select>
			</div>
			<Stewards on={sov} set={setSov} />
			<p className="sub">
				{got.length} deck{got.length === 1 ? '' : 's'}, most liked first.
			</p>
			<div className="deck-grid">
				{got.slice(0, n).map((x) => (
					<DeckTile key={x.d.id} d={x.d} open={open} />
				))}
			</div>
			{got.length > n && (
				<button className="big" onClick={() => setN(n + 24)}>
					Show more
				</button>
			)}
		</>
	)
}

function OwnDeck({ list, open }: { list: DeckList | null; open: (d: DraftDeck) => void }) {
	const [text, setText] = useState('')
	const [msg, setMsg] = useState('')
	const read = () => {
		setMsg('')
		const id = deckNumber(text)
		if (id != null) {
			const d = list?.decks.find((x) => x.id === id)
			if (d) return open(draftOf(d))
			return setMsg(`Deck ${id} isn’t in the game’s list${list ? ` (published decks as of ${list.updated})` : ''}. It may be private or newer. Open it on RangersDB, select all the text on the page, copy it and paste it here instead.`)
		}
		const d = readList(text)
		if (!Object.keys(d.cards).length) return setMsg('No Earthborne Rangers cards found in that text.')
		open(d)
	}
	return (
		<div className="panel">
			<h3>Use any deck</h3>
			<p>Paste one of these:</p>
			<ul>
				<li>a RangersDB link or deck number</li>
				<li>a card list, one card on each line (“2x Trail Mix”)</li>
				<li>all the text copied from a RangersDB deck page (works for your own private decks too)</li>
			</ul>
			<textarea className="deck-paste" rows={8} aria-label="Deck link or card list" placeholder="https://rangersdb.com/decks/view/…" value={text} onChange={(e) => setText(e.target.value)} />
			{msg && <p className="warn">{msg}</p>}
			<div className="btns">
				<button className="primary" disabled={!text.trim()} onClick={read}>
					Open this deck
				</button>
				<label className="deck-file">
					Choose a text file
					<input
						type="file"
						accept=".txt,.md,.csv,text/plain"
						onChange={async (e) => {
							const f = e.target.files?.[0]
							e.target.value = ''
							if (f) setText(await f.text())
						}}
					/>
				</label>
			</div>
		</div>
	)
}

/** One deck: its cards, what to know about it, a name for the Ranger, and Add. */
function DeckSheet({ deck, n, room, close, add }: { deck: DraftDeck; n: number; room: number; close: () => void; add: (r: CampaignRanger) => void }) {
	const [d, setD] = useState(deck)
	const [name, setName] = useState(() => rangerName(deck.name, n))
	const { stop, note } = checkDeck(d)
	const kind = kindOf(d)
	const cards = Object.entries(d.cards).filter(([id]) => CARDS[id])
	const groups = [...new Set(['Personality', kind.background, kind.specialty, ...cards.map(([id]) => card(id).set)])].filter((s): s is string => !!s)
	const hand = cards.map(([id]) => card(id)).filter((c) => c.pack === 'SoV' && STEWARDS_BY_HAND.has(c.name))
	return (
		<div className="drawer" onClick={close}>
			<div className="drawer-body wide deck-sheet" onClick={(e) => e.stopPropagation()}>
				<button className="close" aria-label="Close" onClick={close}>
					×
				</button>
				<h3>{d.name}</h3>
				<p className="sub">
					{d.by && <>by {d.by} · </>}
					{kindText(d)}
					{d.id != null && (
						<>
							{' · '}
							<a href={deckUrl(d.id)} target="_blank" rel="noreferrer">
								Read how to play it on RangersDB
							</a>
						</>
					)}
				</p>
				{d.role ? (
					<div className="deck-head">
						<HandCard id={d.role} />
						<div>
							<b>{card(d.role).name}</b>
							{d.aspect && (
								<p className="deck-aspects">
									{ORDER.map((a) => (
										<span key={a} className={`asp-${a}`}>
											{a} {card(d.aspect!).aspects![a]}
										</span>
									))}
								</p>
							)}
						</div>
					</div>
				) : (
					<>
						<h4>Tap the role card</h4>
						<div className="pick-grid">
							{(kind.specialty ? [kind.specialty] : ['Artificer', 'Conciliator', 'Explorer', 'Shaper', 'Spirit Speaker'])
								.flatMap((s) => roles(s, true))
								.map((c) => (
									<HandCard key={c.id} id={c.id} onClick={() => setD({ ...d, role: c.id })} />
								))}
						</div>
					</>
				)}
				{!d.aspect && (
					<>
						<h4>Tap the aspects</h4>
						<div className="pick-grid aspects">
							{aspectsThatFit(d).map((c) => (
								<button key={c.id} className="aspect-pick" onClick={() => setD({ ...d, aspect: c.id })}>
									{ASPECTS.map((a) => (
										<span key={a} className={`asp-${a}`}>
											{a} {c.aspects![a]}
										</span>
									))}
								</button>
							))}
						</div>
					</>
				)}
				{!!d.unknown?.length && <p className="warn">Not recognised: {d.unknown.join(', ')}</p>}
				{note.map((x) => (
					<p key={x} className="sub">
						{x}
					</p>
				))}
				{hand.length > 0 && <p className="sub">The game leaves some of this to you by hand: {hand.map((c) => c.name).join(', ')}.</p>}
				{groups.map((s) => {
					const cs = cards.filter(([id]) => card(id).set === s)
					return cs.length ? (
						<div key={s}>
							<h4>{s}</h4>
							<div className="pick-grid">
								{cs.map(([id, k]) => (
									<HandCard key={id} id={id} note={`×${k}`} />
								))}
							</div>
						</div>
					) : null
				})}
				<p className="sub">Hold a card to read it.</p>
				<div className="deck-add">
					{stop.map((x) => (
						<p key={x} className="warn">
							{x}
						</p>
					))}
					<div className="row-input">
						<input aria-label="Ranger’s name" value={name} onChange={(e) => setName(e.target.value)} />
						<button className="primary" disabled={stop.length > 0 || room < 1} onClick={() => add(toRanger(d, name))}>
							{room < 1 ? 'No room: 4 Rangers' : 'Add this Ranger'}
						</button>
					</div>
				</div>
			</div>
		</div>
	)
}
